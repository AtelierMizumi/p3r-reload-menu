import * as THREE from 'three';
import { loadTextureImage } from '../engine/assets';
import { createClock } from '../engine/clock';
import { createSceneRequests } from './sceneRequests';
import { setLiveSubframe } from '../render/liveTime';
import { compileInsteadOfDraw, programsLinked } from '../render/precompile';
import { setScreenOutputTarget } from '../render/compositor';
import { createScreenSurfaces } from '../render/screenSurface';
import type { ScreenId } from '../engine/fsm';
import { characters, measurements, meta, sprites } from '../generated';
import {
  createCharaStage,
  type CampCharaKey,
  type CharaRenderMode,
} from '../render/chara3d';
import {
  createCharaBlitMaterial,
  setCharaBlitShadow,
  setCharaBlitShadowSurfaceMask,
} from '../render/charaBlit';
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
} from '../render/compositor';
import { createSpriteBatch, drawSprite } from '../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../screens/shared/backdrop';
import { getSystemLayout } from '../screens/system/helpers';
import { mountTarotCard, type TarotCardHandle, type TarotPose } from './tarotCard';
import { buildSystemBoardLayer, buildSystemBoardWhiteMaskLayer } from './systemBoard';

const ALLOWED_LOCAL_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
const ALLOWED_PROD_ORIGINS = new Set(['https://minhthuan.dev', 'https://www.minhthuan.dev']);
const ALLOWED_OBJECT_POSITIONS = new Set([
  'left bottom',
  'center bottom',
  'right bottom',
  'left center',
  'center center',
]);
// CPU rasterisers only. Every Linux hardware driver (Intel iris, AMD radeonsi) also reports "Mesa",
// so matching "mesa" throttled real GPUs to half resolution and every 4th frame.
const SOFTWARE_GL_RE = /swiftshader|llvmpipe|softpipe|microsoft basic render/i;
const SOFTWARE_FRAME_STRIDE = 4;
const ECO_FRAME_STRIDE = 2;
const RES_DIVISOR = 2;
const INDEX_PAIR_STRIDE = 2;
const VERTEX_STRIDE = 3;
const FRAMING_OFFSET_LIMIT = 1;
const FRAMING_SCALE_MIN = 1 / 2;
const FRAMING_SCALE_MAX = 2;
const HALF = 1 / 2;
/** Longest wait for a quiet moment before the next scene loads anyway. */
const IDLE_WAIT_MS = (measurements['root-layout'] as { readonly runtime: { readonly loadingIndicatorDelayMs: number } })
  .runtime.loadingIndicatorDelayMs;

/** Host-supplied placement of the character layer: offsets are fractions of the frame, scale pivots on the frame centre. */
export interface EmbedFraming {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** Sub-window of the full frame (unit square) the stage camera should render. */
export interface ViewWindow {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface EmbedSceneSpec {
  readonly sceneId: string;
  readonly screenId: ScreenId;
  readonly screenKey: string;
  readonly waterLightPrefix: string;
  readonly hologramRowKey: string;
  readonly lookAdjustKey: CampCharaKey | null;
  readonly startAnim: string | null;
  readonly loopAnim: string | null;
  readonly renderMode: CharaRenderMode;
  readonly showCharacter: boolean;
  readonly showWhiteWedge: boolean;
  /** Pose of the Pp2001 card Makoto holds on the social link screen; null hides the card. */
  readonly tarotPose: TarotPose | null;
  /** White board and BGM wordmark behind Makoto on the system screen's BGM sub-state. */
  readonly showSystemBoard: boolean;
}

export const EMBED_SCENE_SPECS: Readonly<Record<string, EmbedSceneSpec>> = {
  main: {
    sceneId: 'main',
    screenId: 'root',
    screenKey: 'Top',
    waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
    hologramRowKey: 'Top',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0001_BASE_CampTopStart',
    loopAnim: 'A_PC0051_UIA0002_BASE_CampTopLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: true,
    tarotPose: null,
    showSystemBoard: false,
  },
  journal: {
    sceneId: 'journal',
    screenId: 'quest',
    screenKey: 'Quest',
    waterLightPrefix: 'UIM_UI_Camp_Quest_WaterLight',
    hologramRowKey: 'Quest',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0011_BASE_CampQUEST',
    loopAnim: 'A_PC0051_UIA0012_BASE_CampQUESTLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  post: {
    sceneId: 'post',
    screenId: 'socialLink',
    screenKey: 'Commu',
    waterLightPrefix: 'UIM_UI_Camp_Commu_WaterLight',
    hologramRowKey: 'Commu',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0015_BASE_CommuListStart',
    loopAnim: 'A_PC0051_UIA0016_BASE_CommuListLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: 'detail',
    showSystemBoard: false,
  },
  projects: {
    sceneId: 'projects',
    screenId: 'skill',
    screenKey: 'Skill',
    waterLightPrefix: 'UIM_UI_Camp_Skill_WaterLight',
    hologramRowKey: 'Skill',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0003_BASE_CampSkillStart',
    loopAnim: 'A_PC0051_UIA0004_BASE_CampSkillLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  portfolio: {
    sceneId: 'portfolio',
    screenId: 'stats',
    screenKey: 'Status',
    waterLightPrefix: 'UIM_UI_Camp_Status_WaterLight',
    hologramRowKey: 'Status',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0009_BASE_CampSTATUSStart',
    loopAnim: 'A_PC0051_UIA0010_BASE_CampSTATUSLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  music: {
    sceneId: 'music',
    screenId: 'system',
    screenKey: 'Config',
    waterLightPrefix: 'UIM_UI_Camp_Config_WaterLight',
    hologramRowKey: 'System',
    lookAdjustKey: 'Config',
    startAnim: 'A_PC0051_UIA0022_BASE_SYSTEMCONFIGBGM',
    loopAnim: 'A_PC0051_UIA0023_BASE_SYSTEMCONFIGBGMLOOP',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: true,
  },
  lounge: {
    sceneId: 'lounge',
    screenId: 'item',
    screenKey: 'Item',
    waterLightPrefix: 'UIM_UI_Camp_Item_WaterLight',
    hologramRowKey: 'Item',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0005_BASE_CampItemStart',
    loopAnim: 'A_PC0051_UIA0006_BASE_CampItemLoop',
    renderMode: 'itemSilhouette',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  about: {
    sceneId: 'about',
    screenId: 'equip',
    screenKey: 'Equip',
    waterLightPrefix: 'UIM_UI_Camp_Equip_WaterLight',
    hologramRowKey: 'Equip',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0007_BASE_Campequip',
    loopAnim: 'A_PC0051_UIA0008_BASE_CampequipLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  archive: {
    sceneId: 'archive',
    screenId: 'calendar',
    screenKey: 'Calendar',
    waterLightPrefix: 'UIM_UI_Camp_Calendar_WaterLight',
    hologramRowKey: 'Calendar',
    lookAdjustKey: null,
    startAnim: null,
    loopAnim: null,
    renderMode: 'default',
    showCharacter: false,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
  contact: {
    sceneId: 'contact',
    screenId: 'socialLink',
    screenKey: 'Commu',
    waterLightPrefix: 'UIM_UI_Camp_Commu_WaterLight',
    hologramRowKey: 'Commu',
    lookAdjustKey: null,
    startAnim: 'A_PC0051_UIA0013_BASE_CommuStart',
    loopAnim: 'A_PC0051_UIA0014_BASE_CommuLoop',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: 'list',
    showSystemBoard: false,
  },
  config: {
    sceneId: 'config',
    screenId: 'system',
    screenKey: 'Config',
    waterLightPrefix: 'UIM_UI_Camp_Config_WaterLight',
    hologramRowKey: 'System',
    lookAdjustKey: 'Config',
    startAnim: 'A_PC0051_UIA0020_BASE_SYSTEMCONFIG',
    loopAnim: 'A_PC0051_UIA0021_BASE_SYSTEMCONFIGLOOP',
    renderMode: 'default',
    showCharacter: true,
    showWhiteWedge: false,
    tarotPose: null,
    showSystemBoard: false,
  },
};

interface RootEmbedMeasurement {
  readonly leftWhiteStrip: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly leftWhiteWedge: {
    readonly vertices: readonly number[];
  };
  readonly suiteki: {
    readonly startSpriteIndex: number;
    readonly frameCount: number;
    readonly durationFrames: number;
    readonly scaleX: number;
    readonly scaleY: number;
  };
}

interface Pc0051AnimEntry {
  readonly durationSec?: number;
}

interface CachedBackdrop {
  readonly backdrop: CampBackdrop;
  readonly layers: LayerDef[];
  readonly ready: Promise<void>;
}

function createPolygonQuadGeometry(verts: readonly number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertCount = Math.floor(verts.length / INDEX_PAIR_STRIDE);
  const positions = new Float32Array(vertCount * VERTEX_STRIDE);
  for (let i = 0; i < vertCount; i += 1) {
    const src = i * INDEX_PAIR_STRIDE;
    const dst = i * VERTEX_STRIDE;
    positions[dst] = verts[src] ?? 0;
    positions[dst + 1] = verts[src + 1] ?? 0;
    positions[dst + 2] = 0;
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, VERTEX_STRIDE));
  geom.setIndex([0, 1, 2, 0, 2, 3]);
  return geom;
}

export function sanitizeFraming(raw: unknown): EmbedFraming | null {
  if (!raw || typeof raw !== 'object') return null;
  const { x, y, scale } = raw as { x?: unknown; y?: unknown; scale?: unknown };
  if (typeof x !== 'number' || typeof y !== 'number' || typeof scale !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) return null;
  const clampOffset = (v: number): number => Math.max(-FRAMING_OFFSET_LIMIT, Math.min(FRAMING_OFFSET_LIMIT, v));
  return {
    x: clampOffset(x),
    y: clampOffset(y),
    scale: Math.max(FRAMING_SCALE_MIN, Math.min(FRAMING_SCALE_MAX, scale)),
  };
}

export function resolveViewWindow(framing: EmbedFraming): ViewWindow {
  const size = 1 / framing.scale;
  return {
    x: (1 - size) * HALF - framing.x / framing.scale,
    y: (1 - size) * HALF - framing.y / framing.scale,
    width: size,
    height: size,
  };
}

export { isHeroEmbedMode } from './mode';

export function resolveEmbedSceneSpec(sceneId: string): EmbedSceneSpec {
  return EMBED_SCENE_SPECS[sceneId] ?? EMBED_SCENE_SPECS.main;
}

export function mapAtelierSceneToP3RScreen(sceneId: string): ScreenId {
  return resolveEmbedSceneSpec(sceneId).screenId;
}

/** Length of an entry clip in menu frames (60 per second; the clips themselves are keyed at 30). */
export function getStartAnimFrames(animId: string | null): number {
  if (!animId) return 0;
  const anims = characters.players.PC0051.anims as Record<string, Pc0051AnimEntry | undefined>;
  const def = anims[animId];
  if (!def) return 0;
  if (typeof def.durationSec === 'number') {
    return Math.round(def.durationSec * meta.fps);
  }
  return 0;
}

export function isAllowedEmbedOrigin(origin: string): boolean {
  if (!origin) return false;
  return ALLOWED_PROD_ORIGINS.has(origin) || ALLOWED_LOCAL_ORIGIN_RE.test(origin);
}

export function isSoftwareGlRenderer(rendererName: string): boolean {
  return SOFTWARE_GL_RE.test(rendererName);
}

export interface DrawThrottle {
  /**
   * Whether to draw menu frame `frame` when only one picture per `stride` frames is wanted.
   * `restBetween` also keeps one refresh free after each picture, however many frames a refresh spans.
   */
  due(frame: number, stride: number, restBetween?: boolean): boolean;
}

/**
 * Counts from the last picture, not by `frame % stride`: a slow display advances several menu frames per refresh, and
 * the remainder can then miss zero on every refresh, which freezes the stage.
 */
export function createDrawThrottle(): DrawThrottle {
  let lastDrawn: number | null = null;
  let rested = false;
  return {
    due: (frame, stride, restBetween = false) => {
      const tooSoon = lastDrawn !== null && frame - lastDrawn < stride;
      if (stride > 1 && (tooSoon || (restBetween && lastDrawn !== null && !rested))) {
        rested = true;
        return false;
      }
      lastDrawn = frame;
      rested = false;
      return true;
    },
  };
}

export function sanitizeObjectPosition(pos: string): string | null {
  return ALLOWED_OBJECT_POSITIONS.has(pos) ? pos : null;
}

export function embedSuitekiFrameIndex(elapsedFrames: number): number | null {
  const { startSpriteIndex, frameCount, durationFrames } = (measurements['root-layout'] as unknown as RootEmbedMeasurement).suiteki;
  if (elapsedFrames < 0 || elapsedFrames >= durationFrames) return null;
  return startSpriteIndex + Math.min(frameCount - 1, Math.floor((elapsedFrames / durationFrames) * frameCount));
}

/**
 * Shards sit under Makoto, so they show only where the character is transparent and never over her white
 * skin or inner hair (footage root idle, frames 200 and 250). Same order as the root screen.
 */
export function buildHeroLayerStack(
  base: readonly LayerDef[],
  underCharacter: readonly LayerDef[],
  character: readonly LayerDef[],
  backdrop: CampBackdrop,
  camera: THREE.OrthographicCamera,
  overCharacter: readonly LayerDef[] = [],
): LayerDef[] {
  return [...base, ...underCharacter, ...backdrop.buildHologramLayers(camera), ...character, ...overCharacter];
}

export async function mountHeroEmbed(canvas: HTMLCanvasElement): Promise<() => void> {
  document.documentElement.style.background = 'transparent';
  document.body.style.background = 'transparent';
  canvas.style.background = 'transparent';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.objectFit = 'cover';
  canvas.style.objectPosition = 'center bottom';

  const zeroColor = new THREE.Color(0, 0, 0);
  const whiteColor = new THREE.Color(1, 1, 1);
  const attrs: WebGLContextAttributes = {
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    stencil: true,
    powerPreference: 'high-performance',
  };
  const context = canvas.getContext('webgl2', attrs);
  const renderer = context
    ? new THREE.WebGLRenderer({ canvas, context, ...attrs })
    : new THREE.WebGLRenderer({ canvas, ...attrs });
  renderer.autoClear = false;
  renderer.setClearColor(zeroColor, 0);
  renderer.setPixelRatio(1);

  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const glRendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
  const isSoftwareGl = isSoftwareGlRenderer(glRendererName);
  const resDivisor = isSoftwareGl ? RES_DIVISOR : 1;
  const targetWidth = Math.round(meta.logicalWidth / resDivisor);
  const targetHeight = Math.round(meta.logicalHeight / resDivisor);
  renderer.setSize(targetWidth, targetHeight, false);

  const rootMeas = measurements['root-layout'] as unknown as RootEmbedMeasurement;
  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);

  const whiteWedgeScene = create2DScene('embed-hero-white-wedge');
  const whiteWedgeMat = createBasicMaterial2D({ color: whiteColor, opacity: 1 });
  const strip = rootMeas.leftWhiteStrip;
  const stripGeom = createPolygonQuadGeometry([
    strip.x,
    strip.y,
    strip.x + strip.width,
    strip.y,
    strip.x + strip.width,
    strip.y + strip.height,
    strip.x,
    strip.y + strip.height,
  ]);
  const wedgeGeom = createPolygonQuadGeometry(rootMeas.leftWhiteWedge.vertices);
  const stripMesh = createMesh2D(stripGeom, whiteWedgeMat, 0, 0, 0);
  const wedgeMesh = createMesh2D(wedgeGeom, whiteWedgeMat, 0, 0, 0);
  whiteWedgeScene.add(stripMesh);
  whiteWedgeScene.add(wedgeMesh);
  const EMBED_WHITE_MASK_TARGET = 'embed-hero-white-shadow-mask';
  const systemBoardScene = create2DScene('embed-hero-system-board');
  const systemBoard = buildSystemBoardLayer(systemBoardScene);
  const systemBoardMaskScene = create2DScene('embed-hero-system-board-mask');
  const systemBoardMask = buildSystemBoardWhiteMaskLayer(systemBoardMaskScene);
  const suitekiScene = create2DScene('embed-hero-suiteki');
  const suitekiBatch = createSpriteBatch();
  const campFrames = sprites.SPR_UI_Camp.frames['0'];
  const suitekiTextures = new Map<string, THREE.Texture>();
  const clearGroup = (group: THREE.Object3D): void => {
    while (group.children.length > 0) {
      const child = group.children.pop();
      if (child && 'geometry' in child) {
        (child as THREE.Mesh).geometry?.dispose();
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    }
  };

  const charaScene = create2DScene('embed-hero-chara3d');
  const charaQuadGeom = createFullscreenQuadGeometry();
  const charaBlitMat = createCharaBlitMaterial({
    clipTopX: 1,
    clipBotX: 1,
    clipFeather: 0,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, 0, 0, 0);
  charaScene.add(charaBlitMesh);

  const charaStage = createCharaStage(renderer, 'root', {
    width: targetWidth,
    height: targetHeight,
  });

  const backdropCache = new Map<string, CachedBackdrop>();
  let activeSpec = resolveEmbedSceneSpec('main');
  let activeBackdropKey = activeSpec.screenKey;
  let disposed = false;
  let notifiedReady = false;
  let vtPaused = false;
  let controlPaused = false;
  let ecoQuality = false;
  const throttle = createDrawThrottle();
  let sceneEnterFrame = 0;
  let suitekiStartFrame: number | null = null;
  let currentHeroAnim = '';
  // The tarot card mounts asynchronously so it never delays the first frame; until then the arcana is queued.
  let tarot: TarotCardHandle | null = null;
  let queuedArcana = 0;

  const getOrCreateBackdrop = (spec: EmbedSceneSpec): CachedBackdrop => {
    const existing = backdropCache.get(spec.screenKey);
    if (existing) return existing;
    const backdrop = createCampBackdrop({
      screenKey: spec.screenKey,
      waterLightPrefix: spec.waterLightPrefix,
      hologramRowKey: spec.hologramRowKey,
    });
    const entry: CachedBackdrop = {
      backdrop,
      layers: backdrop.buildLayers(cam),
      ready: backdrop.preload(),
    };
    backdropCache.set(spec.screenKey, entry);
    return entry;
  };

  const buildCompositorFor = (entry: CachedBackdrop): Compositor => {
    const underCharacter: LayerDef[] = [
      {
        id: 'embed-hero-white-wedge',
        target: null,
        clear: false,
        blendMode: 'normal',
        render: () => {
          whiteWedgeScene.visible = activeSpec.showWhiteWedge;
        },
        scene: whiteWedgeScene,
        camera: cam,
      },
      {
        id: 'embed-hero-system-board',
        target: null,
        clear: false,
        blendMode: 'normal',
        render: () => {
          systemBoardScene.visible = activeSpec.showSystemBoard;
        },
        scene: systemBoardScene,
        camera: cam,
      },
      {
        id: 'embed-hero-white-shadow-mask',
        target: EMBED_WHITE_MASK_TARGET,
        clear: true,
        blendMode: 'normal',
        render: () => {
          systemBoardMaskScene.visible = activeSpec.showSystemBoard;
        },
        scene: systemBoardMaskScene,
        camera: cam,
      },
    ];
    const characterLayers: LayerDef[] = [
      {
        id: 'embed-hero-chara3d',
        target: null,
        clear: false,
        blendMode: 'normal',
        render: (ctx) => {
          charaScene.visible = activeSpec.showCharacter;
          if (!activeSpec.showCharacter) return;
          charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET), false);
          charaStage.setBackdropOffsetPx(0, 0);
          if (activeSpec.showSystemBoard) {
            setCharaBlitShadow(charaBlitMat, getSystemLayout().config.hero.dropShadow ?? null);
            setCharaBlitShadowSurfaceMask(charaBlitMat, ctx.getTargetTexture(EMBED_WHITE_MASK_TARGET));
          } else {
            setCharaBlitShadow(charaBlitMat, null);
            setCharaBlitShadowSurfaceMask(charaBlitMat, null);
          }
          if (tarot && activeSpec.tarotPose) {
            tarot.update(
              ctx.frame,
              sceneEnterFrame,
              getStartAnimFrames(activeSpec.startAnim),
              activeSpec.tarotPose,
            );
          }
          charaBlitMat.uniforms.uCharaTex.value = charaStage.render(ctx.frame);
        },
        scene: charaScene,
        camera: cam,
      },
    ];
    const overCharacter: LayerDef[] = [
      {
        id: 'embed-hero-suiteki',
        target: null,
        clear: false,
        blendMode: 'normal',
        render: (ctx) => {
          suitekiBatch.clear();
          clearGroup(suitekiScene);
          if (activeSpec.sceneId === 'main' && suitekiStartFrame !== null) {
            const idx = embedSuitekiFrameIndex(ctx.frame - suitekiStartFrame);
            const spr = idx !== null ? campFrames[idx] : undefined;
            if (spr) {
              drawSprite(suitekiBatch, spr, {
                x: 0,
                y: 0,
                scaleX: rootMeas.suiteki.scaleX,
                scaleY: rootMeas.suiteki.scaleY,
                color: [1, 1, 1, 1],
              });
              suitekiScene.add(suitekiBatch.buildMeshes((u) => suitekiTextures.get(u) ?? null));
            }
          }
        },
        scene: suitekiScene,
        camera: cam,
      },
    ];
    return createCompositor(
      renderer,
      buildHeroLayerStack(entry.layers, underCharacter, characterLayers, entry.backdrop, cam, overCharacter),
    );
  };

  let activeBackdropEntry = getOrCreateBackdrop(activeSpec);
  let compositor = buildCompositorFor(activeBackdropEntry);

  const suitekiUrls = new Set<string>();
  for (let i = 0; i < rootMeas.suiteki.frameCount; i += 1) {
    const texUrl = campFrames[rootMeas.suiteki.startSpriteIndex + i]?.texture;
    if (texUrl) suitekiUrls.add(texUrl);
  }
  const suitekiReady = Promise.all(
    [...suitekiUrls].map(async (url) => {
      const img = await loadTextureImage(url);
      if (img) suitekiTextures.set(url, createImageTexture(img, false));
    }),
  );

  await Promise.all([activeBackdropEntry.ready, suitekiReady, charaStage.setCharacter('PC0051')]);
  charaStage.setAccessoriesEnabled(true);
  const tarotMounted = mountTarotCard(charaStage).then(
    (handle) => {
      if (disposed) {
        handle.dispose();
        return;
      }
      tarot = handle;
      handle.setArcana(queuedArcana);
      handle.setVisible(activeSpec.tarotPose !== null);
    },
    (err: unknown) => {
      console.error('p3r embed: tarot card failed to mount', err);
    },
  );
  // Start settled in the idle loop behind the loading veil so the white wedge and Makoto never expose a seam.
  if (activeSpec.loopAnim) {
    currentHeroAnim = activeSpec.loopAnim;
    await charaStage.play(activeSpec.loopAnim, 0);
  } else if (activeSpec.startAnim) {
    currentHeroAnim = activeSpec.startAnim;
    await charaStage.play(activeSpec.startAnim, 0);
  }
  sceneEnterFrame = -getStartAnimFrames(activeSpec.startAnim);

  const renderAtFrame = (frame: number, subframe = 0): void => {
    if (disposed || vtPaused || controlPaused) return;
    setLiveSubframe(subframe);
    const reducedStride = isSoftwareGl ? SOFTWARE_FRAME_STRIDE : ecoQuality ? ECO_FRAME_STRIDE : 1;
    // A CPU picture can take longer than a refresh; without a rest the page around the stage would stutter.
    if (!throttle.due(frame, notifiedReady ? reducedStride : 1, isSoftwareGl)) return;

    if (activeSpec.showCharacter && activeSpec.startAnim && activeSpec.loopAnim) {
      const startFrames = getStartAnimFrames(activeSpec.startAnim);
      const elapsed = Math.max(0, frame - sceneEnterFrame);
      const targetHeroAnim = elapsed < startFrames ? activeSpec.startAnim : activeSpec.loopAnim;
      if (currentHeroAnim !== targetHeroAnim) {
        currentHeroAnim = targetHeroAnim;
        const animStart =
          targetHeroAnim === activeSpec.startAnim ? sceneEnterFrame : sceneEnterFrame + startFrames;
        void charaStage.play(targetHeroAnim, animStart);
      }
    }

    // Keep the white strip and wedge settled at 0 so no frame exposes a gap between the left shape and backdrop.
    const isMain = activeSpec.sceneId === 'main';
    stripMesh.position.set(0, 0, 0);
    wedgeMesh.position.set(0, 0, 0);
    const waveStartFrame = suitekiStartFrame ?? 0;
    activeBackdropEntry.backdrop.update(frame, isMain ? waveStartFrame : 0);
    compositor.render(frame);
    if (!notifiedReady) {
      notifiedReady = true;
      window.parent?.postMessage({ type: 'p3r-hero:ready', character: 'PC0051' }, '*');
    }
  };

  const clock = createClock('realtime', meta.fps);
  // After a slow refresh the clock takes several steps at once; only the last one is worth drawing.
  let drawQueued = false;
  const unsubClock = clock.onFrame(() => {
    if (drawQueued) return;
    drawQueued = true;
    queueMicrotask(() => {
      drawQueued = false;
      renderAtFrame(clock.frame, clock.subframe);
    });
  });

  const loadedScenes = new Map<string, Promise<void>>();
  const readyScenes = new Set<string>();
  const warmSurfaces = createScreenSurfaces(renderer);

  /** Draw a backdrop once off screen, so its shaders and textures reach the GPU before the scene change needs them. */
  const warmBackdrop = async (entry: CachedBackdrop): Promise<void> => {
    if (disposed || entry === activeBackdropEntry) return;
    const warm = buildCompositorFor(entry);
    const drawOffScreen = (): void => {
      setScreenOutputTarget(warmSurfaces.surface('embed-warm'));
      // The card is drawn too, or its first scene would pay for its textures.
      tarot?.setVisible(true);
      try {
        entry.backdrop.update(clock.frame, 0);
        warm.render(clock.frame);
      } finally {
        tarot?.setVisible(activeSpec.tarotPose !== null);
        setScreenOutputTarget(null);
      }
    };
    compileInsteadOfDraw(renderer, drawOffScreen);
    await programsLinked(renderer, () => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    if (!disposed) drawOffScreen();
    warm.dispose();
  };

  const loadScene = (sceneId: string): Promise<void> => {
    const spec = resolveEmbedSceneSpec(sceneId);
    let job = loadedScenes.get(spec.sceneId);
    if (!job) {
      const entry = getOrCreateBackdrop(spec);
      const clips = [spec.startAnim, spec.loopAnim].filter((id): id is string => id !== null);
      job = Promise.all([entry.ready, ...clips.map((id) => charaStage.prepare(id))]).then(async () => {
        await warmBackdrop(entry);
        readyScenes.add(spec.sceneId);
      });
      job.catch(() => loadedScenes.delete(spec.sceneId));
      loadedScenes.set(spec.sceneId, job);
    }
    return job;
  };

  /** Fetch every other scene in quiet moments, so changing page never waits for the network. */
  const loadRemainingScenes = async (): Promise<void> => {
    await tarotMounted;
    for (const sceneId of Object.keys(EMBED_SCENE_SPECS)) {
      if (disposed) return;
      await new Promise<void>((resolve) => {
        if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS });
        else window.setTimeout(resolve, 1);
      });
      await loadScene(sceneId).catch((err: unknown) => console.warn('p3r embed: scene not loaded yet', sceneId, err));
    }
  };

  const reportApplied = (spec: EmbedSceneSpec): void => {
    window.parent?.postMessage(
      { type: 'p3r-hero:scene-applied', sceneId: spec.sceneId, screenId: spec.screenId, anim: spec.startAnim ?? '' },
      '*',
    );
  };

  const applySceneSpec = (sceneId: string, framing: EmbedFraming | null): void => {
    const nextSpec = resolveEmbedSceneSpec(sceneId);
    activeSpec = nextSpec;
    sceneEnterFrame = clock.frame;
    charaStage.setViewFraming(framing ? resolveViewWindow(framing) : null);

    charaStage.setScreen(nextSpec.screenId);
    charaStage.setLookAdjustKey(nextSpec.lookAdjustKey);
    charaStage.setRenderMode(nextSpec.renderMode);
    whiteWedgeScene.visible = nextSpec.showWhiteWedge;
    charaScene.visible = nextSpec.showCharacter;
    tarot?.setVisible(nextSpec.tarotPose !== null);

    if (nextSpec.showCharacter && nextSpec.startAnim) {
      currentHeroAnim = nextSpec.startAnim;
      void charaStage.play(nextSpec.startAnim, sceneEnterFrame);
    } else {
      currentHeroAnim = '';
    }

    if (nextSpec.screenKey !== activeBackdropKey) {
      activeBackdropKey = nextSpec.screenKey;
      activeBackdropEntry = getOrCreateBackdrop(nextSpec);
      compositor.dispose();
      compositor = buildCompositorFor(activeBackdropEntry);
    }

    renderAtFrame(clock.frame);
    reportApplied(nextSpec);
  };

  const sceneRequests = createSceneRequests<EmbedFraming | null>({
    ready: (sceneId) => (readyScenes.has(sceneId) ? null : loadScene(sceneId)),
    start: applySceneSpec,
    repeat: (_sceneId, framing) => {
      charaStage.setViewFraming(framing ? resolveViewWindow(framing) : null);
      reportApplied(activeSpec);
    },
  });

  const onMessage = (ev: MessageEvent<unknown>): void => {
    if (!isAllowedEmbedOrigin(ev.origin)) return;
    if (!ev.data || typeof ev.data !== 'object') return;
    const payload = ev.data as {
      readonly type?: unknown;
      readonly sceneId?: unknown;
      readonly framing?: unknown;
      readonly active?: unknown;
      readonly paused?: unknown;
      readonly quality?: unknown;
      readonly accessories?: unknown;
      readonly replayStart?: unknown;
      readonly objectPosition?: unknown;
      readonly tarotIndex?: unknown;
      readonly index?: unknown;
    };

    if (payload.type === 'atelier:vt') {
      vtPaused = Boolean(payload.active);
      if (!vtPaused) renderAtFrame(clock.frame);
      return;
    }

    if (payload.type === 'atelier:query-metrics') {
      renderAtFrame(clock.frame);
      const head = charaStage.projectBoneToCanvas(['Jnt_C_Head_00', 'Jnt_Head', 'Head', 'head']);
      const neck = charaStage.projectBoneToCanvas(['Jnt_C_Neck_00', 'Jnt_Neck', 'Neck', 'neck']);
      window.parent?.postMessage(
        {
          type: 'atelier:metrics',
          sceneId: activeSpec.sceneId,
          viewport: { width: targetWidth, height: targetHeight },
          bones: { head, neck },
          alphaBbox: null,
        },
        '*',
      );
      return;
    }

    if (payload.type === 'atelier:scene' && typeof payload.sceneId === 'string') {
      sceneRequests.request(resolveEmbedSceneSpec(payload.sceneId).sceneId, sanitizeFraming(payload.framing));
      if (typeof payload.tarotIndex === 'number') {
        queuedArcana = payload.tarotIndex;
        tarot?.setArcana(payload.tarotIndex);
      }
      return;
    }

    if (payload.type === 'atelier:tarot' && typeof payload.index === 'number') {
      queuedArcana = payload.index;
      tarot?.setArcana(payload.index);
      return;
    }

    if (payload.type === 'atelier:control') {
      if (typeof payload.paused === 'boolean') {
        controlPaused = payload.paused;
      }
      if (payload.quality === 'eco' || payload.quality === 'high') {
        ecoQuality = payload.quality === 'eco';
      }
      if (typeof payload.accessories === 'boolean') {
        charaStage.setAccessoriesEnabled(payload.accessories);
      }
      if (typeof payload.objectPosition === 'string') {
        const safePos = sanitizeObjectPosition(payload.objectPosition);
        if (safePos) canvas.style.objectPosition = safePos;
      }
      if (payload.replayStart === true && activeSpec.sceneId === 'main') {
        suitekiStartFrame = clock.frame;
      }
      if (!controlPaused && !vtPaused) {
        renderAtFrame(clock.frame);
      }
    }
  };
  window.addEventListener('message', onMessage);

  renderAtFrame(0);
  void loadRemainingScenes();

  return () => {
    disposed = true;
    warmSurfaces.dispose();
    window.removeEventListener('message', onMessage);
    unsubClock();
    clock.dispose();
    tarot?.dispose();
    systemBoard.dispose();
    systemBoardMask.dispose();
    clearGroup(suitekiScene);
    suitekiBatch.dispose?.();
    for (const tex of suitekiTextures.values()) tex.dispose();
    suitekiTextures.clear();
    charaStage.dispose();
    for (const entry of backdropCache.values()) {
      entry.backdrop.dispose();
    }
    backdropCache.clear();
    compositor.dispose();
    stripGeom.dispose();
    wedgeGeom.dispose();
    whiteWedgeMat.dispose();
    charaQuadGeom.dispose();
    charaBlitMat.dispose();
    renderer.dispose();
  };
}
