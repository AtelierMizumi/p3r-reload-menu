import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const MIME_TYPES: Record<string, string> = {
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
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glsl': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

function p3rExtractAssetsPlugin(extractDir: string): Plugin {
  const rootResolved = resolve(extractDir);
  const rootPrefix = rootResolved.endsWith(sep) ? rootResolved : `${rootResolved}${sep}`;

  return {
    name: 'p3r-extract-assets',
    configureServer(server) {
      if (!extractDir) return;
      server.middlewares.use('/@p3r', (req, res, next) => {
        const rawUrl = req.url ?? '/';
        const urlPath = decodeURIComponent(rawUrl.split('?')[0] ?? '/').replace(/^\/+/, '');
        const candidate = resolve(rootResolved, urlPath);
        if (candidate !== rootResolved && !candidate.startsWith(rootPrefix)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        if (!existsSync(candidate) || !statSync(candidate).isFile()) {
          next();
          return;
        }
        const ext = extname(candidate).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
        createReadStream(candidate).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const extractDir = env.P3R_EXTRACT_DIR ?? process.env.P3R_EXTRACT_DIR ?? '';
  const allowDirs = [process.cwd()];
  if (extractDir) {
    allowDirs.push(extractDir);
  }

  return {
    plugins: [p3rExtractAssetsPlugin(extractDir)],
    resolve: {
      alias: extractDir ? { '/@p3r': extractDir } : {},
    },
    build: {
      chunkSizeWarningLimit: 6000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // The start script needs this helper: inside a large data file it would drag that file in with it.
            if (id.includes('vite/preload-helper')) return 'preload-helper';
            if (id.includes('/node_modules/three/')) return 'vendor-three';
            if (id.endsWith('/src/generated/uim.ts')) return 'gen-uim';
            // Ripple shapes of the other screens stay separate downloads.
            if (/\/src\/generated\/uimRipple\d+\.ts$/.test(id)) return undefined;
            if (id.endsWith('/src/generated/plg.ts')) return 'gen-plg';
            if (id.endsWith('/src/generated/materials.ts')) return 'gen-materials';
            if (id.endsWith('/src/generated/text.ts')) return 'gen-text';
            if (id.endsWith('/src/generated/camera.ts')) return 'gen-camera';
            if (id.endsWith('/src/generated/sprites.ts')) return 'gen-sprites';
            if (id.includes('/src/generated/')) return 'gen-data';
            return undefined;
          },
        },
      },
    },
    server: {
      fs: {
        allow: allowDirs,
      },
      watch: {
        ignored: ['**/.venv/**', '**/pipeline/**', '**/extractor/**'],
      },
    },
  };
});
