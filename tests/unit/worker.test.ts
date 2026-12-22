import { describe, expect, it, vi } from 'vitest';
import worker, { type CacheLike, type Env, type ExecutionContextLike } from '../../worker/index';

function createMemoryCache(): { cache: CacheLike; store: Map<string, Response> } {
  const store = new Map<string, Response>();
  const cache: CacheLike = {
    async match(request: Request | string): Promise<Response | undefined> {
      const key = typeof request === 'string' ? request : request.url;
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
    async put(request: Request | string, response: Response): Promise<void> {
      const key = typeof request === 'string' ? request : request.url;
      const reqMethod = typeof request === 'string' ? 'GET' : request.method;
      if (reqMethod !== 'GET') {
        throw new TypeError(`Cannot cache response to ${reqMethod} request`);
      }
      store.set(key, response.clone());
    },
  };
  return { cache, store };
}

function createMockEnv() {
  const get = vi.fn(async (key: string) => {
    if (key === 'raw/props/test.glb') {
      const bytes = new TextEncoder().encode('GLTF_BYTES');
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
        httpEtag: '"etag-123"',
        size: bytes.byteLength,
        writeHttpMetadata(headers: Headers) {
          headers.set('Content-Type', 'model/gltf-binary');
        },
      };
    }
    return null;
  });

  const head = vi.fn(async (key: string) => {
    if (key === 'raw/props/test.glb') {
      return {
        httpEtag: '"etag-123"',
        size: 10,
        writeHttpMetadata(headers: Headers) {
          headers.set('Content-Type', 'model/gltf-binary');
        },
      };
    }
    return null;
  });

  const assetsFetch = vi.fn(async () => new Response('<html>SPA</html>', { status: 200 }));

  const env: Env = {
    P3R_ASSETS: { get, head },
    ASSETS: { fetch: assetsFetch },
  };
  return { env, get, head, assetsFetch };
}

describe('cloudflare worker /@p3r/ handler & edge cache', () => {
  it('blocks path traversal attempts with 403', async () => {
    const { env } = createMockEnv();
    for (const badPath of [
      '/@p3r/raw/..%2fsecret',
      '/@p3r/..%2fsecret',
      '/@p3r/foo%5cbar',
      '/@p3r/%E0%A4%A',
      '/@p3r/',
    ]) {
      const res = await worker.fetch(new Request(`https://p3r-menu.minhthuan.dev${badPath}`), env);
      expect(res.status, badPath).toBe(403);
    }
  });

  it('rejects non-GET/HEAD requests to /@p3r/* with 405', async () => {
    const { env } = createMockEnv();
    const res = await worker.fetch(
      new Request('https://p3r-menu.minhthuan.dev/@p3r/raw/props/test.glb', { method: 'POST' }),
      env,
    );
    expect(res.status).toBe(405);
  });

  it('caches GET /@p3r/* responses on miss and serves subsequent GETs from cache without calling R2', async () => {
    const { env, get } = createMockEnv();
    const { cache } = createMemoryCache();
    const pending: Promise<unknown>[] = [];
    const ctx: ExecutionContextLike = {
      waitUntil(promise) {
        pending.push(promise);
      },
    };
    const origCaches = (globalThis as { caches?: unknown }).caches;
    (globalThis as { caches?: unknown }).caches = { default: cache };

    try {
      const url = 'https://p3r-menu.minhthuan.dev/@p3r/raw/props/test.glb';
      const first = await worker.fetch(new Request(url, { method: 'GET' }), env, ctx);
      expect(first.status).toBe(200);
      expect(first.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
      expect(first.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(await first.text()).toBe('GLTF_BYTES');
      expect(get).toHaveBeenCalledTimes(1);
      expect(pending.length).toBe(1);
      await Promise.all(pending);

      const second = await worker.fetch(new Request(url, { method: 'GET' }), env, ctx);
      expect(second.status).toBe(200);
      expect(await second.text()).toBe('GLTF_BYTES');
      expect(get).toHaveBeenCalledTimes(1);
    } finally {
      (globalThis as { caches?: unknown }).caches = origCaches;
    }
  });

  it('sends models compressed to browsers that accept it and keeps the cached copy plain', async () => {
    const { env } = createMockEnv();
    const { cache, store } = createMemoryCache();
    const origCaches = (globalThis as { caches?: unknown }).caches;
    (globalThis as { caches?: unknown }).caches = { default: cache };
    try {
      const url = 'https://p3r-menu.minhthuan.dev/@p3r/raw/props/test.glb';
      for (let i = 0; i < 2; i += 1) {
        const res = await worker.fetch(new Request(url, { headers: { 'Accept-Encoding': 'gzip, br' } }), env);
        expect(res.headers.get('Content-Encoding')).toBe('gzip');
        expect(res.headers.get('Vary')).toBe('Accept-Encoding');
      }
      expect(store.get(url)!.headers.get('Content-Encoding')).toBeNull();
      const plain = await worker.fetch(new Request(url, { headers: { 'Accept-Encoding': 'identity' } }), env);
      expect(plain.headers.get('Content-Encoding')).toBeNull();
    } finally {
      (globalThis as { caches?: unknown }).caches = origCaches;
    }
  });

  it('handles HEAD /@p3r/* cleanly without throwing on Cache API put', async () => {
    const { env, head } = createMockEnv();
    const { cache } = createMemoryCache();
    const origCaches = (globalThis as { caches?: unknown }).caches;
    (globalThis as { caches?: unknown }).caches = { default: cache };

    try {
      const url = 'https://p3r-menu.minhthuan.dev/@p3r/raw/props/test.glb';
      const res = await worker.fetch(new Request(url, { method: 'HEAD' }), env);
      expect(res.status).toBe(200);
      expect(res.body).toBeNull();
      expect(res.headers.get('ETag')).toBe('"etag-123"');
      expect(head).toHaveBeenCalledTimes(1);
    } finally {
      (globalThis as { caches?: unknown }).caches = origCaches;
    }
  });

  it('answers 404 for a missing build file instead of the page that stands in for it', async () => {
    const { env } = createMockEnv();
    env.ASSETS.fetch = async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    const missing = await worker.fetch(new Request('https://p3r-menu.minhthuan.dev/assets/app-old.js'), env);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');
    env.ASSETS.fetch = async () => new Response('1', { headers: { 'Content-Type': 'text/javascript' } });
    const found = await worker.fetch(new Request('https://p3r-menu.minhthuan.dev/assets/app-new.js'), env);
    expect(found.status).toBe(200);
  });

  it('forwards non-/@p3r/ routes to static ASSETS binding', async () => {
    const { env, assetsFetch } = createMockEnv();
    const res = await worker.fetch(new Request('https://p3r-menu.minhthuan.dev/'), env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>SPA</html>');
    expect(assetsFetch).toHaveBeenCalledTimes(1);
  });
});
