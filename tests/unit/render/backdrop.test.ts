import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { measurements, meta, params } from '../../../src/generated';
import { applyBlendState, create2DCamera, resolveBlendState } from '../../../src/render/compositor';
import { enablePlayground, resetPlayground } from '../../../src/playground/state';
import { getPlaygroundTheme } from '../../../src/playground/theme';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';

describe('CampBackdrop WaterLight blur and Wave attenuation (BUG-SHADE-01)', () => {
  it('routes WaterLight_b and WaterLight_a through VeryWeak1 separable blur passes into RT_UI_Camp_Temp1', () => {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });

    const layers = backdrop.buildLayers(cam);
    const ids = layers.map((l) => l.id);

    expect(ids).toContain('backdrop-water-b');
    expect(ids).toContain('backdrop-water-a');
    expect(ids).toContain('backdrop-water-blur-h');
    expect(ids).toContain('backdrop-water-blur-v');

    const waterB = layers.find((l) => l.id === 'backdrop-water-b')!;
    const waterA = layers.find((l) => l.id === 'backdrop-water-a')!;
    const blurH = layers.find((l) => l.id === 'backdrop-water-blur-h')!;
    const blurV = layers.find((l) => l.id === 'backdrop-water-blur-v')!;

    expect(waterB.target).toBe('RT_UI_Camp_WaterTemp');
    expect(waterB.clear).toBe(true);
    expect(waterA.target).toBe('RT_UI_Camp_WaterTemp');
    expect(blurH.target).toBe('RT_UI_Camp_WaterBlurH');
    expect(blurH.clear).toBe(true);
    expect(blurV.target).toBe('RT_UI_Camp_Temp1');
    expect(blurV.blendMode).toBe('AddBlend');

    const waveIdx = ids.indexOf('backdrop-wave');
    const blurVIdx = ids.indexOf('backdrop-water-blur-v');
    expect(blurVIdx).toBeLessThan(waveIdx);

    backdrop.dispose();
  });

  it('attenuates waveMesh vertex color and alpha in update() from root-layout measurements', () => {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });

    const layers = backdrop.buildLayers(cam);
    const waveLayer = layers.find((l) => l.id === 'backdrop-wave')!;
    const waveMesh = waveLayer.scene!.children[0] as THREE.Mesh;

    const rootMeas = measurements['root-layout'] as {
      backdrop: {
        campInStartFrame: number;
        waveColorScale: number;
        waveOpacity: number;
        waterBlurRadiusPx: number;
        waterCompositeAlpha: number;
      };
    };

    expect(rootMeas.backdrop.waterBlurRadiusPx).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waterCompositeAlpha).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveColorScale).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveColorScale).toBeLessThan(1);
    expect(rootMeas.backdrop.waveOpacity).toBeGreaterThan(0);
    expect(rootMeas.backdrop.waveOpacity).toBeLessThan(1);

    backdrop.update(rootMeas.backdrop.campInStartFrame + 10, rootMeas.backdrop.campInStartFrame);

    const colorAttr = waveMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    expect(colorAttr).toBeDefined();
    expect(colorAttr.getX(0)).toBeCloseTo(rootMeas.backdrop.waveColorScale, 4);
    expect(colorAttr.getW(0)).toBeCloseTo(rootMeas.backdrop.waveOpacity, 4);

    const waveMat = waveMesh.material as THREE.ShaderMaterial;
    const tint = waveMat.uniforms.u_TintColor.value as THREE.Vector4;
    expect(tint.x).toBeCloseTo(rootMeas.backdrop.waveColorScale, 4);
    expect(tint.w).toBeCloseTo(rootMeas.backdrop.waveOpacity, 4);

    backdrop.dispose();
  });
});

describe('CampBackdrop gradient colour space', () => {
  function gradColours() {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });
    const layers = backdrop.buildLayers(cam);
    const colourOf = (id: string, vertex: number) => {
      const mesh = layers.find((l) => l.id === id)!.scene!.children[0] as THREE.Mesh;
      const c = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      return [c.getX(vertex), c.getY(vertex), c.getZ(vertex), c.getW(vertex)];
    };
    const result = { gradATop: colourOf('backdrop-grad-a', 0), gradADown: colourOf('backdrop-grad-a', 2), gradBUp: colourOf('backdrop-grad-b', 0) };
    backdrop.dispose();
    return result;
  }
  const byteMax = 255;
  const common = params.DT_CampParamCommon.NewRow as Record<string, { R: number; G: number; B: number; A: number }>;
  const scales = (measurements['root-layout'] as { backdrop: { gradAOpacityScale: number; gradBOpacityScale: number } }).backdrop;

  it('writes the GradA colour linearised: the footage bottom band is (2,25,173), not the raw 0067F0 bytes', () => {
    const a = common.GradADownColorHigh;
    const want = new THREE.Color().setRGB(a.R / byteMax, a.G / byteMax, a.B / byteMax, THREE.SRGBColorSpace);
    const { gradATop, gradADown } = gradColours();
    [want.r, want.g, want.b].forEach((v, ch) => {
      expect(gradADown[ch]).toBeCloseTo(v, 4);
      expect(gradATop[ch]).toBeCloseTo(v, 4);
    });
    expect(gradADown[3]).toBeCloseTo((a.A / byteMax) * scales.gradAOpacityScale, 4);
    expect(gradATop[3]).toBe(0);
  });

  it('writes the GradB colour as raw bytes / 255 at the footage-fitted strength', () => {
    const b = common.GradBUpColorHigh;
    const { gradBUp } = gradColours();
    expect(gradBUp[0]).toBeCloseTo(b.R / byteMax, 4);
    expect(gradBUp[1]).toBeCloseTo(b.G / byteMax, 4);
    expect(gradBUp[2]).toBeCloseTo(b.B / byteMax, 4);
    expect(gradBUp[3]).toBeCloseTo((b.A / byteMax) * scales.gradBOpacityScale, 4);
  });
});

describe('CampBackdrop WaterLight intensity (Nami<Screen>A/B colour alpha applied once)', () => {
  const byteMax = 255;
  const common = params.DT_CampParamCommon.NewRow as Record<string, { R: number; G: number; B: number; A: number }>;

  function buildTop() {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });
    const layers = backdrop.buildLayers(cam);
    const materialOf = (id: string) =>
      (layers.find((l) => l.id === id)!.scene!.children[0] as THREE.Mesh).material as THREE.Material;
    return { backdrop, layers, materialOf };
  }

  it('draws WaterLight_a/b at the DataTable alpha (A / 255) with no fitted opacity scale', () => {
    const { backdrop, materialOf } = buildTop();
    expect(materialOf('backdrop-water-a').opacity).toBeCloseTo(common.NamiTopAColor.A / byteMax, 6);
    expect(materialOf('backdrop-water-b').opacity).toBeCloseTo(common.NamiTopBColor.A / byteMax, 6);
    backdrop.dispose();
  });

  it('adds the blurred water target as premultiplied RGB (ONE, ONE), not re-weighted by its alpha', () => {
    // RT_UI_Camp_WaterTemp already holds colour * alpha from the SRC_ALPHA/ONE mesh draws. Compositing it with
    // SRC_ALPHA/ONE again multiplies by the target alpha (itself alpha * alpha), so the light arrives as colour * alpha^3.
    const { backdrop, layers, materialOf } = buildTop();
    const blurV = layers.find((l) => l.id === 'backdrop-water-blur-v')!;
    const mat = materialOf('backdrop-water-blur-v');
    applyBlendState(mat, resolveBlendState(blurV.blendMode!));
    expect(mat.blending).toBe(THREE.AdditiveBlending);
    expect(mat.premultipliedAlpha).toBe(true);
    backdrop.dispose();
  });
});

describe('CampBackdrop playground theme WaterLight colours (RT_UI_Camp_Temp1 holds sRGB values)', () => {
  it('writes themed waterA/waterB token colours as-is, at the token alpha', () => {
    enablePlayground('kirijoCrimson');
    try {
      const theme = getPlaygroundTheme('kirijoCrimson');
      const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
      const backdrop = createCampBackdrop({
        screenKey: 'Top',
        waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
        hologramRowKey: 'Top',
      });
      const layers = backdrop.buildLayers(cam);
      const mat = (id: string) =>
        (layers.find((l) => l.id === id)!.scene!.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      for (const [id, token] of [
        ['backdrop-water-a', theme.backdrop.waterA],
        ['backdrop-water-b', theme.backdrop.waterB],
      ] as const) {
        const m = mat(id);
        expect([m.color.r, m.color.g, m.color.b]).toEqual([token[0], token[1], token[2]].map((v) => expect.closeTo(v, 6)));
        expect(m.opacity).toBeCloseTo(token[3], 6);
      }
      backdrop.dispose();
    } finally {
      resetPlayground();
    }
  });
});
