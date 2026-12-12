import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { expect, test } from '@playwright/test';

/**
 * Debug layer isolation for parity work: renders the same footage frames with one Camp backdrop
 * layer switched off per variant (`?hideLayers=`), so each layer's contribution can be measured
 * against the footage. Opt-in only: `P3R_LAYER_ISOLATION=1 pnpm exec playwright test e2e/layer-isolation.spec.ts`.
 * Output: `$P3R_EXTRACT_DIR/renders/<footageId>-layers/<variant>/<frame>.png`.
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

function resolveExtractDir(): string {
  const fromEnv = process.env.P3R_EXTRACT_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  const envFile = join(REPO_ROOT, '.env');
  if (existsSync(envFile)) {
    const parsed = dotenv.parse(readFileSync(envFile, 'utf8'));
    if (parsed.P3R_EXTRACT_DIR?.trim()) return resolve(parsed.P3R_EXTRACT_DIR.trim());
  }
  throw new Error('P3R_EXTRACT_DIR is not set in environment or .env');
}

/** Variant name -> layer ids to hide (ids from src/screens/shared/backdrop.ts buildLayers). */
const VARIANTS: Record<string, string[]> = {
  all: [],
  'no-monochrome': ['backdrop-monochrome'],
  'no-grad-a': ['backdrop-grad-a'],
  'no-grad-b': ['backdrop-grad-b'],
  'no-waterlight': ['backdrop-water-blur-v'],
  'no-wave': ['backdrop-wave'],
  'no-hologram': ['camp-hologram-multiply', 'camp-hologram-add'],
  'monochrome-only': [
    'backdrop-grad-a',
    'backdrop-grad-b',
    'backdrop-water-blur-v',
    'backdrop-wave',
    'camp-hologram-multiply',
    'camp-hologram-add',
  ],
};

test('renders backdrop layer-isolation variants', async ({ browser }) => {
  test.skip(process.env.P3R_LAYER_ISOLATION !== '1', 'opt-in: set P3R_LAYER_ISOLATION=1');
  test.setTimeout(1_800_000);

  const registry = JSON.parse(
    readFileSync(join(REPO_ROOT, 'data', 'footage-registry.json'), 'utf8'),
  ) as { primary?: string };
  const footageId = process.env.P3R_VERIFY_FOOTAGE?.trim() || registry.primary || '4d6x1CIgLSc';
  const frames = (process.env.P3R_LAYER_FRAMES?.trim() || '200,250')
    .split(',')
    .map((f) => Number(f.trim()))
    .filter((f) => Number.isInteger(f) && f >= 0);
  const only = process.env.P3R_LAYER_VARIANTS?.trim();
  const variantNames = only ? only.split(',').map((v) => v.trim()) : Object.keys(VARIANTS);
  const outRoot = join(resolveExtractDir(), 'renders', `${footageId}-layers`);

  for (const name of variantNames) {
    const hidden = VARIANTS[name];
    if (!hidden) throw new Error(`Unknown variant ${name}`);
    const outDir = join(outRoot, name);
    mkdirSync(outDir, { recursive: true });

    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    try {
      const extraQuery = process.env.P3R_EXTRA_QUERY ? `&${process.env.P3R_EXTRA_QUERY}` : '';
      const hide = hidden.length ? `&hideLayers=${encodeURIComponent(hidden.join(','))}` : '';
      await page.goto(`/?replay=${encodeURIComponent(footageId)}&frame=0${hide}${extraQuery}`);
      await page.waitForFunction(() => window.__P3R__ !== undefined);
      await page.evaluate(() => window.__P3R__.ready);
      for (const frame of frames) {
        const dataUrl = await page.evaluate(
          async ({ id, targetFrame }) => {
            await window.__P3R__.seek(id, targetFrame);
            const el = document.getElementById('p3r-canvas') as HTMLCanvasElement;
            return el.toDataURL('image/png');
          },
          { id: footageId, targetFrame: frame },
        );
        const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
        expect(buf.length).toBeGreaterThan(1024);
        writeFileSync(join(outDir, `${String(frame).padStart(6, '0')}.png`), buf);
      }
    } finally {
      await ctx.close();
    }
  }
});
