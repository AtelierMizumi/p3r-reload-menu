import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lookAdjust, materials as generatedMaterials } from '../../../src/generated';
import {
  CAMP_MATERIAL_IDS,
  createMaterial,
  createPostPassMaterial,
  getMaterialTextureBindings,
  type MaterialId,
} from '../../../src/render/materials';

type GeneratedColor = { R: number; G: number; B: number; A: number; Hex?: string };
type GeneratedMaterialEntry = {
  name: string;
  exportType: string;
  parentMaterialPath: string;
  parameters: {
    scalars: Record<string, number>;
    colors: Record<string, GeneratedColor>;
    switches: Record<string, boolean>;
    textures: Record<string, string>;
  };
};

const KEY_CAMP_MATERIALS: readonly MaterialId[] = [
  'MM_UI_Camp_Wave',
  'MM_UI_Ripples',
  'MI_UI_Ripples',
  'MB_UI_P_Hologram',
  'MI_UI_P_CampHologram',
  'MM_UI_Camp_Calendar_BG',
  'MI_UI_Camp_Calendar_BG',
  'MM_UI_Camp_Commu_BG',
  'MI_UI_Camp_Commu_BG',
  'MM_UI_Camp_Config_BG',
  'MI_UI_Camp_Config_BG',
  'MM_UI_Camp_Missing_BG',
  'MI_UI_Camp_Missing_BG',
  'MM_UI_Camp_PersonaStatus_BG',
  'MI_UI_Camp_PersonaStatus_BG',
  'MM_UI_Camp_Quest_BG',
  'MI_UI_Camp_Quest_BG',
  'MM_UI_Camp_Theurgia_BG',
  'MI_UI_Camp_Theurgia_BG',
  'MM_UI_Community_BG',
  'MI_UI_Community_BG',
  'MM_UI_AllMask',
  'MM_UI_OneMask',
  'MM_UI_CampCustomStencil',
  'MM_UI_P_Monochrome',
  'MI_UI_P_Monochrome',
  'MM_UI_P_Simple_Copy',
  'MM_TutorialGradation',
  'MI_TutorialGradation',
  'MM_CH_Camp_OpMk',
  'MB_CH_OlOpCamp',
  'MI_PC0051_C002_00_CaBaOp',
  'MI_PC0007_H000_00_TiFiOpSp',
];

function sanitizeUniformKey(raw: string): string {
  return `u_${raw.replace(/[^A-Za-z0-9_]/g, '_')}`;
}

describe('render/materials', () => {
  it('creates THREE.ShaderMaterial (GLSL3) for every key Camp menu material with exact generated defaults', () => {
    const genMap = generatedMaterials as Record<string, GeneratedMaterialEntry>;
    expect(CAMP_MATERIAL_IDS.length).toBeGreaterThanOrEqual(KEY_CAMP_MATERIALS.length);

    for (const id of KEY_CAMP_MATERIALS) {
      const gen = genMap[id];
      expect(gen, `Missing ${id} in generated.materials`).toBeDefined();

      const mat = createMaterial(id);
      expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
      expect(mat.glslVersion).toBe(THREE.GLSL3);
      expect(mat.vertexShader.length).toBeGreaterThan(0);
      expect(mat.fragmentShader.length).toBeGreaterThan(0);
      expect(mat.vertexShader).toMatch(/^\/\/ provenance:\s*\S+/);
      expect(mat.fragmentShader).toMatch(/^\/\/ provenance:\s*\S+/);

      for (const [k, v] of Object.entries(gen.parameters.scalars)) {
        const uKey = sanitizeUniformKey(k);
        expect(mat.uniforms[uKey], `${id} missing scalar uniform ${uKey}`).toBeDefined();
        expect(mat.uniforms[uKey]!.value).toBeCloseTo(v, 5);
      }

      for (const [k, c] of Object.entries(gen.parameters.colors)) {
        const uKey = sanitizeUniformKey(k);
        expect(mat.uniforms[uKey], `${id} missing color uniform ${uKey}`).toBeDefined();
        const vec = mat.uniforms[uKey]!.value as THREE.Vector4;
        expect(vec).toBeInstanceOf(THREE.Vector4);
        expect(vec.x).toBeCloseTo(c.R, 5);
        expect(vec.y).toBeCloseTo(c.G, 5);
        expect(vec.z).toBeCloseTo(c.B, 5);
        expect(vec.w).toBeCloseTo(c.A, 5);
      }

      const bindings = getMaterialTextureBindings(id);
      for (const [k, uePath] of Object.entries(gen.parameters.textures)) {
        if (!uePath || uePath === '0' || k === 'None') continue;
        const uKey = sanitizeUniformKey(k);
        expect(mat.uniforms[uKey], `${id} missing texture uniform ${uKey}`).toBeDefined();
        expect(bindings[uKey]).toBeDefined();
      }

      mat.dispose();
    }
  });

  it('supports runtime parameter overrides and exposes hero post-pass materials driven by lookAdjust', () => {
    const wave = createMaterial('MM_UI_Camp_Wave', {
      scalars: { ProgTime: 0.5 },
    });
    expect(wave.uniforms['u_ProgTime']!.value).toBeCloseTo(0.5, 5);
    wave.dispose();

    const gauss = createPostPassMaterial('heroGaussMask');
    expect(gauss).toBeInstanceOf(THREE.ShaderMaterial);
    expect(gauss.glslVersion).toBe(THREE.GLSL3);
    expect(gauss.uniforms['u_HeroGaussScale']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroGaussScale, 5);
    expect(gauss.uniforms['u_HeroGaussHorizontal']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroGaussHorizontal, 5);
    expect(gauss.uniforms['u_HeroGaussVertical']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroGaussVertical, 5);
    gauss.dispose();

    const blur = createPostPassMaterial('heroBlur');
    expect(blur).toBeInstanceOf(THREE.ShaderMaterial);
    expect(blur.glslVersion).toBe(THREE.GLSL3);
    expect(blur.uniforms['u_HeroBlurPrev1Alpha']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroBlurPrev1Alpha, 5);
    expect(blur.uniforms['u_HeroBlurPrev1Offset']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroBlurPrev1Offset, 5);
    expect(blur.uniforms['u_HeroBlurPrev2Alpha']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroBlurPrev2Alpha, 5);
    expect(blur.uniforms['u_HeroBlurPrev2Offset']!.value).toBeCloseTo(lookAdjust.heroCapture.HeroBlurPrev2Offset, 5);
    blur.dispose();
  });
});
