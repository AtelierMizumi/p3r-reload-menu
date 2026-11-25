import * as THREE from 'three';
import {
  curves as generatedCurves,
  lookAdjust,
  materials as generatedMaterials,
} from '../generated';

import campAllMaskFrag from './shaders/camp_all_mask.frag.glsl?raw';
import campBgStylizedFrag from './shaders/camp_bg_stylized.frag.glsl?raw';
import campCalendarBgFrag from './shaders/camp_calendar_bg.frag.glsl?raw';
import campCausticsFrag from './shaders/camp_caustics.frag.glsl?raw';
import campCommunityTextFrag from './shaders/camp_community_text.frag.glsl?raw';
import campConfigBgFrag from './shaders/camp_config_bg.frag.glsl?raw';
import campCustomStencilFrag from './shaders/camp_custom_stencil.frag.glsl?raw';
import campEqualizerFrag from './shaders/camp_equalizer.frag.glsl?raw';
import campHologramFrag from './shaders/camp_hologram.frag.glsl?raw';
import campHologramVert from './shaders/camp_hologram.vert.glsl?raw';
import campMonochromeFrag from './shaders/camp_monochrome.frag.glsl?raw';
import campMonochromeVert from './shaders/camp_monochrome.vert.glsl?raw';
import campOneMaskFrag from './shaders/camp_one_mask.frag.glsl?raw';
import campPersonaStatusBgFrag from './shaders/camp_persona_status_bg.frag.glsl?raw';
import campQuestBgFrag from './shaders/camp_quest_bg.frag.glsl?raw';
import campRipplesFrag from './shaders/camp_ripples.frag.glsl?raw';
import campSaveloadSlotFrag from './shaders/camp_saveload_slot.frag.glsl?raw';
import campSimpleCopyFrag from './shaders/camp_simple_copy.frag.glsl?raw';
import campTutorialGradationFrag from './shaders/camp_tutorial_gradation.frag.glsl?raw';
import campWaveFrag from './shaders/camp_wave.frag.glsl?raw';
import charaOutlineFrag from './shaders/chara_outline.frag.glsl?raw';
import charaOutlineVert from './shaders/chara_outline.vert.glsl?raw';
import charaTifiFrag from './shaders/chara_tifi.frag.glsl?raw';
import charaToonFrag from './shaders/chara_toon.frag.glsl?raw';
import charaToonVert from './shaders/chara_toon.vert.glsl?raw';
import uiSlateVert from './shaders/ui_slate.vert.glsl?raw';

type GeneratedColor = { R: number; G: number; B: number; A: number; Hex?: string };
type GeneratedMaterialEntry = {
  name: string;
  exportType: string;
  parentMaterialPath: string | null;
  parameters: {
    scalars: Record<string, number>;
    colors: Record<string, GeneratedColor>;
    switches: Record<string, boolean>;
    textures: Record<string, string>;
  };
};

type GeneratedCurveEntry = {
  url?: string;
};

interface ShaderProgramSpec {
  vertexShader: string;
  fragmentShader: string;
  isCharacter?: boolean;
  isOutline?: boolean;
}

export const CAMP_MATERIAL_IDS = [
  'MM_UI_Camp_Wave',
  'MM_UI_Ripples',
  'MI_UI_Ripples',
  'MB_UI_P_Hologram',
  'MI_UI_P_CampHologram',
  'MB_UI_2D_Caustics_00',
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
  'MM_UI_Community_Text',
  'MI_UI_Community_Text',
  'MM_UI_SaveLoad_BG',
  'MM_UI_SaveLoad_GoodEnd_SlotBG',
  'MI_UI_SaveLoad_GoodEnd_SlotBG',
  'MM_UI_Configuration_Equalizer',
  'MI_UI_Configuration_Equalizer01',
  'MI_UI_Configuration_Equalizer02',
  'MI_UI_Configuration_Equalizer03',
  'MM_UI_AllMask',
  'MM_UI_OneMask',
  'MM_UI_CampCustomStencil',
  'MM_UI_P_Monochrome',
  'MI_UI_P_Monochrome',
  'MM_UI_P_Simple_Copy',
  'MM_TutorialGradation',
  'MI_TutorialGradation',
  'MM_CH_Camp_OpMk',
  'MB_CH_CaBaOp',
  'MB_CH_OlOpCamp',
  'MB_CH_TiFiOpSp',
  'MI_PC0051_C002_00_CaBaOp',
  'MI_PC0007_H000_00_TiFiOpSp',
] as const;

export type MaterialId = (typeof CAMP_MATERIAL_IDS)[number];

export type PostPassId =
  | 'heroGaussMask'
  | 'heroBlur'
  | 'stencilMask'
  | 'monochrome'
  | 'simpleCopy';

export interface MaterialOptions {
  scalars?: Record<string, number>;
  colors?: Record<string, THREE.Vector4 | { R: number; G: number; B: number; A: number }>;
  textures?: Record<string, THREE.Texture | null>;
  transparent?: boolean;
  depthTest?: boolean;
  depthWrite?: boolean;
  side?: THREE.Side;
  blending?: THREE.Blending;
}

export interface TextureBinding {
  uniformKey: string;
  paramName: string;
  uePath: string;
  url: string | null;
  isRenderTarget: boolean;
}

const SHADER_SPECS: Record<string, ShaderProgramSpec> = {
  MM_UI_Camp_Wave: { vertexShader: uiSlateVert, fragmentShader: campWaveFrag },
  MM_UI_Ripples: { vertexShader: uiSlateVert, fragmentShader: campRipplesFrag },
  MI_UI_Ripples: { vertexShader: uiSlateVert, fragmentShader: campRipplesFrag },
  MB_UI_P_Hologram: { vertexShader: campHologramVert, fragmentShader: campHologramFrag },
  MI_UI_P_CampHologram: { vertexShader: campHologramVert, fragmentShader: campHologramFrag },
  MB_UI_2D_Caustics_00: { vertexShader: uiSlateVert, fragmentShader: campCausticsFrag },
  MM_UI_Camp_Calendar_BG: { vertexShader: uiSlateVert, fragmentShader: campCalendarBgFrag },
  MI_UI_Camp_Calendar_BG: { vertexShader: uiSlateVert, fragmentShader: campCalendarBgFrag },
  MM_UI_Camp_Commu_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MI_UI_Camp_Commu_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MM_UI_Camp_Config_BG: { vertexShader: uiSlateVert, fragmentShader: campConfigBgFrag },
  MI_UI_Camp_Config_BG: { vertexShader: uiSlateVert, fragmentShader: campConfigBgFrag },
  MM_UI_Camp_Missing_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MI_UI_Camp_Missing_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MM_UI_Camp_PersonaStatus_BG: { vertexShader: uiSlateVert, fragmentShader: campPersonaStatusBgFrag },
  MI_UI_Camp_PersonaStatus_BG: { vertexShader: uiSlateVert, fragmentShader: campPersonaStatusBgFrag },
  MM_UI_Camp_Quest_BG: { vertexShader: uiSlateVert, fragmentShader: campQuestBgFrag },
  MI_UI_Camp_Quest_BG: { vertexShader: uiSlateVert, fragmentShader: campQuestBgFrag },
  MM_UI_Camp_Theurgia_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MI_UI_Camp_Theurgia_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MM_UI_Community_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MI_UI_Community_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MM_UI_Community_Text: { vertexShader: uiSlateVert, fragmentShader: campCommunityTextFrag },
  MI_UI_Community_Text: { vertexShader: uiSlateVert, fragmentShader: campCommunityTextFrag },
  MM_UI_SaveLoad_BG: { vertexShader: uiSlateVert, fragmentShader: campBgStylizedFrag },
  MM_UI_SaveLoad_GoodEnd_SlotBG: { vertexShader: uiSlateVert, fragmentShader: campSaveloadSlotFrag },
  MI_UI_SaveLoad_GoodEnd_SlotBG: { vertexShader: uiSlateVert, fragmentShader: campSaveloadSlotFrag },
  MM_UI_Configuration_Equalizer: { vertexShader: uiSlateVert, fragmentShader: campEqualizerFrag },
  MI_UI_Configuration_Equalizer01: { vertexShader: uiSlateVert, fragmentShader: campEqualizerFrag },
  MI_UI_Configuration_Equalizer02: { vertexShader: uiSlateVert, fragmentShader: campEqualizerFrag },
  MI_UI_Configuration_Equalizer03: { vertexShader: uiSlateVert, fragmentShader: campEqualizerFrag },
  MM_UI_AllMask: { vertexShader: uiSlateVert, fragmentShader: campAllMaskFrag },
  MM_UI_OneMask: { vertexShader: uiSlateVert, fragmentShader: campOneMaskFrag },
  MM_UI_CampCustomStencil: { vertexShader: uiSlateVert, fragmentShader: campCustomStencilFrag },
  MM_UI_P_Monochrome: { vertexShader: campMonochromeVert, fragmentShader: campMonochromeFrag },
  MI_UI_P_Monochrome: { vertexShader: campMonochromeVert, fragmentShader: campMonochromeFrag },
  MM_UI_P_Simple_Copy: { vertexShader: uiSlateVert, fragmentShader: campSimpleCopyFrag },
  MM_TutorialGradation: { vertexShader: uiSlateVert, fragmentShader: campTutorialGradationFrag },
  MI_TutorialGradation: { vertexShader: uiSlateVert, fragmentShader: campTutorialGradationFrag },
  MM_CH_Camp_OpMk: { vertexShader: charaToonVert, fragmentShader: charaToonFrag, isCharacter: true },
  MB_CH_CaBaOp: { vertexShader: charaToonVert, fragmentShader: charaToonFrag, isCharacter: true },
  MB_CH_OlOpCamp: {
    vertexShader: charaOutlineVert,
    fragmentShader: charaOutlineFrag,
    isCharacter: true,
    isOutline: true,
  },
  MB_CH_TiFiOpSp: { vertexShader: charaToonVert, fragmentShader: charaTifiFrag, isCharacter: true },
  MI_PC0051_C002_00_CaBaOp: { vertexShader: charaToonVert, fragmentShader: charaToonFrag, isCharacter: true },
  MI_PC0007_H000_00_TiFiOpSp: { vertexShader: charaToonVert, fragmentShader: charaTifiFrag, isCharacter: true },
};

const POST_PASS_MATERIAL_MAP: Record<PostPassId, MaterialId> = {
  heroGaussMask: 'MM_UI_CampCustomStencil',
  heroBlur: 'MM_UI_P_Simple_Copy',
  stencilMask: 'MM_UI_AllMask',
  monochrome: 'MM_UI_P_Monochrome',
  simpleCopy: 'MM_UI_P_Simple_Copy',
};

function sanitizeUniformKey(raw: string): string {
  return raw.startsWith('u_') ? raw : `u_${raw.replace(/[^A-Za-z0-9_]/g, '_')}`;
}

function stripUniformPrefix(raw: string): string {
  return raw.startsWith('u_') ? raw.slice(2) : raw;
}

function assetNameFromUePath(uePath: string): string {
  const slashIdx = uePath.lastIndexOf('/');
  const tail = slashIdx >= 0 ? uePath.slice(slashIdx + 1) : uePath;
  const dotIdx = tail.indexOf('.');
  return dotIdx >= 0 ? tail.slice(0, dotIdx) : tail;
}

function resolveUeTextureUrl(paramName: string, uePath: string): { url: string | null; isRenderTarget: boolean } {
  const assetName = assetNameFromUePath(uePath);
  if (assetName.startsWith('RT_') || uePath.includes('/RT_')) {
    return { url: null, isRenderTarget: true };
  }

  const curveMap = generatedCurves as Record<string, GeneratedCurveEntry>;
  const curveHit = curveMap[paramName] ?? curveMap[assetName];
  if (curveHit?.url) {
    return { url: curveHit.url, isRenderTarget: false };
  }

  if (uePath.startsWith('/Game/')) {
    const noGame = uePath.slice('/Game/'.length);
    const lastSlash = noGame.lastIndexOf('/');
    const dir = lastSlash >= 0 ? noGame.slice(0, lastSlash) : '';
    const rel = dir.length > 0 ? `${dir}/${assetName}.png` : `${assetName}.png`;
    return { url: `/@p3r/raw/textures/${rel}`, isRenderTarget: false };
  }

  return { url: null, isRenderTarget: false };
}

function resolveShaderSpec(id: string, entry?: GeneratedMaterialEntry): ShaderProgramSpec {
  const direct = SHADER_SPECS[id];
  if (direct) return direct;

  const parentName = entry?.parentMaterialPath ? assetNameFromUePath(entry.parentMaterialPath) : '';
  if (parentName && SHADER_SPECS[parentName]) {
    return SHADER_SPECS[parentName]!;
  }

  if (id.includes('OlOp')) {
    return SHADER_SPECS['MB_CH_OlOpCamp']!;
  }
  if (id.includes('TiFiOp')) {
    return SHADER_SPECS['MB_CH_TiFiOpSp']!;
  }
  if (id.includes('CaBaOp') || id.startsWith('MM_CH_') || id.startsWith('MI_PC')) {
    return SHADER_SPECS['MM_CH_Camp_OpMk']!;
  }
  return { vertexShader: uiSlateVert, fragmentShader: campSimpleCopyFrag };
}

function buildUniformDefaultsForShaders(
  spec: ShaderProgramSpec,
  uniforms: Record<string, THREE.IUniform>,
): void {
  const hero = lookAdjust.heroCapture;
  const bg = hero.HeroCaptureBgColor;
  const bgScale = bg.A > 0 ? 1 / bg.A : 1;
  const heroColor = new THREE.Vector4(
    bg.R * bgScale,
    bg.G * bgScale,
    bg.B * bgScale,
    bg.A * bgScale,
  );

  const builtInDefaults: Record<string, () => unknown> = {
    u_Resolution: () => new THREE.Vector2(1, 1),
    u_Time: () => 0,
    u_Alpha: () => 1,
    u_TintColor: () => new THREE.Vector4(1, 1, 1, 1),
    u_Color: () => new THREE.Vector4(1, 1, 1, 1),
    u_LightDir: () => new THREE.Vector3(0, 0, 1),
    u_PlusBlue: () => 0,
    u_Reverse: () => 0,
    u_ReverseCurve: () => 0,
    u_HeroGaussScale: () => hero.HeroGaussScale,
    u_HeroGaussHorizontal: () => hero.HeroGaussHorizontal,
    u_HeroGaussVertical: () => hero.HeroGaussVertical,
    u_HeroBlurPrev1Alpha: () => hero.HeroBlurPrev1Alpha,
    u_HeroBlurPrev1Offset: () => hero.HeroBlurPrev1Offset,
    u_HeroBlurPrev2Alpha: () => hero.HeroBlurPrev2Alpha,
    u_HeroBlurPrev2Offset: () => hero.HeroBlurPrev2Offset,
    u_HeroCaptureBgColor: () => heroColor.clone(),
  };

  const declRe = /^\s*uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(sampler2D|float|vec2|vec3|vec4)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;/gm;
  for (const src of [spec.vertexShader, spec.fragmentShader]) {
    let m: RegExpExecArray | null;
    while ((m = declRe.exec(src)) !== null) {
      const ty = m[1]!;
      const name = m[2]!;
      if (name in uniforms) continue;
      const custom = builtInDefaults[name];
      if (custom) {
        uniforms[name] = { value: custom() };
        continue;
      }
      if (ty === 'sampler2D') {
        uniforms[name] = { value: null };
      } else if (ty === 'float') {
        uniforms[name] = { value: 0 };
      } else if (ty === 'vec2') {
        uniforms[name] = { value: new THREE.Vector2(0, 0) };
      } else if (ty === 'vec3') {
        uniforms[name] = { value: new THREE.Vector3(0, 0, 0) };
      } else {
        uniforms[name] = { value: new THREE.Vector4(0, 0, 0, 1) };
      }
    }
  }
}

function toVector4(val: THREE.Vector4 | GeneratedColor): THREE.Vector4 {
  if (val instanceof THREE.Vector4) {
    return val.clone();
  }
  return new THREE.Vector4(val.R, val.G, val.B, val.A);
}

/**
 * Resolves all declared non-empty texture parameters on a generated material into
 * Three.js uniform keys and asset/render-target URLs.
 */
export function getMaterialTextureBindings(id: string): Record<string, TextureBinding> {
  const genMap = generatedMaterials as Record<string, GeneratedMaterialEntry>;
  const entry = genMap[id];
  if (!entry) {
    throw new Error(`Unknown material ID: ${id}`);
  }

  const out: Record<string, TextureBinding> = {};
  for (const [paramName, uePath] of Object.entries(entry.parameters.textures)) {
    if (!uePath || uePath === '0' || paramName === 'None') continue;
    const uniformKey = sanitizeUniformKey(paramName);
    const { url, isRenderTarget } = resolveUeTextureUrl(paramName, uePath);
    out[uniformKey] = {
      uniformKey,
      paramName,
      uePath,
      url,
      isRenderTarget,
    };
  }
  return out;
}

/**
 * Builds a WebGL2 (GLSL ES 3.00) Three.js ShaderMaterial backed by decompiled
 * P3R shader bytecode and exact parameter defaults from `generated.materials`.
 */
export function createMaterial(
  id: MaterialId | (string & {}),
  opts: MaterialOptions = {},
): THREE.ShaderMaterial {
  const genMap = generatedMaterials as Record<string, GeneratedMaterialEntry>;
  const entry = genMap[id];
  if (!entry) {
    throw new Error(`Unknown material ID: ${id}`);
  }

  const spec = resolveShaderSpec(id, entry);
  const uniforms: Record<string, THREE.IUniform> = {};

  for (const [k, v] of Object.entries(entry.parameters.scalars)) {
    uniforms[sanitizeUniformKey(k)] = { value: v };
  }

  for (const [k, c] of Object.entries(entry.parameters.colors)) {
    uniforms[sanitizeUniformKey(k)] = { value: toVector4(c) };
  }

  let curveAtlasKey: string | null = null;
  for (const [k, uePath] of Object.entries(entry.parameters.textures)) {
    if (!uePath || uePath === '0' || k === 'None') continue;
    const uKey = sanitizeUniformKey(k);
    uniforms[uKey] = { value: null };
    if (!curveAtlasKey && k.startsWith('CA_')) {
      curveAtlasKey = uKey;
    }
  }

  // Stylized Camp background shaders sample u_CurveAtlas regardless of per-screen CA_* name.
  if (curveAtlasKey && !('u_CurveAtlas' in uniforms)) {
    uniforms['u_CurveAtlas'] = uniforms[curveAtlasKey]!;
  }

  buildUniformDefaultsForShaders(spec, uniforms);

  if (opts.scalars) {
    for (const [rawKey, val] of Object.entries(opts.scalars)) {
      const uKey = sanitizeUniformKey(rawKey);
      uniforms[uKey] = { value: val };
    }
  }

  if (opts.colors) {
    for (const [rawKey, val] of Object.entries(opts.colors)) {
      const uKey = sanitizeUniformKey(rawKey);
      uniforms[uKey] = { value: toVector4(val) };
    }
  }

  if (opts.textures) {
    for (const [rawKey, tex] of Object.entries(opts.textures)) {
      const uKey = sanitizeUniformKey(rawKey);
      if (uKey in uniforms) {
        uniforms[uKey]!.value = tex;
      } else {
        uniforms[uKey] = { value: tex };
      }
      const bare = stripUniformPrefix(uKey);
      if (bare.startsWith('CA_') && 'u_CurveAtlas' in uniforms) {
        uniforms['u_CurveAtlas']!.value = tex;
      }
    }
  }

  const defaultSide = spec.isOutline
    ? THREE.BackSide
    : spec.isCharacter
      ? THREE.FrontSide
      : THREE.DoubleSide;
  const defaultTransparent = !spec.isCharacter;

  return new THREE.ShaderMaterial({
    name: id,
    glslVersion: THREE.GLSL3,
    vertexShader: spec.vertexShader,
    fragmentShader: spec.fragmentShader,
    uniforms,
    transparent: opts.transparent ?? defaultTransparent,
    depthTest: opts.depthTest ?? Boolean(spec.isCharacter),
    depthWrite: opts.depthWrite ?? Boolean(spec.isCharacter),
    side: opts.side ?? defaultSide,
    blending: opts.blending ?? THREE.NormalBlending,
  });
}

/**
 * Creates a Camp render-target post-processing material (`heroGaussMask`, `heroBlur`,
 * `stencilMask`, `monochrome`, `simpleCopy`) pre-populated with `lookAdjust.heroCapture`.
 */
export function createPostPassMaterial(
  passId: PostPassId,
  opts: MaterialOptions = {},
): THREE.ShaderMaterial {
  const matId = POST_PASS_MATERIAL_MAP[passId];
  return createMaterial(matId, opts);
}
