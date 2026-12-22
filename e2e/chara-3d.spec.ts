import { expect, test } from '@playwright/test';

const SCREENSHOT_PATH =
  process.env.CHARA3D_SCREENSHOT ??
  '/home/thuanc177/.gemini/antigravity/brain/06bc4783-7f63-4ec9-8ecd-6ac25f854da4/chara3d-pc0051.png';

test.describe('3D character stage and scene capture', () => {
  test('renders PC0051 with A_PC0051_UIA0002_BASE_CampTopLoop, PC0001, and PS0094 in WebGL2', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?replay=4d6x1CIgLSc&frame=200');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    // Warm up Vite pre-bundling of three/examples/jsm/* in case a first-time reload occurs.
    await page
      .evaluate(async () => {
        await import('/src/render/chara3d.ts');
      })
      .catch(() => {});
    await page.waitForLoadState('load');
    await page.waitForFunction(() => typeof window.__P3R__ !== 'undefined');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    const result = await page.evaluate(async () => {
      const { createCharaStage, createStageRenderer, blitCharaTexture } = await import(
        '/src/render/chara3d.ts'
      );

      const canvas = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      const renderer = createStageRenderer(canvas);
      const gl = renderer.getContext();

      function countNonBgPixels(): number {
        const pixels = new Uint8Array(1920 * 1080 * 4);
        gl.readPixels(0, 0, 1920, 1080, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let nonBg = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            Math.abs(pixels[i] - 0) > 10 ||
            Math.abs(pixels[i + 1] - 42) > 10 ||
            Math.abs(pixels[i + 2] - 108) > 10
          ) {
            nonBg += 1;
          }
        }
        return nonBg;
      }

      const stage = createCharaStage(renderer, 'root');
      await stage.setCharacter('PC0051');
      await stage.play('A_PC0051_UIA0002_BASE_CampTopLoop', 0);
      const pc0051Tex = stage.render(0);
      blitCharaTexture(renderer, pc0051Tex, true);
      const nonBgPixels = countNonBgPixels();

      await stage.setCharacter('PC0001');
      await stage.play('A_PC0051_UIA0002_BASE_CampTopLoop', 0);
      const pc0001Tex = stage.render(0);
      blitCharaTexture(renderer, pc0001Tex, true);
      const pc0001NonBg = countNonBgPixels();

      stage.setScreen('persona');
      await stage.setCharacter('PS0094');
      await stage.play('A_Ps0021_030_BTL0001_BASE_Idle', 0);
      const ps0094Tex = stage.render(0);
      blitCharaTexture(renderer, ps0094Tex, true);
      const ps0094NonBg = countNonBgPixels();

      // Re-render PC0051 CampTopLoop to canvas for 1920x1080 screenshot capture
      stage.setScreen('root');
      await stage.setCharacter('PC0051');
      await stage.play('A_PC0051_UIA0002_BASE_CampTopLoop', 0);
      const finalTex = stage.render(0);
      blitCharaTexture(renderer, finalTex, true);

      stage.dispose();
      renderer.dispose();

      return { nonBgPixels, pc0001NonBg, ps0094NonBg };
    });

    await page.screenshot({ path: SCREENSHOT_PATH });

    expect(errors).toEqual([]);
    expect(result.nonBgPixels).toBeGreaterThan(5000);
    expect(result.pc0001NonBg).toBeGreaterThan(5000);
    expect(result.ps0094NonBg).toBeGreaterThan(5000);
  });
});
