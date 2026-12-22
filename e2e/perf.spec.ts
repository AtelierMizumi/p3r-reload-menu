import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { chromium, expect, test, type Page } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

function resolveExtractDir(): string {
  const fromEnv = process.env.P3R_EXTRACT_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  const envFile = join(REPO_ROOT, '.env');
  if (existsSync(envFile)) {
    const parsed = dotenv.parse(readFileSync(envFile, 'utf8'));
    if (parsed.P3R_EXTRACT_DIR?.trim()) {
      return resolve(parsed.P3R_EXTRACT_DIR.trim());
    }
  }
  throw new Error('P3R_EXTRACT_DIR is not set in environment or .env');
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Number(sorted[idx].toFixed(3));
}

interface LoafSummary {
  startTime: number;
  duration: number;
  scripts: string[];
}

interface TransitionMeasurement {
  name: string;
  direction: 'forward' | 'return';
  wallDurationMs: number;
  framesRendered: number;
  p95DtMs: number;
  maxDtMs: number;
  loafCount: number;
  loafs: LoafSummary[];
}

async function measureTransitionWipe(
  page: Page,
  name: string,
  direction: 'forward' | 'return',
  action: 'confirm' | 'cancel',
  targetScreenId: string,
): Promise<TransitionMeasurement> {
  return page.evaluate(
    async ({ label, dir, act, target }) => {
      const w = window as unknown as { __LOAF_LOG__?: LoafSummary[] };
      const loafStartIdx = w.__LOAF_LOG__?.length ?? 0;

      const dts: number[] = [];
      let frames = 0;
      let wipeStarted = false;
      let lastTs = performance.now();
      const inputStart = lastTs;

      window.__P3R__.input(act);

      const endTs = await new Promise<number>((resolveDone, rejectDone) => {
        const deadline = performance.now() + 8000;
        const tick = (now: number) => {
          const dt = now - lastTs;
          lastTs = now;
          const st = window.__P3R__.state();
          const ws = window.__P3R__.wipeState();
          if (ws.active) {
            wipeStarted = true;
          }
          if (dt > 0 && dt < 2000) {
            dts.push(dt);
          }
          frames += 1;
          if (st.screenId === target && !ws.active && (wipeStarted || now - inputStart > 400)) {
            resolveDone(now);
            return;
          }
          if (now > deadline) {
            rejectDone(new Error(`Timeout waiting for ${label} wipe to settle`));
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      // Allow PerformanceObserver to deliver any LoAF entry from the final transition frame.
      await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

      const sorted = [...dts].sort((a, b) => a - b);
      const p95 = sorted.length > 0 ? sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95))] : 0;
      const maxDt = sorted.length > 0 ? sorted[sorted.length - 1] : 0;
      const loafs = (w.__LOAF_LOG__ ?? [])
        .slice(loafStartIdx)
        .filter((e) => e.startTime >= inputStart);

      return {
        name: label,
        direction: dir,
        wallDurationMs: Number((endTs - inputStart).toFixed(2)),
        framesRendered: frames,
        p95DtMs: Number(p95.toFixed(2)),
        maxDtMs: Number(maxDt.toFixed(2)),
        loafCount: loafs.length,
        loafs,
      };
    },
    { label: name, dir: direction, act: action, target: targetScreenId },
  );
}

test('real-clock hardware GPU wipe pacing, frame deltas, and LoAF gate (367 ms open, 250 ms close)', async ({
  baseURL,
}) => {
  test.setTimeout(120_000);

  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=gl-egl',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-renderer-backgrounding',
    ],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    await context.addInitScript(() => {
      const loafs: LoafSummary[] = [];
      (window as unknown as { __LOAF_LOG__: LoafSummary[] }).__LOAF_LOG__ = loafs;
      if (
        typeof PerformanceObserver !== 'undefined' &&
        PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')
      ) {
        const obs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const e = entry as PerformanceEntry & {
              scripts?: Array<{ sourceURL?: string; invoker?: string }>;
            };
            loafs.push({
              startTime: Number(e.startTime.toFixed(2)),
              duration: Number(e.duration.toFixed(2)),
              scripts: (e.scripts ?? []).map((s) => s.invoker || s.sourceURL || 'unknown'),
            });
          }
        });
        obs.observe({ type: 'long-animation-frame', buffered: true });
      }
    });

    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.goto(baseURL || 'http://127.0.0.1:4191/');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    // Inspect actual WebGL renderer
    const glInfo = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (!gl) return { renderer: 'no-webgl2', isSoftware: true };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      return {
        renderer,
        isSoftware: /swiftshader|llvmpipe|softpipe|microsoft basic render/i.test(renderer),
      };
    });

    // Wait for background idle prefetch & sliced texture uploads to complete before measuring warm real-clock wipe pacing
    await page.waitForFunction(() => window.__P3R__.prefetchDone(), undefined, { timeout: 30_000 });
    // Real user gesture unlocks WebAudio + decodes BGM/cues before warm menu transitions are measured
    await page.mouse.click(1500, 500);
    await page.waitForTimeout(900);

    const transitions: TransitionMeasurement[] = [];
    // 1. root -> skill -> root
    transitions.push(await measureTransitionWipe(page, 'root->skill', 'forward', 'confirm', 'skill'));
    await page.waitForTimeout(250);
    transitions.push(await measureTransitionWipe(page, 'skill->root', 'return', 'cancel', 'root'));
    await page.waitForTimeout(250);

    // 2. Move down to item -> root
    await page.evaluate(() => window.__P3R__.input('down'));
    await page.waitForTimeout(150);
    transitions.push(await measureTransitionWipe(page, 'root->item', 'forward', 'confirm', 'item'));
    await page.waitForTimeout(250);
    transitions.push(await measureTransitionWipe(page, 'item->root', 'return', 'cancel', 'root'));
    await page.waitForTimeout(250);

    // 3. Move down to stats (index 4: item->equip->persona->stats = 3 downs)
    for (let k = 0; k < 3; k += 1) {
      await page.evaluate(() => window.__P3R__.input('down'));
      await page.waitForTimeout(80);
    }
    transitions.push(await measureTransitionWipe(page, 'root->stats', 'forward', 'confirm', 'stats'));
    await page.waitForTimeout(250);
    transitions.push(await measureTransitionWipe(page, 'stats->root', 'return', 'cancel', 'root'));

    const report = {
      footageId: '4d6x1CIgLSc',
      mode: 'realtime',
      gpu: glInfo,
      transitions,
      consoleErrors,
      pageErrors,
    };

    const perfDir = join(resolveExtractDir(), 'reports', 'perf');
    mkdirSync(perfDir, { recursive: true });
    writeFileSync(join(perfDir, '4d6x1CIgLSc.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(glInfo.isSoftware, `Expected hardware GPU, got: ${glInfo.renderer}`).toBe(false);

    for (const tr of transitions) {
      // Opening runs at the game's own speed (22 frames at 60 fps, camp-wipe.json); closing keeps its 250 ms.
      const targetMs = tr.direction === 'forward' ? 367 : 250;
      expect(tr.wallDurationMs, `${tr.name} wallDurationMs`).toBeGreaterThanOrEqual(targetMs - 60);
      expect(tr.wallDurationMs, `${tr.name} wallDurationMs`).toBeLessThanOrEqual(targetMs + 90);
      expect(tr.framesRendered, `${tr.name} framesRendered`).toBeGreaterThanOrEqual(10);
      expect(tr.p95DtMs, `${tr.name} p95DtMs`).toBeLessThanOrEqual(22);
      expect(tr.maxDtMs, `${tr.name} maxDtMs`).toBeLessThanOrEqual(40);
      expect(tr.loafCount, `${tr.name} LoAF (>50ms) entries: ${JSON.stringify(tr.loafs)}`).toBe(0);
    }

    await context.close();
  } finally {
    await browser.close();
  }
});
