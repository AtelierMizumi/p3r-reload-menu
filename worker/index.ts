interface R2ObjectBodyLike {
  readonly body: ReadableStream;
  readonly httpEtag: string;
  readonly size: number;
  writeHttpMetadata(headers: Headers): void;
}

interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<Omit<R2ObjectBodyLike, 'body'> | null>;
}

interface AssetsFetcherLike {
  fetch(request: Request): Promise<Response>;
}

export interface CacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Env {
  readonly P3R_ASSETS: R2BucketLike;
  readonly ASSETS: AssetsFetcherLike;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.glsl': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

function guessMimeType(key: string): string {
  const dot = key.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  return MIME_BY_EXT[key.slice(dot).toLowerCase()] ?? 'application/octet-stream';
}

function sanitizeR2Key(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname.slice('/@p3r/'.length));
  } catch {
    return null;
  }
  const raw = decoded.replace(/^\/+/, '');
  if (!raw || raw.includes('..') || raw.includes('\\')) {
    return null;
  }
  return raw;
}

function getDefaultCache(): CacheLike | undefined {
  const cachesObj = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return cachesObj?.default;
}

/** Models and clips are mostly text and repeated floats: gzip makes them 4 to 13 times smaller. */
const GZIP_EXT = new Set(['.glb', '.gltf', '.bin']);

/**
 * Cloudflare does not compress glTF on its own. The runtime encodes the body when this header is set, so the edge
 * cache keeps the plain file and only the copy sent to the browser is compressed.
 */
function compressForClient(response: Response, key: string, request: Request): Response {
  const ext = key.slice(key.lastIndexOf('.')).toLowerCase();
  if (!GZIP_EXT.has(ext)) return response;
  const headers = new Headers(response.headers);
  headers.set('Vary', 'Accept-Encoding');
  if (/\bgzip\b/.test(request.headers.get('Accept-Encoding') ?? '')) {
    headers.set('Content-Encoding', 'gzip');
    headers.delete('Content-Length');
  }
  return new Response(response.body, { status: response.status, headers });
}

function buildAssetHeaders(
  obj: Omit<R2ObjectBodyLike, 'body'>,
  key: string,
): Headers {
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', guessMimeType(key));
  }
  headers.set('ETag', obj.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('Access-Control-Allow-Origin', '*');
  return headers;
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/@p3r/')) {
      const key = sanitizeR2Key(url.pathname);
      if (!key) {
        return new Response('Forbidden', { status: 403 });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405 });
      }

      const cache = getDefaultCache();
      // Cloudflare Cache API only stores GET entries; key both GET and HEAD lookups against GET.
      const cacheKey = new Request(url.toString(), { method: 'GET' });

      if (cache) {
        const cached = await cache.match(cacheKey);
        if (cached) {
          if (request.method === 'HEAD') {
            return new Response(null, { status: cached.status, headers: cached.headers });
          }
          return compressForClient(cached, key, request);
        }
      }

      if (request.method === 'HEAD') {
        const obj = await env.P3R_ASSETS.head(key);
        if (!obj) return new Response('Not Found', { status: 404 });
        return new Response(null, { status: 200, headers: buildAssetHeaders(obj, key) });
      }

      const obj = await env.P3R_ASSETS.get(key);
      if (!obj) {
        return new Response('Not Found', { status: 404 });
      }
      const response = new Response(obj.body, {
        status: 200,
        headers: buildAssetHeaders(obj, key),
      });
      if (cache) {
        const putPromise = cache.put(cacheKey, response.clone());
        if (ctx) {
          ctx.waitUntil(putPromise);
        } else {
          await putPromise;
        }
      }
      return compressForClient(response, key, request);
    }

    const response = await env.ASSETS.fetch(request);
    // A build file that is not there falls back to index.html with status 200. While a deploy spreads, a browser would
    // take that page for the script and keep it, so say plainly that the file is missing.
    if (url.pathname.startsWith('/assets/') && response.headers.get('Content-Type')?.startsWith('text/html')) {
      return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return response;
  },
};
