import * as THREE from 'three';
import { createClock } from '../engine/clock';
import type { ScreenId } from '../engine/fsm';
import { measurements, meta } from '../generated';
import { createCharaStage } from '../render/chara3d';
import { createCharaBlitMaterial } from '../render/charaBlit';
import {
  create2DCamera,
  create2DScene,
  createCompositor,
  createFullscreenQuadGeometry,
  createMesh2D,
  type LayerDef,
} from '../render/compositor';
import { BACKDROP_FINAL_TARGET, createCampBackdrop } from '../screens/shared/backdrop';

const HERO_ANIM_START = 'A_PC0051_UIA0001_BASE_CampTopStart';
const HERO_ANIM_LOOP = 'A_PC0051_UIA0002_BASE_CampTopLoop';

const SCENE_TO_P3R_SCREEN: Readonly<Record<string, ScreenId>> = {
  main: 'root',
  projects: 'skill',
  journal: 'quest',
  portfolio: 'stats',
  music: 'item',
  lounge: 'equip',
  about: 'persona',
  archive: 'calendar',
  contact: 'sociallink',
  config: 'system',
};

const ALLOWED_LOCAL_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;
const ALLOWED_PROD_ORIGINS = new Set(['https://minhthuan.dev', 'https://www.minhthuan.dev']);
const SOFTWARE_GL_RE = /swiftshader|llvmpipe|softpipe|mesa/i;
const SOFTWARE_FRAME_STRIDE = 4;
const SOFTWARE_RES_DIVISOR = 2;

interface RootBackdropMeasurement {
  readonly backdrop: {
    readonly campInStartFrame: number;
    readonly charaStartAnimFrames: number;
    readonly heroOffsetX: number;
    readonly heroOffsetY: number;
  };
}

export function isHeroEmbedMode(search: string): boolean {
  return new URLSearchParams(search).get('embed') === 'hero';
}

export function mapAtelierSceneToP3RScreen(sceneId: string): ScreenId {
  return SCENE_TO_P3R_SCREEN[sceneId] ?? 'root';
}

export function isAllowedEmbedOrigin(origin: string): boolean {
  if (!origin) return false;
  return ALLOWED_PROD_ORIGINS.has(origin) || ALLOWED_LOCAL_ORIGIN_RE.test(origin);
}

export async function mountHeroEmbed(canvas: HTMLCanvasElement): Promise<() => void> {
  document.documentElement.style.background = 'transparent';
  document.body.style.background = 'transparent';
  canvas.style.background = 'transparent';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.objectFit = 'cover';
  canvas.style.objectPosition = 'left center';

  const zeroColor = new THREE.Color(0, 0, 0);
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
  const isSoftwareGl = SOFTWARE_GL_RE.test(glRendererName);
  const resDivisor = isSoftwareGl ? SOFTWARE_RES_DIVISOR : 1;
  const targetWidth = Math.round(meta.logicalWidth / resDivisor);
  const targetHeight = Math.round(meta.logicalHeight / resDivisor);
  renderer.setSize(targetWidth, targetHeight, false);

  const rootMeas = measurements['root-layout'] as RootBackdropMeasurement;
  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const charaScene = create2DScene('embed-hero-chara3d');
  const charaQuadGeom = createFullscreenQuadGeometry();
  const charaBlitMat = createCharaBlitMaterial({
    clipTopX: 1,
    clipBotX: 1,
    clipFeather: 0,
  });
  const charaBlitMesh = createMesh2D(
    charaQuadGeom,
    charaBlitMat,
    rootMeas.backdrop.heroOffsetX,
    rootMeas.backdrop.heroOffsetY,
    0,
  );
  charaScene.add(charaBlitMesh);

  const backdrop = createCampBackdrop({
    screenKey: 'Top',
    waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
    hologramRowKey: 'Top',
  });
  const charaStage = createCharaStage(renderer, 'root', { width: targetWidth, height: targetHeight });

  const offscreenBackdropLayers = backdrop.buildLayers(cam).filter((layer) => layer.target !== null);
  const layers: LayerDef[] = [
    ...offscreenBackdropLayers,
    {
      id: 'embed-hero-chara3d',
      target: null,
      clear: true,
      blendMode: 'normal',
      render: (ctx) => {
        renderer.setClearColor(zeroColor, 0);
        renderer.clear(true, true, true);
        charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
        charaStage.setBackdropOffsetPx(charaBlitMesh.position.x, charaBlitMesh.position.y);
        charaBlitMat.uniforms.uCharaTex.value = charaStage.render(ctx.frame);
      },
      scene: charaScene,
      camera: cam,
    },
  ];
  const compositor = createCompositor(renderer, layers);

  await Promise.all([backdrop.preload(), charaStage.setCharacter('PC0051')]);
  await charaStage.play(HERO_ANIM_LOOP, 0);
  await charaStage.play(HERO_ANIM_START, 0);

  let currentHeroAnim = HERO_ANIM_START;
  let notifiedReady = false;
  let disposed = false;
  let vtPaused = false;

  const renderAtFrame = (frame: number): void => {
    if (disposed || vtPaused) return;
    if (isSoftwareGl && notifiedReady && frame % SOFTWARE_FRAME_STRIDE !== 0) return;
    const targetHeroAnim =
      frame < rootMeas.backdrop.charaStartAnimFrames ? HERO_ANIM_START : HERO_ANIM_LOOP;
    if (currentHeroAnim !== targetHeroAnim) {
      currentHeroAnim = targetHeroAnim;
      const animStart = targetHeroAnim === HERO_ANIM_START ? 0 : rootMeas.backdrop.charaStartAnimFrames;
      void charaStage.play(targetHeroAnim, animStart);
    }
    backdrop.update(frame, 0);
    compositor.render(frame);
    if (!notifiedReady) {
      notifiedReady = true;
      window.parent?.postMessage({ type: 'p3r-hero:ready', character: 'PC0051' }, '*');
    }
  };

  const clock = createClock('realtime', meta.fps);
  const unsubClock = clock.onFrame((frame) => {
    renderAtFrame(frame);
  });

  const onMessage = (ev: MessageEvent<unknown>): void => {
    if (!isAllowedEmbedOrigin(ev.origin)) return;
    if (!ev.data || typeof ev.data !== 'object') return;
    const payload = ev.data as {
      readonly type?: unknown;
      readonly sceneId?: unknown;
      readonly active?: unknown;
    };
    if (payload.type === 'atelier:vt') {
      vtPaused = Boolean(payload.active);
      if (!vtPaused) renderAtFrame(clock.frame);
      return;
    }
    if (payload.type === 'atelier:scene' && typeof payload.sceneId === 'string') {
      charaStage.setScreen(mapAtelierSceneToP3RScreen(payload.sceneId));
      renderAtFrame(clock.frame);
    }
  };
  window.addEventListener('message', onMessage);

  renderAtFrame(0);

  return () => {
    disposed = true;
    window.removeEventListener('message', onMessage);
    unsubClock();
    clock.dispose();
    charaStage.dispose();
    backdrop.dispose();
    compositor.dispose();
    charaQuadGeom.dispose();
    charaBlitMat.dispose();
    renderer.dispose();
  };
}
