import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import type { AudioSettings } from '../../audio/engine';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, notifyRealtimeCue, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { isReducedMotion } from '../../engine/motion';
import { assets, fixture, meta, plg, sprites } from '../../generated';
import type { PlgShapeDef } from '../../generated/plg';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import {
  createCharaBlitMaterial,
  setCharaBlitShadow,
  setCharaBlitShadowSurfaceMask,
} from '../../render/charaBlit';
import type { RgbaTuple } from '../../render/color';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { createMaterial } from '../../render/materials';
import { createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { evaluateAnimFrames } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
} from '../shared/keyhelp';
import {
  SYSTEM_TOP_ITEMS,
  buildConfigCategories,
  buildConfigDetailEntries,
  buildDictionaryEntries,
  buildRewindSlots,
  buildSaveLoadSlots,
  buildTutorialTabs,
  computeSystemTopItemRects,
  formatPlayTime,
  getActionConfirmCopy,
  getBgmTrackOptions,
  getCampParamSystem,
  getCampSystemLayoutRows,
  getCampSystemTriangles,
  getDefaultBgmTrackId,
  getReturnToTitleText,
  resolveLocationName,
  type ConfigCategory,
  type ConfigDetailEntry,
  type DictionaryEntry,
  type SaveSlotEntry,
  type SoundSettingField,
  type TutorialTab,
} from './data';
import {
  createRightRoundedRectGeometry,
  createSlantedQuadGeometry,
  createSolidPolygonGeometry,
  createSystemTextCache,
  createTintedPlgGeometry,
  createTopDownRectGeometry,
  createTransformedTriangleGeometry,
  getSystemLayout,
} from './helpers';

const CONFIG_BG_TARGET = 'RT_UI_Camp_ConfigBg';
const CONFIG_WHITE_MASK_TARGET = 'RT_UI_Camp_ConfigWhiteMask';
const SYSTEM_TOP_BG_TARGET = 'RT_UI_Camp_SystemTopBg';

const SYSTEM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CONFIG_BG_COPY_FRAG = /* glsl */ `
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  vec4 raw = texture2D(uTex, vUv);
  vec3 lin = pow(max(raw.rgb, vec3(0.0)), vec3(2.2));
  gl_FragColor = vec4(lin, 1.0);
}
`;

const CONFIG_BG_BLIT_FRAG = /* glsl */ `
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv);
  gl_FragColor = vec4(c.rgb, 1.0);
  #include <colorspace_fragment>
}
`;

const MP3_GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 centered = (vUv - vec2(0.5)) * 2.0;
  float r = length(centered);
  float halo = pow(clamp(1.0 - r, 0.0, 1.0), 2.4);
  float core = pow(clamp(1.0 - r * 2.1, 0.0, 1.0), 2.8);
  vec3 rgb = mix(uColor, vec3(0.88, 0.98, 1.0), core * 0.75);
  float alpha = clamp((halo * 0.72 + core * 0.9) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(rgb, alpha);
  #include <colorspace_fragment>
}
`;

const SYSTEM_SUBSTATES = [
  'system.top',
  'system.tutorial',
  'system.config',
  'system.configDetail',
  'system.dictionary',
  'system.rewind',
  'system.loadData',
  'system.saveData',
  'system.returnToTitle',
] as const;

const FONT_CAMP_ID = 'Font_FOT-SkipPro-E';

const HERO_MASK_SYSTEM_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskSystem.png';
const HERO_MASK_CONFIG_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskConfig.png';
const HERO_MASK_BGM_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskConfigBGM.png';
const TEX_CA_TUTORIAL_KEY = 'textures/Xrd777/UI/Camp/Tutorial/Curve/CA_Tutorial.png';
const TEX_CA_CONFIG_KEY = 'textures/Xrd777/UI/Camp/Material/Curve/CA_UI_Camp_Config.png';
const TEX_SAVELOAD_BG_KEY = 'textures/Xrd777/UI/SaveLoad/Textures/T_UI_SaveLoad_BG.png';
const TEX_EQ_CURVE_KEY = 'textures/Xrd777/UI/Configuration/Curve/CA_UI_Configuration_Equalizer.png';
const TEX_EQ_TEX1_KEY = 'textures/Xrd777/UI/Configuration/Textures/T_UI_Camp_Config_Equalizer01.png';
const TEX_EQ_TEX2_KEY = 'textures/Xrd777/UI/Configuration/Textures/T_UI_Camp_Config_Equalizer02.png';
const TEX_EQ_TEX3_KEY = 'textures/Xrd777/UI/Configuration/Textures/T_UI_Camp_Config_Equalizer03.png';

export interface SystemDebugState {
  readonly currentSubState: SubStateId;
  readonly topIndex: number;
  readonly tutorialTabIndex: number;
  readonly tutorialCursor: number;
  readonly tutorialDetailOpen: boolean;
  readonly activeTutorialTitle: string;
  readonly activeTutorialBody: string;
  readonly configCategoryIndex: number;
  readonly configDetailSelectedValue: string;
  readonly dictionaryCursor: number;
  readonly dictionaryScroll: number;
  readonly dictionaryDetailOpen: boolean;
  readonly activeDictionaryTitle: string;
  readonly activeDictionaryBody: string;
  readonly rewindCursor: number;
  readonly rewindConfirmOpen: boolean;
  readonly saveLoadCursor: number;
  readonly saveLoadConfirmOpen: boolean;
  readonly confirmChoice: boolean;
  readonly selectedSaveSlot: SaveSlotEntry | null;
  readonly soundSettings: AudioSettings;
}

export interface SystemScreenModule extends ScreenModule {
  getDebugState(): SystemDebugState;
  dispose?(): void;
}

function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  const col = new THREE.Color().setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [col.r, col.g, col.b, rgba[3]];
}

function scaleTupleAlpha(rgba: RgbaTuple, alpha: number): RgbaTuple {
  return [rgba[0], rgba[1], rgba[2], rgba[3] * alpha];
}

function clearSceneObjects(scene: THREE.Scene): void {
  while (scene.children.length > 0) {
    const child = scene.children[0];
    scene.remove(child);
    if (child instanceof THREE.Group || child instanceof THREE.Mesh) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            for (const mat of obj.material) mat.dispose();
          } else {
            obj.material?.dispose();
          }
        }
      });
    }
  }
}

function getCampSprite(index: number): SpriteDef | undefined {
  return sprites.SPR_UI_Camp.frames['0']?.[index];
}

function getSaveLoadSprite(index: number): SpriteDef | undefined {
  return sprites.SPR_UI_SaveLoad_00.frames['0']?.[index];
}

function getButtonSprite(index: number): SpriteDef | undefined {
  return getPlatformButtonSprite(index);
}

function findCampPlg(name: string): PlgShapeDef | undefined {
  return plg.PLG_UI_Camp.shapes.find((s) => s.name === name);
}

function findSaveLoadPlg(name: string): PlgShapeDef | undefined {
  return plg.PLG_UI_SaveLoad.shapes.find((s) => s.name === name);
}

/** Create the Camp System screen module handling all 9 system sub-states. */
export function createSystemScreen(): SystemScreenModule {
  let appRef: P3RApp | null = null;
  let disposed = false;

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;

  const uiTextures = new Map<string, THREE.Texture>();
  let texturesPromise: Promise<void> | null = null;
  let charaPromise: Promise<void> | null = null;

  const textCache = createSystemTextCache();
  const baseBatch = createSpriteBatch();
  const selectedOutsideBatch = createSpriteBatch();
  const selectedBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  const modalBatch = createSpriteBatch();
  let lastSteadyUiKey = '';

  // Persistent scenes per compositor pass
  const configBgCopyScene = create2DScene('system-config-bg-copy');
  const configSubBgScene = create2DScene('system-config-sub-bg');
  const configBlueBoardScene = create2DScene('system-config-blueboard');
  const configBgBlitScene = create2DScene('system-config-bg-blit');
  const plgBgScene = create2DScene('system-plg-bg');
  const configWhiteMaskScene = create2DScene('system-config-white-mask');
  const heroScene = create2DScene('system-hero');
  const topBaseSprScene = create2DScene('system-top-base-spr');
  const topRedCursorScene = create2DScene('system-top-red-cursor');
  const topWhiteCursorScene = create2DScene('system-top-white-cursor');
  const topSelectedOutsideScene = create2DScene('system-top-selected-outside-spr');
  const topSelectedSprScene = create2DScene('system-top-selected-spr');
  const subBgScene = create2DScene('system-sub-bg');
  const subListScene = create2DScene('system-sub-list');
  const subUiScene = create2DScene('system-sub-ui');
  const subTextScene = create2DScene('system-sub-text');
  const overlayScene = create2DScene('system-overlay');
  const modalScene = create2DScene('system-modal');

  const configBgCopyGeom = createFullscreenQuadGeometry(meta.logicalWidth, meta.logicalHeight);
  const configBgCopyMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: null } },
    vertexShader: SYSTEM_VERT,
    fragmentShader: CONFIG_BG_COPY_FRAG,
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const configBgCopyMesh = createMesh2D(configBgCopyGeom, configBgCopyMat, 0, 0, 0);
  configBgCopyScene.add(configBgCopyMesh);

  const configBgBlitGeom = createFullscreenQuadGeometry(meta.logicalWidth, meta.logicalHeight);
  const configBgBlitMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: null } },
    vertexShader: SYSTEM_VERT,
    fragmentShader: CONFIG_BG_BLIT_FRAG,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const configBgBlitMesh = createMesh2D(configBgBlitGeom, configBgBlitMat, 0, 0, 0);
  configBgBlitMesh.visible = false;
  configBgBlitScene.add(configBgBlitMesh);

  let charaBlitMat: THREE.ShaderMaterial | null = null;
  let charaBlitMesh: THREE.Mesh | null = null;
  let currentHeroAnim = '';

  // Data models
  const tutorialTabs: TutorialTab[] = buildTutorialTabs();
  const configCategories: ConfigCategory[] = buildConfigCategories();
  const configDetailCache = new Map<string, ConfigDetailEntry[]>();
  const configOptionValues = new Map<string, number>();
  const dictionaryEntries: DictionaryEntry[] = buildDictionaryEntries();
  const rewindSlots: SaveSlotEntry[] = buildRewindSlots();
  let saveSlots: SaveSlotEntry[] = buildSaveLoadSlots();

  function seedConfigValues(): void {
    configOptionValues.clear();
    for (const cat of configCategories) {
      const rows = buildConfigDetailEntries(cat.id);
      configDetailCache.set(cat.id, rows);
      for (const r of rows) {
        configOptionValues.set(r.id, r.defaultOptionIndex);
      }
    }
  }
  seedConfigValues();

  // Mutable navigation & animation state
  let currentSubState: SubStateId = 'system.top';
  let campOpenFrame = 0;
  let enterFrame = 0;
  let cursorAnimFrame = 0;
  let topIndex = 0;
  let tutorialTabIndex = 0;
  let tutorialCursor = 0;
  let tutorialScroll = 0;
  let tutorialDetailOpen = false;
  let configCategoryIndex = 0;
  let configDetailCursor = 0;
  let configDetailScroll = 0;
  let dictionaryCursor = 0;
  let dictionaryScroll = 0;
  let dictionaryDetailOpen = false;
  let rewindCursor = 0;
  let rewindConfirmOpen = false;
  let saveLoadCursor = 0;
  let saveLoadScroll = 0;
  let saveLoadConfirmOpen = false;
  let confirmChoice = false;
  let saveMutationCount = 0;
  let lastPointerX = 0;

  function createDefaultAudioSettings(): AudioSettings {
    const c = getSystemLayout().constants;
    return {
      masterVolume: c.defaultMasterVolume,
      bgmVolume: c.defaultBgmVolume,
      seVolume: c.defaultSeVolume,
      seMuted: false,
      bgmMuted: false,
      unfocusedDucking: c.defaultUnfocusedDucking,
      bgmTrackId: getDefaultBgmTrackId(),
    };
  }

  let localAudioSettings: AudioSettings = createDefaultAudioSettings();

  function readAudioSettings(): AudioSettings {
    if (appRef?.audio) {
      localAudioSettings = appRef.audio.getSettings();
    }
    return localAudioSettings;
  }

  function formatSoundRowValue(field: SoundSettingField, audio: AudioSettings): string {
    if (field === 'bgmMuted') {
      return audio.bgmMuted ? 'ON' : 'OFF';
    }
    if (field === 'bgmTrackId') {
      const tracks = getBgmTrackOptions();
      const hit = tracks.find((t) => t.id === audio.bgmTrackId);
      return hit?.title ?? audio.bgmTrackId;
    }
    const pct = Math.round(audio[field] * getSystemLayout().constants.hundred);
    return `${pct}%`;
  }

  function stepSoundSetting(field: SoundSettingField, direction: number): void {
    const cur = readAudioSettings();
    if (field === 'bgmMuted') {
      const nextMuted = !cur.bgmMuted;
      if (appRef?.audio) {
        appRef.audio.setMuted(nextMuted);
        localAudioSettings = appRef.audio.updateSettings({ bgmMuted: nextMuted });
      } else {
        localAudioSettings = { ...cur, bgmMuted: nextMuted };
      }
      return;
    }
    if (field === 'bgmTrackId') {
      const tracks = getBgmTrackOptions();
      if (tracks.length === 0) return;
      const curIdx = Math.max(0, tracks.findIndex((t) => t.id === cur.bgmTrackId));
      const nextTrack = tracks[(curIdx + direction + tracks.length) % tracks.length] ?? tracks[0];
      if (appRef?.audio) {
        appRef.audio.unlock();
        appRef.audio.setBgmTrack(nextTrack.id);
        localAudioSettings = appRef.audio.getSettings();
      } else {
        localAudioSettings = { ...cur, bgmTrackId: nextTrack.id };
      }
      return;
    }
    const step = getSystemLayout().constants.soundStepUnit;
    const rawNext = Math.min(1, Math.max(0, Math.round((cur[field] + direction * step) / step) * step));
    const patch: Partial<AudioSettings> = { [field]: rawNext };
    if (appRef?.audio) {
      localAudioSettings = appRef.audio.updateSettings(patch);
    } else {
      localAudioSettings = { ...cur, ...patch };
    }
  }

  function setSoundSettingRatio(field: SoundSettingField, ratio: number): void {
    const cur = readAudioSettings();
    if (field === 'bgmMuted' || field === 'bgmTrackId') {
      stepSoundSetting(field, 1);
      return;
    }
    const step = getSystemLayout().constants.soundStepUnit;
    const clamped = Math.min(1, Math.max(0, Math.round(ratio / step) * step));
    const patch: Partial<AudioSettings> = { [field]: clamped };
    if (appRef?.audio) {
      localAudioSettings = appRef.audio.updateSettings(patch);
    } else {
      localAudioSettings = { ...cur, ...patch };
    }
  }

  function resolveTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function resolveAssetTex(key: string): THREE.Texture | null {
    const assetMap = assets as Record<string, string | undefined>;
    const url = assetMap[key];
    return url ? resolveTexture(url) : null;
  }

  function ensureAssetsLoaded(): Promise<void> {
    if (texturesPromise) return texturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...sprites.SPR_UI_SaveLoad_00.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    const assetMap = assets as Record<string, string | undefined>;
    const extraKeys = [
      HERO_MASK_SYSTEM_KEY,
      HERO_MASK_CONFIG_KEY,
      HERO_MASK_BGM_KEY,
      TEX_CA_TUTORIAL_KEY,
      TEX_CA_CONFIG_KEY,
      TEX_SAVELOAD_BG_KEY,
      TEX_EQ_CURVE_KEY,
      TEX_EQ_TEX1_KEY,
      TEX_EQ_TEX2_KEY,
      TEX_EQ_TEX3_KEY,
    ];
    for (const k of extraKeys) {
      const u = assetMap[k];
      if (u) urls.add(u);
    }

    texturesPromise = Promise.all(
      [...urls].map(async (url) => {
        try {
          const img = await loadTextureImage(url);
          if (img && !disposed) {
            uiTextures.set(url, createImageTexture(img, false));
          }
        } catch {
          // Skip unavailable texture in unit test environment
        }
      }),
    ).then(() => undefined);
    return texturesPromise;
  }

  function ensureCharaReady(): Promise<void> {
    if (charaPromise) return charaPromise;
    if (!appRef?.renderer) return Promise.resolve();
    charaPromise = (async () => {
      const m = getSystemLayout();
      charaStage = createCharaStage(appRef!.renderer, 'system');
      await charaStage.setCharacter('PC0051');
      currentHeroAnim = m.systemTop.hero.animIn;
      await charaStage.play(currentHeroAnim, enterFrame);
    })();
    return charaPromise;
  }

  function ensurePipeline(): void {
    if (!appRef?.renderer) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'System',
        waterLightPrefix: 'UIM_UI_Camp_System_WaterLight',
        hologramRowKey: 'System',
      });
    }
    if (!charaBlitMat) {
      const m = getSystemLayout();
      const geom = createFullscreenQuadGeometry(meta.logicalWidth, meta.logicalHeight);
      charaBlitMat = createCharaBlitMaterial({
        clipTopX: m.systemTop.hero.clipTopX,
        clipBotX: m.systemTop.hero.clipBotX,
        clipFeather: m.systemTop.hero.clipFeather,
        dropShadow: m.systemTop.hero.dropShadow ?? null,
      });
      charaBlitMesh = createMesh2D(geom, charaBlitMat, 0, 0, 0);
      heroScene.add(charaBlitMesh);
    }
    if (!compositor) {
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        {
          id: 'system-config-bg-copy',
          target: CONFIG_BG_TARGET,
          clear: true,
          blendMode: 'opaque',
          scene: configBgCopyScene,
          camera: cam,
          render: (ctx) => {
            configBgCopyMat.uniforms.uTex.value = ctx.getTargetTexture(BACKDROP_FINAL_TARGET);
          },
        },
        { id: 'system-config-sub-bg-rt', target: CONFIG_BG_TARGET, blendMode: 'normal', scene: configSubBgScene, camera: cam },
        { id: 'system-config-blueboard-rt', target: CONFIG_BG_TARGET, blendMode: 'normal', scene: configBlueBoardScene, camera: cam },
        {
          id: 'system-config-bg-blit',
          target: null,
          blendMode: 'normal',
          scene: configBgBlitScene,
          camera: cam,
          render: (ctx) => {
            configBgBlitMat.uniforms.uTex.value = ctx.getTargetTexture(CONFIG_BG_TARGET);
          },
        },
        { id: 'system-sub-bg', target: null, blendMode: 'normal', scene: subBgScene, camera: cam },
        {
          id: 'system-top-bg-copy',
          target: SYSTEM_TOP_BG_TARGET,
          clear: true,
          blendMode: 'opaque',
          scene: configBgCopyScene,
          camera: cam,
          render: (ctx) => {
            configBgCopyMat.uniforms.uTex.value = ctx.getTargetTexture(BACKDROP_FINAL_TARGET);
          },
        },
        { id: 'system-top-sub-bg-rt', target: SYSTEM_TOP_BG_TARGET, blendMode: 'normal', scene: subBgScene, camera: cam },
        { id: 'system-plg-bg', target: null, blendMode: 'normal', scene: plgBgScene, camera: cam },
        {
          id: 'system-config-white-mask',
          target: CONFIG_WHITE_MASK_TARGET,
          clear: true,
          blendMode: 'normal',
          scene: configWhiteMaskScene,
          camera: cam,
        },
        {
          id: 'system-hero',
          target: null,
          scene: heroScene,
          camera: cam,
          blendMode: 'normal',
          render: (ctx) => {
            if (!charaStage || !charaBlitMat || !charaBlitMesh || !charaBlitMesh.visible) return;
            const isConfig = currentSubState === 'system.config' || currentSubState === 'system.configDetail';
            charaStage.setBackdropTexture(
              ctx.getTargetTexture(isConfig ? CONFIG_BG_TARGET : SYSTEM_TOP_BG_TARGET),
              true,
            );
            charaStage.setBackdropOffsetPx(charaBlitMesh.position.x, charaBlitMesh.position.y);
            setCharaBlitShadowSurfaceMask(
              charaBlitMat,
              isConfig ? ctx.getTargetTexture(CONFIG_WHITE_MASK_TARGET) : null,
            );
            charaBlitMat.uniforms.uCharaTex.value = charaStage.render(ctx.frame);
          },
        },
        { id: 'system-top-base-spr', target: null, scene: topBaseSprScene, camera: cam, blendMode: 'normal' },
        { id: 'system-top-red-cursor', target: null, scene: topRedCursorScene, camera: cam, blendMode: 'normal' },
        { id: 'system-top-white-cursor-fill', target: null, scene: topWhiteCursorScene, camera: cam, blendMode: 'normal' },
        { id: 'system-top-white-cursor-mask', target: null, scene: topWhiteCursorScene, camera: cam, blendMode: 'mask', stencilRef: 1 },
        { id: 'system-top-selected-outside-spr', target: null, scene: topSelectedOutsideScene, camera: cam, blendMode: 'stencil-not-equal', stencilRef: 1 },
        { id: 'system-top-selected-spr', target: null, scene: topSelectedSprScene, camera: cam, blendMode: 'stencil', stencilRef: 1 },
        { id: 'system-sub-list', target: null, scene: subListScene, camera: cam, blendMode: 'normal' },
        { id: 'system-sub-ui', target: null, scene: subUiScene, camera: cam, blendMode: 'normal' },
        { id: 'system-sub-text', target: null, scene: subTextScene, camera: cam, blendMode: 'normal' },
        { id: 'system-overlay', target: null, scene: overlayScene, camera: cam, blendMode: 'normal' },
        { id: 'system-modal', target: null, scene: modalScene, camera: cam, blendMode: 'normal' },
      ];
      // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
      layers.push(...backdrop.buildHologramLayers(cam));
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function addSolidPoly(
    scene: THREE.Scene,
    points: readonly number[],
    srgbColor: RgbaTuple,
    x = 0,
    y = 0,
  ): void {
    const geom = createSolidPolygonGeometry(points, srgbToLinearTuple(srgbColor));
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    scene.add(createMesh2D(geom, mat, x, y, 0));
  }

  function addPlgShape(
    scene: THREE.Scene,
    shape: PlgShapeDef | undefined,
    opts: {
      readonly x: number;
      readonly y: number;
      readonly scaleX?: number;
      readonly scaleY?: number;
      readonly angleDeg?: number;
      readonly color?: RgbaTuple;
    },
  ): void {
    if (!shape) return;
    const m = getSystemLayout();
    const geom = createTintedPlgGeometry(
      shape,
      opts.color ? srgbToLinearTuple(opts.color) : undefined,
    );
    const mat = createPlgMaterial(opts.color ? opts.color[3] : 1);
    const mesh = createMesh2D(geom, mat, opts.x, opts.y, 0);
    mesh.scale.set(opts.scaleX ?? 1, opts.scaleY ?? 1, 1);
    if (opts.angleDeg) {
      mesh.rotation.z = opts.angleDeg * m.constants.degToRad;
    }
    scene.add(mesh);
  }

  function drawTopHeroAndArcs(frame: number): void {
    const m = getSystemLayout();
    const c = m.colors;
    const elapsed = Math.max(0, frame - enterFrame);
    const sysParams = getCampParamSystem();

    subBgScene.add(
      createMesh2D(
        createTopDownRectGeometry(meta.logicalWidth, meta.logicalHeight, srgbToLinearTuple(c.backdropTint)),
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0,
        0,
      ),
    );

    const aoT = evaluateAnimFrames(
      String(sysParams.SystemTopInAoItaAnimType ?? 'CurveUp2'),
      elapsed,
      Number(sysParams.SystemTopInAoItaWait ?? 0),
      Number(sysParams.SystemTopInAoItaFrame ?? 1),
    );
    const titleT = evaluateAnimFrames(
      String(sysParams.SystemTopInTitleAnimType ?? 'CurveUp2'),
      elapsed,
      Number(sysParams.SystemTopInTitleWait ?? 0),
      Number(sysParams.SystemTopInTitleFrame ?? 1),
    );
    const dist = Number(sysParams.SystemTopInMenuDist ?? 0);
    const slideX = (1 - aoT) * -dist;

    addPlgShape(plgBgScene, findCampPlg('blue'), {
      x: m.systemTop.blueArc.x + slideX,
      y: m.systemTop.blueArc.y,
      scaleX: m.systemTop.blueArc.scale,
      scaleY: m.systemTop.blueArc.scale,
      color: c.topBlueArc,
    });
    addPlgShape(plgBgScene, findCampPlg('white'), {
      x: m.systemTop.whiteArc.x + slideX,
      y: m.systemTop.whiteArc.y,
      scaleX: m.systemTop.whiteArc.scale,
      scaleY: m.systemTop.whiteArc.scale,
      color: c.white,
    });
    addPlgShape(plgBgScene, findCampPlg('SYSTEM'), {
      x: m.systemTop.systemPlg.x + (1 - titleT) * -dist,
      y: m.systemTop.systemPlg.y,
      scaleX: m.systemTop.systemPlg.scale,
      scaleY: m.systemTop.systemPlg.scale,
      color: c.black,
    });

    if (elapsed >= m.systemTop.topNum9.appearStartFrame && elapsed <= m.systemTop.topNum9.appearEndFrame) {
      addPlgShape(plgBgScene, findCampPlg('Top_Num_9'), {
        x: m.systemTop.topNum9.x,
        y: m.systemTop.topNum9.y,
        scaleX: m.systemTop.topNum9.scale,
        scaleY: m.systemTop.topNum9.scale,
        color: c.topNumGrey,
      });
    }

    if (charaStage && charaBlitMat && charaBlitMesh) {
      const reducedMotion = appRef ? isReducedMotion(appRef.clock.mode) : false;
      const targetAnim =
        !reducedMotion && elapsed < m.systemTop.hero.animInFrames
          ? m.systemTop.hero.animIn
          : m.systemTop.hero.animLoop;
      if (currentHeroAnim !== targetAnim) {
        currentHeroAnim = targetAnim;
        const startF = targetAnim === m.systemTop.hero.animIn
          ? enterFrame
          : enterFrame + m.systemTop.hero.animInFrames;
        void charaStage.play(targetAnim, startF);
      }
      const maskTex = resolveAssetTex(HERO_MASK_SYSTEM_KEY);
      charaBlitMat.uniforms.uHeroMaskTex.value = maskTex;
      charaBlitMat.uniforms.uHasMask.value = maskTex ? 1 : 0;
      charaBlitMat.uniforms.uMaskStrength.value = 0;
      charaBlitMat.uniforms.uClipTopX.value = m.systemTop.hero.clipTopX;
      charaBlitMat.uniforms.uClipBotX.value = m.systemTop.hero.clipBotX;
      charaBlitMat.uniforms.uClipFeather.value = m.systemTop.hero.clipFeather;
      setCharaBlitShadow(charaBlitMat, m.systemTop.hero.dropShadow ?? null);
      charaBlitMesh.position.set(m.systemTop.hero.offsetX, m.systemTop.hero.offsetY, 0);
      charaBlitMesh.visible = true;
    }
  }

  function drawTopMenuAndOverlay(frame: number, showOverlayDim: boolean): void {
    const m = getSystemLayout();
    const c = m.colors;
    const s = m.sprites;
    const layoutRows = getCampSystemLayoutRows();
    const triangles = getCampSystemTriangles();
    const sysParams = getCampParamSystem();

    const unselectedCyan = srgbToLinearTuple(c.unselectedCyan);
    const brightIceCyan = srgbToLinearTuple(c.brightIceCyan);
    const selectedRed = srgbToLinearTuple(c.selectedRed);
    const whiteLin = srgbToLinearTuple(c.white);
    const shadowLin = srgbToLinearTuple(c.helpShadow);

    const half = m.constants.half;
    const itemRects = computeSystemTopItemRects(topIndex);

    for (let i = 0; i < SYSTEM_TOP_ITEMS.length; i++) {
      const item = SYSTEM_TOP_ITEMS[i];
      const rect = itemRects[i];
      const spr = getCampSprite(item.menuSpriteIndex);
      if (!spr || !rect) continue;
      const isSelected = i === topIndex;
      const itemX = rect.cx;
      const itemY = rect.cy;
      const angleDeg = rect.angleDeg;

      if (!isSelected) {
        drawSprite(baseBatch, spr, {
          x: itemX,
          y: itemY,
          scaleX: rect.scaleX,
          scaleY: rect.scaleY,
          angleDeg,
          originX: half,
          originY: half,
          color: item.brightTint ? brightIceCyan : unselectedCyan,
        });
      } else {
        const tsx = rect.scaleX;
        const tsy = rect.scaleY;

        drawSprite(selectedOutsideBatch, spr, {
          x: itemX,
          y: itemY,
          scaleX: tsx,
          scaleY: tsy,
          angleDeg,
          originX: half,
          originY: half,
          color: whiteLin,
        });
        drawSprite(selectedBatch, spr, {
          x: itemX,
          y: itemY,
          scaleX: tsx,
          scaleY: tsy,
          angleDeg,
          originX: half,
          originY: half,
          color: selectedRed,
        });

        const curScaleVec = sysParams[`Edit_CursorOn_${item.cursorParamKey}_Cursor_Scale`] as
          | { readonly X?: number; readonly Y?: number }
          | undefined;
        const curAngle = Number(sysParams[`Edit_CursorOn_${item.cursorParamKey}_Cursor_Angle`] ?? 0);
        const csx = curScaleVec?.X ?? 1;
        const csy = curScaleVec?.Y ?? 1;

        const triRed = triangles[item.cursorRedKey];
        if (triRed) {
          const redGeom = createTransformedTriangleGeometry(triRed, csx, csy, curAngle, srgbToLinearTuple(c.cursorPink));
          const redMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          topRedCursorScene.add(createMesh2D(redGeom, redMat, itemX, itemY, 0));
        }
        const triWhite = triangles[item.cursorWhiteKey];
        if (triWhite) {
          const whiteGeom = createTransformedTriangleGeometry(triWhite, csx, csy, curAngle, whiteLin);
          const whiteMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          topWhiteCursorScene.add(createMesh2D(whiteGeom, whiteMat, itemX, itemY, 0));
        }

        // Command badge and contextual description line
        const ch = m.systemTop.commandHelp;
        const cmdLineBg = getCampSprite(s.commandLineBg);
        const cmdLineFg = getCampSprite(s.commandLineFg);
        const cmdLblBg = getCampSprite(s.commandLabelBg);
        const cmdLblFg = getCampSprite(s.commandLabelFg);
        if (cmdLineBg) {
          drawSprite(overlayBatch, cmdLineBg, {
            x: ch.lineX,
            y: ch.lineY,
            scaleX: ch.lineScaleX,
            scaleY: ch.lineScaleY,
            color: shadowLin,
          });
        }
        if (cmdLineFg) {
          drawSprite(overlayBatch, cmdLineFg, {
            x: ch.lineX,
            y: ch.lineY,
            scaleX: ch.lineScaleX,
            scaleY: ch.lineScaleY,
            color: whiteLin,
          });
        }
        if (cmdLblBg) {
          drawSprite(overlayBatch, cmdLblBg, {
            x: ch.commandX,
            y: ch.commandY,
            scaleX: ch.commandScale,
            scaleY: ch.commandScale,
            color: shadowLin,
          });
        }
        if (cmdLblFg) {
          drawSprite(overlayBatch, cmdLblFg, {
            x: ch.commandX,
            y: ch.commandY,
            scaleX: ch.commandScale,
            scaleY: ch.commandScale,
            color: whiteLin,
          });
        }

        const helpPos = layoutRows[item.helpPosKey];
        const helpBg = getCampSprite(item.helpBgSpriteIndex);
        const helpFg = getCampSprite(item.helpFgSpriteIndex);
        const hx = (helpPos?.X ?? 0) + ch.helpOffsetX;
        const hy = (helpPos?.Y ?? 0) + ch.helpOffsetY;
        if (helpBg) {
          drawSprite(overlayBatch, helpBg, {
            x: hx,
            y: hy,
            scaleX: ch.helpScale,
            scaleY: ch.helpScale,
            color: shadowLin,
          });
        }
        if (helpFg) {
          drawSprite(overlayBatch, helpFg, {
            x: hx,
            y: hy,
            scaleX: ch.helpScale,
            scaleY: ch.helpScale,
            color: whiteLin,
          });
        }
      }
    }

    drawKeyHelpBar(
      overlayBatch,
      [
        { button: 'B', label: 'confirm' },
        { button: 'A', label: 'back' },
      ],
      {
        rightX: m.systemTop.keyhelpRightX,
        y: m.systemTop.keyhelpY,
        color: whiteLin,
      },
    );

    topBaseSprScene.add(baseBatch.buildMeshes(resolveTexture));
    topSelectedOutsideScene.add(selectedOutsideBatch.buildMeshes(resolveTexture));
    topSelectedSprScene.add(selectedBatch.buildMeshes(resolveTexture));
    overlayScene.add(overlayBatch.buildMeshes(resolveTexture));

    if (showOverlayDim) {
      drawReturnToTitleDialog(frame);
    }
  }

  function drawCommonGuide(
    promptFgIdx: number,
    promptBgIdx: number,
    guide: {
      readonly guideLabelX: number;
      readonly guideLabelY: number;
      readonly guideLineX: number;
      readonly guideLineY: number;
      readonly guideLineScaleX: number;
      readonly guideLineScaleY: number;
      readonly keyhelpRightX: number;
      readonly keyhelpY: number;
      readonly promptOffsetY?: number;
      readonly shadowOffsetX?: number;
      readonly shadowOffsetY?: number;
    },
    entries: ReadonlyArray<{ readonly button: 'A' | 'B' | 'X' | 'Y'; readonly label: 'confirm' | 'close' | 'back' }>,
    useSaveLoadSprites = false,
  ): void {
    const m = getSystemLayout();
    const s = m.sprites;
    const whiteLin = srgbToLinearTuple(m.colors.white);
    const shadowLin = srgbToLinearTuple(m.colors.helpShadow);

    const gLine = getCampSprite(s.guideLine);
    const gBg = getCampSprite(s.guideLabelBg);
    const gFg = getCampSprite(s.guideLabelFg);
    const promptBg = useSaveLoadSprites ? getSaveLoadSprite(promptBgIdx) : getCampSprite(promptBgIdx);
    const promptFg = useSaveLoadSprites ? getSaveLoadSprite(promptFgIdx) : getCampSprite(promptFgIdx);

    const guideShadow = {
      color: m.colors.helpShadow,
      offsetX: guide.shadowOffsetX ?? 2,
      offsetY: guide.shadowOffsetY ?? 2,
    };

    if (gLine) {
      drawSpriteWithShadow(
        overlayBatch,
        gLine,
        {
          x: guide.guideLineX,
          y: guide.guideLineY,
          scaleX: guide.guideLineScaleX,
          scaleY: guide.guideLineScaleY,
          color: whiteLin,
        },
        guideShadow,
      );
    }
    if (gFg) {
      drawSpriteWithShadow(
        overlayBatch,
        gFg,
        {
          x: guide.guideLabelX,
          y: guide.guideLabelY,
          scaleX: 1,
          scaleY: 1,
          color: whiteLin,
        },
        guideShadow,
      );
    }

    const promptY = guide.guideLabelY + (guide.promptOffsetY ?? 0);
    const promptX = promptFg ? guide.keyhelpRightX - promptFg.width : guide.guideLineX + m.constants.ten;
    if (promptFg) {
      drawSpriteWithShadow(
        overlayBatch,
        promptFg,
        { x: promptX, y: promptY, scaleX: 1, scaleY: 1, color: whiteLin },
        guideShadow,
      );
    }

    drawKeyHelpBar(overlayBatch, entries, {
      rightX: guide.keyhelpRightX,
      y: guide.keyhelpY,
      color: whiteLin,
    });
    overlayScene.add(overlayBatch.buildMeshes(resolveTexture));
  }

  function drawScrollbar(
    scene: THREE.Scene,
    x: number,
    y: number,
    width: number,
    trackHeight: number,
    minThumbHeight: number,
    totalItems: number,
    visibleItems: number,
    scrollOffset: number,
  ): void {
    const m = getSystemLayout();
    const trackGeom = createTopDownRectGeometry(width, trackHeight, srgbToLinearTuple(m.colors.scrollbarTrack));
    const trackMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    scene.add(createMesh2D(trackGeom, trackMat, x, y, 0));

    if (totalItems > visibleItems) {
      const ratio = visibleItems / totalItems;
      const thumbH = Math.max(minThumbHeight, trackHeight * ratio);
      const maxScroll = Math.max(1, totalItems - visibleItems);
      const frac = Math.min(1, Math.max(0, scrollOffset / maxScroll));
      const thumbY = y + frac * (trackHeight - thumbH);
      const thumbGeom = createTopDownRectGeometry(width, thumbH, srgbToLinearTuple(m.colors.scrollbarThumb));
      const thumbMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      scene.add(createMesh2D(thumbGeom, thumbMat, x, thumbY, 0));
    }
  }

  function renderTutorialScreen(): void {
    const m = getSystemLayout();
    const c = m.colors;
    const s = m.sprites;
    const t = m.tutorial;
    const activeTab = tutorialTabs[tutorialTabIndex] ?? tutorialTabs[0];

    const gradTex = resolveAssetTex(TEX_CA_TUTORIAL_KEY);
    const boardColorMap: Record<string, RgbaTuple> = {
      TUT_CAT_BATTLE: c.tutorialBoardBattle,
      TUT_CAT_DUNGEON: c.tutorialBoardDungeon,
      TUT_CAT_DAILY: c.tutorialBoardDaily,
      TUT_CAT_COMBINE: c.tutorialBoardCombine,
      TUT_CAT_SYSTEM: c.tutorialBoardSystem,
    };

    if (gradTex) {
      const rateMap: Record<string, string> = {
        TUT_CAT_BATTLE: 'u_BattleRate',
        TUT_CAT_COMBINE: 'u_CombineRate',
        TUT_CAT_DAILY: 'u_DailyRate',
        TUT_CAT_DUNGEON: 'u_DungeonRate',
        TUT_CAT_SYSTEM: 'u_SystemRate',
      };
      const scalars: Record<string, number> = {
        u_BattleRate: 0,
        u_CombineRate: 0,
        u_DailyRate: 0,
        u_DungeonRate: 0,
        u_SystemRate: 0,
      };
      scalars[rateMap[activeTab.categoryId] ?? 'u_BattleRate'] = 1;
      const gradMat = createMaterial('MI_TutorialGradation', {
        scalars,
        textures: { u_CA_Tutorial: gradTex },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      subBgScene.add(
        createMesh2D(createTopDownRectGeometry(meta.logicalWidth, meta.logicalHeight, c.white), gradMat, 0, 0, 0),
      );
    }

    addSolidPoly(
      subBgScene,
      t.darkBoardVertices,
      boardColorMap[activeTab.categoryId] ?? c.tutorialBoardBattle,
    );
    addSolidPoly(subBgScene, t.whiteTopWedgeVertices, c.white);
    addPlgShape(plgBgScene, findCampPlg(t.watermark.plgName), {
      x: t.watermark.x,
      y: t.watermark.y,
      scaleX: t.watermark.scaleX,
      scaleY: t.watermark.scaleY,
      angleDeg: t.watermark.angleDeg,
      color: c.plgWatermarkGrey,
    });

    const whiteLin = srgbToLinearTuple(c.white);
    const cyanLin = srgbToLinearTuple(c.unselectedCyan);
    const redLin = srgbToLinearTuple(c.tabChevronRed);
    const darkLin = srgbToLinearTuple(c.tabPillDark);
    const half = m.constants.half;

    // Tabs bar background & bumpers
    const tabBgSpr = getCampSprite(s.tabBgPill);
    if (tabBgSpr) {
      drawSprite(baseBatch, tabBgSpr, {
        x: t.tabs.bgX - tabBgSpr.width * t.tabs.bgScaleX * half,
        y: t.tabs.bgY - tabBgSpr.height * t.tabs.bgScaleY * half,
        scaleX: t.tabs.bgScaleX,
        scaleY: t.tabs.bgScaleY,
        color: darkLin,
      });
    }
    const chevSpr = getCampSprite(s.tabChevron);
    if (chevSpr) {
      drawSprite(baseBatch, chevSpr, {
        x: t.tabs.chevronLeftX,
        y: t.tabs.chevronY,
        scaleX: t.tabs.chevronScale,
        scaleY: t.tabs.chevronScale,
        originX: half,
        originY: half,
        color: redLin,
      });
      drawSprite(baseBatch, chevSpr, {
        x: t.tabs.chevronRightX,
        y: t.tabs.chevronY,
        scaleX: -t.tabs.chevronScale,
        scaleY: t.tabs.chevronScale,
        originX: half,
        originY: half,
        color: redLin,
      });
    }
    const lbSpr = getButtonSprite(s.btnLB);
    const rbSpr = getButtonSprite(s.btnRB);
    if (lbSpr) {
      drawSprite(baseBatch, lbSpr, {
        x: t.tabs.bumperLeftX - lbSpr.width * t.tabs.bumperScale * half,
        y: t.tabs.bumperY - lbSpr.height * t.tabs.bumperScale * half,
        scaleX: t.tabs.bumperScale,
        scaleY: t.tabs.bumperScale,
        color: whiteLin,
      });
    }
    if (rbSpr) {
      drawSprite(baseBatch, rbSpr, {
        x: t.tabs.bumperRightX - rbSpr.width * t.tabs.bumperScale * half,
        y: t.tabs.bumperY - rbSpr.height * t.tabs.bumperScale * half,
        scaleX: t.tabs.bumperScale,
        scaleY: t.tabs.bumperScale,
        color: whiteLin,
      });
    }

    const activePillSpr = getCampSprite(s.tabActivePill);
    for (let i = 0; i < tutorialTabs.length; i++) {
      const tab = tutorialTabs[i];
      const cx = t.tabs.firstCenterX + i * t.tabs.pitchX;
      const isActive = i === tutorialTabIndex;
      if (isActive && activePillSpr) {
        drawSprite(baseBatch, activePillSpr, {
          x: cx - activePillSpr.width * t.tabs.pillScaleX * half,
          y: t.tabs.y - activePillSpr.height * t.tabs.pillScaleY * half,
          scaleX: t.tabs.pillScaleX,
          scaleY: t.tabs.pillScaleY,
          color: whiteLin,
        });
      }
      const lblSpr = getCampSprite(tab.tabSpriteIndex);
      if (lblSpr) {
        drawSprite(baseBatch, lblSpr, {
          x: cx - lblSpr.width * t.tabs.labelScale * half,
          y: t.tabs.y - lblSpr.height * t.tabs.labelScale * half,
          scaleX: t.tabs.labelScale,
          scaleY: t.tabs.labelScale,
          color: isActive ? srgbToLinearTuple(c.black) : cyanLin,
        });
      }
    }

    // Left scrollable tutorial entries
    const visible = m.constants.visibleTutorialRows;
    const endIdx = Math.min(activeTab.entries.length, tutorialScroll + visible);
    const bulletSpr = getCampSprite(s.bulletDot);
    const bulletLin = srgbToLinearTuple(c.listBulletCyan);

    for (let i = tutorialScroll; i < endIdx; i++) {
      const entry = activeTab.entries[i];
      const rowY = t.list.startY + (i - tutorialScroll) * t.list.rowPitchY;
      const isSelected = i === tutorialCursor;
      if (isSelected) {
        const pillGeom = createSlantedQuadGeometry(
          t.list.pillLeftX,
          t.list.pillRightX,
          t.list.pillHeight,
          t.list.pillSlant,
          whiteLin,
        );
        subListScene.add(
          createMesh2D(
            pillGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
            0,
            rowY,
            0,
          ),
        );
        const stripeGeom = createSlantedQuadGeometry(
          t.list.pillLeftX,
          t.list.pillRightX,
          t.list.redStripeHeight,
          t.list.pillSlant,
          srgbToLinearTuple(c.rowStripePink),
        );
        subListScene.add(
          createMesh2D(
            stripeGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
            0,
            rowY,
            0,
          ),
        );
      }
      if (bulletSpr) {
        drawSprite(baseBatch, bulletSpr, {
          x: t.list.bulletX,
          y: rowY + t.list.bulletYOffset,
          scaleX: t.list.bulletScale,
          scaleY: t.list.bulletScale,
          color: isSelected ? srgbToLinearTuple(c.black) : bulletLin,
        });
      }
      textCache.draw(subTextScene, {
        fontId: FONT_CAMP_ID,
        textId: entry.title,
        x: t.list.textX,
        y: rowY + t.list.textYOffset,
        fontSize: t.list.fontSize,
        color: isSelected ? c.black : c.listTextCyan,
        maxWidth: t.list.maxWidth,
      });
    }

    drawScrollbar(
      subListScene,
      t.list.scrollbarX,
      t.list.scrollbarY,
      t.list.scrollbarWidth,
      t.list.scrollbarTrackHeight,
      t.list.scrollbarThumbMinHeight,
      activeTab.entries.length,
      visible,
      tutorialScroll,
    );

    subUiScene.add(baseBatch.buildMeshes(resolveTexture));
    drawCommonGuide(
      s.tutorialPromptFg,
      s.tutorialPromptBg,
      t.guide,
      tutorialDetailOpen
        ? [{ button: 'A', label: 'back' }]
        : [
            { button: 'B', label: 'confirm' },
            { button: 'A', label: 'back' },
          ],
    );
    if (tutorialDetailOpen) {
      const selectedEntry = activeTab.entries[tutorialCursor];
      if (selectedEntry) {
        drawReadingDetailModal(selectedEntry.title, selectedEntry.body);
      }
    }
  }

  function renderConfigScreen(frame: number, isDetail: boolean): void {
    const m = getSystemLayout();
    const c = m.colors;
    const s = m.sprites;
    const cfg = m.config;
    const activeCat = configCategories[configCategoryIndex] ?? configCategories[0];
    const isBgm = activeCat.id === 'CFG_24';

    configBgBlitMesh.visible = true;

    configSubBgScene.add(
      createMesh2D(
        createTopDownRectGeometry(meta.logicalWidth, meta.logicalHeight, srgbToLinearTuple(c.backdropTint)),
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0,
        0,
      ),
    );

    // Equalizer accents in Config background (CampBackdrop remains visible behind BlueBoard/hero)
    const eqCurve = resolveAssetTex(TEX_EQ_CURVE_KEY);
    const eqTex1 = resolveAssetTex(TEX_EQ_TEX1_KEY);
    const eqTex2 = resolveAssetTex(TEX_EQ_TEX2_KEY);
    const eqTex3 = resolveAssetTex(TEX_EQ_TEX3_KEY);
    const eqSpecs: ReadonlyArray<{
      readonly id: 'MI_UI_Configuration_Equalizer01' | 'MI_UI_Configuration_Equalizer02' | 'MI_UI_Configuration_Equalizer03';
      readonly tex: THREE.Texture | null;
      readonly offsetIndex: number;
    }> = [
      { id: 'MI_UI_Configuration_Equalizer01', tex: eqTex1, offsetIndex: 0 },
      { id: 'MI_UI_Configuration_Equalizer02', tex: eqTex2, offsetIndex: 1 },
      { id: 'MI_UI_Configuration_Equalizer03', tex: eqTex3, offsetIndex: 2 },
    ];
    if (eqCurve) {
      const eqTime = frame / m.constants.secondsPerMinute;
      for (const eq of eqSpecs) {
        if (!eq.tex) continue;
        const eqMat = createMaterial(eq.id, {
          scalars: { u_Time: eqTime + eq.offsetIndex, u_Alpha: m.constants.quarter },
          textures: {
            u_CA_UI_Configuration_Equalizer: eqCurve,
            u_T_UI_Camp_Config_Equalizer01: eq.tex,
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        configSubBgScene.add(
          createMesh2D(
            createTopDownRectGeometry(meta.logicalWidth, meta.logicalHeight * m.constants.quarter, c.white),
            eqMat,
            0,
            meta.logicalHeight - meta.logicalHeight * m.constants.quarter,
            0,
          ),
        );
      }
    }

    addPlgShape(configBlueBoardScene, findCampPlg('BlueBoard'), {
      x: cfg.blueBoard.x,
      y: cfg.blueBoard.y,
      scaleX: cfg.blueBoard.scale,
      scaleY: cfg.blueBoard.scale,
      angleDeg: cfg.blueBoard.angleDeg,
      color: c.configBoardNavy,
    });
    const whiteBoardPlg = findCampPlg('WhiteBoard');
    const whiteBoardSpec = {
      x: cfg.whiteBoard.x,
      y: cfg.whiteBoard.y,
      scaleX: cfg.whiteBoard.scale,
      scaleY: cfg.whiteBoard.scale,
      color: c.white,
    };
    addPlgShape(plgBgScene, whiteBoardPlg, whiteBoardSpec);
    addPlgShape(configWhiteMaskScene, whiteBoardPlg, whiteBoardSpec);
    addPlgShape(plgBgScene, findCampPlg(isDetail && isBgm ? 'BGM' : 'CONFIG'), {
      x: isDetail && isBgm ? cfg.bgmPlg.x : cfg.configPlg.x,
      y: isDetail && isBgm ? cfg.bgmPlg.y : cfg.configPlg.y,
      scaleX: isDetail && isBgm ? cfg.bgmPlg.scale : cfg.configPlg.scale,
      scaleY: isDetail && isBgm ? cfg.bgmPlg.scale : cfg.configPlg.scale,
      color: c.plgWatermarkGrey,
    });

    if (charaStage && charaBlitMat && charaBlitMesh) {
      const elapsed = Math.max(0, frame - enterFrame);
      const inAnim = isBgm && isDetail ? cfg.hero.animBgmIn : cfg.hero.animIn;
      const loopAnim = isBgm && isDetail ? cfg.hero.animBgmLoop : cfg.hero.animLoop;
      const targetAnim = elapsed < cfg.hero.animInFrames ? inAnim : loopAnim;
      if (currentHeroAnim !== targetAnim) {
        currentHeroAnim = targetAnim;
        void charaStage.play(targetAnim, elapsed < cfg.hero.animInFrames ? enterFrame : enterFrame + cfg.hero.animInFrames);
      }
      const maskTex = resolveAssetTex(isBgm && isDetail ? HERO_MASK_BGM_KEY : HERO_MASK_CONFIG_KEY);
      charaBlitMat.uniforms.uHeroMaskTex.value = maskTex;
      charaBlitMat.uniforms.uHasMask.value = maskTex ? 1 : 0;
      charaBlitMat.uniforms.uMaskStrength.value = maskTex ? (cfg.hero.maskStrength ?? 1) : 0;
      charaBlitMat.uniforms.uClipTopX.value = cfg.hero.clipTopX;
      charaBlitMat.uniforms.uClipBotX.value = cfg.hero.clipBotX;
      charaBlitMat.uniforms.uClipFeather.value = cfg.hero.clipFeather;
      setCharaBlitShadow(charaBlitMat, cfg.hero.dropShadow ?? null);
      charaBlitMesh.position.set(cfg.hero.offsetX, cfg.hero.offsetY, 0);
      charaBlitMesh.visible = true;
    }

    if (cfg.mp3Glow) {
      const gw = cfg.mp3Glow.radiusX * 2;
      const gh = cfg.mp3Glow.radiusY * 2;
      const glowLin = srgbToLinearTuple(c.mp3GlowCyan);
      const glowGeom = createTopDownRectGeometry(gw, gh, c.white);
      const glowMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Vector3(glowLin[0], glowLin[1], glowLin[2]) },
          uOpacity: { value: cfg.mp3Glow.opacity },
        },
        vertexShader: SYSTEM_VERT,
        fragmentShader: MP3_GLOW_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      overlayScene.add(
        createMesh2D(glowGeom, glowMat, cfg.mp3Glow.x - cfg.mp3Glow.radiusX, cfg.mp3Glow.y - cfg.mp3Glow.radiusY, 0),
      );
    }

    if (cfg.shards) {
      for (const shard of cfg.shards) {
        const tint =
          shard.tint === 'magenta'
            ? c.shardMagenta
            : shard.tint === 'cyan'
              ? c.mp3GlowCyan
              : c.shardDark;
        addSolidPoly(overlayScene, shard.points, tint);
      }
    }

    // Top info strip
    const infoSpr = getCampSprite(s.infoBadge);
    if (infoSpr) {
      drawSprite(baseBatch, infoSpr, {
        x: cfg.info.badgeX,
        y: cfg.info.badgeY,
        scaleX: cfg.info.badgeScale,
        scaleY: cfg.info.badgeScale,
        color: srgbToLinearTuple(c.white),
      });
    }

    const detailRows = configDetailCache.get(activeCat.id) ?? [];
    const infoDesc = isDetail
      ? detailRows[configDetailCursor]?.description ?? activeCat.description
      : activeCat.description;
    textCache.draw(subTextScene, {
      fontId: FONT_CAMP_ID,
      textId: infoDesc,
      x: cfg.info.textX,
      y: cfg.info.textY,
      fontSize: cfg.info.fontSize,
      color: c.listTextCyan,
      maxWidth: cfg.info.maxWidth,
    });

    if (!isDetail) {
      for (let i = 0; i < configCategories.length; i++) {
        const cat = configCategories[i];
        const rowY = cfg.list.startY + i * cfg.list.rowPitchY;
        const selected = i === configCategoryIndex;
        if (selected) {
          const pillGeom = createRightRoundedRectGeometry(
            cfg.list.pillLeftX,
            cfg.list.pillRightX,
            cfg.list.pillHeight,
            cfg.list.cornerRadius ?? 0,
            srgbToLinearTuple(c.white),
          );
          subListScene.add(
            createMesh2D(
              pillGeom,
              new THREE.MeshBasicMaterial({
                vertexColors: true,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
              0,
              rowY,
              0,
            ),
          );
          const stripeGeom = createRightRoundedRectGeometry(
            cfg.list.pillLeftX,
            cfg.list.pillRightX,
            cfg.list.redStripeHeight,
            cfg.list.cornerRadius ?? 0,
            srgbToLinearTuple(c.rowStripePink),
            true,
          );
          subListScene.add(
            createMesh2D(
              stripeGeom,
              new THREE.MeshBasicMaterial({
                vertexColors: true,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
              0,
              rowY,
              0,
            ),
          );
        }
        textCache.draw(subTextScene, {
          fontId: FONT_CAMP_ID,
          textId: cat.label,
          x: cfg.list.textX,
          y: rowY + cfg.list.textYOffset,
          fontSize: cfg.list.fontSize,
          color: selected ? c.black : c.listTextCyan,
          maxWidth: cfg.list.maxWidth,
        });
      }
    } else {
      const visible = m.constants.visibleTutorialRows;
      const end = Math.min(detailRows.length, configDetailScroll + visible);
      for (let i = configDetailScroll; i < end; i++) {
        const row = detailRows[i];
        const rowY = cfg.list.startY + (i - configDetailScroll) * cfg.list.rowPitchY;
        const selected = i === configDetailCursor;
        if (selected) {
          const pillGeom = createRightRoundedRectGeometry(
            cfg.list.pillLeftX,
            cfg.list.detailPillRightX,
            cfg.list.pillHeight,
            cfg.list.cornerRadius ?? 0,
            srgbToLinearTuple(c.white),
          );
          subListScene.add(
            createMesh2D(
              pillGeom,
              new THREE.MeshBasicMaterial({
                vertexColors: true,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
              0,
              rowY,
              0,
            ),
          );
        }
        const curAudio = readAudioSettings();
        const optIdx = configOptionValues.get(row.id) ?? row.defaultOptionIndex;
        const valText = row.audioField
          ? formatSoundRowValue(row.audioField, curAudio)
          : (row.options[optIdx] ?? row.options[0] ?? '');
        textCache.draw(subTextScene, {
          fontId: FONT_CAMP_ID,
          textId: row.label,
          x: cfg.list.textX,
          y: rowY + cfg.list.textYOffset,
          fontSize: cfg.list.fontSize,
          color: selected ? c.black : c.unselectedCyan,
          maxWidth: cfg.list.maxWidth,
        });
        if (row.audioField && row.audioField !== 'bgmMuted' && row.audioField !== 'bgmTrackId') {
          const ratio = Math.min(1, Math.max(0, curAudio[row.audioField]));
          const trackGeom = createTopDownRectGeometry(
            cfg.list.sliderWidth,
            cfg.list.sliderHeight,
            srgbToLinearTuple(selected ? c.rewindSlotNavy : c.scrollbarTrack),
          );
          subListScene.add(
            createMesh2D(
              trackGeom,
              new THREE.MeshBasicMaterial({
                vertexColors: true,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                side: THREE.DoubleSide,
              }),
              cfg.list.sliderX,
              rowY + cfg.list.sliderYOffset,
              0,
            ),
          );
          if (ratio > 0) {
            const fillGeom = createTopDownRectGeometry(
              Math.max(1, cfg.list.sliderWidth * ratio),
              cfg.list.sliderHeight,
              srgbToLinearTuple(selected ? c.cursorPink : c.mp3GlowCyan),
            );
            subListScene.add(
              createMesh2D(
                fillGeom,
                new THREE.MeshBasicMaterial({
                  vertexColors: true,
                  transparent: true,
                  depthTest: false,
                  depthWrite: false,
                  side: THREE.DoubleSide,
                }),
                cfg.list.sliderX,
                rowY + cfg.list.sliderYOffset,
                0,
              ),
            );
          }
          textCache.draw(subTextScene, {
            fontId: FONT_CAMP_ID,
            textId: selected ? `< ${valText} >` : valText,
            x: cfg.list.sliderValueX,
            y: rowY + cfg.list.textYOffset,
            fontSize: cfg.list.fontSize,
            color: selected ? c.black : c.brightIceCyan,
          });
        } else {
          const isTrackRow = row.audioField === 'bgmTrackId';
          textCache.draw(subTextScene, {
            fontId: FONT_CAMP_ID,
            textId: selected ? `< ${valText} >` : valText,
            x: isTrackRow ? (cfg.list.bgmValueX ?? cfg.list.valueX) : cfg.list.valueX,
            y: rowY + (isTrackRow ? (cfg.list.bgmValueYOffset ?? cfg.list.textYOffset) : cfg.list.textYOffset),
            fontSize: isTrackRow ? (cfg.list.bgmValueFontSize ?? cfg.list.fontSize) : cfg.list.fontSize,
            maxWidth: isTrackRow ? cfg.list.bgmValueMaxWidth : undefined,
            color: selected ? c.black : c.brightIceCyan,
          });
        }
      }
    }

    subUiScene.add(baseBatch.buildMeshes(resolveTexture));
    drawCommonGuide(
      isDetail ? s.configDetailPromptFg : s.configPromptFg,
      isDetail ? s.configDetailPromptBg : s.configPromptBg,
      cfg.guide,
      [
        { button: 'B', label: 'confirm' },
        { button: 'A', label: 'back' },
      ],
    );
  }

  function renderDictionaryScreen(): void {
    const m = getSystemLayout();
    const c = m.colors;
    const s = m.sprites;
    const d = m.dictionary;

    addSolidPoly(subBgScene, d.darkBoardVertices, c.dictionaryDarkBg);
    addSolidPoly(subBgScene, d.rightEdgeBandVertices, c.dictionaryEdgeBand);
    addSolidPoly(subBgScene, d.whiteTopWedgeVertices, c.white);
    addPlgShape(plgBgScene, findCampPlg(d.watermark.plgName), {
      x: d.watermark.x,
      y: d.watermark.y,
      scaleX: d.watermark.scaleX,
      scaleY: d.watermark.scaleY,
      color: c.plgWatermarkGrey,
    });

    const visible = m.constants.visibleDictionaryRows;
    const endIdx = Math.min(dictionaryEntries.length, dictionaryScroll + visible);
    const bulletSpr = getCampSprite(s.bulletDot);
    const bulletLin = srgbToLinearTuple(c.listBulletCyan);

    for (let i = dictionaryScroll; i < endIdx; i++) {
      const entry = dictionaryEntries[i];
      const rowY = d.list.startY + (i - dictionaryScroll) * d.list.rowPitchY;
      const isSelected = i === dictionaryCursor;
      if (isSelected) {
        const pillGeom = createSlantedQuadGeometry(
          d.list.pillLeftX,
          d.list.pillRightX,
          d.list.pillHeight,
          m.tutorial.list.pillSlant,
          srgbToLinearTuple(c.white),
        );
        subListScene.add(
          createMesh2D(
            pillGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
            0,
            rowY,
            0,
          ),
        );
        const stripeGeom = createSlantedQuadGeometry(
          d.list.pillLeftX,
          d.list.pillRightX,
          d.list.redStripeHeight,
          m.tutorial.list.pillSlant,
          srgbToLinearTuple(c.rowStripePink),
        );
        subListScene.add(
          createMesh2D(
            stripeGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
            0,
            rowY,
            0,
          ),
        );
      }
      if (bulletSpr) {
        drawSprite(baseBatch, bulletSpr, {
          x: d.list.bulletX,
          y: rowY + d.list.bulletYOffset,
          scaleX: d.list.bulletScale,
          scaleY: d.list.bulletScale,
          color: isSelected ? srgbToLinearTuple(c.black) : bulletLin,
        });
      }
      textCache.draw(subTextScene, {
        fontId: FONT_CAMP_ID,
        textId: entry.title,
        x: d.list.textX,
        y: rowY + d.list.textYOffset,
        fontSize: d.list.fontSize,
        color: isSelected ? c.black : c.listTextCyan,
        maxWidth: d.list.maxWidth,
      });
    }

    drawScrollbar(
      subListScene,
      d.list.scrollbarX,
      d.list.scrollbarY,
      d.list.scrollbarWidth,
      d.list.scrollbarTrackHeight,
      d.list.scrollbarThumbMinHeight,
      dictionaryEntries.length,
      visible,
      dictionaryScroll,
    );

    subUiScene.add(baseBatch.buildMeshes(resolveTexture));
    drawCommonGuide(
      s.dictionaryPromptFg,
      s.dictionaryPromptBg,
      d.guide,
      dictionaryDetailOpen
        ? [{ button: 'A', label: 'back' }]
        : [
            { button: 'B', label: 'confirm' },
            { button: 'A', label: 'back' },
          ],
    );
    if (dictionaryDetailOpen) {
      const selectedEntry = dictionaryEntries[dictionaryCursor];
      if (selectedEntry) {
        drawReadingDetailModal(selectedEntry.title, selectedEntry.body);
      }
    }
  }

  function drawReadingDetailModal(title: string, body: string): void {
    const m = getSystemLayout();
    const c = m.colors;
    const rm = m.readingModal;

    const dimGeom = createTopDownRectGeometry(
      meta.logicalWidth,
      meta.logicalHeight,
      srgbToLinearTuple(c.dialogBackdrop),
    );
    modalScene.add(
      createMesh2D(
        dimGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0,
        0,
      ),
    );

    const cardGeom = createSlantedQuadGeometry(
      rm.cardX,
      rm.cardX + rm.cardW,
      rm.cardH,
      m.tutorial.list.pillSlant,
      srgbToLinearTuple(c.dialogCardBg),
    );
    modalScene.add(
      createMesh2D(
        cardGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        rm.cardY,
        0,
      ),
    );

    const stripeGeom = createSlantedQuadGeometry(
      rm.cardX,
      rm.cardX + rm.cardW,
      rm.stripeHeight,
      m.tutorial.list.pillSlant,
      srgbToLinearTuple(c.rowStripePink),
    );
    modalScene.add(
      createMesh2D(
        stripeGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        rm.cardY,
        0,
      ),
    );

    const contentW = rm.cardW - rm.padding * 2;
    textCache.draw(modalScene, {
      fontId: FONT_CAMP_ID,
      textId: title,
      x: rm.cardX + rm.padding,
      y: rm.cardY + rm.padding,
      fontSize: rm.titleFontSize,
      color: c.dialogTitleCyan,
      maxWidth: contentW,
    });

    const divGeom = createTopDownRectGeometry(
      contentW,
      rm.dividerHeight,
      srgbToLinearTuple(c.unselectedCyan),
    );
    modalScene.add(
      createMesh2D(
        divGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        rm.cardX + rm.padding,
        rm.cardY + rm.padding + rm.dividerOffsetY,
        0,
      ),
    );

    textCache.draw(modalScene, {
      fontId: FONT_CAMP_ID,
      textId: body,
      x: rm.cardX + rm.padding,
      y: rm.cardY + rm.padding + rm.bodyOffsetY,
      fontSize: rm.bodyFontSize,
      color: c.white,
      maxWidth: contentW,
      lineHeight: rm.lineHeight,
    });
  }

  function drawSaveDigits(
    batch: SpriteBatch,
    valueStr: string,
    digitBaseIndex: number,
    colonIndex: number,
    x: number,
    y: number,
    scale: number,
    digitAdvance: number,
    colonAdvance: number,
    color: RgbaTuple,
  ): void {
    let curX = x;
    for (const ch of valueStr) {
      if (ch === ':') {
        const spr = getSaveLoadSprite(colonIndex);
        if (spr) {
          drawSprite(batch, spr, { x: curX, y, scaleX: scale, scaleY: scale, color });
        }
        curX += colonAdvance;
        continue;
      }
      const num = Number(ch);
      if (Number.isFinite(num)) {
        const spr = getSaveLoadSprite(digitBaseIndex + num);
        if (spr) {
          drawSprite(batch, spr, { x: curX, y, scaleX: scale, scaleY: scale, color });
        }
      }
      curX += digitAdvance;
    }
  }

  function drawConfirmModal(
    prompt: string,
    warning: string,
    yesLabel: string,
    noLabel: string,
  ): void {
    const m = getSystemLayout();
    const c = m.colors;
    const rt = m.returnToTitle;

    const dimGeom = createTopDownRectGeometry(
      meta.logicalWidth,
      meta.logicalHeight,
      srgbToLinearTuple(c.dialogBackdrop),
    );
    modalScene.add(
      createMesh2D(
        dimGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0,
        0,
      ),
    );

    const cardGeom = createSlantedQuadGeometry(
      rt.cardX,
      rt.cardX + rt.cardW,
      rt.cardH,
      m.tutorial.list.pillSlant,
      srgbToLinearTuple(c.dialogCardBg),
    );
    modalScene.add(
      createMesh2D(
        cardGeom,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        rt.cardY,
        0,
      ),
    );

    textCache.draw(modalScene, {
      fontId: FONT_CAMP_ID,
      textId: prompt,
      x: rt.cardX + rt.padding,
      y: rt.cardY + rt.padding,
      fontSize: rt.titleFontSize,
      color: c.dialogTitleCyan,
      maxWidth: rt.cardW - rt.padding * 2,
    });
    if (warning) {
      textCache.draw(modalScene, {
        fontId: FONT_CAMP_ID,
        textId: warning,
        x: rt.cardX + rt.padding,
        y: rt.cardY + rt.padding + rt.lineHeight * 2,
        fontSize: rt.bodyFontSize,
        color: c.white,
        maxWidth: rt.cardW - rt.padding * 2,
        lineHeight: rt.lineHeight,
      });
    }

    const buttons: ReadonlyArray<{ readonly label: string; readonly x: number; readonly selected: boolean }> = [
      { label: yesLabel, x: rt.buttonYesX, selected: confirmChoice },
      { label: noLabel, x: rt.buttonNoX, selected: !confirmChoice },
    ];
    for (const btn of buttons) {
      const btnGeom = createSlantedQuadGeometry(
        btn.x,
        btn.x + rt.buttonW,
        rt.buttonH,
        m.tutorial.list.pillSlant,
        srgbToLinearTuple(btn.selected ? c.cursorPink : c.rewindSlotNavy),
      );
      modalScene.add(
        createMesh2D(
          btnGeom,
          new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
          0,
          rt.buttonY,
          0,
        ),
      );
      textCache.draw(modalScene, {
        fontId: FONT_CAMP_ID,
        textId: btn.label,
        x: btn.x + rt.buttonW * m.constants.half,
        y: rt.buttonY + rt.buttonH * m.constants.quarter,
        fontSize: rt.buttonFontSize,
        color: c.white,
        alignCenter: true,
      });
    }
    modalScene.add(modalBatch.buildMeshes(resolveTexture));
  }

  function renderSaveLoadRewindScreen(mode: 'rewind' | 'load' | 'save'): void {
    const m = getSystemLayout();
    const c = m.colors;
    const s = m.sprites;
    const sr = m.saveLoadRewind;

    subBgScene.add(
      createMesh2D(
        createTopDownRectGeometry(meta.logicalWidth, meta.logicalHeight, srgbToLinearTuple(c.backdropTint)),
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0,
        0,
      ),
    );
    addSolidPoly(subBgScene, sr.topWhiteWedgeVertices, c.white);

    const watermarkName = mode === 'rewind' ? 'REWIND' : mode === 'load' ? 'LOAD' : 'SAVE';
    addPlgShape(plgBgScene, findSaveLoadPlg(watermarkName), {
      x: sr.watermark.x,
      y: sr.watermark.y,
      scaleX: sr.watermark.scaleX,
      scaleY: sr.watermark.scaleY,
      angleDeg: sr.watermark.angleDeg,
      color: c.plgWatermarkGrey,
    });
    addPlgShape(plgBgScene, findSaveLoadPlg(`${watermarkName}_Line`), {
      x: sr.watermark.x,
      y: sr.watermark.y,
      scaleX: sr.watermark.scaleX,
      scaleY: sr.watermark.scaleY,
      angleDeg: sr.watermark.angleDeg,
      color: c.white,
    });

    const slotsList = mode === 'rewind' ? rewindSlots : saveSlots;
    const cursor = mode === 'rewind' ? rewindCursor : saveLoadCursor;
    const scroll = mode === 'rewind' ? 0 : saveLoadScroll;
    const visibleCount = mode === 'rewind' ? m.constants.visibleRewindSlots : m.constants.visibleSaveLoadSlots;
    const endIdx = Math.min(slotsList.length, scroll + visibleCount);

    const whiteLin = srgbToLinearTuple(c.white);
    const slotBlueLin = srgbToLinearTuple(c.rewindSlotTextBlue);
    const goldLin = srgbToLinearTuple(c.rewindMoonGold);
    const greyLin = srgbToLinearTuple(c.rewindDifficultyGrey);
    const sl = sr.slots;

    for (let i = scroll; i < endIdx; i++) {
      const slot = slotsList[i];
      const baseY = sl.startY + (i - scroll) * sl.pitchY;
      const isSelected = i === cursor;
      const cardX = isSelected ? sl.selectedLeftX : sl.startX;
      const cardY = isSelected ? baseY + sl.selectedYOffset : baseY;
      const cardH = isSelected ? sl.selectedHeight : sl.unselectedHeight;
      const cardRight = isSelected ? sl.selectedRightX : sl.startX + sl.unselectedWidth;

      if (isSelected) {
        addSolidPoly(
          subListScene,
          [
            cardX, cardY,
            sl.selectedBlueSplitTopX, cardY,
            sl.selectedBlueSplitBotX, cardY + cardH,
            cardX, cardY + cardH,
          ],
          c.rewindSelectedDateBlue,
        );
        addSolidPoly(
          subListScene,
          [
            sl.selectedBlueSplitTopX, cardY,
            cardRight, cardY,
            cardRight, cardY + cardH,
            sl.selectedBlueSplitBotX, cardY + cardH,
          ],
          c.white,
        );
        addSolidPoly(
          subListScene,
          [cardX, cardY, cardRight, cardY, cardRight, cardY + sl.redStripeHeight, cardX, cardY + sl.redStripeHeight],
          c.rowStripePink,
        );
      } else {
        addSolidPoly(
          subListScene,
          [cardX, cardY, cardRight, cardY, cardRight, cardY + cardH, cardX, cardY + cardH],
          c.rewindSlotNavy,
        );
      }

      const triSpr = getSaveLoadSprite(s.saveLoadCornerTriangle);
      if (triSpr) {
        drawSprite(baseBatch, triSpr, {
          x: cardX + sl.cornerTriOffsetX,
          y: cardY + sl.cornerTriOffsetY,
          scaleX: sl.cornerTriScale,
          scaleY: sl.cornerTriScale,
          color: whiteLin,
        });
      }
      textCache.draw(subTextScene, {
        fontId: FONT_CAMP_ID,
        textId: String(slot.slot),
        x: cardX + sl.slotNumOffsetX,
        y: cardY + sl.slotNumOffsetY,
        fontSize: sl.slotNumFontSize,
        color: isSelected ? c.rewindSelectedDateBlue : c.rewindSlotNavy,
      });

      if (slot.empty) {
        const noneSpr = getSaveLoadSprite(s.saveLoadNoneSlot);
        if (noneSpr) {
          drawSprite(baseBatch, noneSpr, {
            x: cardX + sl.locationTextOffsetX,
            y: cardY + sl.locationTextOffsetY,
            scaleX: 1,
            scaleY: 1,
            color: slotBlueLin,
          });
        }
        continue;
      }

      const dateColor = isSelected ? whiteLin : slotBlueLin;
      const monthSpr = getSaveLoadSprite(s.saveLoadMonthBase + Math.max(0, slot.month - 1));
      if (monthSpr) {
        drawSprite(baseBatch, monthSpr, {
          x: cardX + sl.monthOffsetX,
          y: cardY + sl.monthOffsetY,
          scaleX: sl.monthScale,
          scaleY: sl.monthScale,
          color: dateColor,
        });
      }
      drawSaveDigits(
        baseBatch,
        String(slot.day),
        s.saveLoadDateDigitBase,
        s.saveLoadColon,
        cardX + sl.dayOffsetX,
        cardY + sl.dayOffsetY,
        sl.dayScale,
        sl.dayDigitAdvance,
        sl.playTimeColonAdvance,
        dateColor,
      );

      const wkTriSpr = getSaveLoadSprite(s.saveLoadWeekdayTriangle);
      if (wkTriSpr) {
        drawSprite(baseBatch, wkTriSpr, {
          x: cardX + sl.weekdayTriOffsetX,
          y: cardY + sl.weekdayTriOffsetY,
          scaleX: sl.weekdayTriScale,
          scaleY: sl.weekdayTriScale,
          color: dateColor,
        });
      }
      const wkSpr = getSaveLoadSprite(s.saveLoadWeekdayBase + slot.weekdayIndex);
      if (wkSpr) {
        drawSprite(baseBatch, wkSpr, {
          x: cardX + sl.weekdayLabelOffsetX,
          y: cardY + sl.weekdayLabelOffsetY,
          scaleX: sl.weekdayLabelScale,
          scaleY: sl.weekdayLabelScale,
          color: isSelected ? srgbToLinearTuple(c.rewindSelectedDateBlue) : srgbToLinearTuple(c.rewindSlotNavy),
        });
      }

      const todSpr = getSaveLoadSprite(s.saveLoadTimeOfDayBase + slot.timeOfDayIndex);
      if (todSpr) {
        drawSprite(baseBatch, todSpr, {
          x: cardX + sl.timeOfDayOffsetX,
          y: cardY + sl.timeOfDayOffsetY,
          scaleX: sl.timeOfDayScale,
          scaleY: sl.timeOfDayScale,
          color: dateColor,
        });
      }

      const moonIdx = Math.min(m.constants.maxMoonPhase, Math.max(0, slot.moonAge));
      const moonSpr = getSaveLoadSprite(s.saveLoadMoonBase + moonIdx);
      if (moonSpr) {
        drawSprite(baseBatch, moonSpr, {
          x: cardX + sl.moonOffsetX,
          y: cardY + sl.moonOffsetY,
          scaleX: sl.moonScale,
          scaleY: sl.moonScale,
          color: isSelected ? goldLin : dateColor,
        });
      }

      if (isSelected) {
        const locBarSpr = getSaveLoadSprite(s.saveLoadLocationBar);
        if (locBarSpr) {
          drawSprite(baseBatch, locBarSpr, {
            x: cardX + sl.locationBarOffsetX,
            y: cardY + sl.locationBarOffsetY,
            scaleX: sl.locationBarScaleX,
            scaleY: sl.locationBarScaleY,
            color: srgbToLinearTuple(c.black),
          });
        }
      }
      textCache.draw(subTextScene, {
        fontId: FONT_CAMP_ID,
        textId: slot.locationName,
        x: cardX + sl.locationTextOffsetX,
        y: cardY + sl.locationTextOffsetY,
        fontSize: sl.locationFontSize,
        color: isSelected ? c.white : c.rewindSlotTextBlue,
      });

      const blackLin = srgbToLinearTuple(c.black);
      const lvSpr = getSaveLoadSprite(s.saveLoadLvLabel);
      if (lvSpr) {
        drawSprite(baseBatch, lvSpr, {
          x: cardX + sl.lvLabelOffsetX,
          y: cardY + sl.lvLabelOffsetY,
          scaleX: sl.lvLabelScale,
          scaleY: sl.lvLabelScale,
          color: isSelected ? blackLin : dateColor,
        });
      }
      drawSaveDigits(
        baseBatch,
        String(slot.level),
        s.saveLoadLvDigitBase,
        s.saveLoadColon,
        cardX + sl.lvDigitOffsetX,
        cardY + sl.lvDigitOffsetY,
        sl.lvDigitScale,
        sl.lvDigitAdvance,
        sl.playTimeColonAdvance,
        isSelected ? blackLin : dateColor,
      );
      if (isSelected) {
        textCache.draw(subTextScene, {
          fontId: FONT_CAMP_ID,
          textId: slot.playerName,
          x: cardX + sl.playerNameOffsetX,
          y: cardY + sl.playerNameOffsetY,
          fontSize: sl.playerNameFontSize,
          color: c.black,
        });

        const ptLbl = getSaveLoadSprite(s.saveLoadPlayTimeLabel);
        if (ptLbl) {
          drawSprite(baseBatch, ptLbl, {
            x: cardX + sl.playTimeLabelOffsetX,
            y: cardY + sl.playTimeLabelOffsetY,
            scaleX: sl.playTimeLabelScale,
            scaleY: sl.playTimeLabelScale,
            color: greyLin,
          });
        }
        const diffSpr = getSaveLoadSprite(s.saveLoadDifficultyBase + slot.difficultyIndex);
        if (diffSpr) {
          drawSprite(baseBatch, diffSpr, {
            x: cardX + sl.difficultyOffsetX,
            y: cardY + sl.difficultyOffsetY,
            scaleX: sl.difficultyScale,
            scaleY: sl.difficultyScale,
            color: greyLin,
          });
        }
      }
      drawSaveDigits(
        baseBatch,
        slot.playTimeText,
        s.saveLoadTimeDigitBase,
        s.saveLoadColon,
        cardX + sl.playTimeDigitOffsetX,
        cardY + sl.playTimeDigitOffsetY,
        sl.playTimeDigitScale,
        sl.playTimeDigitAdvance,
        sl.playTimeColonAdvance,
        isSelected ? blackLin : dateColor,
      );
    }

    subUiScene.add(baseBatch.buildMeshes(resolveTexture));
    const promptFgIdx =
      mode === 'rewind'
        ? s.saveLoadRewindPromptFg
        : mode === 'load'
          ? s.saveLoadLoadPromptFg
          : s.saveLoadSavePromptFg;
    const promptBgIdx =
      mode === 'rewind'
        ? s.saveLoadRewindPromptBg
        : mode === 'load'
          ? s.saveLoadLoadPromptBg
          : s.saveLoadSavePromptBg;
    drawCommonGuide(
      promptFgIdx,
      promptBgIdx,
      sr.guide,
      [
        { button: 'B', label: 'confirm' },
        { button: 'A', label: 'back' },
      ],
      true,
    );

    const modalOpen = mode === 'rewind' ? rewindConfirmOpen : saveLoadConfirmOpen;
    if (modalOpen) {
      const targetSlot = slotsList[cursor];
      const confirmMode =
        mode === 'rewind'
          ? 'rewind'
          : mode === 'load'
            ? 'load'
            : targetSlot && !targetSlot.empty
              ? 'overwrite'
              : 'save';
      const copy = getActionConfirmCopy(confirmMode);
      drawConfirmModal(copy.prompt, '', copy.yesLabel, copy.noLabel);
    }
  }

  function drawReturnToTitleDialog(_frame: number): void {
    const rtText = getReturnToTitleText();
    drawConfirmModal(rtText.prompt, rtText.warning, rtText.yesLabel, rtText.noLabel);
  }

  function syncFromFsm(): void {
    const state = appRef?.fsm.state().subStateId;
    if (state && (SYSTEM_SUBSTATES as readonly string[]).includes(state)) {
      if (state !== currentSubState) {
        currentSubState = state;
        tutorialDetailOpen = false;
        dictionaryDetailOpen = false;
        rewindConfirmOpen = false;
        saveLoadConfirmOpen = false;
        confirmChoice = false;
        if (state === 'system.loadData' || state === 'system.saveData') {
          saveLoadScroll = adjustListScroll(
            saveLoadCursor,
            saveLoadScroll,
            getSystemLayout().constants.visibleSaveLoadSlots,
          );
        }
      }
    }
  }

  function adjustListScroll(cursor: number, scroll: number, visibleRows: number): number {
    if (cursor < scroll) return cursor;
    if (cursor >= scroll + visibleRows) return cursor - visibleRows + 1;
    return scroll;
  }

  function resetAllState(): void {
    topIndex = 0;
    tutorialTabIndex = 0;
    tutorialCursor = 0;
    tutorialScroll = 0;
    tutorialDetailOpen = false;
    configCategoryIndex = 0;
    configDetailCursor = 0;
    configDetailScroll = 0;
    dictionaryCursor = 0;
    dictionaryScroll = 0;
    dictionaryDetailOpen = false;
    rewindCursor = 0;
    rewindConfirmOpen = false;
    saveLoadCursor = 0;
    saveLoadScroll = 0;
    saveLoadConfirmOpen = false;
    confirmChoice = false;
    saveMutationCount = 0;
    lastSteadyUiKey = '';
    localAudioSettings = createDefaultAudioSettings();
    saveSlots = buildSaveLoadSlots();
    seedConfigValues();
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    syncFromFsm();
    hitRegions.clear();
    const m = getSystemLayout();

    if (currentSubState === 'system.top') {
      const itemRects = computeSystemTopItemRects(topIndex);
      for (let i = 0; i < SYSTEM_TOP_ITEMS.length; i += 1) {
        const item = SYSTEM_TOP_ITEMS[i];
        const rect = itemRects[i];
        if (!rect) continue;
        hitRegions.addRect(
          `sys-top-${item.key}`,
          rect.cx - rect.hitWidth * m.constants.half,
          rect.cy - rect.hitHeight * m.constants.half,
          rect.hitWidth,
          rect.hitHeight,
          {
            onHover: () => {
              if (topIndex !== i) {
                topIndex = i;
                cursorAnimFrame = frame;
                notifyHoverSelectionChange(appRef, frame);
              }
              return true;
            },
            onClick: () => {
              topIndex = i;
              cursorAnimFrame = frame;
              if (appRef) {
                notifyRealtimeCue(appRef, 'cue.confirm', frame);
                appRef.fsm.dispatch(item.openAction as Action);
                syncFromFsm();
              } else {
                triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
              }
              return true;
            },
          },
        );
      }
      return;
    }

    if (currentSubState === 'system.tutorial') {
      if (tutorialDetailOpen) {
        hitRegions.addRect('sys-tut-modal-close', 0, 0, meta.logicalWidth, meta.logicalHeight, {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'cancel', frame);
            return true;
          },
        });
        return;
      }
      const t = m.tutorial.tabs;
      const tl = m.tutorial.list;
      hitRegions.addRect(
        'sys-tut-prev',
        t.chevronLeftX,
        t.chevronY - tl.rowPitchY * m.constants.half,
        t.bumperLeftX - t.chevronLeftX + tl.rowPitchY * 2,
        tl.rowPitchY,
        {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'sys-tut-next',
        t.bumperRightX - tl.rowPitchY,
        t.chevronY - tl.rowPitchY * m.constants.half,
        t.chevronRightX - t.bumperRightX + tl.rowPitchY * 2,
        tl.rowPitchY,
        {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'nextTab', frame);
            return true;
          },
        },
      );
      const activeTab = tutorialTabs[tutorialTabIndex] ?? tutorialTabs[0];
      const visCount = Math.min(m.constants.visibleTutorialRows, Math.max(0, activeTab.entries.length - tutorialScroll));
      for (let r = 0; r < visCount; r += 1) {
        const idx = tutorialScroll + r;
        const ry = tl.startY + r * tl.rowPitchY;
        hitRegions.addRect(`sys-tut-row-${r}`, tl.pillLeftX, ry, tl.pillRightX - tl.pillLeftX, tl.rowPitchY, {
          onHover: () => {
            if (tutorialCursor !== idx) {
              tutorialCursor = idx;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            tutorialCursor = idx;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (currentSubState === 'system.config') {
      const cl = m.config.list;
      for (let i = 0; i < configCategories.length; i += 1) {
        const ry = cl.startY + i * cl.rowPitchY;
        hitRegions.addRect(`sys-cfg-cat-${i}`, cl.pillLeftX, ry, cl.pillRightX - cl.pillLeftX, cl.pillHeight, {
          onHover: () => {
            if (configCategoryIndex !== i) {
              configCategoryIndex = i;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            configCategoryIndex = i;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (currentSubState === 'system.configDetail') {
      const cl = m.config.list;
      const activeCat = configCategories[configCategoryIndex] ?? configCategories[0];
      const rows = configDetailCache.get(activeCat.id) ?? buildConfigDetailEntries(activeCat.id);
      const visCount = Math.min(m.constants.visibleTutorialRows, Math.max(0, rows.length - configDetailScroll));
      for (let r = 0; r < visCount; r += 1) {
        const idx = configDetailScroll + r;
        const row = rows[idx];
        const ry = cl.startY + r * cl.rowPitchY;
        hitRegions.addRect(`sys-cfg-detail-${r}`, cl.pillLeftX, ry, cl.detailPillRightX - cl.pillLeftX, cl.pillHeight, {
          onHover: () => {
            if (configDetailCursor !== idx) {
              configDetailCursor = idx;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            configDetailCursor = idx;
            triggerScreenAction(appRef, selfApi.onAction, 'right', frame);
            return true;
          },
        });
        if (row?.audioField && row.audioField !== 'bgmMuted' && row.audioField !== 'bgmTrackId') {
          const field = row.audioField;
          hitRegions.addRect(`sys-cfg-slider-${r}`, cl.sliderX, ry, cl.sliderWidth, cl.pillHeight, {
            onHover: () => {
              if (configDetailCursor !== idx) {
                configDetailCursor = idx;
                notifyHoverSelectionChange(appRef, frame);
              }
              return true;
            },
            onClick: () => {
              configDetailCursor = idx;
              const ratio = (lastPointerX - cl.sliderX) / Math.max(1, cl.sliderWidth);
              setSoundSettingRatio(field, ratio);
              return true;
            },
          });
        }
      }
      return;
    }

    if (currentSubState === 'system.dictionary') {
      if (dictionaryDetailOpen) {
        hitRegions.addRect('sys-dict-modal-close', 0, 0, meta.logicalWidth, meta.logicalHeight, {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'cancel', frame);
            return true;
          },
        });
        return;
      }
      const dl = m.dictionary.list;
      const visCount = Math.min(m.constants.visibleDictionaryRows, Math.max(0, dictionaryEntries.length - dictionaryScroll));
      for (let r = 0; r < visCount; r += 1) {
        const idx = dictionaryScroll + r;
        const ry = dl.startY + r * dl.rowPitchY;
        hitRegions.addRect(`sys-dict-${r}`, dl.pillLeftX, ry, dl.pillRightX - dl.pillLeftX, dl.rowPitchY, {
          onHover: () => {
            if (dictionaryCursor !== idx) {
              dictionaryCursor = idx;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            dictionaryCursor = idx;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (currentSubState === 'system.returnToTitle') {
      const rt = m.returnToTitle;
      hitRegions.addRect('sys-rtt-yes', rt.buttonYesX, rt.buttonY, rt.buttonW, rt.buttonH, {
        onHover: () => {
          if (!confirmChoice) {
            confirmChoice = true;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          confirmChoice = true;
          triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
          return true;
        },
      });
      hitRegions.addRect('sys-rtt-no', rt.buttonNoX, rt.buttonY, rt.buttonW, rt.buttonH, {
        onHover: () => {
          if (confirmChoice) {
            confirmChoice = false;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          confirmChoice = false;
          triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
          return true;
        },
      });
      return;
    }

    if (currentSubState === 'system.rewind' || currentSubState === 'system.loadData' || currentSubState === 'system.saveData') {
      const modalOpen = currentSubState === 'system.rewind' ? rewindConfirmOpen : saveLoadConfirmOpen;
      if (modalOpen) {
        const rt = m.returnToTitle;
        hitRegions.addRect('sys-slot-yes', rt.buttonYesX, rt.buttonY, rt.buttonW, rt.buttonH, {
          onHover: () => {
            if (!confirmChoice) {
              confirmChoice = true;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            confirmChoice = true;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
        hitRegions.addRect('sys-slot-no', rt.buttonNoX, rt.buttonY, rt.buttonW, rt.buttonH, {
          onHover: () => {
            if (confirmChoice) {
              confirmChoice = false;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            confirmChoice = false;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
        return;
      }

      const isRewind = currentSubState === 'system.rewind';
      const slotsList = isRewind ? rewindSlots : saveSlots;
      const scroll = isRewind ? 0 : saveLoadScroll;
      const visibleCount = isRewind ? m.constants.visibleRewindSlots : m.constants.visibleSaveLoadSlots;
      const sl = m.saveLoadRewind.slots;
      const count = Math.min(visibleCount, Math.max(0, slotsList.length - scroll));
      for (let r = 0; r < count; r += 1) {
        const idx = scroll + r;
        const ry = sl.startY + r * sl.pitchY;
        hitRegions.addRect(`sys-slot-${r}`, sl.startX, ry, sl.unselectedWidth, sl.unselectedHeight, {
          onHover: () => {
            if (isRewind) {
              if (rewindCursor !== idx) {
                rewindCursor = idx;
                notifyHoverSelectionChange(appRef, frame);
              }
            } else if (saveLoadCursor !== idx) {
              saveLoadCursor = idx;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            if (isRewind) rewindCursor = idx;
            else saveLoadCursor = idx;
            triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
            return true;
          },
        });
      }
    }
  }

  const selfApi = {
    id: 'system',
    subStates: SYSTEM_SUBSTATES,

    setContext(app: P3RApp): void {
      appRef = app;
      if (app.audio) {
        localAudioSettings = app.audio.getSettings();
      }
    },

    onPointer(ev: PointerInput, frame: number): boolean {
      lastPointerX = ev.x;
      syncHitRegions(frame);
      return hitRegions.handlePointer(ev, frame);
    },

    async preload(subStateId: SubStateId): Promise<void> {
      syncFromFsm();
      ensurePipeline();
      await Promise.all([
        loadBootFonts(),
        backdrop?.preload(),
        ensureAssetsLoaded(),
        ensureCharaReady(),
      ]);
      if (charaStage) {
        const m = getSystemLayout();
        const isConfig =
          subStateId === 'system.config' ||
          subStateId === 'system.configDetail' ||
          currentSubState === 'system.config' ||
          currentSubState === 'system.configDetail';
        if (isConfig) {
          const isBgm =
            (subStateId === 'system.configDetail' || currentSubState === 'system.configDetail') &&
            configCategories[configCategoryIndex]?.id === 'CFG_24';
          const inAnim = isBgm ? m.config.hero.animBgmIn : m.config.hero.animIn;
          const loopAnim = isBgm ? m.config.hero.animBgmLoop : m.config.hero.animLoop;
          await charaStage.play(inAnim, enterFrame);
          currentHeroAnim = loopAnim;
          await charaStage.play(loopAnim, enterFrame + m.config.hero.animInFrames);
        }
      }
    },

    reset(): void {
      hitRegions.clear();
      resetAllState();
      currentSubState = 'system.top';
      campOpenFrame = 0;
      enterFrame = 0;
      cursorAnimFrame = 0;
      currentHeroAnim = '';
    },

    enter(from: MenuState, frame: number): void {
      const m = getSystemLayout();
      if (campOpenFrame === 0 || from.screenId === 'root') {
        campOpenFrame = frame;
      }
      enterFrame = frame;
      cursorAnimFrame = frame;
      tutorialDetailOpen = false;
      dictionaryDetailOpen = false;
      rewindConfirmOpen = false;
      saveLoadConfirmOpen = false;
      confirmChoice = false;
      syncFromFsm();

      if (from.screenId === 'root' && !appRef?.fsm) {
        currentSubState = 'system.top';
      } else if (appRef === null) {
        if (from.subStateId === 'system.config') {
          currentSubState = 'system.configDetail';
        }
      }

      if (currentSubState === 'system.loadData' || currentSubState === 'system.saveData') {
        const defIdx = saveSlots.findIndex((s) => !s.empty);
        if (defIdx >= 0 && saveLoadCursor === 0) {
          saveLoadCursor = 0;
        }
        saveLoadScroll = adjustListScroll(saveLoadCursor, saveLoadScroll, m.constants.visibleSaveLoadSlots);
      }

      if (charaStage) {
        const isConfig = currentSubState === 'system.config' || currentSubState === 'system.configDetail';
        const isBgm = currentSubState === 'system.configDetail' && configCategories[configCategoryIndex]?.id === 'CFG_24';
        const targetAnim = isConfig
          ? isBgm
            ? m.config.hero.animBgmIn
            : m.config.hero.animIn
          : m.systemTop.hero.animIn;
        currentHeroAnim = targetAnim;
        void charaStage.play(targetAnim, frame);
      }
    },

    exit(_to: MenuState, _frame: number): void {
      tutorialDetailOpen = false;
      dictionaryDetailOpen = false;
      rewindConfirmOpen = false;
      saveLoadConfirmOpen = false;
      confirmChoice = false;
    },

    onAction(action: Action, frame: number): boolean | void {
      syncFromFsm();
      const m = getSystemLayout();

      if (currentSubState === 'system.top') {
        if (action === 'down') {
          topIndex = (topIndex + 1) % SYSTEM_TOP_ITEMS.length;
          cursorAnimFrame = frame;
          return true;
        }
        if (action === 'up') {
          topIndex = (topIndex - 1 + SYSTEM_TOP_ITEMS.length) % SYSTEM_TOP_ITEMS.length;
          cursorAnimFrame = frame;
          return true;
        }
        if (action === 'confirm' && appRef) {
          const item = SYSTEM_TOP_ITEMS[topIndex];
          if (item) {
            appRef.fsm.dispatch(item.openAction as Action);
            syncFromFsm();
          }
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.tutorial') {
        if (tutorialDetailOpen) {
          if (action === 'cancel') {
            tutorialDetailOpen = false;
          }
          return true;
        }
        const activeTab = tutorialTabs[tutorialTabIndex] ?? tutorialTabs[0];
        const count = activeTab.entries.length;
        if (action === 'nextTab') {
          tutorialTabIndex = (tutorialTabIndex + 1) % tutorialTabs.length;
          tutorialCursor = 0;
          tutorialScroll = 0;
          return true;
        }
        if (action === 'prevTab') {
          tutorialTabIndex = (tutorialTabIndex - 1 + tutorialTabs.length) % tutorialTabs.length;
          tutorialCursor = 0;
          tutorialScroll = 0;
          return true;
        }
        if (action === 'down' && count > 0) {
          tutorialCursor = (tutorialCursor + 1) % count;
          tutorialScroll = adjustListScroll(tutorialCursor, tutorialScroll, m.constants.visibleTutorialRows);
          return true;
        }
        if (action === 'up' && count > 0) {
          tutorialCursor = (tutorialCursor - 1 + count) % count;
          tutorialScroll = adjustListScroll(tutorialCursor, tutorialScroll, m.constants.visibleTutorialRows);
          return true;
        }
        if (action === 'confirm' && count > 0) {
          tutorialDetailOpen = true;
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.config') {
        const count = configCategories.length;
        if (action === 'down') {
          configCategoryIndex = (configCategoryIndex + 1) % count;
          return true;
        }
        if (action === 'up') {
          configCategoryIndex = (configCategoryIndex - 1 + count) % count;
          return true;
        }
        if (action === 'confirm') {
          configDetailCursor = 0;
          configDetailScroll = 0;
          if (!appRef) {
            currentSubState = 'system.configDetail';
          }
          return false;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.configDetail') {
        const cat = configCategories[configCategoryIndex] ?? configCategories[0];
        const rows = configDetailCache.get(cat.id) ?? [];
        const count = rows.length;
        if (action === 'down' && count > 0) {
          configDetailCursor = (configDetailCursor + 1) % count;
          configDetailScroll = adjustListScroll(configDetailCursor, configDetailScroll, m.constants.visibleTutorialRows);
          return true;
        }
        if (action === 'up' && count > 0) {
          configDetailCursor = (configDetailCursor - 1 + count) % count;
          configDetailScroll = adjustListScroll(configDetailCursor, configDetailScroll, m.constants.visibleTutorialRows);
          return true;
        }
        if (action === 'right' || action === 'left' || action === 'confirm') {
          const row = rows[configDetailCursor];
          if (row?.audioField) {
            const delta = action === 'left' ? -1 : 1;
            stepSoundSetting(row.audioField, delta);
          } else if (row && row.options.length > 0) {
            const delta = action === 'left' ? -1 : 1;
            const cur = configOptionValues.get(row.id) ?? row.defaultOptionIndex;
            configOptionValues.set(row.id, (cur + delta + row.options.length) % row.options.length);
          }
          return true;
        }
        if (action === 'cancel') {
          if (!appRef) {
            currentSubState = 'system.config';
          }
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.dictionary') {
        if (dictionaryDetailOpen) {
          if (action === 'cancel') {
            dictionaryDetailOpen = false;
          }
          return true;
        }
        const count = dictionaryEntries.length;
        if (action === 'down' && count > 0) {
          dictionaryCursor = (dictionaryCursor + 1) % count;
          dictionaryScroll = adjustListScroll(dictionaryCursor, dictionaryScroll, m.constants.visibleDictionaryRows);
          return true;
        }
        if (action === 'up' && count > 0) {
          dictionaryCursor = (dictionaryCursor - 1 + count) % count;
          dictionaryScroll = adjustListScroll(dictionaryCursor, dictionaryScroll, m.constants.visibleDictionaryRows);
          return true;
        }
        if (action === 'confirm' && count > 0) {
          dictionaryDetailOpen = true;
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.rewind') {
        const count = rewindSlots.length;
        if (rewindConfirmOpen) {
          if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
            confirmChoice = !confirmChoice;
            return true;
          }
          if (action === 'confirm' || action === 'cancel') {
            rewindConfirmOpen = false;
            confirmChoice = false;
            return true;
          }
          return true;
        }
        if (action === 'down' && count > 0) {
          rewindCursor = (rewindCursor + 1) % count;
          return true;
        }
        if (action === 'up' && count > 0) {
          rewindCursor = (rewindCursor - 1 + count) % count;
          return true;
        }
        if (action === 'confirm') {
          rewindConfirmOpen = true;
          confirmChoice = false;
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.loadData' || currentSubState === 'system.saveData') {
        const count = saveSlots.length;
        if (saveLoadConfirmOpen) {
          if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
            confirmChoice = !confirmChoice;
            return true;
          }
          if (action === 'confirm') {
            if (confirmChoice && currentSubState === 'system.saveData') {
              const saveDefault = fixture.unverifiedVisualDefaults['system.saveData'];
              const source = rewindSlots[rewindSlots.length - 1] ?? rewindSlots[0];
              const existing = saveSlots[saveLoadCursor];
              if (existing && source) {
                saveMutationCount += 1;
                const nextPlayTime =
                  Math.max(source.playTimeSeconds, existing.playTimeSeconds) +
                  m.constants.saveIncrementSeconds * saveMutationCount;
                const locId = saveDefault.locationId || source.locationId;
                const todId = saveDefault.timeOfDayId || source.timeOfDayId;
                saveSlots[saveLoadCursor] = {
                  ...source,
                  slot: existing.slot,
                  empty: false,
                  month: m.constants.rewindMonth,
                  locationId: locId,
                  locationName: resolveLocationName(locId),
                  timeOfDayId: todId,
                  timeOfDayIndex: m.constants.timeOfDayIndexMap[todId] ?? source.timeOfDayIndex,
                  playTimeSeconds: nextPlayTime,
                  playTimeText: formatPlayTime(nextPlayTime),
                };
              }
            }
            saveLoadConfirmOpen = false;
            confirmChoice = false;
            return true;
          }
          if (action === 'cancel') {
            saveLoadConfirmOpen = false;
            confirmChoice = false;
            return true;
          }
          return true;
        }
        if (action === 'down' && count > 0) {
          saveLoadCursor = (saveLoadCursor + 1) % count;
          saveLoadScroll = adjustListScroll(saveLoadCursor, saveLoadScroll, m.constants.visibleSaveLoadSlots);
          return true;
        }
        if (action === 'up' && count > 0) {
          saveLoadCursor = (saveLoadCursor - 1 + count) % count;
          saveLoadScroll = adjustListScroll(saveLoadCursor, saveLoadScroll, m.constants.visibleSaveLoadSlots);
          return true;
        }
        if (action === 'confirm') {
          if (currentSubState === 'system.loadData' && saveSlots[saveLoadCursor]?.empty) {
            return true;
          }
          saveLoadConfirmOpen = true;
          confirmChoice = false;
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      if (currentSubState === 'system.returnToTitle') {
        if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
          confirmChoice = !confirmChoice;
          return true;
        }
        if (action === 'confirm') {
          if (confirmChoice) {
            resetAllState();
            if (appRef) {
              appRef.fsm.dispatch('cancel');
            }
          } else if (appRef) {
            appRef.fsm.dispatch('cancel');
          }
          return true;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      return false;
    },

    render(frame: number): void {
      if (!appRef) return;
      ensurePipeline();
      if (!compositor || !backdrop) return;
      syncFromFsm();

      const reducedMotion = isReducedMotion(appRef.clock.mode);
      backdrop.update(frame, campOpenFrame, reducedMotion);
      charaStage?.setLookAdjustKey(
        currentSubState === 'system.config' || currentSubState === 'system.configDetail' ? 'Config' : null,
      );

      const sysParams = getCampParamSystem();
      const mSys = getSystemLayout();
      const elapsedSys = Math.max(0, frame - enterFrame);
      const settleFrames =
        Math.max(
          Number(sysParams.SystemTopInAoItaWait ?? 0) + Number(sysParams.SystemTopInAoItaFrame ?? 1),
          Number(sysParams.SystemTopInTitleWait ?? 0) + Number(sysParams.SystemTopInTitleFrame ?? 1),
        ) + mSys.constants.ten;
      const isSettled = elapsedSys > settleFrames;
      const topNum9Vis =
        elapsedSys >= mSys.systemTop.topNum9.appearStartFrame &&
        elapsedSys <= mSys.systemTop.topNum9.appearEndFrame
          ? 1
          : 0;
      const optSnapshot = Array.from(configOptionValues.entries())
        .map(([k, v]) => `${k}:${v}`)
        .join(',');
      const curAudio = readAudioSettings();
      const audioSnapshot = `${curAudio.masterVolume}|${curAudio.bgmVolume}|${curAudio.seVolume}|${curAudio.bgmMuted ? 1 : 0}|${curAudio.unfocusedDucking}|${curAudio.bgmTrackId}`;
      const uiKey = `${currentSubState}|${topIndex}|${topNum9Vis}|${tutorialTabIndex}|${tutorialCursor}|${tutorialScroll}|${tutorialDetailOpen ? 1 : 0}|${configCategoryIndex}|${configDetailCursor}|${configDetailScroll}|${dictionaryCursor}|${dictionaryScroll}|${dictionaryDetailOpen ? 1 : 0}|${rewindCursor}|${rewindConfirmOpen ? 1 : 0}|${saveLoadCursor}|${saveLoadScroll}|${saveLoadConfirmOpen ? 1 : 0}|${confirmChoice ? 1 : 0}|${saveMutationCount}|${optSnapshot}|${audioSnapshot}|${getKeyHelpGlyphPlatform()}`;
      if (isSettled && uiKey === lastSteadyUiKey) {
        if (
          (currentSubState === 'system.top' || currentSubState === 'system.returnToTitle') &&
          charaStage
        ) {
          const targetAnim =
            !reducedMotion && elapsedSys < mSys.systemTop.hero.animInFrames
              ? mSys.systemTop.hero.animIn
              : mSys.systemTop.hero.animLoop;
          if (currentHeroAnim !== targetAnim) {
            currentHeroAnim = targetAnim;
            const startF =
              targetAnim === mSys.systemTop.hero.animIn
                ? enterFrame
                : enterFrame + mSys.systemTop.hero.animInFrames;
            void charaStage.play(targetAnim, startF);
          }
        }
        compositor.render(frame);
        return;
      }
      lastSteadyUiKey = isSettled ? uiKey : '';
      clearKeyHelpHitRegions();

      configBgBlitMesh.visible = false;
      clearSceneObjects(configSubBgScene);
      clearSceneObjects(configBlueBoardScene);
      clearSceneObjects(plgBgScene);
      clearSceneObjects(configWhiteMaskScene);
      clearSceneObjects(topBaseSprScene);
      clearSceneObjects(topRedCursorScene);
      clearSceneObjects(topWhiteCursorScene);
      clearSceneObjects(topSelectedOutsideScene);
      clearSceneObjects(topSelectedSprScene);
      clearSceneObjects(subBgScene);
      clearSceneObjects(subListScene);
      clearSceneObjects(subUiScene);
      clearSceneObjects(subTextScene);
      clearSceneObjects(overlayScene);
      clearSceneObjects(modalScene);
      baseBatch.clear();
      selectedOutsideBatch.clear();
      selectedBatch.clear();
      overlayBatch.clear();
      modalBatch.clear();

      if (charaBlitMesh) {
        charaBlitMesh.visible = false;
      }

      if (currentSubState === 'system.top') {
        drawTopHeroAndArcs(frame);
        drawTopMenuAndOverlay(frame, false);
      } else if (currentSubState === 'system.returnToTitle') {
        drawTopHeroAndArcs(frame);
        drawTopMenuAndOverlay(frame, true);
      } else if (currentSubState === 'system.tutorial') {
        renderTutorialScreen();
      } else if (currentSubState === 'system.config') {
        renderConfigScreen(frame, false);
      } else if (currentSubState === 'system.configDetail') {
        renderConfigScreen(frame, true);
      } else if (currentSubState === 'system.dictionary') {
        renderDictionaryScreen();
      } else if (currentSubState === 'system.rewind') {
        renderSaveLoadRewindScreen('rewind');
      } else if (currentSubState === 'system.loadData') {
        renderSaveLoadRewindScreen('load');
      } else if (currentSubState === 'system.saveData') {
        renderSaveLoadRewindScreen('save');
      }

      compositor.render(frame);
    },

    dispose(): void {
      disposed = true;
      backdrop?.dispose();
      backdrop = null;
      clearSceneObjects(configWhiteMaskScene);
      charaStage?.dispose();
      charaStage = null;
      compositor?.dispose();
      compositor = null;
      configBgCopyGeom.dispose();
      configBgCopyMat.dispose();
      configBgBlitGeom.dispose();
      configBgBlitMat.dispose();
      textCache.dispose();
      baseBatch.clear();
      selectedOutsideBatch.clear();
      selectedBatch.clear();
      overlayBatch.clear();
      modalBatch.clear();
      for (const tex of uiTextures.values()) {
        tex.dispose();
      }
      uiTextures.clear();
    },

    getDebugState(): SystemDebugState {
      syncFromFsm();
      const curAudio = readAudioSettings();
      const cat = configCategories[configCategoryIndex] ?? configCategories[0];
      const rows = configDetailCache.get(cat.id) ?? [];
      const activeDetail = rows[configDetailCursor];
      const optIdx = activeDetail
        ? (configOptionValues.get(activeDetail.id) ?? activeDetail.defaultOptionIndex)
        : 0;
      const selectedVal = activeDetail?.audioField
        ? formatSoundRowValue(activeDetail.audioField, curAudio)
        : (activeDetail?.options[optIdx] ?? '');
      const activeTutorialTab = tutorialTabs[tutorialTabIndex] ?? tutorialTabs[0];
      const activeTutorial = activeTutorialTab?.entries[tutorialCursor];
      const activeDict = dictionaryEntries[dictionaryCursor];
      return {
        currentSubState,
        topIndex,
        tutorialTabIndex,
        tutorialCursor,
        tutorialDetailOpen,
        activeTutorialTitle: activeTutorial?.title ?? '',
        activeTutorialBody: activeTutorial?.body ?? '',
        configCategoryIndex,
        configDetailSelectedValue: selectedVal,
        dictionaryCursor,
        dictionaryScroll,
        dictionaryDetailOpen,
        activeDictionaryTitle: activeDict?.title ?? '',
        activeDictionaryBody: activeDict?.body ?? '',
        rewindCursor,
        rewindConfirmOpen,
        saveLoadCursor,
        saveLoadConfirmOpen,
        confirmChoice,
        selectedSaveSlot: saveSlots[saveLoadCursor] ?? null,
        soundSettings: { ...curAudio },
      };
    },
  };
  return selfApi;
}
