import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const BUCKET_NAME = 'p3r-reload-menu-assets';
const CONCURRENCY = 8;

const MIME_BY_EXT = {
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

function resolveExtractDir() {
  const fromEnv = process.env.P3R_EXTRACT_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  const envFile = join(REPO_ROOT, '.env');
  if (existsSync(envFile)) {
    const parsed = dotenv.parse(readFileSync(envFile, 'utf8'));
    if (parsed.P3R_EXTRACT_DIR?.trim()) return resolve(parsed.P3R_EXTRACT_DIR.trim());
  }
  throw new Error('P3R_EXTRACT_DIR is not set in environment or .env');
}

function collectRuntimeAssetKeys() {
  const genDir = join(REPO_ROOT, 'src', 'generated');
  const assetsFile = join(genDir, 'assets.ts');
  if (!existsSync(assetsFile)) {
    throw new Error('Missing src/generated/assets.ts. Run `pnpm gen` first.');
  }
  const rawKeys = new Set();
  for (const name of readdirSync(genDir)) {
    if (!name.endsWith('.ts')) continue;
    const src = readFileSync(join(genDir, name), 'utf8');
    for (const m of src.matchAll(/"\/@p3r\/([^"]+)"/g)) {
      const key = m[1];
      // Raw CRI .awb stream archives are decoded locally; browser runtime never fetches .awb directly.
      if (key.toLowerCase().endsWith('.awb')) continue;
      rawKeys.add(key);
    }
  }
  for (const relPath of ['index.html', join('public', 'story', 'index.html'), join('public', 'site.webmanifest')]) {
    const filePath = join(REPO_ROOT, relPath);
    if (!existsSync(filePath)) continue;
    const content = readFileSync(filePath, 'utf8');
    for (const m of content.matchAll(/["'](?:https:\/\/p3r-menu\.minhthuan\.dev)?\/@p3r\/([^"']+)["']/g)) {
      if (m[1].includes('*')) continue;
      rawKeys.add(m[1]);
    }
  }
  const keys = [];
  for (const key of rawKeys) {
    // src/audio/engine.ts prefers .ogg over .wav; skip duplicate uncompressed .wav when .ogg exists.
    if (key.toLowerCase().endsWith('.wav')) {
      const oggKey = key.slice(0, -4) + '.ogg';
      if (rawKeys.has(oggKey)) continue;
    }
    keys.push(key);
  }
  return keys.sort();
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function uploadOne(wranglerBin, item) {
  return new Promise((resolvePromise) => {
    const child = spawn(
      wranglerBin,
      [
        'r2',
        'object',
        'put',
        `${BUCKET_NAME}/${item.key}`,
        '--file',
        item.absPath,
        '--content-type',
        item.contentType,
        '--cache-control',
        'public, max-age=31536000, immutable',
        '--remote',
      ],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let out = '';
    child.stdout.on('data', (d) => {
      out += d.toString();
    });
    child.stderr.on('data', (d) => {
      out += d.toString();
    });
    child.on('close', (code) => {
      resolvePromise({ ok: code === 0, error: out.trim() });
    });
  });
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const extractDir = resolveExtractDir();
  const cachePath = join(extractDir, 'tmp', 'r2-upload-cache.json');
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};

  const keys = collectRuntimeAssetKeys();
  const pending = [];
  let totalBytes = 0;

  for (const key of keys) {
    const absPath = resolve(extractDir, key);
    if (!existsSync(absPath) || !statSync(absPath).isFile()) {
      throw new Error(`Missing runtime asset on disk: ${absPath}`);
    }
    const size = statSync(absPath).size;
    totalBytes += size;
    const hash = sha256File(absPath);
    if (cache[key] === hash) continue;
    const contentType = MIME_BY_EXT[extname(absPath).toLowerCase()] ?? 'application/octet-stream';
    pending.push({ key, absPath, hash, size, contentType });
  }

  console.log(
    `R2 asset manifest: ${keys.length} runtime files (${(totalBytes / 1024 / 1024).toFixed(2)} MiB total), ${pending.length} pending upload${dryRun ? ' [dry-run]' : ''}.`,
  );

  if (dryRun || pending.length === 0) return;

  mkdirSync(dirname(cachePath), { recursive: true });
  const wranglerBin = join(REPO_ROOT, 'node_modules', '.bin', 'wrangler');
  let nextIdx = 0;
  let uploaded = 0;
  const failures = [];

  async function workerLoop() {
    while (nextIdx < pending.length) {
      const idx = nextIdx;
      nextIdx += 1;
      const item = pending[idx];
      const res = await uploadOne(wranglerBin, item);
      if (!res.ok) {
        failures.push(`${item.key}: ${res.error}`);
      } else {
        cache[item.key] = item.hash;
        uploaded += 1;
        if (uploaded % 25 === 0 || uploaded === pending.length) {
          writeFileSync(cachePath, JSON.stringify(cache, null, 2));
          console.log(`Uploaded ${uploaded}/${pending.length}...`);
        }
      }
    }
  }

  const workerCount = Math.min(CONCURRENCY, pending.length);
  await Promise.all(Array.from({ length: workerCount }, () => workerLoop()));
  writeFileSync(cachePath, JSON.stringify(cache, null, 2));

  if (failures.length > 0) {
    throw new Error(`R2 upload failed for ${failures.length} files:\n${failures.slice(0, 5).join('\n')}`);
  }
}

await main();
