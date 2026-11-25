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
  const raw = decodeURIComponent(pathname.slice('/@p3r/'.length)).replace(/^\/+/, '');
  if (!raw || raw.includes('..') || raw.includes('\\')) {
    return null;
  }
  return raw;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/@p3r/')) {
      const key = sanitizeR2Key(url.pathname);
      if (!key) {
        return new Response('Forbidden', { status: 403 });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405 });
      }

      if (request.method === 'HEAD') {
        const obj = await env.P3R_ASSETS.head(key);
        if (!obj) return new Response('Not Found', { status: 404 });
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        if (!headers.has('Content-Type')) headers.set('Content-Type', guessMimeType(key));
        headers.set('ETag', obj.httpEtag);
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        headers.set('Access-Control-Allow-Origin', '*');
        return new Response(null, { status: 200, headers });
      }

      const obj = await env.P3R_ASSETS.get(key);
      if (!obj) {
        return new Response('Not Found', { status: 404 });
      }
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', guessMimeType(key));
      }
      headers.set('ETag', obj.httpEtag);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(obj.body, { status: 200, headers });
    }

    return env.ASSETS.fetch(request);
  },
};
