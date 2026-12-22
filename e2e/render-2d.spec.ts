import { expect, test } from '@playwright/test';

const ARTIFACT_SCREENSHOT =
  process.env.RENDER_2D_SCREENSHOT ??
  '/home/thuanc177/.gemini/antigravity/brain/bda02278-d1d5-4e05-ab52-2f6529b6e436/render-2d-primitives.png';

test.describe('2D render primitives visual smoke', () => {
  test('renders PLG_UI_Camp, UIM_UI_Camp_In, SPR_UI_Camp, and Camp text via compositor at 1920x1080', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?replay=4d6x1CIgLSc&frame=200');
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);

    const summary = await page.evaluate(async () => {
      const { loadBootFonts, loadTextureImage } = await import('/src/engine/assets.ts');
      const { meta, params, plg, sprites, uim } = await import('/src/generated/index.ts');
      const { createSpriteBatch, drawSprite } = await import('/src/render/spr.ts');
      const { buildPlgMesh, createPlgMaterial } = await import('/src/render/plg.ts');
      const { createUimPlayer } = await import('/src/render/uim.ts');
      const { layoutText, renderGlyphRunToTexture } = await import('/src/render/text.ts');
      const {
        create2DCamera,
        create2DScene,
        create2DWebGLRenderer,
        createBasicMaterial2D,
        createCompositor,
        createFullscreenQuadGeometry,
        createImageTexture,
        createMesh2D,
      } = await import('/src/render/compositor.ts');

      await loadBootFonts();

      const canvas = document.getElementById('p3r-canvas') as HTMLCanvasElement;
      canvas.width = meta.logicalWidth;
      canvas.height = meta.logicalHeight;

      const renderer = create2DWebGLRenderer(canvas);
      const common = params.DT_CampParamCommon.NewRow as {
        HeroCaptureBgColor: { R: number; G: number; B: number; A: number };
        NamiTopAColor: { R: number; G: number; B: number; A: number };
        NamiTopAAddBlend: boolean;
      };
      const bg = common.HeroCaptureBgColor;
      const byteMax = (1 << 8) - 1;
      renderer.setClearColor(
        ((bg.R & byteMax) << 16) | ((bg.G & byteMax) << 8) | (bg.B & byteMax),
        1,
      );

      const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);

      // 1. UIM_UI_Camp_In wave mesh into offscreen RT_UI_Camp_Temp0
      const uimPlayer = createUimPlayer(uim.UIM_UI_Camp_In);
      const uimGeom = uimPlayer.geometryAt(37);
      const waveCol = common.NamiTopAColor;
      const uimMat = createBasicMaterial2D({
        color:
          ((waveCol.R & byteMax) << 16) |
          ((waveCol.G & byteMax) << 8) |
          (waveCol.B & byteMax),
        opacity: waveCol.A / byteMax,
        wireframe: true,
      });
      const uimScene = create2DScene('uim-wave');
      uimScene.add(
        createMesh2D(uimGeom, uimMat, meta.logicalWidth / 2, meta.logicalHeight / 2, 0),
      );

      // 2. PLG_UI_Camp vector shapes
      const plgScene = create2DScene('plg-camp');
      const plgMat = createPlgMaterial(1);
      const placements: Array<{ name: string; x: number; y: number; scale: number }> = [
        { name: 'TitleLogo_MAIN', x: 300, y: 120, scale: 1 },
        { name: 'Top_Num_0', x: 420, y: 80, scale: 0.7 },
        { name: 'Top_Num_1', x: 420, y: 200, scale: 0.7 },
        { name: 'Skill', x: 1020, y: 340, scale: 0.65 },
        { name: 'Item', x: 1020, y: 500, scale: 0.65 },
        { name: 'Persona', x: 1020, y: 660, scale: 0.65 },
      ];
      let renderedPlgCount = 0;
      for (const p of placements) {
        const shape = plg.PLG_UI_Camp.shapes.find((s) => s.name === p.name);
        if (!shape) continue;
        const mesh = createMesh2D(buildPlgMesh(shape), plgMat, p.x, p.y, 0);
        mesh.scale.set(p.scale, p.scale, 1);
        plgScene.add(mesh);
        renderedPlgCount += 1;
      }

      // 3. SPR_UI_Camp sprites (EN atlas T_UI_Camp_02_texture)
      const sprList = [
        sprites.SPR_UI_Camp.frames['0'][95],
        sprites.SPR_UI_Camp.frames['0'][96],
        sprites.SPR_UI_Camp.frames['0'][97],
        sprites.SPR_UI_Camp.frames['0'][437],
      ];
      const texMap = new Map<string, ReturnType<typeof createImageTexture>>();
      for (const sp of sprList) {
        if (!texMap.has(sp.texture)) {
          const img = await loadTextureImage(sp.texture);
          if (img) {
            texMap.set(sp.texture, createImageTexture(img, false));
          }
        }
      }
      const batch = createSpriteBatch();
      drawSprite(batch, sprList[0], { x: 1560, y: 80 });
      drawSprite(batch, sprList[1], { x: 1560, y: 180 });
      drawSprite(batch, sprList[2], { x: 1560, y: 280 });
      drawSprite(batch, sprList[3], { x: 1460, y: 920 });

      const sprScene = create2DScene('spr-camp');
      sprScene.add(batch.buildMeshes((url) => texMap.get(url) ?? null));

      // 4. Camp text runs rendered via FOT-SkipPro-E & Amrys-Medium
      const textScene = create2DScene('text-camp');
      const run1 = layoutText('Font_FOT-SkipPro-E', 'DT_UIUseTextName.100', {
        stylePreset: 'MediumStyle',
      });
      const tex1 = renderGlyphRunToTexture(run1);
      const quad1 = createFullscreenQuadGeometry(run1.width, run1.height);
      const uv1 = quad1.getAttribute('uv');
      uv1.setXY(0, 0, 0);
      uv1.setXY(1, 1, 0);
      uv1.setXY(2, 0, 1);
      uv1.setXY(3, 1, 1);
      uv1.needsUpdate = true;
      textScene.add(
        createMesh2D(quad1, createBasicMaterial2D({ map: tex1 }), 1420, 820, 0),
      );

      const run2 = layoutText('Font_Amrys-Medium', 'BMD_CampSystem.SYS_PERSONA_SET', {
        stylePreset: 'SmallStyle',
        italic: true,
      });
      const tex2 = renderGlyphRunToTexture(run2);
      const quad2 = createFullscreenQuadGeometry(run2.width, run2.height);
      const uv2 = quad2.getAttribute('uv');
      uv2.setXY(0, 0, 0);
      uv2.setXY(1, 1, 0);
      uv2.setXY(2, 0, 1);
      uv2.setXY(3, 1, 1);
      uv2.needsUpdate = true;
      textScene.add(
        createMesh2D(quad2, createBasicMaterial2D({ map: tex2 }), 1420, 870, 0),
      );

      // 5. Composite through compositor with offscreen RT + AddBlend + screen passes
      const compositeScene = create2DScene('composite');
      const compositeMat = createBasicMaterial2D({});
      compositeScene.add(
        createMesh2D(createFullscreenQuadGeometry(), compositeMat, 0, 0, 0),
      );

      const compositor = createCompositor(renderer, [
        {
          id: 'uim-offscreen',
          target: 'RT_UI_Camp_Temp0',
          clear: true,
          blendMode: 'normal',
          scene: uimScene,
          camera: cam,
        },
        {
          id: 'screen-base',
          target: null,
          clear: true,
          blendMode: common.NamiTopAAddBlend ? 'AddBlend' : 'normal',
          render: (ctx) => {
            compositeMat.map = ctx.getTargetTexture('RT_UI_Camp_Temp0');
            compositeMat.needsUpdate = true;
          },
          scene: compositeScene,
          camera: cam,
        },
        {
          id: 'plg-layer',
          target: null,
          blendMode: 'normal',
          scene: plgScene,
          camera: cam,
        },
        {
          id: 'spr-layer',
          target: null,
          blendMode: 'normal',
          scene: sprScene,
          camera: cam,
        },
        {
          id: 'text-layer',
          target: null,
          blendMode: 'normal',
          scene: textScene,
          camera: cam,
        },
      ]);

      compositor.render(37);

      return {
        layerOrder: compositor.getLayerOrder(),
        renderedPlgCount,
        sprDraws: batch.draws.length,
        uimFrameCount: uimPlayer.frameCount,
        text1: run1.text,
        text2: run2.text.trim(),
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
      };
    });

    expect(summary.canvasWidth).toBe(1920);
    expect(summary.canvasHeight).toBe(1080);
    expect(summary.renderedPlgCount).toBe(6);
    expect(summary.sprDraws).toBe(4);
    expect(summary.uimFrameCount).toBe(75);
    expect(summary.layerOrder).toEqual([
      'uim-offscreen',
      'screen-base',
      'plg-layer',
      'spr-layer',
      'text-layer',
    ]);

    await page.locator('#p3r-canvas').screenshot({ path: ARTIFACT_SCREENSHOT });
  });
});
