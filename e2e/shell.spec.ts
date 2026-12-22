import { expect, test } from '@playwright/test';

const SCREENSHOT_PATH =
  process.env.SHELL_BOOT_SCREENSHOT ?? 'test-results/shell-boot.png';

test.describe('App shell & replay API', () => {
  test('letterboxes at 1000x1000 and 2560x1080 and preserves frame/coordinates on mid-transition resize', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 1000 });
    await page.goto('/?replay=4d6x1CIgLSc');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    const rectSquare = await page.locator('#p3r-canvas').boundingBox();
    expect(rectSquare).not.toBeNull();
    expect(Math.abs(rectSquare!.width / rectSquare!.height - 16 / 9)).toBeLessThan(0.01);
    expect(Math.abs(rectSquare!.width - 1000)).toBeLessThan(2);
    expect(rectSquare!.y).toBeGreaterThan(200);

    // Advance mid-transition and resize viewport to ultra-wide 2560x1080
    await page.evaluate(async () => {
      await window.__P3R__.seek('4d6x1CIgLSc', 253);
      window.__P3R__.step(4);
    });
    const beforeResize = await page.evaluate(() => window.__P3R__.state());
    expect(beforeResize.frame).toBe(257);
    expect(beforeResize.subStateId).toBe('skill.partySelect');

    await page.setViewportSize({ width: 2560, height: 1080 });
    await page.waitForTimeout(50);

    const rectWide = await page.locator('#p3r-canvas').boundingBox();
    expect(rectWide).not.toBeNull();
    expect(Math.abs(rectWide!.width / rectWide!.height - 16 / 9)).toBeLessThan(0.01);
    expect(Math.abs(rectWide!.height - 1080)).toBeLessThan(2);
    expect(rectWide!.x).toBeGreaterThan(300);

    const afterResize = await page.evaluate(() => {
      const snap = window.__P3R__.state();
      window.__P3R__.step(1);
      const next = window.__P3R__.state();
      return { snap, next };
    });

    expect(afterResize.snap.frame).toBe(257);
    expect(afterResize.snap.logicalWidth).toBe(1920);
    expect(afterResize.snap.logicalHeight).toBe(1080);
    expect(afterResize.snap.subStateId).toBe('skill.partySelect');
    expect(afterResize.next.frame).toBe(258);
  });

  test('caps backing buffer at native 1920x1080 DPR 1 in both realtime and deterministic replay modes on HiDPI displays', async ({
    browser,
  }) => {
    const ctxRealtime = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    const pageRealtime = await ctxRealtime.newPage();
    await pageRealtime.goto('/');
    await pageRealtime.waitForFunction(() => window.__P3R__ !== undefined);
    await pageRealtime.evaluate(() => window.__P3R__.ready);

    const realtimeInfo = await pageRealtime.evaluate(() => {
      const canvas = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      return {
        width: canvas.width,
        height: canvas.height,
        state: window.__P3R__.state(),
      };
    });
    expect(realtimeInfo.state.mode).toBe('realtime');
    expect(realtimeInfo.state.dpr).toBe(1);
    expect(realtimeInfo.width).toBe(1920);
    expect(realtimeInfo.height).toBe(1080);
    await ctxRealtime.close();

    const ctxReplay = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    const pageReplay = await ctxReplay.newPage();
    await pageReplay.goto('/?replay=4d6x1CIgLSc&frame=200');
    await pageReplay.waitForFunction(() => window.__P3R__ !== undefined);
    await pageReplay.evaluate(() => window.__P3R__.ready);

    const replayInfo = await pageReplay.evaluate(() => {
      const canvas = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      return {
        width: canvas.width,
        height: canvas.height,
        state: window.__P3R__.state(),
      };
    });
    expect(replayInfo.state.mode).toBe('deterministic');
    expect(replayInfo.state.dpr).toBe(1);
    expect(replayInfo.state.frame).toBe(200);
    expect(replayInfo.state.subStateId).toBe('root.idle');
    expect(replayInfo.width).toBe(1920);
    expect(replayInfo.height).toBe(1080);
    await ctxReplay.close();
  });

  test('window.__P3R__.ready waits for boot fonts and textures before resolving', async ({
    page,
  }) => {
    const releaseQueue: Array<() => void> = [];
    let interceptedFonts = 0;

    await page.route('**/@p3r/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/fonts/')) {
        interceptedFonts += 1;
        await new Promise<void>((resolve) => {
          releaseQueue.push(resolve);
        });
      }
      await route.continue();
    });

    await page.goto('/?replay=4d6x1CIgLSc&frame=200', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.__P3R__ !== 'undefined');

    const resolvedEarly = await page.evaluate(async () => {
      let settled = false;
      window.__P3R__.ready.then(() => {
        settled = true;
      });
      await new Promise((r) => setTimeout(r, 300));
      return settled;
    });

    expect(interceptedFonts).toBeGreaterThan(0);
    expect(resolvedEarly).toBe(false);

    while (releaseQueue.length > 0) {
      releaseQueue.shift()!();
    }

    await page.evaluate(() => window.__P3R__.ready);
    const loadedFonts = await page.evaluate(() => {
      return [...document.fonts].filter((f) => f.status === 'loaded').length;
    });
    expect(loadedFonts).toBeGreaterThanOrEqual(3);
  });

  test('preserves FSM state across gamepadconnected and gamepaddisconnected events', async ({
    page,
  }) => {
    await page.goto('/?replay=4d6x1CIgLSc&frame=300');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    const before = await page.evaluate(() => window.__P3R__.state());
    expect(before.screenId).toBe('skill');
    expect(before.subStateId).toBe('skill.partySelect');

    await page.evaluate(() => {
      const syntheticPad = { index: 0, id: 'Xbox Controller', connected: true };
      const conn = new Event('gamepadconnected');
      Object.defineProperty(conn, 'gamepad', { value: syntheticPad });
      window.dispatchEvent(conn);

      const disc = new Event('gamepaddisconnected');
      Object.defineProperty(disc, 'gamepad', { value: syntheticPad });
      window.dispatchEvent(disc);
    });

    const after = await page.evaluate(() => window.__P3R__.state());
    expect(after).toEqual(before);
  });

  test('window.__P3R__.seek reproduces exact screenId and subStateId for timeline segments and saves 1920x1080 boot screenshot', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?replay=4d6x1CIgLSc&frame=200');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    await page.screenshot({ path: SCREENSHOT_PATH });

    const cases: Array<[number, string, string]> = [
      [200, 'root', 'root.idle'],
      [300, 'skill', 'skill.partySelect'],
      [1700, 'persona', 'persona.status'],
      [7500, 'system', 'system.tutorial'],
      [200, 'root', 'root.idle'],
    ];

    for (const [frame, screenId, subStateId] of cases) {
      const snap = await page.evaluate(async (f) => {
        await window.__P3R__.seek('4d6x1CIgLSc', f);
        return window.__P3R__.state();
      }, frame);
      expect(snap.frame).toBe(frame);
      expect(snap.screenId).toBe(screenId);
      expect(snap.subStateId).toBe(subStateId);
    }
  });
});
