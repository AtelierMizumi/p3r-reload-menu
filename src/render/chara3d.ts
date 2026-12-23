import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { queueTextureUpload } from './compositor';
import { loadTextureImage } from '../engine/assets';
import { applyUnrealBoneScale } from './boneScale';
import { liveFrame } from './liveTime';
import type { ScreenId } from '../engine/fsm';
import { assets, camera, characters, lookAdjust, materials, measurements, meta } from '../generated';
import { getPlaygroundState, subscribePlaygroundState } from '../playground/state';
import {
  mountCharacterAccessories,
  unmountCharacterAccessories,
  type PropAssetEntry,
  type PropBoundsRef,
  type PropMountMap,
} from './props';

export type PlayerId = keyof typeof characters.players;
export type PersonaId = keyof typeof characters.personas;
export type CharacterId = PlayerId | PersonaId;
export type AnimId = string;

export interface AnimDef {
  readonly name: string;
  readonly url: string;
  readonly skeleton: string;
  readonly boneCount: number;
  readonly numFrames: number;
  readonly framesPerSecond: number;
  readonly durationSec: number;
  readonly sequenceCount: number;
  readonly assetPath: string;
}

export interface MeshDef {
  readonly name: string;
  readonly url: string;
  readonly skeleton: string;
  readonly boneCount: number;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly assetPath: string;
}

export interface RgbaFloatColor {
  readonly R: number;
  readonly G: number;
  readonly B: number;
  readonly A: number;
  readonly Hex: string;
}

export interface MaterialRecord {
  readonly name: string;
  readonly exportType: string;
  readonly parentMaterialPath: string | null;
  readonly resolvedShaderSource: string;
  readonly resourceCount: number;
  readonly parameters: {
    readonly colors?: Record<string, RgbaFloatColor>;
    readonly scalars?: Record<string, number>;
    readonly switches?: Record<string, boolean>;
    readonly textures?: Record<string, string>;
  };
  readonly shadermapUrl: string;
}

export type MaterialResolver = (
  materialName: string,
  gltfMaterial: THREE.Material,
) => THREE.Material | null | undefined;

export type CharaRenderMode = 'default' | 'itemSilhouette';

export type RgbTuple = readonly [number, number, number];

export interface CharaThemeOverride {
  readonly rimColor?: RgbTuple;
  readonly gradColorA?: RgbTuple;
  readonly gradColorB?: RgbTuple;
  readonly envFillColor?: RgbTuple;
  readonly outlineColor?: RgbTuple;
}

export interface CharaStageOptions {
  readonly resolveMaterial?: MaterialResolver;
  readonly personaCaptureMode?: 'list' | 'status';
  readonly costumePart?: string;
  readonly width?: number;
  readonly height?: number;
  readonly heroBlurStrength?: number;
  readonly renderMode?: CharaRenderMode;
  readonly lookAdjustKey?: CampCharaKey | null;
}

export interface CharaStage {
  readonly screenId: ScreenId;
  readonly characterId: CharacterId | null;
  readonly animId: AnimId | null;
  readonly camera: THREE.PerspectiveCamera;
  readonly scene: THREE.Scene;
  readonly renderTarget: THREE.WebGLRenderTarget;
  setCharacter(id: CharacterId): Promise<void>;
  setScreen(screenId: ScreenId): void;
  setLookAdjustKey(key: CampCharaKey | null): void;
  setThemeOverride(theme: CharaThemeOverride | null): void;
  setAccessoriesEnabled(enabled: boolean): void;
  setBackdropTexture(tex: THREE.Texture | null, isLinear?: boolean): void;
  setBackdropOffsetPx(offsetX: number, offsetY: number): void;
  /** Pan/zoom the camera's view window (fractions of the frame) so poses cut off by the game camera can be re-framed by a host. */
  setViewFraming(window: { x: number; y: number; width: number; height: number } | null): void;
  setHeroBlurStrength(strength: number): void;
  setRenderMode(mode: CharaRenderMode): void;
  setStatusGlassTexture(
    tex: THREE.Texture | null,
    opts?: {
      readonly tint?: readonly [number, number, number, number];
      readonly blackFloor?: number;
      readonly softEdge?: number;
    },
  ): void;
  play(animId: AnimId, startFrame: number): Promise<void>;
  /** Load and bind a clip ahead of time so a later play() starts it without a pause. */
  prepare(animId: AnimId): Promise<void>;
  render(frame: number): THREE.Texture;
  renderForegroundBones(frame: number, bonePrefixes: readonly string[]): THREE.Texture;
  projectBoneToCanvas(boneNames: readonly string[], frame?: number): { readonly x: number; readonly y: number } | null;
  dispose(): void;
}

export type CampCharaKey = keyof typeof lookAdjust.campChara;

const SCREEN_TO_CAMP_CHARA: Record<ScreenId, CampCharaKey> = {
  root: 'Top',
  skill: 'Skill',
  item: 'Item',
  equip: 'Equip',
  persona: 'Top',
  stats: 'Status',
  quest: 'Quest',
  socialLink: 'Top',
  calendar: 'Top',
  system: 'System',
};

export function getCampCharaAdjustForScreen(
  screenId: ScreenId,
  lookAdjustKey: CampCharaKey | null = null,
) {
  const key = lookAdjustKey ?? SCREEN_TO_CAMP_CHARA[screenId];
  return lookAdjust.campChara[key] ?? lookAdjust.campChara.Top;
}

type CameraRowKey = keyof typeof camera.rows;

export const SCREEN_TO_CAMERA_ROW: Record<ScreenId, CameraRowKey> = {
  root: 'Top',
  skill: 'Skill',
  item: 'Item',
  equip: 'Equip',
  persona: 'Persona',
  stats: 'Status',
  quest: 'Quest',
  socialLink: 'Commu',
  calendar: 'Calender',
  system: 'System',
};

type LightOffsetKey = keyof typeof lookAdjust.lightVecOffsets;

const SCREEN_TO_LIGHT_OFFSET: Record<ScreenId, LightOffsetKey> = {
  root: 'LightVecOfsTop',
  skill: 'LightVecOfsSkill',
  item: 'LightVecOfsItem',
  equip: 'LightVecOfsEquip',
  persona: 'LightVecOfsPersona',
  stats: 'LightVecOfsStatus',
  quest: 'LightVecOfsQuest',
  socialLink: 'LightVecOfsCommu',
  calendar: 'LightVecOfsCalender',
  system: 'LightVecOfsSystem',
};

const TEN = 4 + 4 + 2;
const CM_PER_METER = TEN * TEN;
/** Skeleton root of every P3R character glTF; its translation shifts the UE component bounds. */
const ROOT_BONE_NAME = 'Root';
const BYTE_MAX = lookAdjust.heroCapture.HeroCaptureBgColor.A;
const ONE_THIRD = 1 / 3;
const HALF = 1 / 2;
const QUARTER = 1 / 4;
const NEAR_CLIP = 1 / (TEN * TEN);
const FAR_CLIP = TEN * TEN * TEN;
const OUTLINE_WIDTH_SCALE = 1 / (TEN * TEN * TEN);
const COSTUME_PREFERENCE = ['C002', 'C006', 'C001'] as const;

export interface ScreenCameraConfig {
  readonly screenId: ScreenId;
  readonly rowKey: CameraRowKey;
  readonly fov: number;
  readonly orthoWidth: number;
  readonly cameraPos: { readonly X: number; readonly Y: number; readonly Z: number };
  readonly cameraRot: { readonly Pitch: number; readonly Yaw: number; readonly Roll: number };
  readonly charaPos: { readonly X: number; readonly Y: number; readonly Z: number };
  readonly charaRot: { readonly Pitch: number; readonly Yaw: number; readonly Roll: number };
  readonly postProcess: typeof camera.sceneCapture.postProcessSettings;
}

export function getScreenCameraConfig(screenId: ScreenId): ScreenCameraConfig {
  const rowKey = SCREEN_TO_CAMERA_ROW[screenId];
  const row = camera.rows[rowKey];
  return {
    screenId,
    rowKey,
    fov: camera.sceneCapture.fovAngle,
    orthoWidth: camera.sceneCapture.orthoWidth,
    cameraPos: row.CameraPos,
    cameraRot: row.CameraRot,
    charaPos: row.CharaPos,
    charaRot: row.CharaRot,
    postProcess: camera.sceneCapture.postProcessSettings,
  };
}

export interface PersonaCameraConfig {
  readonly personaId: PersonaId;
  readonly mode: 'list' | 'status';
  readonly fov: number;
  readonly location: { readonly X: number; readonly Y: number; readonly Z: number };
  readonly rotation: { readonly Pitch: number; readonly Yaw: number; readonly Roll: number };
  readonly rotationOffset: { readonly X: number; readonly Y: number; readonly Z: number };
  readonly environment: {
    readonly ScalarParameters: ReadonlyArray<{ readonly ParameterName: string; readonly DefaultValue: number }>;
    readonly VectorParameters: ReadonlyArray<{
      readonly ParameterName: string;
      readonly DefaultValue: RgbaFloatColor;
    }>;
  };
}

export function getPersonaCameraConfig(
  personaId: PersonaId,
  mode: 'list' | 'status' = 'status',
): PersonaCameraConfig {
  const index = Number(personaId.slice(2));
  const table = camera.personaCapture[mode];
  const row = table.Data[index];
  if (!row) {
    throw new RangeError(`Missing personaCapture.${mode}.Data entry for ${personaId} (index ${index})`);
  }
  const env =
    row.Environment.VectorParameters.length > 0
      ? row.Environment
      : table.Environment;
  return {
    personaId,
    mode,
    fov: row.Fov,
    location: row.Location,
    rotation: row.Rotation,
    rotationOffset: row.RotationOffset,
    environment: env,
  };
}

export interface AnimTiming {
  readonly numFrames: number;
  readonly sourceFps: number;
  readonly durationSec: number;
}

export function getAnimTiming(animDef: Pick<AnimDef, 'numFrames' | 'framesPerSecond' | 'durationSec'>): AnimTiming {
  const computed =
    animDef.numFrames > 1 ? (animDef.numFrames - 1) / animDef.framesPerSecond : 0;
  const durationSec = animDef.durationSec > 0 ? animDef.durationSec : computed;
  return {
    numFrames: animDef.numFrames,
    sourceFps: animDef.framesPerSecond,
    durationSec,
  };
}

export function menuFrameToAnimTimeSec(
  menuFrame: number,
  startFrame: number,
  animDef: Pick<AnimDef, 'numFrames' | 'framesPerSecond' | 'durationSec'>,
  loop = true,
): number {
  const timing = getAnimTiming(animDef);
  if (timing.durationSec <= 0) {
    return 0;
  }
  const elapsedFrames = Math.max(0, menuFrame - startFrame);
  const elapsedSec = elapsedFrames / meta.fps;
  if (loop) {
    return elapsedSec % timing.durationSec;
  }
  return Math.min(elapsedSec, timing.durationSec);
}

/** Entry, exit and accent clips of the player play once; only their idle clips repeat. Persona clips are all idles. */
function isOneShotClip(animId: string): boolean {
  return animId.startsWith('A_PC') && !/loop/i.test(animId);
}

/**
 * Seconds into a clip at a menu time, whole or fractional. The pose depends on nothing else, so it cannot drift from
 * the menu or run backwards. A clip that plays once holds its last pose until the screen starts the next one.
 */
export function resolveClipTimeSec(
  animId: string,
  menuFrame: number,
  startFrame: number,
  animDef: Pick<AnimDef, 'numFrames' | 'framesPerSecond' | 'durationSec'>,
): number {
  if (!isOneShotClip(animId)) return menuFrameToAnimTimeSec(menuFrame, startFrame, animDef, true);
  // The mixer wraps a clip to 0 at exactly its duration, so stop just short of it.
  const lastSec = getAnimTiming(animDef).durationSec - 1 / (meta.fps * meta.fps);
  return Math.max(0, Math.min(lastSec, menuFrameToAnimTimeSec(menuFrame, startFrame, animDef, false)));
}

export interface CharacterDescriptor {
  readonly kind: 'player' | 'persona';
  readonly id: CharacterId;
  readonly masterMeshName: string;
  readonly partMeshNames: readonly string[];
  readonly skeletonBoneCount: number;
  readonly meshUrls: readonly string[];
  readonly animUrls: readonly string[];
  readonly meshes: Record<string, MeshDef>;
  readonly anims: Record<string, AnimDef>;
}

function assertCleanRoomUrl(url: string, label: string): void {
  if (!url.startsWith('/@p3r/raw/') || /AllModelXPS/i.test(url)) {
    throw new Error(`Invalid non-pak asset URL for ${label}: ${url}`);
  }
}

export function isPlayerId(id: CharacterId): id is PlayerId {
  return id in characters.players;
}

export function getCharacterDescriptor(
  id: CharacterId,
  preferredCostume?: string,
): CharacterDescriptor {
  if (isPlayerId(id)) {
    const entry = characters.players[id];
    const meshes = entry.meshes as Record<string, MeshDef>;
    const anims = entry.anims as Record<string, AnimDef>;
    const masterMeshName = Object.keys(meshes).find((k) => k.endsWith('_BaseSkelton')) ?? '';
    if (!masterMeshName) {
      throw new Error(`Player ${id} is missing a BaseSkelton mesh`);
    }

    const costumeCandidates = Object.keys(meshes).filter(
      (k) => k !== masterMeshName && !k.endsWith('_F000') && !k.endsWith('_H000'),
    );
    let chosenCostume: string | undefined;
    if (preferredCostume) {
      chosenCostume = costumeCandidates.find((k) => k.endsWith(`_${preferredCostume}`));
    }
    if (!chosenCostume) {
      for (const suffix of COSTUME_PREFERENCE) {
        chosenCostume = costumeCandidates.find((k) => k.endsWith(`_${suffix}`));
        if (chosenCostume) break;
      }
    }
    if (!chosenCostume && costumeCandidates.length > 0) {
      chosenCostume = costumeCandidates[0];
    }

    const partMeshNames: string[] = [];
    if (chosenCostume) partMeshNames.push(chosenCostume);
    const faceName = Object.keys(meshes).find((k) => k.endsWith('_F000'));
    if (faceName) partMeshNames.push(faceName);
    const hairName = Object.keys(meshes).find((k) => k.endsWith('_H000'));
    if (hairName) partMeshNames.push(hairName);

    const meshUrls = Object.values(meshes).map((m) => m.url);
    const animUrls = Object.values(anims).map((a) => a.url);
    for (const u of [...meshUrls, ...animUrls]) {
      assertCleanRoomUrl(u, id);
    }

    return {
      kind: 'player',
      id,
      masterMeshName,
      partMeshNames,
      skeletonBoneCount: meshes[masterMeshName].boneCount,
      meshUrls,
      animUrls,
      meshes,
      anims,
    };
  }

  const entry = characters.personas[id];
  if (!entry) {
    throw new Error(`Unknown CharacterId: ${String(id)}`);
  }
  const meshes = entry.meshes as Record<string, MeshDef>;
  const anims = entry.anims as Record<string, AnimDef>;
  const meshKeys = Object.keys(meshes);
  const masterMeshName = meshKeys[0] ?? '';
  const meshUrls = Object.values(meshes).map((m) => m.url);
  const animUrls = Object.values(anims).map((a) => a.url);
  for (const u of [...meshUrls, ...animUrls]) {
    assertCleanRoomUrl(u, id);
  }

  return {
    kind: 'persona',
    id,
    masterMeshName,
    partMeshNames: meshKeys,
    skeletonBoneCount: masterMeshName ? meshes[masterMeshName].boneCount : 0,
    meshUrls,
    animUrls,
    meshes,
    anims,
  };
}

export interface PostChainConfig {
  readonly captureTarget: {
    readonly name: string;
    readonly width: number;
    readonly height: number;
    readonly bgColorHex: string;
    readonly bgColorRgb: readonly [number, number, number];
    readonly atlSceneCaptureMode: string;
    readonly captureSource: string;
  };
  readonly gaussMask: {
    readonly type: string;
    readonly horizontal: number;
    readonly vertical: number;
    readonly scale: number;
  };
  readonly heroBlur: {
    readonly passes: ReadonlyArray<{
      readonly offsetPx: number;
      readonly alphaByte: number;
    }>;
  };
}

export function buildPostChainConfig(
  width: number = meta.logicalWidth,
  height: number = meta.logicalHeight,
): PostChainConfig {
  const hc = lookAdjust.heroCapture;
  return {
    captureTarget: {
      name: 'RT_UI_CampSceneCapture2D',
      width,
      height,
      bgColorHex: hc.HeroCaptureBgColor.Hex,
      bgColorRgb: [
        hc.HeroCaptureBgColor.R / BYTE_MAX,
        hc.HeroCaptureBgColor.G / BYTE_MAX,
        hc.HeroCaptureBgColor.B / BYTE_MAX,
      ],
      atlSceneCaptureMode: camera.sceneCapture.atlSceneCaptureMode,
      captureSource: camera.sceneCapture.captureSource,
    },
    gaussMask: {
      type: hc.HeroGaussType,
      horizontal: hc.HeroGaussHorizontal,
      vertical: hc.HeroGaussVertical,
      scale: hc.HeroGaussScale,
    },
    heroBlur: {
      passes: [
        { offsetPx: hc.HeroBlurPrev1Offset, alphaByte: hc.HeroBlurPrev1Alpha },
        { offsetPx: hc.HeroBlurPrev2Offset, alphaByte: hc.HeroBlurPrev2Alpha },
      ],
    },
  };
}

function ueContentPathToAssetKey(uePath: string): string | null {
  if (!uePath || !uePath.startsWith('/Game/')) return null;
  const rel = uePath.slice('/Game/'.length).split('.')[0];
  return `textures/${rel}.png`;
}

const EXACT_CONTOUR_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(['socialLink', 'item']);

const SCREEN_CONTOUR_WIDTH_CM: Partial<Record<ScreenId, { readonly near: number; readonly far: number }>> = {
  item: { near: lookAdjust.dof.Edit_Item_Near, far: lookAdjust.dof.Edit_Item_Far },
};

function getFillColorForScreen(screenId: ScreenId): RgbaFloatColor {
  const dof = lookAdjust.dof;
  switch (screenId) {
    case 'skill':
      return dof.Edit_Skill_FillColor;
    case 'item':
      return dof.Edit_Item_FillColor;
    case 'equip':
      return dof.Edit_Equip_FillColor;
    case 'stats':
      return dof.Edit_Status_FillColor;
    case 'quest':
      return dof.Edit_Quest_FillColor;
    case 'socialLink':
      return dof.Edit_Commu_FillColor;
    case 'system':
      return dof.Edit_System_FillColor;
    case 'root':
    case 'persona':
    case 'calendar':
    default:
      return dof.Edit_Root_FillColor;
  }
}

export const TOON_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <uv_pars_vertex>
#include <skinning_pars_vertex>

attribute float aFgBoneMask;

varying vec2 vTexUv;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vWorldPos;
varying float vFgBoneMask;

void main() {
  vTexUv = uv;
  vFgBoneMask = aFgBoneMask;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
  vViewNormal = normalize(normalMatrix * objectNormal);
  #include <begin_vertex>
  #include <skinning_vertex>
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #include <project_vertex>
}
`;

interface CampShaderConfig {
  readonly shadowDesaturation: number;
  readonly celStepEdge: number;
  /** `1.0099999904632568` in decompiled `MB_CH_CaBaOp` Pixel_3664b4247a11 (ColorTex alpha shade bias). */
  readonly shadeAlphaCeil: number;
  /** `-0.300000011920928955078125` in Pixel_3664b4247a11: per-axis flatten `sat((e_i / max e)^2 - bias)`. */
  readonly sphereFlattenBias: number;
  /** `Max(ToonSoftness_TS, 0.0001)` / `Max(Toon2Softness_TS, 0.0001)` in the MB_CH_CaBaOp preshader. */
  readonly preshaderSoftnessFloor: number;
  readonly rawDisplayFillMaterials: readonly string[];
  /** MB_CH_CaBaOp preshader slot 10.w = `DownwardVectorOffset_SpN * 0.5`. */
  readonly downwardOffsetScale: number;
  /**
   * Source of the view-space `LightVectorOffset`: `material` uses the MI parameter, `lookAdjust` the
   * per-screen `LightVecOfs*` row of DT_CampParamCommon (the native code that applies it is not extracted).
   */
  readonly lightOffsetSource: 'material' | 'lookAdjust';
  readonly gradStrength: number;
  readonly gradBoost: number;
  readonly gradMix: number;
  readonly sphereBoost: number;
  readonly sphereExpMax: number;
  readonly paintBlend: number;
  readonly fCamp: {
    readonly darkLumaMax: number;
    readonly brightLumaMin: number;
    readonly lowSatMax: number;
    readonly accentSatMin: number;
    readonly inkLumaLow: number;
    readonly inkLumaHigh: number;
    readonly inkMinVal: number;
  };
}

interface ItemSilhouetteShaderConfig {
  /** Exponential darkening per screen height, per linear channel. */
  readonly fall: readonly [number, number, number];
  readonly skinCobalt: RgbTuple;
  readonly hairCobalt: RgbTuple;
  readonly backdropMix: number;
  /** Darkening of the skin tier, which stays lighter than hair and jacket near the bottom. */
  readonly skinFall: RgbTuple;
}

function getCampShaderConfig(): CampShaderConfig {
  const pg = measurements['playground-themes'] as { readonly campShader: CampShaderConfig };
  return pg.campShader;
}

/**
 * `MB_CH_CaBaOp` shade term, ported from the decompiled pixel shader (Pixel_3664b4247a11):
 * `sat(1 - sat((ceil - a) * 2)) + halfLambert * sat(2a)`. The ColorTex alpha is a hand-painted shade
 * map: alpha 0 forces ShadowColor (nose, lips, eye sockets), alpha 1 forces light, mid alpha follows N.L.
 */
export function campBaseShade(
  alpha: number,
  halfLambert: number,
  shadeAlphaCeil: number = getCampShaderConfig().shadeAlphaCeil,
): number {
  const sat = (v: number) => Math.min(1, Math.max(0, v));
  return sat(1 - sat((shadeAlphaCeil - alpha) * 2) + halfLambert * sat(alpha * 2));
}

/**
 * `MB_CH_CaBaOp` sphere normal (Pixel_3664b4247a11 `_241.._306`), in three world space with +Y up
 * (UE world Z). `offset` is the pixel position minus the primitive bounds centre, `extent` the bounds
 * half size. Axes whose share of the longest extent is large are flattened, then the lower hemisphere
 * is pushed up by `DownwardVectorOffset_SpN`. Returns a unit vector.
 */
export function campSphereNormal(
  offset: THREE.Vector3,
  extent: THREE.Vector3,
  downwardOffset: number,
  flattenBias: number = getCampShaderConfig().sphereFlattenBias,
): THREE.Vector3 {
  const sat = (v: number) => Math.min(1, Math.max(0, v));
  const longest = Math.max(Math.abs(extent.x), Math.abs(extent.y), Math.abs(extent.z));
  const keep = (o: number, e: number) => {
    const ratio = Math.abs(e) / longest;
    return o - o * sat(ratio * ratio - flattenBias);
  };
  const n = new THREE.Vector3(keep(offset.x, extent.x), keep(offset.y, extent.y), keep(offset.z, extent.z));
  n.normalize();
  n.y = downwardOffset * (Math.abs(n.y) - n.y) + n.y;
  return n.normalize();
}

export interface CampToonParams {
  readonly threshold: number;
  readonly softness: number;
  readonly toon2Softness: number;
  readonly darkness: number;
  readonly baseSoftness: number;
  readonly paintIntensity: number;
}

/**
 * `MB_CH_CaBaOp` toon bands (Pixel_3664b4247a11 `_332.._379`) with the uniform slots decoded from the
 * material preshader. `lit` mixes ShadowColor to LightColor, `shadow2` mixes Shadow2Color to that result:
 * colour = mix(Shadow2, mix(Shadow, Light, lit), shadow2) * ColorTex.rgb.
 */
export function campToonBands(
  shade: number,
  alpha: number,
  p: CampToonParams,
  softnessFloor: number = getCampShaderConfig().preshaderSoftnessFloor,
): { lit: number; shadow2: number } {
  const sat = (v: number) => Math.min(1, Math.max(0, v));
  const offset = p.threshold + shade;
  const ramp = sat((offset - p.darkness) / Math.max(p.softness, softnessFloor));
  const banded = Math.max(ramp, offset, p.darkness - p.baseSoftness);
  const paint = p.paintIntensity * (sat(alpha * 2) - 1) + 1;
  return {
    lit: paint * Math.min(banded, paint),
    shadow2: sat((shade + p.threshold + p.toon2Softness) / Math.max(p.toon2Softness, softnessFloor)),
  };
}

/** `MB_CH_CaBaOp` light (Pixel_3664b4247a11 `_184.._186`): `normalize(toCamera + ViewToWorld * offset)`. */
export function campLightVector(
  toCamera: THREE.Vector3,
  offsetView: THREE.Vector3,
  viewToWorld: THREE.Matrix3,
): THREE.Vector3 {
  return offsetView.clone().applyMatrix3(viewToWorld).add(toCamera).normalize();
}

/** UE view space is X right, Y up, Z forward; three view space looks down -Z. */
export function ueViewOffsetToThreeView(c: { readonly R: number; readonly G: number; readonly B: number }): THREE.Vector3 {
  return new THREE.Vector3(c.R, c.G, -c.B);
}

/**
 * World bounds the way UE4 `USkinnedMeshComponent::CalcMeshBound` builds them without a physics asset:
 * imported bounds (the mesh-local box) shifted by the root bone translation, then transformed by the
 * component matrix (centre) and its rotation (axis-aligned extent).
 */
export function campSphereBoundsWorld(
  meshBox: THREE.Box3,
  rootBoneDelta: THREE.Vector3,
  matrixWorld: THREE.Matrix4,
): { center: THREE.Vector3; extent: THREE.Vector3 } {
  const center = meshBox.getCenter(new THREE.Vector3()).add(rootBoneDelta).applyMatrix4(matrixWorld);
  const half = meshBox.getSize(new THREE.Vector3()).multiplyScalar(1 / 2);
  const ax = new THREE.Vector3();
  const ay = new THREE.Vector3();
  const az = new THREE.Vector3();
  matrixWorld.extractBasis(ax, ay, az);
  const extent = new THREE.Vector3(
    Math.abs(ax.x) * half.x + Math.abs(ay.x) * half.y + Math.abs(az.x) * half.z,
    Math.abs(ax.y) * half.x + Math.abs(ay.y) * half.y + Math.abs(az.y) * half.z,
    Math.abs(ax.z) * half.x + Math.abs(ay.z) * half.y + Math.abs(az.z) * half.z,
  );
  return { center, extent };
}

/** Screens whose hair and jacket show the backdrop unchanged in the footage. */
function isPureCutoutScreen(screenId: string | null | undefined): boolean {
  return screenId === 'system' || screenId === 'skill';
}

function getItemSilhouetteShaderConfig(): ItemSilhouetteShaderConfig {
  const im = measurements['item-layout'] as {
    readonly hero: { readonly silhouetteShader: ItemSilhouetteShaderConfig };
  };
  return im.hero.silhouetteShader;
}

export type CampConvertMode = 0 | 1 | 2 | 3;

export interface CampMaterialClassification {
  readonly isOutline: boolean;
  readonly outlineSign: number;
  readonly outlineSide: THREE.Side;
  readonly isSilhouette: boolean;
  readonly isFillOnly: boolean;
  readonly isEye: boolean;
  readonly campConvertMode: CampConvertMode;
}

/**
 * Classify a P3R material under ADR 0008 Flat Graphic Camp rules and Universal `F_camp(PC000x)` conversion.
 * - `campConvertMode = 0`: Native Camp (`PC0051`) or Persona (`Ps*`)
 * - `campConvertMode = 1`: `F_camp` Hair (`FuHaMk`/`H000`) -> `CaRtOp` theme backdrop cutout
 * - `campConvertMode = 2`: `F_camp` Face/Skin (`FuSkMk`/`F000`) -> bleached `#FFFFFF` `CaBaOp` preserving ink lines
 * - `campConvertMode = 3`: `F_camp` Costume (`FuBaMk`) -> HSV partition (`CaRtOp` / bleached `CaBaOp` / flat `CaFiOp`)
 */
export function classifyCampMaterial(
  matName: string,
  characterId?: CharacterId | null,
): CampMaterialClassification {
  const isOutline = matName.includes('OlOpCamp') || matName.includes('OlMk');
  if (isOutline) {
    return {
      isOutline: true,
      outlineSign: -1,
      outlineSide: THREE.FrontSide,
      isSilhouette: false,
      isFillOnly: false,
      isEye: false,
      campConvertMode: 0,
    };
  }

  const isEye = matName.includes('CaEyOp') || matName.includes('EyBaMk');
  const isFieldPlayer = Boolean(
    characterId && isPlayerId(characterId) && characterId !== 'PC0051',
  );

  let campConvertMode: CampConvertMode = 0;
  if (isFieldPlayer && !isEye) {
    if (matName.includes('FuHaMk') || matName.includes('_H000_') || matName.includes('TiFiOp')) {
      campConvertMode = 1;
    } else if (matName.includes('FuSkMk') || matName.includes('_F000_')) {
      campConvertMode = 2;
    } else if (matName.includes('FuBaMk')) {
      campConvertMode = 3;
    }
  }

  const record = materials[matName] as MaterialRecord | undefined;
  const switches = record?.parameters?.switches;
  const isSilhouette =
    campConvertMode === 1 || Boolean(switches?.ModeSihouette && switches?.UseRenderTexture);
  const isFillOnly = !isSilhouette && matName.includes('CaFiOp');

  return {
    isOutline: false,
    outlineSign: 1,
    outlineSide: THREE.FrontSide,
    isSilhouette,
    isFillOnly,
    isEye,
    campConvertMode,
  };
}

/**
 * Strip unbound (`Jnt_LF_Holster*`, `Jnt_*_Attach*`, or missing target bone) keyframe tracks so
 * `THREE.PropertyBinding` emits zero console warnings, and preserve target bone rest-lengths
 * when retargeting `PC0051` Camp animations onto another `BaseSkelton` character (`PC000x`).
 */
export function sanitizeAndRetargetClip(
  clip: THREE.AnimationClip,
  validNodeNames: ReadonlySet<string>,
  srcRestPositions?: ReadonlyMap<string, THREE.Vector3>,
  dstRestPositions?: ReadonlyMap<string, THREE.Vector3>,
): THREE.AnimationClip {
  const nextTracks: THREE.KeyframeTrack[] = [];
  const stride = 3;

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const nodeName = track.name.slice(0, dotIdx);
    const propName = track.name.slice(dotIdx + 1);
    if (!validNodeNames.has(nodeName)) {
      continue;
    }

    if (
      propName === 'position' &&
      srcRestPositions &&
      dstRestPositions &&
      srcRestPositions.has(nodeName) &&
      dstRestPositions.has(nodeName)
    ) {
      const src = srcRestPositions.get(nodeName)!;
      const dst = dstRestPositions.get(nodeName)!;
      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      const dz = dst.z - src.z;
      const cloned = track.clone();
      const vals = cloned.values;
      for (let i = 0; i + 2 < vals.length; i += stride) {
        vals[i] += dx;
        vals[i + 1] += dy;
        vals[i + 2] += dz;
      }
      nextTracks.push(cloned);
    } else {
      nextTracks.push(track);
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, nextTracks, clip.blendMode);
}

export const TOON_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uColorMap;
uniform float uHasColorMap;
uniform sampler2D uShadowMap;
uniform float uHasShadowMap;
uniform sampler2D uBackdropTex;
uniform float uHasBackdrop;
uniform float uBackdropIsLinear;
uniform vec2 uBackdropOffsetPx;
uniform vec2 uViewportSize;
uniform vec3 uLightColor;
uniform vec3 uShadowColor;
uniform vec3 uShadow2Color;
uniform vec3 uFillColor;
uniform vec3 uEnvFillColor;
uniform vec3 uSilhouetteBgColor;
uniform vec3 uLightDir;
uniform float uToonThreshold;
uniform float uToonSoftness;
uniform float uToon2Softness;
uniform float uCelStepEdge;
uniform float uShadeAlphaCeil;
uniform vec3 uSphereCenter;
uniform vec3 uSphereExtent;
uniform float uSphereNormalToon;
uniform float uDownwardOffset;
uniform float uHeightOffset;
uniform float uSphereFlattenBias;
uniform float uToonDarkness;
uniform float uBaseSoftness;
uniform float uSoftnessFloor;
uniform vec3 uLightOffsetView;
uniform float uShadowDesaturation;
uniform float uPaintIntensity;
uniform float uIsSilhouette;
uniform float uIsFillOnly;
uniform float uIsEye;
uniform float uIsPersona;
uniform float uPersonaStatus;
uniform float uCampConvertMode;
uniform float uFCampDarkLumaMax;
uniform float uFCampBrightLumaMin;
uniform float uFCampLowSatMax;
uniform float uFCampAccentSatMin;
uniform float uFCampInkLow;
uniform float uFCampInkHigh;
uniform float uFCampInkMin;
uniform float uItemSilMode;
uniform vec3 uItemSkinCobalt;
uniform vec3 uItemHairCobalt;
uniform vec3 uItemFall;
uniform vec3 uItemSkinFall;
uniform float uItemBackdropMix;
uniform vec3 uGradColorA;
uniform vec3 uGradColorB;
uniform float uGradOff;
uniform vec3 uRimColor;
uniform vec4 uSphereColor;
uniform vec2 uSpherePos;
uniform float uSphereRadius;
uniform float uSphereHardness;
uniform float uRtShadowBlend;
uniform float uFgMaskOnly;
uniform float uStatusPureCutout;
uniform float uSystemPureCutout;
uniform float uEquipPureCutout;

varying vec2 vTexUv;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vWorldPos;
varying float vFgBoneMask;

vec3 srgbToLinearSafe(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linearToSrgbSafe(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

vec3 evalBackdropCutout(vec3 bgLin, vec2 screenUv) {
  if (uSystemPureCutout > 0.5 || uEquipPureCutout > 0.5 || uStatusPureCutout > 0.5) {
    return clamp(bgLin, 0.0, 1.0);
  }
  vec2 topDownUv = vec2(screenUv.x, 1.0 - screenUv.y);
  float distPx = length((topDownUv - uSpherePos) * max(uViewportSize, vec2(1.0)));
  float sphereFalloff = clamp(1.0 - distPx / max(uSphereRadius, 1.0), 0.0, 1.0);
  float sphereWeight = pow(sphereFalloff, mix(1.0, 3.0, clamp(uSphereHardness, 0.0, 1.0))) * uSphereColor.a;

  vec3 gradTint = mix(uGradColorA, uGradColorB, clamp(topDownUv.y, 0.0, 1.0));
  float gradStrength = uGradOff > 0.5 ? 0.0 : 0.16;

  vec3 flatCutout = mix(bgLin, bgLin * mix(vec3(1.0), gradTint * 1.2, 0.85), gradStrength);
  flatCutout += uSphereColor.rgb * sphereWeight * 0.06;
  return clamp(flatCutout, 0.0, 1.0);
}

void shadeCamp(out bool isCutout) {
  isCutout = false;
  if (uFgMaskOnly > 0.5 && vFgBoneMask < 0.5) discard;
  vec4 texSample = uHasColorMap > 0.5 ? texture2D(uColorMap, vTexUv) : vec4(1.0);
  vec3 cSrgb = linearToSrgbSafe(texSample.rgb);
  float cMax = max(cSrgb.r, max(cSrgb.g, cSrgb.b));
  float cMin = min(cSrgb.r, min(cSrgb.g, cSrgb.b));
  float satSrgb = cMax > 0.001 ? (cMax - cMin) / cMax : 0.0;
  float lumSrgb = dot(cSrgb, vec3(0.299, 0.587, 0.114));

  vec3 normalDir = normalize(vWorldNormal);
  vec3 lightDir = normalize(uLightDir);
  float ndotl = dot(normalDir, lightDir);

  float crispBand = smoothstep(
    uToonThreshold - uCelStepEdge,
    uToonThreshold + uCelStepEdge,
    ndotl
  );

  vec2 screenUv = clamp(
    (gl_FragCoord.xy + vec2(uBackdropOffsetPx.x, -uBackdropOffsetPx.y)) / max(uViewportSize, vec2(1.0)),
    vec2(0.0),
    vec2(1.0)
  );
  vec3 rawBg = texture2D(uBackdropTex, screenUv).rgb;
  vec3 bgLin = uHasBackdrop > 0.5
    ? (uBackdropIsLinear > 0.5 ? rawBg : srgbToLinearSafe(rawBg))
    : srgbToLinearSafe(uSilhouetteBgColor);

  // Item silhouette: hair and jacket stay a flat dark cutout; everything else is shaded as on any other screen and
  // then tinted dark blue in main, so drawn ink, iris and lashes keep their painted antialiasing.
  if (uItemSilMode > 0.5) {
    // The game darkens the silhouette towards the bottom of the screen.
    vec3 itemFall = exp(-uItemFall * (1.0 - screenUv.y));
    bool isDarkCutout = uIsSilhouette > 0.5 ||
      (uCampConvertMode > 2.5 && satSrgb < uFCampAccentSatMin && lumSrgb < uFCampDarkLumaMax);
    if (isDarkCutout) {
      vec3 hairTier = mix(uItemHairCobalt, bgLin * uItemBackdropMix, uItemBackdropMix);
      gl_FragColor = vec4(clamp(hairTier * itemFall, 0.0, 1.0), 1.0);
      isCutout = true;
      return;
    }
  }

  // Persona 3D stage keeps its dedicated multi-band shading & subtle astral rim
  if (uIsPersona > 0.5) {
    if (uPersonaStatus > 0.5) {
      // Status pages, fitted to interior pixels of four personas: a cool light from the front, tinted shade under it,
      // and a thin glint of the game's HiLightColor where the surface faces the light behind the left shoulder.
      vec3 n = normalize(vViewNormal);
      float key = smoothstep(0.42, 0.62, dot(n, normalize(vec3(-0.22, 0.36, 0.91))));
      float glint = smoothstep(0.5, 0.6, dot(n, normalize(vec3(-0.553, 0.576, -0.602))));
      vec3 painted = texSample.rgb * mix(vec3(0.32, 0.54, 1.04), vec3(0.92, 1.21, 1.61), key);
      gl_FragColor = vec4(clamp(painted + vec3(0.8, 1.3, 2.0) * 0.4 * glint, 0.0, 1.0), 1.0);
      return;
    }
    // Fitted to the footage: a bright cool key from the upper left with a crisp edge, readable shade, and a pale rim on
    // the lit side.
    vec3 vn = normalize(vViewNormal);
    float key = smoothstep(0.56, 0.68, dot(vn, normalize(vec3(-0.80, 0.58, 0.12))));
    float rimMask = pow(clamp(1.0 - abs(vn.z), 0.0, 1.0), 2.0) * smoothstep(-0.1, 0.5, dot(vn, normalize(vec3(-0.6, 0.75, 0.0))));
    vec3 shaded = texSample.rgb * vec3(1.7, 1.3, 1.7) + vec3(0.055, 0.045, 0.055);
    vec3 lit = texSample.rgb * 1.5 + vec3(0.5, 0.58, 0.66);
    vec3 boosted = mix(shaded, lit, key);
    vec3 personaRim = vec3(0.62, 0.72, 0.95);
    float fresnel = rimMask;
    gl_FragColor = vec4(clamp(boosted + personaRim * fresnel * 0.8, 0.0, 1.0), 1.0);
    return;
  }

  // ADR 0008 #1: CaRtOp flat screen-aligned backdrop cutout (zero Fresnel, zero directional N·L)
  if (uIsSilhouette > 0.5) {
    gl_FragColor = vec4(evalBackdropCutout(bgLin, screenUv), 1.0);
    return;
  }

  // ADR 0008 #2: CaFiOp 100% unlit flat FillColor (zero celTint, zero Fresnel)
  if (uIsFillOnly > 0.5) {
    vec3 flatFill = uHasColorMap > 0.5 ? texSample.rgb * uFillColor : uFillColor;
    gl_FragColor = vec4(clamp(flatFill, 0.0, 1.0), 1.0);
    return;
  }

  // ADR 0008 #5: CaEyOp / EyBaMk preserves full iris saturation without bleaching or Fresnel
  if (uIsEye > 0.5) {
    gl_FragColor = vec4(clamp(texSample.rgb, 0.0, 1.0), 1.0);
    return;
  }

  float shLuma = dot(uShadowColor, vec3(0.299, 0.587, 0.114));
  vec3 desatShadow = mix(uShadowColor, vec3(shLuma), clamp(uShadowDesaturation, 0.0, 1.0));

  // ADR 0008 #5: Universal F_camp(PC000x) Face/Skin procedural paper-white bleach preserving ink line-art
  vec3 fCampShadow = mix(desatShadow, mix(vec3(0.86), uEnvFillColor, 0.22), step(1.5, uCampConvertMode));
  if (uCampConvertMode > 1.5 && uCampConvertMode < 2.5) {
    float inkFactor = smoothstep(uFCampInkLow, uFCampInkHigh, lumSrgb);
    float paperSrgb = mix(uFCampInkMin, 1.0, inkFactor);
    vec3 bleachedAlbedo = srgbToLinearSafe(vec3(paperSrgb));
    vec3 campSkin = mix(bleachedAlbedo * fCampShadow, bleachedAlbedo * uLightColor, crispBand);
    gl_FragColor = vec4(clamp(campSkin, 0.0, 1.0), 1.0);
    return;
  }

  // ADR 0008 #5: Universal F_camp(PC000x) Costume HSV Partition (CaRtOp / bleached CaBaOp / flat CaFiOp)
  if (uCampConvertMode > 2.5) {
    if (satSrgb >= uFCampAccentSatMin) {
      gl_FragColor = vec4(clamp(texSample.rgb, 0.0, 1.0), 1.0);
      return;
    }
    if (lumSrgb < uFCampDarkLumaMax) {
      gl_FragColor = vec4(evalBackdropCutout(bgLin, screenUv), 1.0);
      return;
    }
    float shirtFactor = smoothstep(uFCampDarkLumaMax * 0.5, uFCampBrightLumaMin, lumSrgb);
    vec3 bleachedShirt = srgbToLinearSafe(vec3(mix(uFCampInkMin, 1.0, shirtFactor)));
    vec3 campShirt = mix(bleachedShirt * fCampShadow, bleachedShirt * uLightColor, crispBand);
    gl_FragColor = vec4(clamp(campShirt, 0.0, 1.0), 1.0);
    return;
  }

  // Native CaBaOp, ported from decompiled MB_CH_CaBaOp (Pixel_3664b4247a11): the ColorTex alpha is a
  // hand-painted shade bias, so ShadowColor lands on the nose, lips and eye sockets even when the face
  // points at the light. Bands are taken in half-Lambert space (ToonThreshold_TS lives in N.L space).
  // Light: Pixel_3664b4247a11 _184.._186, normalize(toCamera + ViewToWorld * LightVectorOffset).
  // Row-vector multiply by viewMatrix is its transpose, i.e. view-to-world for the rotation part.
  vec3 campLight = normalize(
    normalize(cameraPosition - vWorldPos) + (vec4(uLightOffsetView, 0.0) * viewMatrix).xyz
  );
  // Sphere normal: _241.._306, from the primitive bounds (world, +Y up), flattened per axis, lower
  // hemisphere pushed up, blended into the vertex normal by SphereNormal_Toon.
  vec3 sphereOff = vWorldPos - uSphereCenter - vec3(0.0, uHeightOffset, 0.0);
  float sphereLongest = max(uSphereExtent.x, max(uSphereExtent.y, uSphereExtent.z));
  vec3 sphereRatio = uSphereExtent / max(sphereLongest, 1e-6);
  vec3 sphereRaw = sphereOff - sphereOff * clamp(sphereRatio * sphereRatio - uSphereFlattenBias, 0.0, 1.0);
  vec3 sphereN = sphereRaw / max(length(sphereRaw), 1e-6);
  sphereN.y = uDownwardOffset * (abs(sphereN.y) - sphereN.y) + sphereN.y;
  vec3 campNormal = normalize(mix(normalDir, normalize(sphereN), uSphereNormalToon));
  float halfLambert = (dot(campNormal, campLight) + 1.0) * 0.5;
  float shade = clamp(
    1.0 - clamp((uShadeAlphaCeil - texSample.a) * 2.0, 0.0, 1.0)
      + halfLambert * clamp(texSample.a * 2.0, 0.0, 1.0),
    0.0,
    1.0
  );
  // Bands: _332.._379 with uniform slots decoded from the MB_CH_CaBaOp preshader
  // (11.y T, 11.z -Darkness, 12.x max(Softness, floor), 12.z Darkness - BaseSoftness, 12.w PaintIntensity,
  // 13.y T + Toon2Softness, 13.z max(Toon2Softness, floor)).
  float toonOffset = uToonThreshold + shade;
  float toonRamp = clamp((toonOffset - uToonDarkness) / max(uToonSoftness, uSoftnessFloor), 0.0, 1.0);
  float toonBanded = max(max(toonRamp, toonOffset), uToonDarkness - uBaseSoftness);
  float toonPaint = uPaintIntensity * (clamp(texSample.a * 2.0, 0.0, 1.0) - 1.0) + 1.0;
  float toonLit = toonPaint * min(toonBanded, toonPaint);
  float toonShadow2 = clamp(
    (shade + uToonThreshold + uToon2Softness) / max(uToon2Softness, uSoftnessFloor), 0.0, 1.0
  );
  vec3 shadowTex = uHasShadowMap > 0.5 ? texture2D(uShadowMap, vTexUv).rgb : texSample.rgb;
  vec3 baseColor = mix(
    shadowTex * uShadow2Color,
    mix(shadowTex * desatShadow, texSample.rgb * uLightColor, toonLit),
    toonShadow2
  );
  vec3 tinted = mix(baseColor, baseColor * uEnvFillColor, uPaintIntensity * 0.18);
  gl_FragColor = vec4(clamp(tinted, 0.0, 1.0), 1.0);
}

void main() {
  bool isCutout;
  shadeCamp(isCutout);
  if (uItemSilMode > 0.5 && !isCutout) {
    float down = 1.0 - clamp((gl_FragCoord.y - uBackdropOffsetPx.y) / max(uViewportSize.y, 1.0), 0.0, 1.0);
    // RT_UI_CampSceneCapture2D is RGBA8 with SRGB off: the capture holds linear colour and the UI shows it unencoded,
    // so half-tones of the drawn lines come out much darker than the same texture shown normally.
    gl_FragColor.rgb = srgbToLinearSafe(gl_FragColor.rgb) * uItemSkinCobalt * exp(-uItemSkinFall * down);
  }
}
`;

const OUTLINE_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>

attribute float aFgBoneMask;
attribute float aOutlineWeight;
attribute float aCollarOutlineMask;

uniform float uLineWidthNear;
uniform float uLineWidthFar;
uniform float uOutlineSign;
uniform float uSuppressCollarOutline;

varying float vFgBoneMask;
varying float vCollarOutlineMask;

void main() {
  vFgBoneMask = aFgBoneMask;
  vCollarOutlineMask = aCollarOutlineMask;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mvPos = modelViewMatrix * vec4(transformed, 1.0);
  float viewDepth = max(0.1, -mvPos.z);
  float distLerp = clamp(viewDepth * 0.127324, 0.0, 1.0);
  float worldWidth = mix(uLineWidthNear, uLineWidthFar, distLerp);
  vec3 safeNormal = dot(objectNormal, objectNormal) > 0.00000001
    ? normalize(objectNormal)
    : vec3(0.0);
  transformed += safeNormal * (worldWidth * uOutlineSign * aOutlineWeight * (1.0 - aCollarOutlineMask * uSuppressCollarOutline));
  #include <project_vertex>
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uLineColor;
uniform float uLineExact;
uniform vec3 uItemSkinCobalt;
uniform vec3 uItemSkinFall;
uniform vec2 uBackdropOffsetPx;
uniform vec2 uViewportSize;
uniform float uItemSilMode;
uniform float uFgMaskOnly;
uniform float uSuppressCollarOutline;

varying float vFgBoneMask;
varying float vCollarOutlineMask;

void main() {
  if (uFgMaskOnly > 0.5 && vFgBoneMask < 0.5) discard;
  if (uSuppressCollarOutline > 0.5 && vCollarOutlineMask > 0.5) discard;
  vec3 col = uItemSilMode > 0.5
    ? uLineColor * uItemSkinCobalt * exp(-uItemSkinFall * (1.0 - (gl_FragCoord.y - uBackdropOffsetPx.y) / max(uViewportSize.y, 1.0)))
    : uLineExact > 0.5
    ? uLineColor
    : mix(uLineColor * 0.14, vec3(0.009, 0.016, 0.052), 0.5);
  gl_FragColor = vec4(col, 1.0);
}
`;

const GLASS_3D_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <uv_pars_vertex>
#include <skinning_pars_vertex>

attribute float aFgBoneMask;

varying vec2 vTexUv;
varying float vFgBoneMask;

void main() {
  vTexUv = uv;
  vFgBoneMask = aFgBoneMask;
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
}
`;

const GLASS_3D_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uGlassMap;
uniform float uHasGlassMap;
uniform vec3 uGlassTint;
uniform vec3 uFillColor;
uniform float uBlackFloor;
uniform float uSoftEdge;
uniform float uFgMaskOnly;

varying vec2 vTexUv;
varying float vFgBoneMask;

void main() {
  if (uFgMaskOnly > 0.5 && vFgBoneMask < 0.5) discard;
  if (uHasGlassMap < 0.5) {
    gl_FragColor = vec4(uFillColor, 1.0);
    return;
  }
  vec4 c = texture2D(uGlassMap, vTexUv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float hi = uBlackFloor + max(uSoftEdge, 0.0001);
  float crush = smoothstep(uBlackFloor, hi, lum);
  vec3 rgb = c.rgb * crush * uGlassTint;
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const GAUSS_MASK_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uSourceTex;
uniform vec2 uTexelSize;
uniform float uGaussScale;

varying vec2 vUv;

void main() {
  vec2 stepX = vec2(uTexelSize.x * uGaussScale, 0.0);
  vec2 stepY = vec2(0.0, uTexelSize.y * uGaussScale);

  vec4 sum = texture2D(uSourceTex, vUv);
  sum += texture2D(uSourceTex, vUv + stepX);
  sum += texture2D(uSourceTex, vUv - stepX);
  sum += texture2D(uSourceTex, vUv + stepY);
  sum += texture2D(uSourceTex, vUv - stepY);
  sum += texture2D(uSourceTex, vUv + stepX + stepY);
  sum += texture2D(uSourceTex, vUv - stepX + stepY);
  sum += texture2D(uSourceTex, vUv + stepX - stepY);
  sum += texture2D(uSourceTex, vUv - stepX - stepY);

  float divisor = 9.0;
  vec4 blurred = sum / divisor;
  gl_FragColor = vec4(blurred.rgb, blurred.a);
}
`;

const HERO_BLUR_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uCaptureTex;
uniform sampler2D uMaskTex;
uniform vec2 uGhost1OffsetUv;
uniform float uGhost1Alpha;
uniform vec2 uGhost2OffsetUv;
uniform float uGhost2Alpha;
uniform vec3 uBgColor;

varying vec2 vUv;

void main() {
  vec4 mainSample = texture2D(uCaptureTex, vUv);
  vec4 ghost1 = texture2D(uMaskTex, clamp(vUv - uGhost1OffsetUv, vec2(0.0), vec2(1.0)));
  vec4 ghost2 = texture2D(uMaskTex, clamp(vUv - uGhost2OffsetUv, vec2(0.0), vec2(1.0)));

  vec3 mainStraight = mainSample.a > 0.0001 ? clamp(mainSample.rgb / mainSample.a, 0.0, 1.0) : vec3(0.0);
  vec3 g1Straight = ghost1.a > 0.0001 ? clamp(ghost1.rgb / ghost1.a, 0.0, 1.0) : vec3(0.0);
  vec3 g2Straight = ghost2.a > 0.0001 ? clamp(ghost2.rgb / ghost2.a, 0.0, 1.0) : vec3(0.0);

  float g2A = ghost2.a * uGhost2Alpha;
  float g1A = ghost1.a * uGhost1Alpha;

  vec3 premul = g2Straight * g2A;
  premul = g1Straight * g1A + premul * (1.0 - g1A);
  premul = mainStraight * mainSample.a + premul * (1.0 - mainSample.a);

  float outAlpha = clamp(1.0 - (1.0 - g2A) * (1.0 - g1A) * (1.0 - mainSample.a), 0.0, 1.0);
  gl_FragColor = vec4(premul, outAlpha);
}
`;

function createSolidTexture(): THREE.DataTexture {
  const data = new Uint8Array([BYTE_MAX, BYTE_MAX, BYTE_MAX, BYTE_MAX]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function getColorFromParams(
  colors: Record<string, RgbaFloatColor> | undefined,
  key: string,
  fallback: THREE.Color,
): THREE.Color {
  const c = colors?.[key];
  if (!c) return fallback.clone();
  return new THREE.Color(c.R, c.G, c.B);
}

function getScalarFromParams(
  scalars: Record<string, number> | undefined,
  key: string,
  fallback: number,
): number {
  const v = scalars?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

const MSAA_TARGET_SAMPLES = 4;
const PROJECT_HALF = 1 / 2;
const tmpProjectedPoint = new THREE.Vector3();

/** Project a 3D world-space point through `cam` into `width x height` Y-down logical canvas coordinates. */
export function projectWorldPointToCanvas(
  worldPoint: THREE.Vector3,
  cam: THREE.Camera,
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0,
): { readonly x: number; readonly y: number } | null {
  tmpProjectedPoint.copy(worldPoint).project(cam);
  if (tmpProjectedPoint.z < -1 || tmpProjectedPoint.z > 1) {
    return null;
  }
  return {
    x: (tmpProjectedPoint.x + 1) * PROJECT_HALF * width + offsetX,
    y: (1 - tmpProjectedPoint.y) * PROJECT_HALF * height + offsetY,
  };
}

export function resolveCaptureMsaaSamples(
  renderer: Pick<THREE.WebGLRenderer, 'capabilities'> | undefined,
): number {
  const caps = renderer?.capabilities as { isWebGL2?: boolean; maxSamples?: number } | undefined;
  if (!caps?.isWebGL2) return 0;
  const maxSamples = typeof caps.maxSamples === 'number' ? caps.maxSamples : MSAA_TARGET_SAMPLES;
  return Math.max(0, Math.min(MSAA_TARGET_SAMPLES, maxSamples));
}

function createRenderTarget(
  width: number,
  height: number,
  depthBuffer: boolean,
  samples = 0,
): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer,
    stencilBuffer: false,
    ...(samples > 0 ? { samples } : {}),
  });
}

/**
 * 3D capture target (`RT_UI_CampSceneCapture2D` / foreground bones). Depth is only used while the
 * character is drawn; nothing samples it afterwards, so the MSAA resolve blits colour only. Resolving
 * depth too doubled the per-frame resolve cost on integrated GPUs.
 */
export function createCaptureRenderTarget(
  width: number,
  height: number,
  samples: number,
): THREE.WebGLRenderTarget {
  const target = createRenderTarget(width, height, true, samples);
  target.resolveDepthBuffer = false;
  target.resolveStencilBuffer = false;
  return target;
}

export interface CharacterAssetPool {
  loadGltf(url: string): Promise<GLTF>;
  loadTexture(url: string): Promise<THREE.Texture>;
  prefetchCharacter(id: CharacterId, preferredCostume?: string): Promise<void>;
  clear(): void;
}

const sharedGltfLoader = new GLTFLoader();
const sharedTextureLoader = new THREE.TextureLoader();
const sharedGltfCache = new Map<string, Promise<GLTF>>();
const sharedTextureCache = new Map<string, Promise<THREE.Texture>>();
const sharedLoadedTextures = new Set<THREE.Texture>();

/** Module-level shared 3D GLTF & Texture pool so each character/Persona asset is fetched & parsed at most once. */
export const characterAssetPool: CharacterAssetPool = {
  loadGltf(url: string): Promise<GLTF> {
    let cached = sharedGltfCache.get(url);
    if (!cached) {
      cached = sharedGltfLoader.loadAsync(url).catch((err) => {
        sharedGltfCache.delete(url);
        throw err;
      });
      sharedGltfCache.set(url, cached);
    }
    return cached;
  },
  loadTexture(url: string): Promise<THREE.Texture> {
    let cached = sharedTextureCache.get(url);
    if (!cached) {
      cached = loadTextureImage(url)
        .then((img) => {
          if (img) {
            const tex = new THREE.Texture(img);
            tex.flipY = false;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.needsUpdate = true;
            sharedLoadedTextures.add(tex);
            queueTextureUpload(tex);
            return tex;
          }
          return sharedTextureLoader.loadAsync(url).then((tex) => {
            tex.flipY = false;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.needsUpdate = true;
            sharedLoadedTextures.add(tex);
            queueTextureUpload(tex);
            return tex;
          });
        })
        .catch((err) => {
          sharedTextureCache.delete(url);
          throw err;
        });
      sharedTextureCache.set(url, cached);
    }
    return cached;
  },
  async prefetchCharacter(id: CharacterId, preferredCostume?: string): Promise<void> {
    const desc = getCharacterDescriptor(id, preferredCostume);
    const urls = new Set<string>([desc.meshes[desc.masterMeshName].url]);
    for (const partName of desc.partMeshNames) {
      const def = desc.meshes[partName];
      if (def) urls.add(def.url);
    }
    await Promise.all([...urls].map((u) => characterAssetPool.loadGltf(u)));
  },
  clear(): void {
    sharedGltfCache.clear();
    sharedTextureCache.clear();
    for (const tex of sharedLoadedTextures) {
      tex.dispose();
    }
    sharedLoadedTextures.clear();
  },
};

export function createCharaStage(
  renderer: THREE.WebGLRenderer,
  initialScreenId: ScreenId,
  options: CharaStageOptions = {},
): CharaStage {
  const width = options.width ?? meta.logicalWidth;
  const height = options.height ?? meta.logicalHeight;
  const postConfig = buildPostChainConfig(width, height);

  const scene = new THREE.Scene();
  const stageAspect = width / height;
  const stageCamera = new THREE.PerspectiveCamera(
    camera.sceneCapture.fovAngle,
    stageAspect,
    NEAR_CLIP,
    FAR_CLIP,
  );
  stageCamera.zoom = stageAspect;
  stageCamera.updateProjectionMatrix();
  scene.add(stageCamera);

  const captureSamples = resolveCaptureMsaaSamples(renderer);
  const captureTarget = createCaptureRenderTarget(width, height, captureSamples);
  const fgTarget = createCaptureRenderTarget(width, height, captureSamples);
  const gaussMaskTarget = createRenderTarget(width, height, false);
  const outputTarget = createRenderTarget(width, height, false);

  const solidWhiteTex = createSolidTexture();
  const managedMaterials = new Set<THREE.Material>();
  const statusGlassMaterials = new Set<THREE.ShaderMaterial>();
  let activeStatusGlassTex: THREE.Texture | null = null;
  const activeStatusGlassTint = new THREE.Color(1, 1, 1);
  let activeStatusGlassBlackFloor = 0;
  let activeStatusGlassSoftEdge = 0;

  const postQuadGeom = new THREE.PlaneGeometry(2, 2);
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const gaussMaskMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uSourceTex: { value: captureTarget.texture },
      uTexelSize: { value: new THREE.Vector2(1 / width, 1 / height) },
      uGaussScale: { value: postConfig.gaussMask.scale },
    },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: GAUSS_MASK_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });
  const gaussMaskScene = new THREE.Scene();
  gaussMaskScene.add(new THREE.Mesh(postQuadGeom, gaussMaskMaterial));

  const bgRgb = postConfig.captureTarget.bgColorRgb;
  const heroBlurMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uCaptureTex: { value: captureTarget.texture },
      uMaskTex: { value: gaussMaskTarget.texture },
      uGhost1OffsetUv: {
        value: new THREE.Vector2(postConfig.heroBlur.passes[0].offsetPx / width, 0),
      },
      uGhost1Alpha: { value: postConfig.heroBlur.passes[0].alphaByte / BYTE_MAX },
      uGhost2OffsetUv: {
        value: new THREE.Vector2(postConfig.heroBlur.passes[1].offsetPx / width, 0),
      },
      uGhost2Alpha: { value: postConfig.heroBlur.passes[1].alphaByte / BYTE_MAX },
      uBgColor: {
        value: new THREE.Color().setRGB(bgRgb[0], bgRgb[1], bgRgb[2], THREE.SRGBColorSpace),
      },
    },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: HERO_BLUR_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });
  const heroBlurScene = new THREE.Scene();
  heroBlurScene.add(new THREE.Mesh(postQuadGeom, heroBlurMaterial));

  let currentScreenId: ScreenId = initialScreenId;
  let overrideLookAdjustKey: CampCharaKey | null = options.lookAdjustKey ?? null;
  let themeOverride: CharaThemeOverride | null = null;
  let accessoriesEnabled = false;
  let primaryRequestedPlayerId: CharacterId | null = null;
  let currentCharacterId: CharacterId | null = null;
  let currentDescriptor: CharacterDescriptor | null = null;
  let currentAnimId: AnimId | null = null;
  let currentAnimDef: AnimDef | null = null;
  /** Clip on screen; differs from currentAnimId while the next clip is still loading. */
  let activeAnimId: AnimId | null = null;
  const campShaderCfg = getCampShaderConfig();
  const itemSilCfg = getItemSilhouetteShaderConfig();
  let currentStartFrame = 0;
  let activeRoot: THREE.Group | null = null;
  let activeMixer: THREE.AnimationMixer | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  let validNodeNames = new Set<string>();
  let activeRestPositions = new Map<string, THREE.Vector3>();
  let pc0051RestPositions: Map<string, THREE.Vector3> | null = null;
  const clipCache = new Map<string, THREE.AnimationClip>();
  /** Raw clips already loaded, so a clip change can take effect in the frame that asks for it. */
  const loadedClips = new Map<string, THREE.AnimationClip>();
  let loadGeneration = 0;
  let animGeneration = 0;
  let disposed = false;
  let backdropTexture: THREE.Texture | null = null;
  let backdropIsLinear = false;
  const backdropOffsetPxVec = new THREE.Vector2(0, 0);
  let viewFraming: { x: number; y: number; width: number; height: number } | null = null;
  const tmpBoneWorldPos = new THREE.Vector3();
  let heroBlurStrength = options.heroBlurStrength ?? 0;
  let renderMode: CharaRenderMode = options.renderMode ?? 'default';
  const viewportSizeVec = new THREE.Vector2(width, height);
  // MB_CH_CaBaOp sphere-normal bounds. Every PC part component has bUseAttachParentBound (BP_CampCharaModel),
  // so all parts share the bounds of the base skeleton mesh shifted by the root bone translation.
  const sphereCenterVec = new THREE.Vector3();
  const sphereExtentVec = new THREE.Vector3();
  let activeBoundsMesh: THREE.SkinnedMesh | null = null;
  let activeBoundsBox: THREE.Box3 | null = null;
  let activeRootBone: THREE.Bone | null = null;
  let activeRootRest: THREE.Vector3 | null = null;
  const tmpRootNow = new THREE.Vector3();
  const tmpRootRest = new THREE.Vector3();

  const savedClearColor = new THREE.Color();
  const transparentBlackClear = new THREE.Color(0, 0, 0);
  const whiteColor = new THREE.Color(1, 1, 1);
  const darkLineColor = new THREE.Color(0, 0, 0);
  const bgClearColor = new THREE.Color().setRGB(
    bgRgb[0],
    bgRgb[1],
    bgRgb[2],
    THREE.SRGBColorSpace,
  );

  function loadGltfCached(url: string): Promise<GLTF> {
    return characterAssetPool.loadGltf(url);
  }

  function loadTextureCached(url: string): Promise<THREE.Texture> {
    return characterAssetPool.loadTexture(url);
  }

  function resolveCampLightOffsetView(
    colors: Record<string, RgbaFloatColor> | undefined,
    screenId: ScreenId,
  ): THREE.Vector3 {
    if (campShaderCfg.lightOffsetSource === 'lookAdjust') {
      return ueViewOffsetToThreeView(lookAdjust.lightVecOffsets[SCREEN_TO_LIGHT_OFFSET[screenId]]);
    }
    const c = colors?.LightVectorOffset;
    return c ? ueViewOffsetToThreeView(c) : new THREE.Vector3();
  }

  function updateCampSphereBounds(): void {
    if (!activeBoundsMesh || !activeBoundsBox) {
      sphereExtentVec.set(0, 0, 0);
      return;
    }
    const delta = new THREE.Vector3();
    if (activeRootBone && activeRootRest && activeRootBone.parent) {
      activeRootBone.getWorldPosition(tmpRootNow);
      tmpRootRest.copy(activeRootRest);
      activeRootBone.parent.localToWorld(tmpRootRest);
      activeBoundsMesh.worldToLocal(tmpRootNow);
      activeBoundsMesh.worldToLocal(tmpRootRest);
      delta.subVectors(tmpRootNow, tmpRootRest);
    }
    const { center, extent } = campSphereBoundsWorld(activeBoundsBox, delta, activeBoundsMesh.matrixWorld);
    sphereCenterVec.copy(center);
    sphereExtentVec.copy(extent);
  }

  function resolveLightDirection(screenId: ScreenId): THREE.Vector3 {
    if (screenId === 'equip') {
      const lp = getCampCharaAdjustForScreen('equip', overrideLookAdjustKey).LightPosition;
      const equipDir = new THREE.Vector3(lp.Y, lp.Z, -lp.X);
      if (equipDir.lengthSq() > 0) {
        return equipDir.normalize();
      }
    }
    const ofsKey = SCREEN_TO_LIGHT_OFFSET[screenId];
    const ofs = lookAdjust.lightVecOffsets[ofsKey];
    const dir = new THREE.Vector3(ofs.R, ofs.B, 1 + ofs.G);
    if (dir.lengthSq() <= 0) {
      return new THREE.Vector3(0, 0, 1);
    }
    return dir.normalize();
  }

  function buildMaterialForPrimitive(
    matName: string,
    origMaterial: THREE.Material,
    personaEnv?: PersonaCameraConfig['environment'],
    pendingTextures?: Promise<unknown>[],
    ownerCharacterId?: CharacterId | null,
  ): THREE.Material {
    const custom = options.resolveMaterial?.(matName, origMaterial);
    if (custom) {
      return custom;
    }

    const cls = classifyCampMaterial(matName, ownerCharacterId);
    const record = materials[matName] as MaterialRecord | undefined;
    const colors = record?.parameters?.colors;
    const scalars = record?.parameters?.scalars;
    const textures = record?.parameters?.textures;

    if (cls.isOutline) {
      const outlineRecord = record ?? (materials.MI_PC0051_OlOpCamp as MaterialRecord | undefined);
      const oColors = colors ?? outlineRecord?.parameters?.colors;
      const oScalars = scalars ?? outlineRecord?.parameters?.scalars;
      const lineCol = themeOverride?.outlineColor
        ? new THREE.Color(...themeOverride.outlineColor)
        : getColorFromParams(oColors, 'FillColor', darkLineColor);
      const nearWidth = getScalarFromParams(oScalars, 'LineWidthNear', 1) / CM_PER_METER;
      const farWidth = getScalarFromParams(oScalars, 'LineWidthFar', 1) / CM_PER_METER;
      const outlineMat = new THREE.ShaderMaterial({
        uniforms: {
          uLineWidthNear: { value: nearWidth },
          uLineWidthFar: { value: farWidth },
          uBaseLineWidth: { value: new THREE.Vector2(nearWidth, farWidth) },
          uOutlineSign: { value: cls.outlineSign },
          uLineColor: { value: lineCol },
          uLineExact: { value: 0 },
          uBaseLineColor: { value: getColorFromParams(oColors, 'FillColor', darkLineColor) },
          uItemSkinCobalt: { value: new THREE.Color(...itemSilCfg.skinCobalt) },
          uItemSkinFall: { value: new THREE.Vector3(...itemSilCfg.skinFall) },
          uBackdropOffsetPx: { value: backdropOffsetPxVec },
          uViewportSize: { value: viewportSizeVec },
          uItemSilMode: { value: renderMode === 'itemSilhouette' ? 1 : 0 },
          uFgMaskOnly: { value: 0 },
          uSuppressCollarOutline: { value: currentScreenId === 'stats' ? 1 : 0 },
        },
        vertexShader: OUTLINE_VERTEX_SHADER,
        fragmentShader: OUTLINE_FRAGMENT_SHADER,
        side: cls.outlineSide,
        depthTest: true,
        depthWrite: true,
      });
      managedMaterials.add(outlineMat);
      return outlineMat;
    }

    if (matName.includes('CaFiOpTxRs')) {
      const glassMat = new THREE.ShaderMaterial({
        uniforms: {
          uGlassMap: { value: activeStatusGlassTex ?? solidWhiteTex },
          uHasGlassMap: { value: activeStatusGlassTex ? 1 : 0 },
          uGlassTint: { value: activeStatusGlassTint.clone() },
          uFillColor: { value: getColorFromParams(colors, 'FillColor', whiteColor) },
          uBlackFloor: { value: activeStatusGlassBlackFloor },
          uSoftEdge: { value: activeStatusGlassSoftEdge },
          uFgMaskOnly: { value: 0 },
        },
        vertexShader: GLASS_3D_VERTEX_SHADER,
        fragmentShader: GLASS_3D_FRAGMENT_SHADER,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: true,
        transparent: false,
      });
      managedMaterials.add(glassMat);
      statusGlassMaterials.add(glassMat);
      return glassMat;
    }

    const screenFill = getFillColorForScreen(currentScreenId);
    const campChara = getCampCharaAdjustForScreen(currentScreenId, overrideLookAdjustKey);
    const campSkinRef = (materials.MI_PC0051_F000_00_CaBaOp as MaterialRecord | undefined)?.parameters?.colors;
    let lightColor = getColorFromParams(colors, 'LightColor', whiteColor);
    let shadowColor =
      cls.campConvertMode >= 2 && !colors?.ShadowColor
        ? getColorFromParams(campSkinRef, 'ShadowColor', whiteColor)
        : getColorFromParams(colors, 'ShadowColor', whiteColor);
    let shadow2Color = getColorFromParams(colors, 'Shadow2Color', shadowColor);

    if (personaEnv) {
      for (const vp of personaEnv.VectorParameters) {
        if (vp.ParameterName === 'LightColor') {
          lightColor = new THREE.Color(vp.DefaultValue.R, vp.DefaultValue.G, vp.DefaultValue.B);
        } else if (vp.ParameterName === 'ShadowColor') {
          shadowColor = new THREE.Color(vp.DefaultValue.R, vp.DefaultValue.G, vp.DefaultValue.B);
          shadow2Color = shadowColor.clone();
        }
      }
    }

    const fillColor = getColorFromParams(colors, 'FillColor', whiteColor);
    // Footage shows the evoker with its raw FillColor values on screen, i.e. without the usual sRGB encode.
    if (campShaderCfg.rawDisplayFillMaterials.includes(matName)) fillColor.convertSRGBToLinear();
    const shadowDesat = getScalarFromParams(
      scalars,
      'ShadowColorDesaturation',
      campShaderCfg.shadowDesaturation,
    );

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColorMap: { value: solidWhiteTex },
        uHasColorMap: { value: 0 },
        uShadowMap: { value: solidWhiteTex },
        uHasShadowMap: { value: 0 },
        uBackdropTex: { value: backdropTexture ?? solidWhiteTex },
        uHasBackdrop: { value: backdropTexture ? 1 : 0 },
        uBackdropIsLinear: { value: backdropIsLinear ? 1 : 0 },
        uBackdropOffsetPx: { value: backdropOffsetPxVec },
        uViewportSize: { value: viewportSizeVec },
        uLightColor: { value: lightColor },
        uShadowColor: { value: shadowColor },
        uShadow2Color: { value: shadow2Color },
        uFillColor: { value: fillColor },
        uEnvFillColor: { value: new THREE.Color(screenFill.R, screenFill.G, screenFill.B) },
        uSilhouetteBgColor: { value: bgClearColor.clone() },
        uLightDir: { value: resolveLightDirection(currentScreenId) },
        uToonThreshold: { value: getScalarFromParams(scalars, 'ToonThreshold_TS', 0) },
        uToonSoftness: { value: getScalarFromParams(scalars, 'ToonSoftness_TS', ONE_THIRD) },
        uToon2Softness: { value: getScalarFromParams(scalars, 'Toon2Softness_TS', ONE_THIRD) },
        uCelStepEdge: { value: campShaderCfg.celStepEdge },
        uShadeAlphaCeil: { value: campShaderCfg.shadeAlphaCeil },
        uSphereCenter: { value: sphereCenterVec },
        uSphereExtent: { value: sphereExtentVec },
        uSphereNormalToon: { value: getScalarFromParams(scalars, 'SphereNormal_Toon', 0) },
        uDownwardOffset: {
          value: getScalarFromParams(scalars, 'DownwardVectorOffset_SpN', 0) * campShaderCfg.downwardOffsetScale,
        },
        uHeightOffset: { value: getScalarFromParams(scalars, 'HeightOffset_SpN', 0) / CM_PER_METER },
        uSphereFlattenBias: { value: campShaderCfg.sphereFlattenBias },
        uToonDarkness: { value: getScalarFromParams(scalars, 'ToonDarkness_TS', 0) },
        uBaseSoftness: { value: getScalarFromParams(scalars, 'BaseSoftness_TS', 0) },
        uSoftnessFloor: { value: campShaderCfg.preshaderSoftnessFloor },
        uLightOffsetView: { value: resolveCampLightOffsetView(colors, currentScreenId) },
        uShadowDesaturation: { value: shadowDesat },
        uPaintIntensity: { value: getScalarFromParams(scalars, 'PaintIntensity_TS', QUARTER) },
        uIsSilhouette: { value: cls.isSilhouette ? 1 : 0 },
        uIsFillOnly: { value: cls.isFillOnly ? 1 : 0 },
        uIsEye: { value: cls.isEye ? 1 : 0 },
        uIsPersona: { value: personaEnv ? 1 : 0 },
        uPersonaStatus: { value: options.personaCaptureMode === 'status' ? 1 : 0 },
        uCampConvertMode: { value: cls.campConvertMode },
        uFCampDarkLumaMax: { value: campShaderCfg.fCamp.darkLumaMax },
        uFCampBrightLumaMin: { value: campShaderCfg.fCamp.brightLumaMin },
        uFCampLowSatMax: { value: campShaderCfg.fCamp.lowSatMax },
        uFCampAccentSatMin: { value: campShaderCfg.fCamp.accentSatMin },
        uFCampInkLow: { value: campShaderCfg.fCamp.inkLumaLow },
        uFCampInkHigh: { value: campShaderCfg.fCamp.inkLumaHigh },
        uFCampInkMin: { value: campShaderCfg.fCamp.inkMinVal },
        uItemSilMode: { value: renderMode === 'itemSilhouette' ? 1 : 0 },
        uItemSkinCobalt: { value: new THREE.Color(...itemSilCfg.skinCobalt) },
        uItemHairCobalt: { value: new THREE.Color(...itemSilCfg.hairCobalt) },
        uItemFall: { value: new THREE.Vector3(...itemSilCfg.fall) },
        uItemSkinFall: { value: new THREE.Vector3(...itemSilCfg.skinFall) },
        uItemBackdropMix: { value: itemSilCfg.backdropMix },
        uGradColorA: {
          value: new THREE.Color(
            campChara.GradationColorA.R,
            campChara.GradationColorA.G,
            campChara.GradationColorA.B,
          ),
        },
        uGradColorB: {
          value: new THREE.Color(
            campChara.GradationColorB.R,
            campChara.GradationColorB.G,
            campChara.GradationColorB.B,
          ),
        },
        uGradOff: { value: campChara.GradationOFF },
        uStatusPureCutout: { value: currentScreenId === 'stats' ? 1 : 0 },
        uSystemPureCutout: { value: isPureCutoutScreen(currentScreenId) ? 1 : 0 },
        uEquipPureCutout: { value: currentScreenId === 'equip' ? 1 : 0 },
        uRimColor: {
          value: new THREE.Color(
            campChara.RimLightColor.R,
            campChara.RimLightColor.G,
            campChara.RimLightColor.B,
          ),
        },
        uSphereColor: {
          value: new THREE.Vector4(
            campChara.SphereColor.R,
            campChara.SphereColor.G,
            campChara.SphereColor.B,
            campChara.SphereColor.A,
          ),
        },
        uSpherePos: { value: new THREE.Vector2(campChara.SpherePos.X, campChara.SpherePos.Y) },
        uSphereRadius: { value: campChara.SphereRadius },
        uSphereHardness: { value: campChara.ShpereHardness },
        uRtShadowBlend: { value: campChara.RTShadowColor_Blend },
        uFgMaskOnly: { value: 0 },
      },
      vertexShader: TOON_VERTEX_SHADER,
      fragmentShader: TOON_FRAGMENT_SHADER,
    });
    managedMaterials.add(mat);

    const texUePath =
      textures?.ColorTex ??
      Object.entries(textures ?? {}).find(([k]) => k.startsWith('T_PC') || k.startsWith('T_Ps'))?.[1];
    const texKey = texUePath ? ueContentPathToAssetKey(texUePath) : null;
    if (texKey && texKey in assets) {
      const texPromise = loadTextureCached(assets[texKey]).then((tex) => {
        if (!disposed) {
          mat.uniforms.uColorMap.value = tex;
          mat.uniforms.uHasColorMap.value = 1;
          mat.needsUpdate = true;
        }
      });
      pendingTextures?.push(texPromise);
    }

    const useShadowTex = !colors?.ShadowColor && typeof textures?.ShadowColorTex === 'string';
    const shKey = useShadowTex ? ueContentPathToAssetKey(textures.ShadowColorTex) : null;
    if (shKey && shKey in assets) {
      const shPromise = loadTextureCached(assets[shKey]).then((tex) => {
        if (!disposed) {
          mat.uniforms.uShadowMap.value = tex;
          mat.uniforms.uHasShadowMap.value = 1;
          mat.needsUpdate = true;
        }
      });
      pendingTextures?.push(shPromise);
    }

    return mat;
  }

  function applyStageTransformAndCamera(): void {
    const desc = currentDescriptor;
    if (desc?.kind === 'persona') {
      const mode =
        options.personaCaptureMode ?? (currentScreenId === 'persona' ? 'list' : 'status');
      const pCfg = getPersonaCameraConfig(desc.id as PersonaId, mode);
      stageCamera.fov = pCfg.fov;
      stageCamera.zoom = 1;
      stageCamera.position.set(0, 0, 0);
      stageCamera.rotation.set(0, 0, 0);
      stageCamera.updateProjectionMatrix();

      if (activeRoot) {
        activeRoot.position.set(
          pCfg.location.Y / CM_PER_METER,
          pCfg.location.Z / CM_PER_METER,
          -pCfg.location.X / CM_PER_METER,
        );
        activeRoot.rotation.set(
          THREE.MathUtils.degToRad(pCfg.rotation.Pitch + pCfg.rotationOffset.X),
          THREE.MathUtils.degToRad(-pCfg.rotation.Yaw + pCfg.rotationOffset.Y),
          THREE.MathUtils.degToRad(pCfg.rotation.Roll + pCfg.rotationOffset.Z),
        );
      }
      return;
    }

    const sCfg = getScreenCameraConfig(currentScreenId);
    stageCamera.fov = sCfg.fov;
    stageCamera.zoom = stageAspect;
    stageCamera.position.set(
      sCfg.cameraPos.X / CM_PER_METER,
      sCfg.cameraPos.Z / CM_PER_METER,
      -sCfg.cameraPos.Y / CM_PER_METER,
    );
    stageCamera.rotation.set(
      THREE.MathUtils.degToRad(sCfg.cameraRot.Pitch),
      THREE.MathUtils.degToRad(-sCfg.cameraRot.Yaw),
      THREE.MathUtils.degToRad(sCfg.cameraRot.Roll),
    );
    if (viewFraming) {
      // three derives the aspect from fullWidth/fullHeight once a view is set, so keep the stage's own ratio.
      stageCamera.setViewOffset(
        stageAspect,
        1,
        viewFraming.x * stageAspect,
        viewFraming.y,
        viewFraming.width * stageAspect,
        viewFraming.height,
      );
    } else {
      stageCamera.clearViewOffset();
    }
    stageCamera.updateProjectionMatrix();

    if (activeRoot) {
      activeRoot.position.set(
        sCfg.charaPos.X / CM_PER_METER,
        sCfg.charaPos.Z / CM_PER_METER,
        -sCfg.charaPos.Y / CM_PER_METER,
      );
      activeRoot.rotation.set(
        THREE.MathUtils.degToRad(sCfg.charaRot.Pitch),
        THREE.MathUtils.degToRad(-sCfg.charaRot.Yaw),
        THREE.MathUtils.degToRad(sCfg.charaRot.Roll),
      );
    }

    const lightDir = resolveLightDirection(currentScreenId);
    const fill = getFillColorForScreen(currentScreenId);
    const campChara = getCampCharaAdjustForScreen(currentScreenId, overrideLookAdjustKey);
    for (const mat of managedMaterials) {
      if (!(mat instanceof THREE.ShaderMaterial)) continue;
      if (mat.uniforms.uItemSilMode) {
        mat.uniforms.uItemSilMode.value = renderMode === 'itemSilhouette' ? 1 : 0;
      }
      if (mat.uniforms.uLightOffsetView && campShaderCfg.lightOffsetSource === 'lookAdjust') {
        (mat.uniforms.uLightOffsetView.value as THREE.Vector3).copy(
          resolveCampLightOffsetView(undefined, currentScreenId),
        );
      }
      if (mat.uniforms.uLightDir) {
        (mat.uniforms.uLightDir.value as THREE.Vector3).copy(lightDir);
        if (mat.uniforms.uEnvFillColor) {
          if (themeOverride?.envFillColor) {
            (mat.uniforms.uEnvFillColor.value as THREE.Color).setRGB(...themeOverride.envFillColor);
          } else {
            (mat.uniforms.uEnvFillColor.value as THREE.Color).setRGB(fill.R, fill.G, fill.B);
          }
        }
        if (mat.uniforms.uBackdropTex) {
          mat.uniforms.uBackdropTex.value = backdropTexture ?? solidWhiteTex;
          mat.uniforms.uHasBackdrop.value = backdropTexture ? 1 : 0;
          mat.uniforms.uBackdropIsLinear.value = backdropIsLinear ? 1 : 0;
        }
        if (mat.uniforms.uGradColorA) {
          if (themeOverride?.gradColorA) {
            (mat.uniforms.uGradColorA.value as THREE.Color).setRGB(...themeOverride.gradColorA);
          } else {
            (mat.uniforms.uGradColorA.value as THREE.Color).setRGB(
              campChara.GradationColorA.R,
              campChara.GradationColorA.G,
              campChara.GradationColorA.B,
            );
          }
          if (themeOverride?.gradColorB) {
            (mat.uniforms.uGradColorB.value as THREE.Color).setRGB(...themeOverride.gradColorB);
          } else {
            (mat.uniforms.uGradColorB.value as THREE.Color).setRGB(
              campChara.GradationColorB.R,
              campChara.GradationColorB.G,
              campChara.GradationColorB.B,
            );
          }
          mat.uniforms.uGradOff.value = campChara.GradationOFF;
          if (themeOverride?.rimColor) {
            (mat.uniforms.uRimColor.value as THREE.Color).setRGB(...themeOverride.rimColor);
          } else {
            (mat.uniforms.uRimColor.value as THREE.Color).setRGB(
              campChara.RimLightColor.R,
              campChara.RimLightColor.G,
              campChara.RimLightColor.B,
            );
          }
          (mat.uniforms.uSphereColor.value as THREE.Vector4).set(
            campChara.SphereColor.R,
            campChara.SphereColor.G,
            campChara.SphereColor.B,
            campChara.SphereColor.A,
          );
          (mat.uniforms.uSpherePos.value as THREE.Vector2).set(
            campChara.SpherePos.X,
            campChara.SpherePos.Y,
          );
          mat.uniforms.uSphereRadius.value = campChara.SphereRadius;
          mat.uniforms.uSphereHardness.value = campChara.ShpereHardness;
          mat.uniforms.uRtShadowBlend.value = campChara.RTShadowColor_Blend;
          if (mat.uniforms.uStatusPureCutout) {
            mat.uniforms.uStatusPureCutout.value = currentScreenId === 'stats' ? 1 : 0;
          }
          if (mat.uniforms.uSystemPureCutout) {
            mat.uniforms.uSystemPureCutout.value = isPureCutoutScreen(currentScreenId) ? 1 : 0;
          }
          if (mat.uniforms.uEquipPureCutout) {
            mat.uniforms.uEquipPureCutout.value = currentScreenId === 'equip' ? 1 : 0;
          }
        }
      }
      if (mat.uniforms.uSuppressCollarOutline) {
        mat.uniforms.uSuppressCollarOutline.value = currentScreenId === 'stats' ? 1 : 0;
      }
      if (mat.uniforms.uLineColor && mat.uniforms.uBaseLineColor) {
        // DT_CampParamCommon Edit_<screen>_FillColor / Near / Far: contour colour and width belong to the screen.
        const exactLine = !themeOverride?.outlineColor && EXACT_CONTOUR_SCREENS.has(currentScreenId);
        const contour = SCREEN_CONTOUR_WIDTH_CM[currentScreenId];
        const baseWidth = mat.uniforms.uBaseLineWidth.value as THREE.Vector2;
        mat.uniforms.uLineWidthNear.value = contour ? contour.near / CM_PER_METER : baseWidth.x;
        mat.uniforms.uLineWidthFar.value = contour ? contour.far / CM_PER_METER : baseWidth.y;
        mat.uniforms.uLineExact.value = exactLine ? 1 : 0;
        if (exactLine) {
          const fill = getFillColorForScreen(currentScreenId);
          (mat.uniforms.uLineColor.value as THREE.Color).setRGB(fill.R, fill.G, fill.B);
        } else if (themeOverride?.outlineColor) {
          (mat.uniforms.uLineColor.value as THREE.Color).setRGB(...themeOverride.outlineColor);
        } else {
          (mat.uniforms.uLineColor.value as THREE.Color).copy(
            mat.uniforms.uBaseLineColor.value as THREE.Color,
          );
        }
      }
    }
  }

  function syncManagedUniformsOnly(): void {
    const hasBg = backdropTexture ? 1 : 0;
    const isLin = backdropIsLinear ? 1 : 0;
    const texVal = backdropTexture ?? solidWhiteTex;
    const itemSil = renderMode === 'itemSilhouette' ? 1 : 0;
    for (const mat of managedMaterials) {
      if (!(mat instanceof THREE.ShaderMaterial)) continue;
      if (mat.uniforms.uBackdropTex) {
        mat.uniforms.uBackdropTex.value = texVal;
        mat.uniforms.uHasBackdrop.value = hasBg;
        mat.uniforms.uBackdropIsLinear.value = isLin;
      }
      if (mat.uniforms.uItemSilMode) {
        mat.uniforms.uItemSilMode.value = itemSil;
      }
    }
  }

  function clearActiveCharacter(): void {
    if (activeAction) {
      activeAction.stop();
      activeAction = null;
    }
    if (activeMixer) {
      activeMixer.stopAllAction();
      activeMixer = null;
    }
    if (activeRoot) {
      scene.remove(activeRoot);
      activeRoot = null;
    }
  }

  let activeFgMaskKey = '';

  function ensureZeroFgMaskAttribute(geom: THREE.BufferGeometry): THREE.BufferAttribute {
    const existing = geom.getAttribute('aFgBoneMask');
    if (existing instanceof THREE.BufferAttribute) {
      return existing;
    }
    const posAttr = geom.getAttribute('position');
    const count = posAttr ? posAttr.count : 0;
    const attr = new THREE.BufferAttribute(new Float32Array(count), 1);
    geom.setAttribute('aFgBoneMask', attr);
    return attr;
  }

  function ensureOutlineWeightAttribute(geom: THREE.BufferGeometry): void {
    if (geom.getAttribute('aOutlineWeight')) return;
    const posAttr = geom.getAttribute('position');
    const count = posAttr ? posAttr.count : 0;
    const weights = new Float32Array(count);
    const src = geom.getAttribute('_ue_color_0') ?? geom.getAttribute('_UE_COLOR_0');
    if (src) {
      for (let i = 0; i < count; i += 1) {
        const raw = src.getX(i);
        weights[i] = src.normalized ? raw * 2 : (raw > 1 ? (raw / BYTE_MAX) * 2 : raw * 2);
      }
    } else {
      weights.fill(1);
    }
    geom.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weights, 1));
  }

  function ensureCollarOutlineMaskAttribute(mesh: THREE.Mesh): void {
    const geom = mesh.geometry;
    if (geom.getAttribute('aCollarOutlineMask')) return;
    const posAttr = geom.getAttribute('position');
    const count = posAttr ? posAttr.count : 0;
    const mask = new Float32Array(count);
    const bodyCollarPrefixes = [
      'Jnt_C_Neck',
      'Jnt_C_Spine_02',
      'Jnt_C_Spine_01',
      'Jnt_L_Clavicle',
      'Jnt_R_Clavicle',
    ];
    const threshold = 1 / 2;
    if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
      const isFaceMesh = mesh.skeleton.bones.some((b) => b.name.startsWith('Jnt_C_Jaw'));
      const collarPrefixes = isFaceMesh ? bodyCollarPrefixes : [...bodyCollarPrefixes, 'Jnt_C_Head'];
      const isCollarBone = mesh.skeleton.bones.map((b) =>
        collarPrefixes.some((prefix) => b.name.startsWith(prefix)),
      );
      const skinIdx = geom.getAttribute('skinIndex');
      const skinWt = geom.getAttribute('skinWeight');
      if (skinIdx && skinWt) {
        for (let v = 0; v < count; v += 1) {
          let collarWt = 0;
          for (let k = 0; k < 4; k += 1) {
            const boneIdx = Math.round(skinIdx.getComponent(v, k));
            if (isCollarBone[boneIdx]) {
              collarWt += skinWt.getComponent(v, k);
            }
          }
          mask[v] = collarWt >= threshold ? 1 : 0;
        }
      }
    }
    geom.setAttribute('aCollarOutlineMask', new THREE.BufferAttribute(mask, 1));
  }

  function updateForegroundBoneMasks(bonePrefixes: readonly string[]): void {
    if (!activeRoot) return;
    const key = bonePrefixes.join('|');
    if (key === activeFgMaskKey) return;
    activeFgMaskKey = key;
    const fgThreshold = 1 / 2;

    activeRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const geom = obj.geometry;
      const attr = ensureZeroFgMaskAttribute(geom);
      const arr = attr.array as Float32Array;
      arr.fill(0);

      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        const bones = obj.skeleton.bones;
        const isFgBone = bones.map((b) => bonePrefixes.some((prefix) => b.name.startsWith(prefix)));
        const skinIdx = geom.getAttribute('skinIndex');
        const skinWt = geom.getAttribute('skinWeight');
        if (skinIdx && skinWt) {
          for (let v = 0; v < arr.length; v += 1) {
            let fgWeight = 0;
            for (let k = 0; k < 4; k += 1) {
              const boneIdx = Math.round(skinIdx.getComponent(v, k));
              if (isFgBone[boneIdx]) {
                fgWeight += skinWt.getComponent(v, k);
              }
            }
            arr[v] = fgWeight >= fgThreshold ? 1 : 0;
          }
        }
      }
      attr.needsUpdate = true;
    });
  }

  function applyMaterialsToSubtree(
    subtree: THREE.Object3D,
    personaEnv?: PersonaCameraConfig['environment'],
    pendingTextures?: Promise<unknown>[],
    ownerCharacterId?: CharacterId | null,
  ): void {
    subtree.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.frustumCulled = false;
      node.castShadow = false;
      node.receiveShadow = false;
      ensureZeroFgMaskAttribute(node.geometry);
      ensureOutlineWeightAttribute(node.geometry);
      ensureCollarOutlineMaskAttribute(node);

      if (Array.isArray(node.material)) {
        node.material = node.material.map((m) =>
          buildMaterialForPrimitive(m.name, m, personaEnv, pendingTextures, ownerCharacterId),
        );
      } else if (node.material) {
        if (node.material.name === 'MI_CH_Hide' || node.material.name === 'MI_CH_00_MsTr') {
          node.visible = false;
          return;
        }
        node.material = buildMaterialForPrimitive(
          node.material.name,
          node.material,
          personaEnv,
          pendingTextures,
          ownerCharacterId,
        );
      }
    });
  }

  async function syncAccessoriesOnActiveRoot(): Promise<void> {
    if (disposed || !activeRoot || !currentDescriptor) return;
    if (
      !accessoriesEnabled ||
      currentDescriptor.kind !== 'player' ||
      currentDescriptor.id === 'PC0051'
    ) {
      unmountCharacterAccessories(activeRoot);
      return;
    }
    const propDefs = (
      characters as unknown as { props?: Record<string, PropAssetEntry> }
    ).props;
    const pgMeas = measurements['playground-themes'] as
      | { propMounts?: PropMountMap; propBoundsRef?: PropBoundsRef }
      | undefined;
    if (!propDefs || !pgMeas?.propMounts) return;

    const targetCharId = currentDescriptor.id;
    const loadedProps = new Map<string, THREE.Object3D>();
    await Promise.all(
      Object.entries(propDefs).map(async ([key, def]) => {
        const g = await loadGltfCached(def.url);
        loadedProps.set(key, g.scene);
      }),
    );
    if (disposed || !activeRoot || currentDescriptor.id !== targetCharId) return;

    const pendingPropTex: Promise<unknown>[] = [];
    mountCharacterAccessories(
      activeRoot,
      loadedProps,
      pgMeas.propMounts,
      (subtree) => {
        applyMaterialsToSubtree(subtree, undefined, pendingPropTex, 'PC0051');
      },
      pgMeas.propBoundsRef,
    );
    if (pendingPropTex.length > 0) {
      await Promise.all(pendingPropTex);
    }
  }

  async function ensurePc0051RestPositions(): Promise<Map<string, THREE.Vector3>> {
    if (pc0051RestPositions) return pc0051RestPositions;
    const pc0051BaseUrl = characters.players.PC0051.meshes.SK_PC0051_BaseSkelton.url;
    const gltf = await loadGltfCached(pc0051BaseUrl);
    const map = new Map<string, THREE.Vector3>();
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Bone) {
        map.set(obj.name, obj.position.clone());
      }
    });
    pc0051RestPositions = map;
    return map;
  }

  async function loadResolvedCharacter(id: CharacterId): Promise<void> {
    if (disposed) return;
    const gen = ++loadGeneration;
    const desc = getCharacterDescriptor(id, options.costumePart);

    const masterMeshDef = desc.meshes[desc.masterMeshName];
    const [masterGltf] = await Promise.all([
      loadGltfCached(masterMeshDef.url),
      desc.kind === 'player' && id !== 'PC0051' ? ensurePc0051RestPositions() : Promise.resolve(),
    ]);
    if (disposed || gen !== loadGeneration) return;

    const partGltfs =
      desc.kind === 'player'
        ? await Promise.all(desc.partMeshNames.map((name) => loadGltfCached(desc.meshes[name].url)))
        : await Promise.all(
            desc.partMeshNames.slice(1).map((name) => loadGltfCached(desc.meshes[name].url)),
          );
    if (disposed || gen !== loadGeneration) return;

    clearActiveCharacter();
    activeFgMaskKey = '';

    const rootGroup = new THREE.Group();
    rootGroup.name = `CharaStage_${id}`;

    const masterScene = SkeletonUtils.clone(masterGltf.scene);
    const masterBones = new Map<string, THREE.Bone>();
    const nextValidNodes = new Set<string>();
    const nextRestPositions = new Map<string, THREE.Vector3>();
    const nextBounds: { mesh: THREE.SkinnedMesh | null } = { mesh: null };
    masterScene.traverse((obj) => {
      if (obj.name) {
        nextValidNodes.add(obj.name);
      }
      if (obj instanceof THREE.Bone) {
        masterBones.set(obj.name, obj);
        nextRestPositions.set(obj.name, obj.position.clone());
      }
      if (obj instanceof THREE.SkinnedMesh) {
        obj.frustumCulled = false;
        if (desc.kind === 'player') {
          obj.visible = false;
        }
        if (!nextBounds.mesh) {
          nextBounds.mesh = obj;
        }
      }
    });

    const personaEnv =
      desc.kind === 'persona'
        ? getPersonaCameraConfig(
            id as PersonaId,
            options.personaCaptureMode ?? (currentScreenId === 'persona' ? 'list' : 'status'),
          ).environment
        : undefined;

    const pendingTextures: Promise<unknown>[] = [];
    if (desc.kind === 'persona') {
      applyMaterialsToSubtree(masterScene, personaEnv, pendingTextures, id);
    }
    rootGroup.add(masterScene);

    for (const partGltf of partGltfs) {
      const partClone = SkeletonUtils.clone(partGltf.scene);
      partClone.traverse((obj) => {
        if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
          const reboundBones = obj.skeleton.bones.map(
            (b) => masterBones.get(b.name) ?? b,
          );
          const sharedSkeleton = new THREE.Skeleton(reboundBones, obj.skeleton.boneInverses);
          obj.bind(sharedSkeleton, obj.bindMatrix);
        }
      });
      applyMaterialsToSubtree(partClone, personaEnv, pendingTextures, id);
      rootGroup.add(partClone);
    }

    await Promise.all(pendingTextures);
    if (disposed || gen !== loadGeneration) return;

    activeRoot = rootGroup;
    activeBoundsMesh = nextBounds.mesh;
    if (nextBounds.mesh) {
      nextBounds.mesh.geometry.computeBoundingBox();
    }
    activeBoundsBox = nextBounds.mesh?.geometry.boundingBox ?? null;
    activeRootBone = masterBones.get(ROOT_BONE_NAME) ?? null;
    activeRootRest = nextRestPositions.get(ROOT_BONE_NAME)?.clone() ?? null;
    currentCharacterId = id;
    currentDescriptor = desc;
    validNodeNames = nextValidNodes;
    activeRestPositions = nextRestPositions;
    activeAction = null;
    activeMixer = new THREE.AnimationMixer(masterScene);
    scene.add(rootGroup);
    await syncAccessoriesOnActiveRoot();
    if (disposed || gen !== loadGeneration) return;
    applyStageTransformAndCamera();

    if (currentAnimId) {
      await play(currentAnimId, currentStartFrame);
    }
  }

  async function setCharacter(id: CharacterId): Promise<void> {
    if (isPlayerId(id)) {
      primaryRequestedPlayerId = id;
      const pgState = getPlaygroundState();
      if (pgState.active) {
        accessoriesEnabled = pgState.propsEnabled;
        themeOverride = pgState.theme?.chara3d ?? null;
        await loadResolvedCharacter(pgState.characterId);
        return;
      }
    } else {
      primaryRequestedPlayerId = null;
    }
    await loadResolvedCharacter(id);
  }

  function setScreen(screenId: ScreenId): void {
    currentScreenId = screenId;
    applyStageTransformAndCamera();
  }

  function setLookAdjustKey(key: CampCharaKey | null): void {
    overrideLookAdjustKey = key;
    applyStageTransformAndCamera();
  }

  function setThemeOverride(theme: CharaThemeOverride | null): void {
    themeOverride = theme;
    applyStageTransformAndCamera();
  }

  function setAccessoriesEnabled(enabled: boolean): void {
    accessoriesEnabled = enabled;
    void syncAccessoriesOnActiveRoot();
  }

  function setBackdropTexture(tex: THREE.Texture | null, isLinear = false): void {
    backdropTexture = tex;
    backdropIsLinear = isLinear;
    syncManagedUniformsOnly();
  }

  function setBackdropOffsetPx(offsetX: number, offsetY: number): void {
    backdropOffsetPxVec.set(offsetX, offsetY);
  }

  function setStatusGlassTexture(
    tex: THREE.Texture | null,
    opts?: {
      readonly tint?: readonly [number, number, number, number];
      readonly blackFloor?: number;
      readonly softEdge?: number;
    },
  ): void {
    activeStatusGlassTex = tex;
    if (opts?.tint) {
      activeStatusGlassTint.setRGB(opts.tint[0], opts.tint[1], opts.tint[2], THREE.SRGBColorSpace);
    } else {
      activeStatusGlassTint.setRGB(1, 1, 1);
    }
    activeStatusGlassBlackFloor = opts?.blackFloor ?? 0;
    activeStatusGlassSoftEdge = opts?.softEdge ?? 0;
    for (const mat of statusGlassMaterials) {
      mat.uniforms.uGlassMap!.value = activeStatusGlassTex ?? solidWhiteTex;
      mat.uniforms.uHasGlassMap!.value = activeStatusGlassTex ? 1 : 0;
      (mat.uniforms.uGlassTint!.value as THREE.Color).copy(activeStatusGlassTint);
      mat.uniforms.uBlackFloor!.value = activeStatusGlassBlackFloor;
      mat.uniforms.uSoftEdge!.value = activeStatusGlassSoftEdge;
    }
  }

  function setViewFraming(win: { x: number; y: number; width: number; height: number } | null): void {
    viewFraming = win;
    applyStageTransformAndCamera();
  }

  function projectBoneToCanvas(
    boneNames: readonly string[],
    frame?: number,
  ): { readonly x: number; readonly y: number } | null {
    if (!activeRoot || boneNames.length === 0) return null;
    // Pose first: otherwise the point belongs to the frame drawn before this one.
    if (frame !== undefined) stepStageAnimation(frame);
    activeRoot.updateMatrixWorld(true);
    stageCamera.updateMatrixWorld();
    for (const boneName of boneNames) {
      const bone = activeRoot.getObjectByName(boneName);
      if (bone) {
        bone.getWorldPosition(tmpBoneWorldPos);
        return projectWorldPointToCanvas(
          tmpBoneWorldPos,
          stageCamera,
          width,
          height,
          backdropOffsetPxVec.x,
          backdropOffsetPxVec.y,
        );
      }
    }
    return null;
  }

  function setHeroBlurStrength(strength: number): void {
    heroBlurStrength = Math.max(0, Math.min(1, strength));
  }

  function setRenderMode(mode: CharaRenderMode): void {
    renderMode = mode;
    syncManagedUniformsOnly();
  }

  function resolveAnimDef(animId: AnimId): AnimDef | null {
    if (currentDescriptor && animId in currentDescriptor.anims) {
      return currentDescriptor.anims[animId];
    }
    if (currentDescriptor?.kind === 'player' && animId in characters.players.PC0051.anims) {
      return (characters.players.PC0051.anims as Record<string, AnimDef>)[animId];
    }
    return null;
  }

  async function loadRawClip(animId: AnimId, animDef: AnimDef): Promise<THREE.AnimationClip | null> {
    const animGltf = await loadGltfCached(animDef.url);
    const rawClip = animGltf.animations.find((c) => c.name === animId) ?? animGltf.animations[0];
    if (rawClip) loadedClips.set(animDef.url, rawClip);
    return rawClip ?? null;
  }

  /** Action for a clip on the current character; binding a clip is slow, so each is bound once and kept. */
  function bindAction(mixer: THREE.AnimationMixer, rawClip: THREE.AnimationClip): THREE.AnimationAction {
    const cacheKey = `${currentCharacterId ?? 'none'}:${rawClip.uuid}`;
    let preparedClip = clipCache.get(cacheKey);
    if (!preparedClip) {
      const needsRetarget =
        currentDescriptor?.kind === 'player' &&
        currentCharacterId !== 'PC0051' &&
        pc0051RestPositions !== null;
      preparedClip = sanitizeAndRetargetClip(
        rawClip,
        validNodeNames,
        needsRetarget ? pc0051RestPositions! : undefined,
        needsRetarget ? activeRestPositions : undefined,
      );
      clipCache.set(cacheKey, preparedClip);
    }
    return mixer.clipAction(preparedClip);
  }

  function startClip(
    mixer: THREE.AnimationMixer,
    animId: AnimId,
    animDef: AnimDef,
    rawClip: THREE.AnimationClip,
    startFrame: number,
  ): void {
    const nextAction = bindAction(mixer, rawClip);
    currentStartFrame = startFrame;
    currentAnimDef = animDef;
    activeAnimId = animId;
    if (activeAction !== nextAction) {
      activeAction?.stop();
      nextAction.reset();
      nextAction.play();
      activeAction = nextAction;
    }
  }

  async function play(animId: AnimId, startFrame: number): Promise<void> {
    currentAnimId = animId;
    const animDef = resolveAnimDef(animId);
    if (!animDef || !activeMixer) {
      currentStartFrame = startFrame;
      currentAnimDef = animDef;
      return;
    }

    const gen = ++animGeneration;
    // A loaded clip starts in this very frame; waiting even one tick would draw the old clip once more.
    const loaded = loadedClips.get(animDef.url);
    if (loaded) {
      startClip(activeMixer, animId, animDef, loaded, startFrame);
      return;
    }
    const rawClip = await loadRawClip(animId, animDef);
    if (disposed || gen !== animGeneration || !activeMixer || !rawClip) return;
    startClip(activeMixer, animId, animDef, rawClip, startFrame);
  }

  async function prepare(animId: AnimId): Promise<void> {
    const animDef = resolveAnimDef(animId);
    if (!animDef) return;
    const rawClip = loadedClips.get(animDef.url) ?? (await loadRawClip(animId, animDef));
    if (!disposed && activeMixer && rawClip) bindAction(activeMixer, rawClip);
  }

  function stepStageAnimation(frame: number): void {
    if (!activeMixer || !activeAction || !currentAnimDef || !activeAnimId) return;
    activeMixer.setTime(resolveClipTimeSec(activeAnimId, liveFrame(frame), currentStartFrame, currentAnimDef));
    if (activeRootBone) applyUnrealBoneScale(activeRootBone);
  }

  function render(frame: number): THREE.Texture {
    if (disposed) {
      return outputTarget.texture;
    }

    stepStageAnimation(frame);
    if (activeRoot) {
      activeRoot.updateMatrixWorld(true);
    }
    updateCampSphereBounds();

    const prevTarget = renderer.getRenderTarget();
    renderer.getClearColor(savedClearColor);
    const prevAlpha = renderer.getClearAlpha();

    // Pass 1: Render 3D character/Persona into RT_UI_CampSceneCapture2D with ASCM_WriteSceneAlpha.
    // Clear to transparent black so MSAA resolve yields exact premultiplied RGB (straight_rgb * a) with zero edge bleed.
    renderer.setRenderTarget(captureTarget);
    renderer.setClearColor(transparentBlackClear, 0);
    renderer.clear();
    renderer.render(scene, stageCamera);

    if (heroBlurStrength <= 0) {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(savedClearColor, prevAlpha);
      return captureTarget.texture;
    }

    // Pass 2: HeroGaussMask blur pass.
    renderer.setRenderTarget(gaussMaskTarget);
    renderer.setClearColor(bgClearColor, 0);
    renderer.clear();
    renderer.render(gaussMaskScene, postCamera);

    // Pass 3: HeroBlur two-offset ghost composite pass.
    heroBlurMaterial.uniforms.uGhost1Alpha.value =
      (postConfig.heroBlur.passes[0].alphaByte / BYTE_MAX) * heroBlurStrength;
    heroBlurMaterial.uniforms.uGhost2Alpha.value =
      (postConfig.heroBlur.passes[1].alphaByte / BYTE_MAX) * heroBlurStrength;
    renderer.setRenderTarget(outputTarget);
    renderer.setClearColor(bgClearColor, 0);
    renderer.clear();
    renderer.render(heroBlurScene, postCamera);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(savedClearColor, prevAlpha);

    return outputTarget.texture;
  }

  function renderForegroundBones(frame: number, bonePrefixes: readonly string[]): THREE.Texture {
    if (disposed || bonePrefixes.length === 0) {
      return fgTarget.texture;
    }

    stepStageAnimation(frame);
    if (activeRoot) {
      activeRoot.updateMatrixWorld(true);
    }
    updateCampSphereBounds();

    updateForegroundBoneMasks(bonePrefixes);
    for (const mat of managedMaterials) {
      if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uFgMaskOnly) {
        mat.uniforms.uFgMaskOnly.value = 1;
      }
    }

    const prevTarget = renderer.getRenderTarget();
    renderer.getClearColor(savedClearColor);
    const prevAlpha = renderer.getClearAlpha();

    renderer.setRenderTarget(fgTarget);
    renderer.setClearColor(transparentBlackClear, 0);
    renderer.clear();
    renderer.render(scene, stageCamera);

    for (const mat of managedMaterials) {
      if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uFgMaskOnly) {
        mat.uniforms.uFgMaskOnly.value = 0;
      }
    }
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(savedClearColor, prevAlpha);

    return fgTarget.texture;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    unsubPlayground();
    clearActiveCharacter();
    activeFgMaskKey = '';
    captureTarget.dispose();
    fgTarget.dispose();
    gaussMaskTarget.dispose();
    outputTarget.dispose();
    postQuadGeom.dispose();
    gaussMaskMaterial.dispose();
    heroBlurMaterial.dispose();
    solidWhiteTex.dispose();
    for (const mat of managedMaterials) {
      mat.dispose();
    }
    managedMaterials.clear();
    statusGlassMaterials.clear();
  }

  const unsubPlayground = subscribePlaygroundState((pgState) => {
    if (!pgState.active) {
      themeOverride = null;
      accessoriesEnabled = false;
      if (primaryRequestedPlayerId && currentCharacterId !== primaryRequestedPlayerId) {
        void loadResolvedCharacter(primaryRequestedPlayerId);
      } else {
        void syncAccessoriesOnActiveRoot();
        applyStageTransformAndCamera();
      }
      return;
    }
    themeOverride = pgState.theme?.chara3d ?? null;
    accessoriesEnabled = pgState.propsEnabled;
    if (primaryRequestedPlayerId && currentCharacterId !== pgState.characterId) {
      void loadResolvedCharacter(pgState.characterId);
    } else {
      void syncAccessoriesOnActiveRoot();
      applyStageTransformAndCamera();
    }
  });

  const initialPg = getPlaygroundState();
  if (initialPg.active) {
    themeOverride = initialPg.theme?.chara3d ?? null;
    accessoriesEnabled = initialPg.propsEnabled;
  }

  applyStageTransformAndCamera();

  return {
    get screenId(): ScreenId {
      return currentScreenId;
    },
    get characterId(): CharacterId | null {
      return currentCharacterId;
    },
    get animId(): AnimId | null {
      return currentAnimId;
    },
    camera: stageCamera,
    scene,
    renderTarget: outputTarget,
    setCharacter,
    setScreen,
    setLookAdjustKey,
    setThemeOverride,
    setAccessoriesEnabled,
    setBackdropTexture,
    setBackdropOffsetPx,
    setViewFraming,
    setHeroBlurStrength,
    setRenderMode,
    setStatusGlassTexture,
    play,
    prepare,
    render,
    renderForegroundBones,
    projectBoneToCanvas,
    dispose,
  };
}

export function createStageRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  const renderer = context
    ? new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      })
    : new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      });
  renderer.setPixelRatio(1);
  renderer.setSize(meta.logicalWidth, meta.logicalHeight, false);
  return renderer;
}

export function blitCharaTexture(
  renderer: THREE.WebGLRenderer,
  texture: THREE.Texture,
  clearBg = true,
): void {
  const hc = lookAdjust.heroCapture.HeroCaptureBgColor;
  const bg = new THREE.Color().setRGB(
    hc.R / BYTE_MAX,
    hc.G / BYTE_MAX,
    hc.B / BYTE_MAX,
    THREE.SRGBColorSpace,
  );
  const blitScene = new THREE.Scene();
  const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blitMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    premultipliedAlpha: true,
  });
  const blitGeom = new THREE.PlaneGeometry(2, 2);
  blitScene.add(new THREE.Mesh(blitGeom, blitMat));
  renderer.setRenderTarget(null);
  if (clearBg) {
    renderer.setClearColor(bg, 1);
    renderer.clear();
  }
  renderer.render(blitScene, blitCam);
  blitGeom.dispose();
  blitMat.dispose();
}
