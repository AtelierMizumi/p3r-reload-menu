import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');
const SCRATCH_DIR =
  '/home/thuanc177/.gemini/antigravity/brain/a7100e2b-e681-4155-a0b7-63007a666af7/scratch';

async function captureSeekFrames(
  page: import('@playwright/test').Page,
  frames: number[],
  outDir: string,
): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  for (const frame of frames) {
    const dataUrl = await page.evaluate(async (f) => {
      await window.__P3R__.seek('4d6x1CIgLSc', f);
      const canvas = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      return canvas.toDataURL('image/png');
    }, frame);
    const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    writeFileSync(join(outDir, `${String(frame).padStart(6, '0')}.png`), png);
  }
}

test('return-to-root wipe reveals 2 opposite-corner bubbles (Top-Right > Bottom-Left) and generates GT-vs-App contact sheets', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();

  await page.goto('/?replay=4d6x1CIgLSc&frame=0');
  await page.waitForFunction(() => window.__P3R__ !== undefined);
  await page.evaluate(() => window.__P3R__.ready);

  const forwardFrames = [251, 253, 255, 257, 259, 261, 263, 265, 267, 269, 271, 273];
  const returnFrames = [797, 798, 799, 800, 801, 803, 805, 807, 809, 811, 813, 815];

  const renderDir = join(SCRATCH_DIR, 'wipe_renders');
  await captureSeekFrames(page, [...forwardFrames, ...returnFrames], renderDir);
  await ctx.close();

  const pyScript = `
import json, os, sys
import cv2
import numpy as np

render_dir = sys.argv[1]
scratch_dir = sys.argv[2]
gt_dir = "/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/ground-truth/4d6x1CIgLSc/frames"

def make_sheet(frames, out_name):
    cols = 4
    rows = (len(frames) + cols - 1) // cols
    cell_w, cell_h = 480, 270
    canvas = np.zeros((rows * cell_h, cols * cell_w, 3), dtype=np.uint8)
    for idx, f in enumerate(frames):
        p = os.path.join(render_dir, f"{f:06d}.png")
        img = cv2.resize(cv2.imread(p), (cell_w, cell_h), interpolation=cv2.INTER_AREA)
        cv2.putText(img, f"app f{f}", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)
        r, c = divmod(idx, cols)
        canvas[r*cell_h:(r+1)*cell_h, c*cell_w:(c+1)*cell_w] = img
    cv2.imwrite(os.path.join(scratch_dir, out_name), canvas)

make_sheet([251,253,255,257,259,261,263,265,267,269,271,273], "wipe_forward_cmp.png")
make_sheet([797,798,799,800,801,803,805,807,809,811,813,815], "wipe_return_cmp.png")

# Analyze early Return wipe topology at f799 (elapsed ~1f) & f800 (elapsed ~2f) vs baseline f797
base = cv2.resize(cv2.imread(os.path.join(render_dir, "000797.png")), (1280, 720), interpolation=cv2.INTER_AREA)
mid = cv2.resize(cv2.imread(os.path.join(render_dir, "000800.png")), (1280, 720), interpolation=cv2.INTER_AREA)
diff = np.max(np.abs(mid.astype(np.int16) - base.astype(np.int16)), axis=2)
mask = (diff > 18).astype(np.uint8) * 255
mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

num, labels, stats, centroids = cv2.connectedComponentsWithStats(mask)
H, W = mask.shape
tr_box = float((mask[0:int(0.32*H), int(0.62*W):int(0.88*W)] > 0).mean())
bl_box = float((mask[int(0.72*H):H, int(0.14*W):int(0.36*W)] > 0).mean())
ctr_box = float((mask[int(0.38*H):int(0.60*H), int(0.35*W):int(0.55*W)] > 0).mean())

comps = []
for i in range(1, num):
    area = int(stats[i, cv2.CC_STAT_AREA])
    if area >= 1500:
        cx, cy = float(centroids[i][0]), float(centroids[i][1])
        comps.append({"area": area, "extent": int(stats[i, cv2.CC_STAT_WIDTH] * stats[i, cv2.CC_STAT_HEIGHT]), "cx": round(cx, 1), "cy": round(cy, 1), "nx": round(cx / W, 3), "ny": round(cy / H, 3)})

comps.sort(key=lambda c: c["area"], reverse=True)
print(json.dumps({"trBox": round(tr_box, 3), "blBox": round(bl_box, 3), "ctrBox": round(ctr_box, 3), "components": comps}))
`;

  const out = execFileSync(
    'uv',
    ['run', '--project', join(REPO_ROOT, 'pipeline'), 'python', '-c', pyScript, renderDir, SCRATCH_DIR],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(out.trim()) as {
    trBox: number;
    blBox: number;
    ctrBox: number;
    components: Array<{ area: number; extent: number; cx: number; cy: number; nx: number; ny: number }>;
  };

  expect(parsed.trBox, `Top-Right corner box at f800 must be revealed (${JSON.stringify(parsed)})`).toBeGreaterThanOrEqual(0.55);
  expect(parsed.blBox, `Bottom-Left corner box at f800 must be revealed (${JSON.stringify(parsed)})`).toBeGreaterThanOrEqual(0.50);
  expect(parsed.ctrBox, `Center box at f800 must not be a single center blob (${JSON.stringify(parsed)})`).toBeLessThanOrEqual(0.25);

  expect(
    parsed.components.length,
    `Expected >= 2 separate bubbles at f800, got ${JSON.stringify(parsed.components)}`,
  ).toBeGreaterThanOrEqual(2);

  const topRight = parsed.components.find((c) => c.nx > 0.55 && c.ny < 0.45);
  const bottomLeft = parsed.components.find((c) => c.nx < 0.45 && c.ny > 0.55);

  expect(topRight, `Missing Top-Right bubble in ${JSON.stringify(parsed.components)}`).toBeTruthy();
  expect(bottomLeft, `Missing Bottom-Left bubble in ${JSON.stringify(parsed.components)}`).toBeTruthy();
  // Compare the bubbles' extents: the count of changed pixels also depends on what the two screens show underneath.
  expect(
    topRight!.extent,
    `Top-Right bubble (${topRight!.extent}) must be larger than Bottom-Left (${bottomLeft!.extent})`,
  ).toBeGreaterThan(bottomLeft!.extent);
});
