import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { expect, test } from '@playwright/test';

/**
 * Renders every frame of the windows in data/motion-windows.json, for `p3r verify motion`.
 * Opt-in: `P3R_MOTION_CAPTURE=1 pnpm exec playwright test e2e/motion-capture.spec.ts` (one test per window, so windows
 * run in parallel workers). `P3R_MOTION_WINDOWS=id,id` narrows it.
 * Output: `$P3R_EXTRACT_DIR/renders/<footageId>-motion/<frame>.png`.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface MotionWindow {
  readonly id: string;
  readonly from: number;
  readonly to: number;
}

const spec = JSON.parse(readFileSync(join(REPO_ROOT, 'data', 'motion-windows.json'), 'utf8')) as {
  footageId: string;
  windows: MotionWindow[];
};

function resolveExtractDir(): string {
  const fromEnv = process.env.P3R_EXTRACT_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  const envFile = join(REPO_ROOT, '.env');
  const parsed = existsSync(envFile) ? dotenv.parse(readFileSync(envFile, 'utf8')) : {};
  if (parsed.P3R_EXTRACT_DIR?.trim()) return resolve(parsed.P3R_EXTRACT_DIR.trim());
  throw new Error('P3R_EXTRACT_DIR is not set in environment or .env');
}

const only = process.env.P3R_MOTION_WINDOWS?.split(',').map((w) => w.trim());

test.describe.configure({ mode: 'parallel' });

for (const win of spec.windows.filter((w) => !only || only.includes(w.id))) {
  test(`renders motion window ${win.id}`, async ({ page }) => {
    test.skip(process.env.P3R_MOTION_CAPTURE !== '1', 'opt-in: set P3R_MOTION_CAPTURE=1');
    test.setTimeout(600_000);
    const outDir = join(resolveExtractDir(), 'renders', `${spec.footageId}-motion`);
    mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/?replay=${encodeURIComponent(spec.footageId)}&frame=0`);
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);
    for (let frame = win.from; frame <= win.to; frame++) {
      const dataUrl = await page.evaluate(
        async ({ id, target }) => {
          await window.__P3R__.seek(id, target);
          return (document.getElementById('p3r-canvas') as HTMLCanvasElement).toDataURL('image/png');
        },
        { id: spec.footageId, target: frame },
      );
      const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
      expect(png.length).toBeGreaterThan(1024);
      writeFileSync(join(outDir, `${String(frame).padStart(6, '0')}.png`), png);
    }
  });
}
