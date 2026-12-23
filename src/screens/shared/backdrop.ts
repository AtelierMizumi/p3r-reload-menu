import { HOLOGRAM_CURVE_WRAP, HOLOGRAM_MASK_WRAP, hologramRate, type HologTiming } from './hologram';
import * as THREE from 'three';
import { uimRipples } from '../../generated/uimRipples';
import { loadTextureImage } from '../../engine/assets';
import {
  assets,
  curves,
  lookAdjust,
  measurements,
  meta,
  params,
  uim,
} from '../../generated';
import {
  create2DScene,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  type LayerDef,
} from '../../render/compositor';
import { createMaterial } from '../../render/materials';
import {
  createPooledUimGeometry,
  type PooledUimGeometry,
  createUimPlayer,
  type UimDef,
} from '../../render/uim';
import { getPlaygroundState, subscribePlaygroundState } from '../../playground/state';
import type { CharacterThemeToken } from '../../playground/theme';

/** Display-encoded colours for the dark, middle and light levels of the classroom on one screen, replacing GradA and GradB. */
interface ScreenTone {
  readonly low: readonly [number, number, number];
  readonly mid: readonly [number, number, number];
  readonly high: readonly [number, number, number];
  /** Stored red values of the field frame at which the level changes. */
  readonly edges: readonly [number, number];
  /** Brightness factor at the top and at the bottom of the screen. */
  readonly fall: readonly [number, number];
}

interface BackdropMeasurements {
  readonly backdrop: {
    readonly campInStartFrame: number;
    readonly waterLightFrameCount: number;
    readonly hologramAlpha: number;
    /** Gradient phase per DT_CampHologramTable row, fitted to footage; rows without an entry sit at 0. */
    readonly hologramColorOffsets: Readonly<Partial<Record<string, number>>>;
    readonly monochromeRampScale: number;
    readonly monochromeInputScale: number;
    readonly monochromeContrast: number;
    /** Clamp of the scaled classroom input: footage shows no band below B_Threshold and no white band above A_Threshold. */
    readonly monochromeInputMin: number;
    readonly monochromeInputMax: number;
    /** Vertical offset of the captured field frame against footage, in UV: centre + perU * (u - 1/2) + perV * (v - 1/2). */
    readonly fieldOffsetV: { readonly centre: number; readonly perU: number; readonly perV: number };
    /** 60 fps frames per NamiOneFrame unit: each ripple mesh holds for 10 footage frames and the DataTable value is 5. */
    readonly waterTickFrames: number;
    /** Footage frames by which the ripple sequence is already running when the menu enters. */
    readonly waterPhaseFrames: number;
    /**
     * Tap spacing (logical px) of the WaterLight blur standing in for NamiGaussType EUIGaussType::VeryWeak1, whose kernel
     * lives in native code (enum: Off, MostWeak0, VeryWeak1, Weak2, Normal3, Strong4, VeryStrong5). Footage-fitted on
     * phase-aligned ripple differences: least residual at a standard deviation of 2.4 px, 2.6 times the tap spacing.
     */
    readonly waterBlurRadiusPx: number;
    readonly waterCompositeAlpha: number;
    readonly waveColorScale: number;
    readonly waveOpacity: number;
    readonly gradABlueScale: number;
    readonly gradBOpacityScale: number;
    readonly screenTones: Readonly<Record<string, ScreenTone | undefined>>;
  };
}

export const BACKDROP_FINAL_TARGET = 'RT_UI_Camp_BackdropFinal';

interface FieldBackdropMeasurement {
  readonly url: string;
}

interface ParamColor {
  readonly R: number;
  readonly G: number;
  readonly B: number;
  readonly A: number;
}

interface ParamVec2 {
  readonly X: number;
  readonly Y: number;
}

export interface CampBackdropConfig {
  readonly screenKey: string;
  readonly waterLightPrefix: string;
  readonly hologramRowKey: string;
}

export interface CampBackdrop {
  preload(): Promise<void>;
  buildLayers(camera: THREE.OrthographicCamera): LayerDef[];
  /** MB_UI_P_Hologram shards: hard light over the finished frame; append after every screen layer. */
  buildHologramLayers(camera: THREE.OrthographicCamera): LayerDef[];
  update(frame: number, campEnterFrame: number, reducedMotion?: boolean): void;
  setThemeOverride(theme: CharacterThemeToken | null): void;
  /** Show the shards of another row of DT_CampHologramTable, or none. */
  setHologramRow(rowKey: string | null): void;
  dispose(): void;
}

const TEX_KEYS = {
  waveWarp0: 'textures/Xrd777/UI/Facility/DAY_WAVE/Texture/Wave/T_UI_Field_Day_Wave_Warp_00.png',
  waveWarp1: 'textures/Xrd777/UI/Facility/DAY_WAVE/Texture/Wave/T_UI_Field_Day_Wave_Warp_01.png',
  caustics: 'textures/Xrd777/UI/Camp/Root/Texture/T_UI_Camp_Caustics_00.png',
  commonAlp: 'textures/Xrd777/UI/Common/Material/T_UI_Common_Dummy_00_Alp.png',
  holoA: 'textures/Xrd777/UI/Camp/Material/Textures/Hologram/T_UI_HologramMask_A_00_Alp.png',
  holoB: 'textures/Xrd777/UI/Camp/Material/Textures/Hologram/T_UI_HologramMask_B_00_Alp.png',
  holoC: 'textures/Xrd777/UI/Camp/Material/Textures/Hologram/T_UI_HologramMask_C_00_Alp.png',
  holoD: 'textures/Xrd777/UI/Camp/Material/Textures/Hologram/T_UI_HologramMask_D_00_Alp.png',
} as const;

/** Classroom, gradients and ripples: changes only when the ripple mesh switches, so it is kept between frames. */
const STILL_TARGET = 'RT_UI_Camp_Temp1';
/** Still backdrop plus wave, only used while a playground theme tints the sum. */
const THEMED_SUM_TARGET = 'RT_UI_Camp_ThemedSum';
const WATER_TEMP_TARGET = 'RT_UI_Camp_WaterTemp';
const WATER_BLUR_H_TARGET = 'RT_UI_Camp_WaterBlurH';

const WATER_BLUR_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATER_BLUR_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec2 uTexelStep;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec4 acc = texture2D(uTex, vUv) * 0.22702703;
  acc += texture2D(uTex, vUv + uTexelStep * 1.38461538) * 0.19459459;
  acc += texture2D(uTex, vUv - uTexelStep * 1.38461538) * 0.19459459;
  acc += texture2D(uTex, vUv + uTexelStep * 3.23076923) * 0.12162162;
  acc += texture2D(uTex, vUv - uTexelStep * 3.23076923) * 0.12162162;
  acc += texture2D(uTex, vUv + uTexelStep * 5.0) * 0.07027027;
  acc += texture2D(uTex, vUv - uTexelStep * 5.0) * 0.07027027;
  gl_FragColor = vec4(acc.rgb * uAlpha, acc.a * uAlpha);
}
`;

const PAD_WIDTH = 2;
const HALF = 1 / 2;
const COLOR_STRIDE = 4;

function createTopDownQuadGeometry(
  width = meta.logicalWidth,
  height = meta.logicalHeight,
): THREE.BufferGeometry {
  const geom = createFullscreenQuadGeometry(width, height);
  const uv = geom.getAttribute('uv');
  uv.setXY(0, 0, 0);
  uv.setXY(1, 1, 0);
  uv.setXY(2, 0, 1);
  uv.setXY(3, 1, 1);
  uv.needsUpdate = true;
  return geom;
}

/** DT colour bytes / 255 written as-is (no sRGB-to-linear). Used by GradB (AddBlend), where it fits the footage better. */
function toDirectRgb(c: ParamColor, byteMax: number): THREE.Color {
  return new THREE.Color().setRGB(c.R / byteMax, c.G / byteMax, c.B / byteMax);
}

/**
 * DT colour converted sRGB-to-linear, as FColor -> FLinearColor does. Used by GradA (0067F0 lands as G 35, not 103) and by
 * WaterLight, where the difference between two ripple frames in footage gives the linear colour at the DT alpha.
 */
function toLinearRgb(c: ParamColor, byteMax: number): THREE.Color {
  return new THREE.Color().setRGB(c.R / byteMax, c.G / byteMax, c.B / byteMax, THREE.SRGBColorSpace);
}

function createVerticalGradientGeometry(
  topColor: ParamColor,
  bottomColor: ParamColor,
  byteMax: number,
  toRgb: (c: ParamColor, byteMax: number) => THREE.Color,
): THREE.BufferGeometry {
  const geom = createTopDownQuadGeometry();
  const ta = topColor.A / byteMax;
  const ba = bottomColor.A / byteMax;
  const topSrc = ta <= 0 && ba > 0 ? bottomColor : topColor;
  const botSrc = ba <= 0 && ta > 0 ? topColor : bottomColor;
  const topCol = toRgb(topSrc, byteMax);
  const botCol = toRgb(botSrc, byteMax);
  const colors = new Float32Array([
    topCol.r, topCol.g, topCol.b, ta,
    topCol.r, topCol.g, topCol.b, ta,
    botCol.r, botCol.g, botCol.b, ba,
    botCol.r, botCol.g, botCol.b, ba,
  ]);
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  return geom;
}

/** Ripple mesh shown `elapsed` frames after the menu enters. Meshes switch with a hard cut. */
export function waterLightFrameIndex(elapsed: number, count: number): number {
  const { waterTickFrames, waterPhaseFrames } = (measurements['root-layout'] as BackdropMeasurements).backdrop;
  const common = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
  const holdFrames = Math.max(1, Number(common.NamiOneFrame ?? 1)) * waterTickFrames;
  return Math.floor((elapsed + waterPhaseFrames) / holdFrames) % Math.max(1, count);
}

export function collectWaterLightDefs(uimMap: Record<string, UimDef>, prefix: string, count: number): UimDef[] {
  const defs: UimDef[] = [];
  for (let i = 0; i < count; i++) {
    const key = `${prefix}_${String(i).padStart(PAD_WIDTH, '0')}`;
    const def = uimMap[key];
    if (def) {
      defs.push(def);
    }
  }
  return defs;
}

/** Ripple shapes of one screen. The root's ship with the menu; every other set is a separate download. */
export function loadRippleDefs(prefix: string): Promise<Record<string, UimDef>> {
  const load = uimRipples[prefix];
  if (!load) return Promise.resolve(uim);
  // A screen without ripples still works; one that waits for them forever does not.
  return load().catch((err: unknown) => {
    console.warn('water ripples not loaded', prefix, err);
    return uim;
  });
}

/** Create the shared Camp backdrop pipeline: Monochrome field -> GradB -> GradA -> Wave -> WaterLight_a/b -> Hologram. */
export function createCampBackdrop(config: CampBackdropConfig): CampBackdrop {
  const rootMeas = measurements['root-layout'] as BackdropMeasurements;
  const fieldMeas = measurements['field-backdrop'] as FieldBackdropMeasurement;
  const common = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
  const holoRow = (params.DT_CampHologramTable[config.hologramRowKey] ??
    params.DT_CampHologramTable.Top) as Record<string, number>;
  const byteMax = lookAdjust.heroCapture.HeroCaptureBgColor.A;
  const hologTiming = params.DT_CampParamHolog.NewRow as unknown as HologTiming;

  const monoScene = create2DScene('backdrop-monochrome');
  const gradAScene = create2DScene('backdrop-grad-a');
  const gradBScene = create2DScene('backdrop-grad-b');
  const waveScene = create2DScene('backdrop-wave');
  const waterAScene = create2DScene('backdrop-water-a');
  const waterBScene = create2DScene('backdrop-water-b');
  const holoScene = create2DScene('backdrop-hologram');

  const monoMat = createMaterial('MI_UI_P_Monochrome', {
    depthTest: false,
    depthWrite: false,
  });
  monoMat.uniforms.u_Resolution.value = new THREE.Vector2(meta.logicalWidth, meta.logicalHeight);
  monoMat.uniforms.u_InputScale.value = rootMeas.backdrop.monochromeInputScale;
  monoMat.uniforms.u_Contrast.value = Number(
    common.Contrast ?? rootMeas.backdrop.monochromeContrast,
  );

  monoMat.uniforms.u_InputMin.value = rootMeas.backdrop.monochromeInputMin;
  monoMat.uniforms.u_InputMax.value = rootMeas.backdrop.monochromeInputMax;

  const tone = rootMeas.backdrop.screenTones[config.screenKey];
  if (tone) {
    monoMat.uniforms.u_ToneAmount = { value: 1 };
    monoMat.uniforms.u_ToneLow = { value: new THREE.Vector3(...tone.low) };
    monoMat.uniforms.u_ToneMid = { value: new THREE.Vector3(...tone.mid) };
    monoMat.uniforms.u_ToneHigh = { value: new THREE.Vector3(...tone.high) };
    monoMat.uniforms.u_ToneEdges = { value: new THREE.Vector2(...tone.edges) };
    monoMat.uniforms.u_ToneFall = { value: new THREE.Vector2(...tone.fall) };
  }

  const monoQuad = createTopDownQuadGeometry();
  const fieldOffset = rootMeas.backdrop.fieldOffsetV;
  const monoUv = monoQuad.getAttribute('uv');
  for (let i = 0; i < monoUv.count; i++) {
    const u = monoUv.getX(i);
    const v = monoUv.getY(i);
    monoUv.setY(i, v - (fieldOffset.centre + fieldOffset.perU * (u - HALF) + fieldOffset.perV * (v - HALF)));
  }
  monoScene.add(createMesh2D(monoQuad, monoMat, 0, 0, 0));

  const gradAColorDown = common.GradADownColorHigh as ParamColor;
  const gradAGeom = createVerticalGradientGeometry(
    common.GradAUpColorHigh as ParamColor,
    gradAColorDown,
    byteMax,
    (c, max) => {
      const rgb = toLinearRgb(c, max);
      rgb.b *= rootMeas.backdrop.gradABlueScale;
      return rgb;
    },
  );
  const gradBColorUp = common.GradBUpColorHigh as ParamColor;
  const gradBUpScaled: ParamColor = {
    ...gradBColorUp,
    A: gradBColorUp.A * rootMeas.backdrop.gradBOpacityScale,
  };
  const gradBGeom = createVerticalGradientGeometry(
    gradBUpScaled,
    common.GradBDownColorHigh as ParamColor,
    byteMax,
    toDirectRgb,
  );
  const gradMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  if (!tone) {
    gradAScene.add(createMesh2D(gradAGeom, gradMat, 0, 0, 0));
    gradBScene.add(createMesh2D(gradBGeom, gradMat, 0, 0, 0));
  }

  const wavePlayer = createUimPlayer(uim.UIM_UI_Camp_In);
  const loopPlayer = createUimPlayer(uim.UIM_UI_Camp_Loop_L);
  const cScale = rootMeas.backdrop.waveColorScale;
  const wAlpha = rootMeas.backdrop.waveOpacity;
  const wavePool = createPooledUimGeometry(
    [uim.UIM_UI_Camp_In, uim.UIM_UI_Camp_Loop_L],
    [cScale, cScale, cScale, wAlpha],
  );
  const waveMat = createMaterial('MM_UI_Camp_Wave', {
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  if (waveMat.uniforms.u_Color?.value instanceof THREE.Vector4) {
    waveMat.uniforms.u_Color.value.set(0, 0, 0, 0);
  }
  if (waveMat.uniforms.u_TintColor?.value instanceof THREE.Vector4) {
    waveMat.uniforms.u_TintColor.value.set(
      rootMeas.backdrop.waveColorScale,
      rootMeas.backdrop.waveColorScale,
      rootMeas.backdrop.waveColorScale,
      rootMeas.backdrop.waveOpacity,
    );
  }
  const waveMesh = createMesh2D(wavePool.geometry, waveMat, meta.logicalWidth / 2, meta.logicalHeight / 2, 0);
  waveMesh.scale.set(1, -1, 1);
  waveScene.add(waveMesh);

  const wlCount = rootMeas.backdrop.waterLightFrameCount;
  const createWaterPool = (defs: Record<string, UimDef>, side: 'a' | 'b'): PooledUimGeometry =>
    createPooledUimGeometry(collectWaterLightDefs(defs, `${config.waterLightPrefix}_${side}`, wlCount));
  let waterAPool = createWaterPool(uim, 'a');
  let waterBPool = createWaterPool(uim, 'b');

  const colA = common[`Nami${config.screenKey}AColor`] as ParamColor;
  const ofsA = common[`Nami${config.screenKey}AOfsPos`] as ParamVec2;
  const scaleA = common[`Nami${config.screenKey}AScale`] as ParamVec2;
  const addA = Boolean(common[`Nami${config.screenKey}AAddBlend`]);

  const colB = common[`Nami${config.screenKey}BColor`] as ParamColor;
  const ofsB = common[`Nami${config.screenKey}BOfsPos`] as ParamVec2;
  const scaleB = common[`Nami${config.screenKey}BScale`] as ParamVec2;
  const addB = Boolean(common[`Nami${config.screenKey}BAddBlend`]);

  const baseWaterAColor = toLinearRgb(colA, byteMax);
  const baseWaterAOpacity = colA.A / byteMax;
  const baseWaterBColor = toLinearRgb(colB, byteMax);
  const baseWaterBOpacity = colB.A / byteMax;

  const waterAMat = new THREE.MeshBasicMaterial({
    color: baseWaterAColor.clone(),
    opacity: baseWaterAOpacity,
    transparent: true,
    blending: addA ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const waterBMat = new THREE.MeshBasicMaterial({
    color: baseWaterBColor.clone(),
    opacity: baseWaterBOpacity,
    transparent: true,
    blending: addB ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const waterAMesh = createMesh2D(
    waterAPool.geometry,
    waterAMat,
    meta.logicalWidth / 2 + ofsA.X,
    meta.logicalHeight / 2 + ofsA.Y,
    0,
  );
  waterAMesh.scale.set(scaleA.X, scaleA.Y, 1);
  waterAScene.add(waterAMesh);

  const waterBMesh = createMesh2D(
    waterBPool.geometry,
    waterBMat,
    meta.logicalWidth / 2 + ofsB.X,
    meta.logicalHeight / 2 + ofsB.Y,
    0,
  );
  waterBMesh.scale.set(scaleB.X, scaleB.Y, 1);
  waterBScene.add(waterBMesh);

  const holoMat = createMaterial('MI_UI_P_CampHologram', {
    scalars: {
      ScaleGradient_Holo: holoRow.ScaleGradient_Holo ?? 1,
      ColorOffset_Holo: rootMeas.backdrop.hologramColorOffsets[config.hologramRowKey] ?? 0,
      TexA_StartU: holoRow.TexA_StartU ?? 0,
      TexA_StartV: holoRow.TexA_StartV ?? 0,
      TexA_EndU: holoRow.TexA_EndU ?? 0,
      TexA_EndV: holoRow.TexA_EndV ?? 0,
      TexA_StartRot: holoRow.TexA_StartRot ?? 0,
      TexA_EndRot: holoRow.TexA_EndRot ?? 0,
      TexA_Scale: holoRow.TexA_Scale ?? 1,
      TexB_StartU: holoRow.TexB_StartU ?? 0,
      TexB_StartV: holoRow.TexB_StartV ?? 0,
      TexB_EndU: holoRow.TexB_EndU ?? 0,
      TexB_EndV: holoRow.TexB_EndV ?? 0,
      TexB_StartRot: holoRow.TexB_StartRot ?? 0,
      TexB_EndRot: holoRow.TexB_EndRot ?? 0,
      TexB_Scale: holoRow.TexB_Scale ?? 1,
      TexC_StartU: holoRow.TexC_StartU ?? 0,
      TexC_StartV: holoRow.TexC_StartV ?? 0,
      TexC_EndU: holoRow.TexC_EndU ?? 0,
      TexC_EndV: holoRow.TexC_EndV ?? 0,
      TexC_StartRot: holoRow.TexC_StartRot ?? 0,
      TexC_EndRot: holoRow.TexC_EndRot ?? 0,
      TexC_Scale: holoRow.TexC_Scale ?? 1,
      TexD_StartU: holoRow.TexD_StartU ?? 0,
      TexD_StartV: holoRow.TexD_StartV ?? 0,
      TexD_EndU: holoRow.TexD_EndU ?? 0,
      TexD_EndV: holoRow.TexD_EndV ?? 0,
      TexD_StartRot: holoRow.TexD_StartRot ?? 0,
      TexD_EndRot: holoRow.TexD_EndRot ?? 0,
      TexD_Scale: holoRow.TexD_Scale ?? 1,
    },
    depthTest: false,
    depthWrite: false,
  });
  const holoQuad = createFullscreenQuadGeometry();
  holoScene.add(createMesh2D(holoQuad, holoMat, 0, 0, 0));

  const waterBlurHScene = create2DScene('backdrop-water-blur-h');
  const waterBlurHQuad = createFullscreenQuadGeometry();
  const waterBlurHMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uTexelStep: {
        value: new THREE.Vector2(rootMeas.backdrop.waterBlurRadiusPx / meta.logicalWidth, 0),
      },
      uAlpha: { value: 1 },
    },
    vertexShader: WATER_BLUR_VERT,
    fragmentShader: WATER_BLUR_FRAG,
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  waterBlurHScene.add(createMesh2D(waterBlurHQuad, waterBlurHMat, 0, 0, 0));

  const waterBlurVScene = create2DScene('backdrop-water-blur-v');
  const waterBlurVQuad = createFullscreenQuadGeometry();
  const waterBlurVMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uTexelStep: {
        value: new THREE.Vector2(0, rootMeas.backdrop.waterBlurRadiusPx / meta.logicalHeight),
      },
      uAlpha: { value: rootMeas.backdrop.waterCompositeAlpha },
    },
    vertexShader: WATER_BLUR_VERT,
    fragmentShader: WATER_BLUR_FRAG,
    blending: THREE.AdditiveBlending,
    // RT_UI_Camp_WaterTemp already holds colour * alpha (SRC_ALPHA/ONE mesh draws); add it with ONE/ONE so the
    // DataTable alpha is applied once. SRC_ALPHA/ONE here re-weighted it by the target alpha (colour * alpha^3).
    premultipliedAlpha: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  waterBlurVScene.add(createMesh2D(waterBlurVQuad, waterBlurVMat, 0, 0, 0));

  const zeroClearColor = new THREE.Color(0, 0, 0);
  const savedClearColor = new THREE.Color();

  const themeBlitScene = create2DScene('backdrop-theme-blit');
  const themeBlitQuad = createFullscreenQuadGeometry();
  const themeBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uThemeTint: { value: new THREE.Vector4(1, 1, 1, 0) },
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uTex;',
      'uniform vec4 uThemeTint;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec4 tex = texture2D(uTex, vUv);',
      '  if (uThemeTint.a > 0.0) {',
      '    float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));',
      '    vec3 tinted = luma * uThemeTint.rgb * 1.45;',
      '    tex.rgb = mix(tex.rgb, clamp(tinted, 0.0, 1.0), uThemeTint.a);',
      '  }',
      '  gl_FragColor = tex;',
      '}',
    ].join('\n'),
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  themeBlitScene.add(createMesh2D(themeBlitQuad, themeBlitMat, 0, 0, 0));

  const screenBlitScene = create2DScene('backdrop-screen-blit');
  const screenBlitQuad = createFullscreenQuadGeometry();
  const screenBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uTex;',
      'varying vec2 vUv;',
      'void main() {',
      '  gl_FragColor = texture2D(uTex, vUv);',
      '}',
    ].join('\n'),
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  screenBlitScene.add(createMesh2D(screenBlitQuad, screenBlitMat, 0, 0, 0));

  const ownedTextures: THREE.Texture[] = [];
  let preloadPromise: Promise<void> | null = null;

  async function loadTex(
    url: string,
    wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping,
    srgb = false,
  ): Promise<THREE.Texture | null> {
    const img = await loadTextureImage(url);
    if (!img) return null;
    const tex = createImageTexture(img, false, {
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
      wrap,
    });
    ownedTextures.push(tex);
    return tex;
  }

  async function preload(): Promise<void> {
    if (preloadPromise) return preloadPromise;
    preloadPromise = (async () => {
      const curveUrl = curves.CA_UI_CampColorCurve.url ?? '';
      const [
        fieldTex,
        curveTex,
        warp0Tex,
        warp1Tex,
        causticsTex,
        commonAlpTex,
        holoATex,
        holoBTex,
        holoCTex,
        holoDTex,
        holoCurveTex,
        rippleDefs,
      ] = await Promise.all([
        loadTex(fieldMeas.url, THREE.ClampToEdgeWrapping, false),
        curveUrl ? loadTex(curveUrl, THREE.ClampToEdgeWrapping, false) : Promise.resolve(null),
        loadTex(assets[TEX_KEYS.waveWarp0], THREE.RepeatWrapping),
        loadTex(assets[TEX_KEYS.waveWarp1], THREE.RepeatWrapping),
        loadTex(assets[TEX_KEYS.caustics], THREE.RepeatWrapping),
        loadTex(assets[TEX_KEYS.commonAlp], THREE.RepeatWrapping),
        loadTex(assets[TEX_KEYS.holoA], HOLOGRAM_MASK_WRAP),
        loadTex(assets[TEX_KEYS.holoB], HOLOGRAM_MASK_WRAP),
        loadTex(assets[TEX_KEYS.holoC], HOLOGRAM_MASK_WRAP),
        loadTex(assets[TEX_KEYS.holoD], HOLOGRAM_MASK_WRAP),
        curveUrl ? loadTex(curveUrl, HOLOGRAM_CURVE_WRAP, false) : Promise.resolve(null),
        loadRippleDefs(config.waterLightPrefix),
      ]);

      if (rippleDefs !== uim) {
        waterAPool.geometry.dispose();
        waterBPool.geometry.dispose();
        waterAPool = createWaterPool(rippleDefs, 'a');
        waterBPool = createWaterPool(rippleDefs, 'b');
        waterAMesh.geometry = waterAPool.geometry;
        waterBMesh.geometry = waterBPool.geometry;
        waterAPool.setDefAndFrame(waterIndex, 0);
        waterBPool.setDefAndFrame(waterIndex, 0);
      }

      monoMat.uniforms.u_RT_Temp1.value = fieldTex;
      monoMat.uniforms.u_CA_UI_CampColorCurve.value = curveTex;
      if (curveTex && curveTex.image && curveTex.image.height > 0) {
        monoMat.uniforms.u_Param.value = HALF / curveTex.image.height;
      }

      waveMat.uniforms.u_T_UI_Field_Day_Wave_Warp_00.value = warp0Tex;
      waveMat.uniforms.u_T_UI_Field_Day_Wave_Warp_01.value = warp1Tex;
      waveMat.uniforms.u_T_UI_Camp_Caustics_00.value = causticsTex;
      waveMat.uniforms.u_T_UI_Common_Dummy_00_Alp.value = commonAlpTex;

      holoMat.uniforms.u_MaskTexA_Holo.value = holoATex;
      holoMat.uniforms.u_MaskTexB_Holo.value = holoBTex;
      holoMat.uniforms.u_MaskTexC_Holo.value = holoCTex;
      holoMat.uniforms.u_MaskTexD_Holo.value = holoDTex;
      holoMat.uniforms.u_CA_UI_CampColorCurve.value = holoCurveTex;
      if (holoCurveTex && holoCurveTex.image && holoCurveTex.image.height > 0) {
        const rowId = Number(holoMat.uniforms.u_ColorID_Holo.value ?? 0);
        holoMat.uniforms.u_ColorID_Holo.value = (rowId + HALF) / holoCurveTex.image.height;
      }
      stillRevision += 1;
    })();
    return preloadPromise;
  }

  function update(frame: number, campEnterFrame: number, reducedMotion = false): void {
    const elapsedCamp = reducedMotion ? 0 : Math.max(0, frame - campEnterFrame);
    const timeSec = elapsedCamp / meta.fps;

    waveMat.uniforms.u_Time.value = timeSec;
    if (elapsedCamp < wavePlayer.frameCount) {
      wavePool.setDefAndFrame(0, elapsedCamp);
    } else {
      const loopFrame = (elapsedCamp - wavePlayer.frameCount) % Math.max(1, loopPlayer.frameCount);
      wavePool.setDefAndFrame(1, loopFrame);
    }

    const wlIndex = waterLightFrameIndex(elapsedCamp, wlCount);
    waterIndex = wlIndex;
    waterAPool.setDefAndFrame(wlIndex, 0);
    waterBPool.setDefAndFrame(wlIndex, 0);

    holoMat.uniforms.u_TransitionRate_Holo.value = hologramRate(elapsedCamp, hologTiming);
  }

  let waterIndex = 0;
  /** Bumped when something other than the ripple mesh changes the still backdrop (textures loaded, theme). */
  let stillRevision = 0;
  const stillKey = (): string => `${stillRevision}|${waterIndex}`;
  const isThemed = (): boolean => (themeBlitMat.uniforms.uThemeTint.value as THREE.Vector4).w > 0;

  function buildLayers(camera: THREE.OrthographicCamera): LayerDef[] {
    return [
      {
        id: 'backdrop-monochrome',
        contentKey: stillKey,
        target: STILL_TARGET,
        clear: true,
        blendMode: 'opaque',
        scene: monoScene,
        camera,
      },
      {
        id: 'backdrop-grad-b',
        contentKey: stillKey,
        target: STILL_TARGET,
        blendMode: 'AddBlend',
        scene: gradBScene,
        camera,
      },
      {
        id: 'backdrop-grad-a',
        contentKey: stillKey,
        target: STILL_TARGET,
        blendMode: 'normal',
        scene: gradAScene,
        camera,
      },
      {
        id: 'backdrop-water-b',
        contentKey: stillKey,
        target: WATER_TEMP_TARGET,
        clear: true,
        blendMode: addB ? 'AddBlend' : 'normal',
        render: (ctx) => {
          const glRenderer = ctx.renderer as unknown as Partial<THREE.WebGLRenderer>;
          if (typeof glRenderer.getClearColor === 'function' && typeof glRenderer.setClearColor === 'function') {
            glRenderer.getClearColor(savedClearColor);
            const prevAlpha = glRenderer.getClearAlpha?.() ?? 1;
            glRenderer.setClearColor(zeroClearColor, 0);
            ctx.renderer.clear(true, true, true);
            glRenderer.setClearColor(savedClearColor, prevAlpha);
          }
        },
        scene: waterBScene,
        camera,
      },
      {
        id: 'backdrop-water-a',
        contentKey: stillKey,
        target: WATER_TEMP_TARGET,
        blendMode: addA ? 'AddBlend' : 'normal',
        scene: waterAScene,
        camera,
      },
      {
        id: 'backdrop-water-blur-h',
        contentKey: stillKey,
        target: WATER_BLUR_H_TARGET,
        clear: true,
        blendMode: 'opaque',
        render: (ctx) => {
          waterBlurHMat.uniforms.uTex.value = ctx.getTargetTexture(WATER_TEMP_TARGET);
        },
        scene: waterBlurHScene,
        camera,
      },
      {
        id: 'backdrop-water-blur-v',
        contentKey: stillKey,
        target: STILL_TARGET,
        blendMode: 'AddBlend',
        render: (ctx) => {
          waterBlurVMat.uniforms.uTex.value = ctx.getTargetTexture(WATER_BLUR_H_TARGET);
        },
        scene: waterBlurVScene,
        camera,
      },
      {
        id: 'backdrop-themed-copy',
        target: THEMED_SUM_TARGET,
        clear: true,
        blendMode: 'opaque',
        get visible() {
          return isThemed();
        },
        render: (ctx) => {
          screenBlitMat.uniforms.uTex.value = ctx.getTargetTexture(STILL_TARGET);
        },
        scene: screenBlitScene,
        camera,
      },
      {
        id: 'backdrop-themed-wave',
        target: THEMED_SUM_TARGET,
        blendMode: 'AddBlend',
        get visible() {
          return isThemed();
        },
        scene: waveScene,
        camera,
      },
      {
        id: 'backdrop-theme-blit',
        target: BACKDROP_FINAL_TARGET,
        clear: true,
        blendMode: 'opaque',
        render: (ctx) => {
          themeBlitMat.uniforms.uTex.value = ctx.getTargetTexture(isThemed() ? THEMED_SUM_TARGET : STILL_TARGET);
        },
        scene: themeBlitScene,
        camera,
      },
      {
        id: 'backdrop-wave',
        target: BACKDROP_FINAL_TARGET,
        blendMode: 'AddBlend',
        get visible() {
          return !isThemed();
        },
        scene: waveScene,
        camera,
      },
      {
        id: 'backdrop-screen-blit',
        target: null,
        clear: true,
        blendMode: 'opaque',
        render: (ctx) => {
          screenBlitMat.uniforms.uTex.value = ctx.getTargetTexture(BACKDROP_FINAL_TARGET);
        },
        scene: screenBlitScene,
        camera,
      },
    ];
  }

  let shownRow: string | null = config.hologramRowKey;
  function setHologramRow(rowKey: string | null): void {
    if (rowKey === shownRow) return;
    shownRow = rowKey;
    holoScene.visible = rowKey !== null;
    const row = rowKey === null ? undefined : (params.DT_CampHologramTable[rowKey] as Record<string, number> | undefined);
    if (!row) return;
    for (const [name, value] of Object.entries(row)) {
      const uniform = holoMat.uniforms[`u_${name}`];
      if (uniform) uniform.value = value;
    }
    holoMat.uniforms.u_ColorOffset_Holo.value = rootMeas.backdrop.hologramColorOffsets[rowKey ?? ''] ?? 0;
  }

  function buildHologramLayers(camera: THREE.OrthographicCamera): LayerDef[] {
    return [
      {
        id: 'camp-hologram-multiply',
        target: null,
        blendMode: 'multiply',
        render: () => {
          holoMat.uniforms.u_HardLightTerm.value = 0;
        },
        scene: holoScene,
        camera,
      },
      {
        id: 'camp-hologram-add',
        target: null,
        blendMode: 'additive',
        render: () => {
          holoMat.uniforms.u_HardLightTerm.value = 1;
        },
        scene: holoScene,
        camera,
      },
    ];
  }

  function setThemeOverride(theme: CharacterThemeToken | null): void {
    stillRevision += 1;
    const uTint = themeBlitMat.uniforms.uThemeTint.value as THREE.Vector4;
    if (!theme) {
      waterAMat.color.copy(baseWaterAColor);
      waterAMat.opacity = baseWaterAOpacity;
      waterBMat.color.copy(baseWaterBColor);
      waterBMat.opacity = baseWaterBOpacity;
      uTint.set(1, 1, 1, 0);
      return;
    }
    waterAMat.color.setRGB(
      theme.backdrop.waterA[0],
      theme.backdrop.waterA[1],
      theme.backdrop.waterA[2],
    );
    waterAMat.opacity = theme.backdrop.waterA[3];
    waterBMat.color.setRGB(
      theme.backdrop.waterB[0],
      theme.backdrop.waterB[1],
      theme.backdrop.waterB[2],
    );
    waterBMat.opacity = theme.backdrop.waterB[3];
    uTint.set(
      theme.backdrop.monoTint[0],
      theme.backdrop.monoTint[1],
      theme.backdrop.monoTint[2],
      theme.backdrop.gradB[3],
    );
  }

  const unsubPlayground = subscribePlaygroundState((pgState) => {
    setThemeOverride(pgState.active ? pgState.theme : null);
  });
  const initPg = getPlaygroundState();
  if (initPg.active) {
    setThemeOverride(initPg.theme);
  }

  function dispose(): void {
    unsubPlayground();
    monoQuad.dispose();
    gradAGeom.dispose();
    gradBGeom.dispose();
    wavePool.geometry.dispose();
    waterAPool.geometry.dispose();
    waterBPool.geometry.dispose();
    holoQuad.dispose();
    waterBlurHQuad.dispose();
    waterBlurVQuad.dispose();
    themeBlitQuad.dispose();
    screenBlitQuad.dispose();
    monoMat.dispose();
    gradMat.dispose();
    waveMat.dispose();
    waterAMat.dispose();
    waterBMat.dispose();
    holoMat.dispose();
    waterBlurHMat.dispose();
    waterBlurVMat.dispose();
    themeBlitMat.dispose();
    screenBlitMat.dispose();
    for (const tex of ownedTextures) {
      tex.dispose();
    }
    ownedTextures.length = 0;
  }

  return {
    preload,
    buildLayers,
    buildHologramLayers,
    update,
    setThemeOverride,
    setHologramRow,
    dispose,
  };
}
