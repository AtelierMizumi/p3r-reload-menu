import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  HOLOGRAM_CURVE_WRAP,
  HOLOGRAM_MASK_WRAP,
  hardLightTerms,
  hologramLayerUv,
  hologramRate,
} from '../../../src/screens/shared/hologram';
import { meta, params } from '../../../src/generated';
import { evaluateEasing } from '../../../src/screens/shared/easing';
import { create2DCamera } from '../../../src/render/compositor';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';

const FRAG = readFileSync('src/render/shaders/camp_hologram.frag.glsl', 'utf8');

// MB_UI_P_Hologram Pixel_3784b7e0ddd9 with the preshader slots decoded by pipeline/p3r/preshader.py:
// pos = centered + Start + (End - Start) * rate, angle = mix(StartRot, EndRot, rate) * 2pi,
// uv = (rot(pos) + 0.5) / Scale + 0.5 - 0.5 / Scale (slot 12.w = 0.5 / TexA_Scale).
describe('Camp hologram layer transform (MB_UI_P_Hologram)', () => {
  const layer = { startU: 0, startV: 0, endU: 0.25, endV: -0.1, startRot: 0, endRot: 0, scale: 0.5 };

  it('maps the screen centre to the mask centre at rate 0', () => {
    const [u, v] = hologramLayerUv([0, 0], layer, 0);
    expect(u).toBeCloseTo(0.5, 6);
    expect(v).toBeCloseTo(0.5, 6);
  });

  it('moves from Start to End as rate goes 0 to 1', () => {
    const [u, v] = hologramLayerUv([0, 0], layer, 1);
    expect(u).toBeCloseTo(0.5 + 0.25 / 0.5, 6);
    expect(v).toBeCloseTo(0.5 - 0.1 / 0.5, 6);
  });

  it('rotates by mix(StartRot, EndRot, rate) turns', () => {
    const quarter = { ...layer, endU: 0, endV: 0, endRot: 0.25 };
    const [u, v] = hologramLayerUv([0.1, 0], quarter, 1);
    // dot((0.1,0),(cos,-sin)) = 0, dot((0.1,0),(sin,cos)) = 0.1
    expect(u).toBeCloseTo(0.5, 6);
    expect(v).toBeCloseTo(0.5 + 0.1 / 0.5, 6);
  });

  it('the GLSL port uses the same transform', () => {
    expect(FRAG).toMatch(/mix\(startU, endU, rate\)/);
    expect(FRAG).toMatch(/mix\(startRot, endRot, rate\)/);
    expect(FRAG).toMatch(/- \(0\.5 \/ safeScale\)/);
    expect(FRAG).toMatch(/u_ColorOffset_Holo \* 2\.0/);
  });

  it('measures the mask transform in Slate UV (v = 0 at the top), not the fullscreen quad UV', () => {
    // createFullscreenQuadGeometry puts v = 1 at the top edge; Slate TEXCOORD has v = 0 there.
    expect(FRAG).toMatch(/vec2 slateUv = vec2\(v_Uv\.x, 1\.0 - v_Uv\.y\);/);
    expect(FRAG).toMatch(/slateUv\.y - 0\.5/);
  });
});

describe('Camp hologram rate (DT_CampParamHolog.NewRow)', () => {
  const holog = { HologAnimType: 'EOneAnimType::CurveUp2', HologTransWait: 3, HologTransFrame: 16 };

  it('waits HologTransWait frames, eases with HologAnimType over HologTransFrame, then holds at End', () => {
    expect(hologramRate(0, holog)).toBe(0);
    expect(hologramRate(3, holog)).toBe(0);
    expect(hologramRate(11, holog)).toBeCloseTo(evaluateEasing('EOneAnimType::CurveUp2', 8 / 16), 6);
    expect(hologramRate(19, holog)).toBe(1);
    expect(hologramRate(400, holog)).toBe(1);
  });

  it('reads the row the game ships', () => {
    const row = params.DT_CampParamHolog.NewRow as Record<string, unknown>;
    expect(row.HologAnimType).toBe('EOneAnimType::CurveUp2');
    expect(row.HologTransWait).toBe(3);
    expect(row.HologTransFrame).toBe(16);
  });
});

describe('Camp hologram samplers (UniformTextureParameters of MB_UI_P_Hologram)', () => {
  it('clamps the masks (SSM_Clamp) and wraps the colour atlas (SSM_Wrap)', () => {
    expect(HOLOGRAM_MASK_WRAP).toBe(THREE.ClampToEdgeWrapping);
    expect(HOLOGRAM_CURVE_WRAP).toBe(THREE.RepeatWrapping);
  });
});

// Footage 4d6x1CIgLSc f200/f250: shards glow on the black type, vanish on the white plane and turn
// purple on blue hair. Hard light against the composited frame below fits the shard pixels on black
// with MAE 0.012 (display space). Hard light is affine in the base, out = base * k + c, so it is drawn
// as a multiply pass (k) then an additive pass (c) over the finished frame.
describe('Camp hologram hard light over the composited frame', () => {
  const hardLight = (base: number, blend: number) =>
    blend >= 0.5 ? 1 - (1 - base) * (1 - (blend - 0.5) * 2) : blend * 2 * base;

  it('splits hard light into a multiplier and an offset that reproduce it for any base', () => {
    for (const blend of [0, 0.2, 0.5, 0.7, 1]) {
      const { k, c } = hardLightTerms(blend);
      for (const base of [0, 0.3, 1]) {
        expect(base * k + c).toBeCloseTo(hardLight(base, blend), 6);
      }
    }
  });

  it('leaves the frame unchanged where there is no shard (blend 0.5)', () => {
    expect(hardLightTerms(0.5)).toEqual({ k: 1, c: 0 });
  });

  it('the GLSL outputs the multiplier or the offset instead of sampling a base texture', () => {
    expect(FRAG).toMatch(/uniform float u_HardLightTerm;/);
    expect(FRAG).not.toMatch(/u_BlendFunc_DefBase/);
  });

  it('the backdrop no longer bakes the hologram into its own target and exposes two final passes', () => {
    const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });
    expect(backdrop.buildLayers(cam).map((l) => l.id)).not.toContain('backdrop-hologram-blit');
    const holo = backdrop.buildHologramLayers(cam);
    expect(holo.map((l) => [l.id, l.blendMode, l.target])).toEqual([
      ['camp-hologram-multiply', 'multiply', null],
      ['camp-hologram-add', 'additive', null],
    ]);
  });
});
