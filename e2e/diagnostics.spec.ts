import { expect, test, type BrowserContext, type Page } from '@playwright/test';

interface GlDiagStats {
  measuring: boolean;
  frames: number;
  bufferData: number;
  createBuffer: number;
  deleteBuffer: number;
  compileShader: number;
  linkProgram: number;
  drawCalls: number;
  contextAttrs: WebGLContextAttributes | null;
}

interface AudioDiagStats {
  contextsCreated: number;
  bufferSourcesStarted: number;
  loopingSourcesStarted: number;
  oneShotSourcesStarted: number;
}

interface PointerLeakStats {
  windowPointerDownCount: number;
  windowWheelCount: number;
  windowContextMenuCount: number;
}

declare global {
  interface Window {
    __DIAG_GL__: GlDiagStats;
    __DIAG_AUDIO__: AudioDiagStats;
    __DIAG_POINTER__: PointerLeakStats;
  }
}

function installDiagnosticsInitScript(context: BrowserContext): Promise<void> {
  return context.addInitScript(() => {
    const glStats: GlDiagStats = {
      measuring: false,
      frames: 0,
      bufferData: 0,
      createBuffer: 0,
      deleteBuffer: 0,
      compileShader: 0,
      linkProgram: 0,
      drawCalls: 0,
      contextAttrs: null,
    };
    window.__DIAG_GL__ = glStats;

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      attrs?: unknown,
    ) {
      const ctx = origGetContext.call(this, type as never, attrs as never) as
        | (WebGL2RenderingContext & { __diagWrapped?: boolean })
        | null;
      if (ctx && (type === 'webgl2' || type === 'webgl') && !ctx.__diagWrapped) {
        ctx.__diagWrapped = true;
        glStats.contextAttrs = ctx.getContextAttributes();
        const wrap = (
          methodName: keyof WebGL2RenderingContext,
          counterKey: keyof Omit<GlDiagStats, 'measuring' | 'frames' | 'contextAttrs'>,
        ) => {
          const orig = ctx[methodName];
          if (typeof orig !== 'function') return;
          (ctx as unknown as Record<string, unknown>)[methodName as string] = function (
            ...args: unknown[]
          ) {
            if (glStats.measuring) {
              glStats[counterKey] += 1;
            }
            return (orig as (...a: unknown[]) => unknown).apply(ctx, args);
          };
        };
        wrap('bufferData', 'bufferData');
        wrap('createBuffer', 'createBuffer');
        wrap('deleteBuffer', 'deleteBuffer');
        wrap('compileShader', 'compileShader');
        wrap('linkProgram', 'linkProgram');
        wrap('drawElements', 'drawCalls');
        wrap('drawArrays', 'drawCalls');
      }
      return ctx as never;
    };

    const audioStats: AudioDiagStats = {
      contextsCreated: 0,
      bufferSourcesStarted: 0,
      loopingSourcesStarted: 0,
      oneShotSourcesStarted: 0,
    };
    window.__DIAG_AUDIO__ = audioStats;

    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const OrigAC = win.AudioContext ?? win.webkitAudioContext;
    if (OrigAC) {
      const WrappedAC = class extends OrigAC {
        constructor(options?: AudioContextOptions) {
          super(options);
          audioStats.contextsCreated += 1;
        }
      };
      const origCreateBS = OrigAC.prototype.createBufferSource;
      OrigAC.prototype.createBufferSource = function (...args: []) {
        const node = origCreateBS.apply(this, args);
        const origStart = node.start;
        node.start = function (...sArgs: Parameters<AudioBufferSourceNode['start']>) {
          audioStats.bufferSourcesStarted += 1;
          if (node.loop) audioStats.loopingSourcesStarted += 1;
          else audioStats.oneShotSourcesStarted += 1;
          return origStart.apply(this, sArgs);
        };
        return node;
      };
      win.AudioContext = WrappedAC;
    }

    const pointerLeak: PointerLeakStats = {
      windowPointerDownCount: 0,
      windowWheelCount: 0,
      windowContextMenuCount: 0,
    };
    window.__DIAG_POINTER__ = pointerLeak;
    window.addEventListener('pointerdown', () => {
      pointerLeak.windowPointerDownCount += 1;
    });
    window.addEventListener('wheel', () => {
      pointerLeak.windowWheelCount += 1;
    });
    window.addEventListener('contextmenu', () => {
      pointerLeak.windowContextMenuCount += 1;
    });
  });
}

async function waitRenderedFrames(page: Page, deltaFrames: number): Promise<void> {
  const start = await page.evaluate(() => window.__P3R__.state().frame);
  await page.waitForFunction(
    ({ target }) => Boolean(window.__P3R__) && window.__P3R__.state().frame >= target,
    { target: start + deltaFrames },
    { timeout: 30_000 },
  );
}

async function measureSteadyIdleGl(page: Page, framesToMeasure = 20) {
  return page.evaluate(async (n) => {
    const g = window.__DIAG_GL__;
    g.measuring = true;
    g.frames = 0;
    g.bufferData = 0;
    g.createBuffer = 0;
    g.deleteBuffer = 0;
    g.compileShader = 0;
    g.linkProgram = 0;
    g.drawCalls = 0;

    const startF = window.__P3R__.state().frame;
    await new Promise<void>((resolve) => {
      const poll = () => {
        const cur = window.__P3R__.state().frame;
        if (cur - startF >= n) {
          g.measuring = false;
          g.frames = cur - startF;
          resolve();
        } else {
          requestAnimationFrame(poll);
        }
      };
      requestAnimationFrame(poll);
    });
    return {
      frames: g.frames,
      compileShader: g.compileShader,
      linkProgram: g.linkProgram,
      createBuffer: g.createBuffer,
      deleteBuffer: g.deleteBuffer,
      drawCalls: g.drawCalls,
      contextAttrs: g.contextAttrs,
    };
  }, framesToMeasure);
}

test.describe('P3R 60FPS Zero-Churn, Asset Pool, Canvas Isolation & Audio Diagnostics Gate', () => {
  test('enforces 0 idle shader compiles, 0 idle VBO alloc/delete, 0 duplicate asset requests across 10 screens, and live Web Audio', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    await installDiagnosticsInitScript(context);
    const page = await context.newPage();

    const assetUrls: string[] = [];
    const propertyBindingWarnings: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('/@p3r/')) {
        assetUrls.push(new URL(u).pathname);
      }
    });
    page.on('console', (msg) => {
      const txt = msg.text();
      if (txt.includes('THREE.PropertyBinding: No target node found')) {
        propertyBindingWarnings.push(txt);
      }
    });

    await page.goto('/');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    // Realtime backbuffer invariants: preserveDrawingBuffer === false & native 1920x1080 DPR 1 even on DPR 2 display
    const rtBackbuffer = await page.evaluate(() => {
      const c = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      return {
        width: c.width,
        height: c.height,
        dpr: window.__P3R__.state().dpr,
        preserveDrawingBuffer: window.__DIAG_GL__.contextAttrs?.preserveDrawingBuffer,
      };
    });
    expect(rtBackbuffer.preserveDrawingBuffer).toBe(false);
    expect(rtBackbuffer.dpr).toBe(1);
    expect(rtBackbuffer.width).toBe(1920);
    expect(rtBackbuffer.height).toBe(1080);

    // First user gesture on right-side canvas area unlocks Web Audio + BGM + SFX without hitting root menu items
    await page.mouse.click(1500, 500);
    await page.keyboard.press('ArrowDown');
    await waitRenderedFrames(page, 10);
    await page.keyboard.press('ArrowUp');
    await waitRenderedFrames(page, 45);

    const rootIdleGl = await measureSteadyIdleGl(page, 20);
    expect(rootIdleGl.compileShader, 'root idle compileShader').toBe(0);
    expect(rootIdleGl.linkProgram, 'root idle linkProgram').toBe(0);
    expect(rootIdleGl.createBuffer, 'root idle createBuffer').toBe(0);
    expect(rootIdleGl.deleteBuffer, 'root idle deleteBuffer').toBe(0);

    const screenOrder = [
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

    for (let i = 0; i < screenOrder.length; i += 1) {
      if (i > 0) {
        await page.evaluate(() => window.__P3R__.input('down'));
        await waitRenderedFrames(page, 8);
      }
      await page.evaluate(() => window.__P3R__.input('confirm'));
      // Wait for preload hold to clear + entry settle before measuring steady-state idle frames
      await page.waitForFunction(
        (expected) => {
          const c = document.getElementById('p3r-canvas');
          return (
            Boolean(window.__P3R__) &&
            window.__P3R__.state().screenId === expected &&
            c?.dataset.loadingHold !== '1'
          );
        },
        screenOrder[i],
        { timeout: 30_000 },
      );
      await waitRenderedFrames(page, 45);

      const screenGl = await measureSteadyIdleGl(page, 16);
      expect(screenGl.compileShader, `${screenOrder[i]} idle compileShader`).toBe(0);
      expect(screenGl.linkProgram, `${screenOrder[i]} idle linkProgram`).toBe(0);
      expect(screenGl.createBuffer, `${screenOrder[i]} idle createBuffer`).toBe(0);
      expect(screenGl.deleteBuffer, `${screenOrder[i]} idle deleteBuffer`).toBe(0);

      await page.evaluate(() => window.__P3R__.input('cancel'));
      await page.waitForFunction(() => window.__P3R__.state().screenId === 'root', undefined, {
        timeout: 15_000,
      });
      await waitRenderedFrames(page, 12);
    }

    // Count duplicate character GLB / texture fetches across the 10-screen walkthrough
    const counts = new Map<string, number>();
    for (const p of assetUrls) {
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    const duplicateAssetRequests = [...counts.entries()].filter(([, c]) => c > 1);
    expect(duplicateAssetRequests).toEqual([]);
    expect(propertyBindingWarnings).toEqual([]);

    // Verify Web Audio started >= 1 source after user gesture
    await expect
      .poll(async () => {
        const stats = await page.evaluate(() => window.__DIAG_AUDIO__);
        return stats.bufferSourcesStarted;
      }, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);

    await context.close();
  });

  test('preserves preserveDrawingBuffer: true in deterministic replay and isolates #p3r-playground-drawer from canvas pointer/right-click/wheel leaks', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const ctxReplay = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    await installDiagnosticsInitScript(ctxReplay);
    const pageReplay = await ctxReplay.newPage();
    await pageReplay.goto('/?replay=4d6x1CIgLSc&frame=200');
    await pageReplay.waitForFunction(() => window.__P3R__ !== undefined);
    await pageReplay.evaluate(() => window.__P3R__.ready);
    const replayPb = await pageReplay.evaluate(
      () => window.__DIAG_GL__.contextAttrs?.preserveDrawingBuffer,
    );
    expect(replayPb).toBe(true);
    await ctxReplay.close();

    const ctxPg = await browser.newContext({
      viewport: { width: 1920, height: 920 },
      deviceScaleFactor: 1,
    });
    await installDiagnosticsInitScript(ctxPg);
    const pagePg = await ctxPg.newPage();
    await pagePg.goto('/?mode=playground');
    await pagePg.waitForFunction(() => window.__P3R__ !== undefined);
    await pagePg.evaluate(() => window.__P3R__.ready);
    await waitRenderedFrames(pagePg, 15);

    await pagePg.evaluate(() => window.__P3R__.input('open.calendar'));
    await pagePg.waitForFunction(
      () => window.__P3R__.state().subStateId === 'calendar.monthGrid',
      undefined,
      { timeout: 15_000 },
    );
    await waitRenderedFrames(pagePg, 15);

    const beforeLeak = await pagePg.evaluate(() => ({ ...window.__DIAG_POINTER__ }));
    await pagePg.click('#p3r-playground-drawer button:has-text("Makoto")');
    const drawerBox = await pagePg.locator('#p3r-playground-drawer').boundingBox();
    expect(drawerBox).not.toBeNull();

    // Right-click & wheel inside drawer must NOT cancel calendar.monthGrid or leak to window
    await pagePg.mouse.click(drawerBox!.x + 30, drawerBox!.y + 20, { button: 'right' });
    await pagePg.mouse.move(drawerBox!.x + 30, drawerBox!.y + 20);
    await pagePg.mouse.wheel(0, 120);
    await waitRenderedFrames(pagePg, 10);

    const afterState = await pagePg.evaluate(() => ({
      subStateId: window.__P3R__.state().subStateId,
      leak: window.__DIAG_POINTER__,
    }));
    expect(afterState.subStateId).toBe('calendar.monthGrid');
    expect(afterState.leak.windowPointerDownCount).toBe(beforeLeak.windowPointerDownCount);
    expect(afterState.leak.windowContextMenuCount).toBe(beforeLeak.windowContextMenuCount);
    expect(afterState.leak.windowWheelCount).toBe(beforeLeak.windowWheelCount);

    await ctxPg.close();
  });
});
