import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { expect, test, type Page } from '@playwright/test';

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

async function waitRenderedFrames(page: Page, minDelta: number): Promise<void> {
  const startFrame = await page.evaluate(() => window.__P3R__.state().frame);
  await page.waitForFunction(
    ({ target }) => window.__P3R__.state().frame >= target,
    { target: startFrame + minDelta },
    { timeout: 30_000 },
  );
}

test('realtime 1080p walkthrough across all 10 Camp Menu screens & Chrome CDP frame-time trace', async ({
  page,
}) => {
  test.setTimeout(240_000);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await page.waitForFunction(() => window.__P3R__ !== undefined);
  await page.evaluate(() => window.__P3R__.ready);

  const initial = await page.evaluate(() => window.__P3R__.state());
  expect(initial.mode).toBe('realtime');
  expect(initial.screenId).toBe('root');

  await page.evaluate(() => {
    const w = window as unknown as {
      __perfStop?: boolean;
      __perfDeltas?: number[];
    };
    w.__perfStop = false;
    w.__perfDeltas = [];
    let lastTs = performance.now();
    const tick = (now: number): void => {
      const dt = now - lastTs;
      lastTs = now;
      if (dt > 0 && dt < 2000) {
        w.__perfDeltas!.push(dt);
      }
      if (!w.__perfStop) {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });

  const expectedOrder = [
    'skill',
    'item',
    'equip',
    'persona',
    'stats',
    'quest',
    'socialLink',
    'calendar',
    'system',
  ] as const;
  const visitedScreens = new Set<string>(['root']);

  await waitRenderedFrames(page, 20);
  for (let i = 0; i < expectedOrder.length; i += 1) {
    if (i > 0) {
      await page.evaluate(() => {
        window.__P3R__.input('down');
      });
      await waitRenderedFrames(page, 12);
    }
    await page.evaluate(() => {
      window.__P3R__.input('confirm');
    });
    await waitRenderedFrames(page, 24);
    const snap = await page.evaluate(() => window.__P3R__.state());
    visitedScreens.add(snap.screenId);
    expect(snap.screenId).toBe(expectedOrder[i]);

    await page.evaluate(() => {
      window.__P3R__.input('down');
    });
    await waitRenderedFrames(page, 12);

    await page.evaluate(() => {
      window.__P3R__.input('cancel');
    });
    await waitRenderedFrames(page, 20);
    const back = await page.evaluate(() => window.__P3R__.state());
    expect(back.screenId).toBe('root');
  }

  const deltas = await page.evaluate(() => {
    const w = window as unknown as {
      __perfStop?: boolean;
      __perfDeltas?: number[];
    };
    w.__perfStop = true;
    return [...(w.__perfDeltas ?? [])];
  });

  const cdpMetricsRaw = await cdp.send('Performance.getMetrics');
  const cdpMetrics: Record<string, number> = {};
  for (const m of cdpMetricsRaw.metrics) {
    cdpMetrics[m.name] = Number(m.value.toFixed(6));
  }

  const sorted = [...deltas].sort((a, b) => a - b);
  const sum = deltas.reduce((acc, v) => acc + v, 0);
  const meanMs = deltas.length > 0 ? Number((sum / deltas.length).toFixed(3)) : 0;
  const droppedGt16_67ms = deltas.filter((d) => d > 16.67).length;
  const droppedGt33_33ms = deltas.filter((d) => d > 33.33).length;

  const report = {
    footageId: '4d6x1CIgLSc',
    mode: 'realtime',
    viewport: { width: 1920, height: 1080 },
    visitedScreens: [...visitedScreens],
    sampleCount: deltas.length,
    meanMs,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted.length > 0 ? Number(sorted[sorted.length - 1].toFixed(3)) : 0,
    droppedGt16_67ms,
    droppedGt33_33ms,
    droppedGt16_67Ratio: deltas.length > 0 ? Number((droppedGt16_67ms / deltas.length).toFixed(4)) : 0,
    cdpMetrics: {
      ScriptDuration: cdpMetrics.ScriptDuration ?? 0,
      TaskDuration: cdpMetrics.TaskDuration ?? 0,
      LayoutCount: cdpMetrics.LayoutCount ?? 0,
      RecalcStyleCount: cdpMetrics.RecalcStyleCount ?? 0,
      JSHeapUsedSize: cdpMetrics.JSHeapUsedSize ?? 0,
      JSHeapTotalSize: cdpMetrics.JSHeapTotalSize ?? 0,
    },
    consoleErrors,
    pageErrors,
  };

  const perfDir = join(resolveExtractDir(), 'reports', 'perf');
  mkdirSync(perfDir, { recursive: true });
  writeFileSync(join(perfDir, '4d6x1CIgLSc.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect([...visitedScreens].length).toBe(10);
  expect(deltas.length).toBeGreaterThanOrEqual(120);
});
