import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { expect, test } from '@playwright/test';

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

interface TimelineSegment {
  start: number;
  end: number;
  screenId: string;
  subStateId: string;
  preMenu?: boolean;
  checkpoints: number[];
  events: Array<{ frame: number; type: string; value: string }>;
}

interface TimelineDoc {
  footageId: string;
  fps: number;
  frameCount: number;
  segments: TimelineSegment[];
}

test('renders all verification checkpoints and anim-onset windows at 1920x1080 DPR 1', async ({
  browser,
}) => {
  test.setTimeout(1_800_000);

  const registry = JSON.parse(
    readFileSync(join(REPO_ROOT, 'data', 'footage-registry.json'), 'utf8'),
  ) as { primary?: string };
  const footageId = process.env.P3R_VERIFY_FOOTAGE?.trim() || registry.primary || '4d6x1CIgLSc';
  const screenFilter = process.env.P3R_VERIFY_SCREEN?.trim() || null;

  const timeline = JSON.parse(
    readFileSync(join(REPO_ROOT, 'data', 'timeline', `${footageId}.json`), 'utf8'),
  ) as TimelineDoc;

  const segments = timeline.segments.filter(
    (seg) => !seg.preMenu && (screenFilter === null || seg.screenId === screenFilter),
  );
  if (screenFilter !== null && segments.length === 0) {
    throw new Error(`No timeline segments matched P3R_VERIFY_SCREEN=${screenFilter}`);
  }

  const framesToRender = new Set<number>();
  for (const seg of segments) {
    for (const cp of seg.checkpoints) {
      framesToRender.add(cp);
    }
    for (const ev of seg.events) {
      if (ev.type === 'anim-onset') {
        const winStart = Math.max(0, ev.frame - 3);
        const winEnd = Math.min(timeline.frameCount - 1, ev.frame + 3);
        for (let f = winStart; f <= winEnd; f += 1) {
          framesToRender.add(f);
        }
      }
    }
  }

  const sortedFrames = [...framesToRender].sort((a, b) => a - b);
  expect(sortedFrames.length).toBeGreaterThan(0);

  const extractDir = resolveExtractDir();
  const rendersDir = join(extractDir, 'renders', footageId);
  mkdirSync(rendersDir, { recursive: true });

  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  try {
    await page.goto(`/?replay=${encodeURIComponent(footageId)}&frame=0`);
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    const dims = await page.evaluate(() => {
      const el = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      const snap = window.__P3R__.state();
      return { width: el.width, height: el.height, dpr: snap.dpr, mode: snap.mode };
    });
    expect(dims).toEqual({ width: 1920, height: 1080, dpr: 1, mode: 'deterministic' });

    for (const frame of sortedFrames) {
      const dataUrl = await page.evaluate(
        async ({ id, targetFrame }) => {
          await window.__P3R__.seek(id, targetFrame);
          const el = document.getElementById('p3r-canvas') as HTMLCanvasElement | null;
          if (!el || el.width !== 1920 || el.height !== 1080) {
            throw new Error(`Invalid #p3r-canvas at frame ${targetFrame}`);
          }
          return el.toDataURL('image/png');
        },
        { id: footageId, targetFrame: frame },
      );
      const commaIdx = dataUrl.indexOf(',');
      if (!dataUrl.startsWith('data:image/png;base64,') || commaIdx < 0) {
        throw new Error(`Unexpected canvas data URL at frame ${frame}`);
      }
      const pngBuf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
      expect(pngBuf.length).toBeGreaterThan(1024);
      const outPath = join(rendersDir, `${String(frame).padStart(6, '0')}.png`);
      writeFileSync(outPath, pngBuf);
    }
  } finally {
    await ctx.close();
  }
});
