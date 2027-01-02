import * as THREE from 'three';
import { createAudio, type AudioEngine } from './audio/engine';
import { loadBootFonts, preloadState } from './engine/assets';
import { preloadInOrder } from './engine/prefetchChain';
import { createClock, type Clock, type ClockMode } from './engine/clock';
import {
  hasPendingTextureUploads,
  setScreenOutputTarget,
  pendingTextureUploadSnapshot,
  takePendingTextureUploads,
  takeScreenTextureUploads,
} from './render/compositor';
import { setLiveSubframe } from './render/liveTime';
import { compileInsteadOfDraw, programsLinked } from './render/precompile';
import { predecodeTexture, uploadTextureSliced } from './render/textureUpload';
import { createFramePacer, screenShownDuringHold } from './render/screenHold';
import { createScreenSurfaces } from './render/screenSurface';
import { campWipeTracker, createCampWipeRenderer, type CampWipeKind } from './screens/shared/campWipe';
import {
  createMenuMachine,
  type MenuMachine,
  type MenuState,
  type ScreenId,
  type SubStateId,
} from './engine/fsm';
import { createInput, type Action, type InputSource, type PointerInput } from './engine/input';
import {
  glyphPlatformForDevice,
  handleKeyHelpPointer,
  setKeyHelpGlyphPlatform,
} from './screens/shared/keyhelp';
import {
  audio as generatedAudio,
  fixture,
  input as generatedInput,
  measurements,
  menuGraph,
  meta,
} from './generated';
import { characterAssetPool } from './render/chara3d';
import { getPlaygroundState } from './playground/state';
import { createCalendarScreen } from './screens/calendar';
import { createEquipScreen } from './screens/equip';
import { createItemScreen } from './screens/item';
import { createPersonaScreen } from './screens/persona';
import { createQuestScreen } from './screens/quest';
import { createRootScreen } from './screens/root';
import { createSkillScreen } from './screens/skill';
import { createSocialLinkScreen } from './screens/sociallink';
import { createStatsScreen } from './screens/stats';
import { createSystemScreen } from './screens/system';

export interface ScreenModule {
  readonly id: ScreenId;
  readonly subStates: readonly SubStateId[];
  setContext?(app: P3RApp): void;
  preload?(subStateId: SubStateId): Promise<void>;
  reset?(): void;
  onAction?(action: Action, frame: number): boolean | void;
  onPointer?(ev: PointerInput, frame: number): boolean | void;
  enter(from: MenuState, frame: number): void;
  exit(to: MenuState, frame: number): void;
  render(frame: number): void;
  /** Bubble wipe between two pages of this screen, if that change has one. */
  pageWipe?(from: SubStateId, to: SubStateId): CampWipeKind | null;
  /** Draw a page that is being left, as it stood; needed by screens with a `pageWipe`. */
  renderPage?(page: SubStateId, frame: number): void;
}

export interface AppConfig {
  canvas: HTMLCanvasElement;
  mode: ClockMode;
}

export interface P3RApp {
  readonly clock: Clock;
  readonly input: InputSource;
  readonly fsm: MenuMachine;
  readonly audio: AudioEngine;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly ready: Promise<void>;
  readonly dpr: number;
  registerScreen(mod: ScreenModule): void;
  getScreen(id: ScreenId): ScreenModule | undefined;
  getAllScreens(): readonly ScreenModule[];
  setSeekReplayMode(active: boolean): void;
  prefetchDone?: () => boolean;
  renderFrame(frame?: number): void;
  updateViewport(): void;
  dispose(): void;
}

interface RuntimeConfigMeasurement {
  readonly pointerDeadzonePx: number;
  readonly loadingIndicatorDelayMs: number;
  readonly prefetchInitialDelayMs: number;
  readonly prefetchStepDelayMs: number;
  /** Longest wait for an idle moment before the next texture slice goes up anyway (two 60 fps frames). */
  readonly prefetchIdleTimeoutMs: number;
  readonly campBgmTrackId: string;
  readonly loadingBadge: {
    readonly rightPx: number;
    readonly bottomPx: number;
    readonly padXPx: number;
    readonly padYPx: number;
    readonly fontSizePx: number;
    readonly skewDeg: number;
    readonly borderWidthPx: number;
    readonly zIndex: number;
    readonly bgCss: string;
    readonly borderCss: string;
    readonly textCss: string;
  };
}

/** Textures decoded at once while other screens load in the background. */
const DECODE_AHEAD = 3;

/** Time one frame gives to an opening screen's textures; the root keeps moving in the rest. */
const UPLOAD_MS_PER_FRAME = 4;

const TARGET_ASPECT = meta.logicalWidth / meta.logicalHeight;

function getRuntimeMeas(): RuntimeConfigMeasurement {
  const rootMeas = measurements['root-layout'] as { readonly runtime: RuntimeConfigMeasurement };
  return rootMeas.runtime;
}

function createWebGL2Renderer(canvas: HTMLCanvasElement, mode: ClockMode): THREE.WebGLRenderer {
  const preserveDrawingBuffer = mode === 'deterministic';
  const attrs: WebGLContextAttributes = {
    antialias: true,
    alpha: false,
    stencil: true,
    preserveDrawingBuffer,
    powerPreference: 'high-performance',
  };
  const context = canvas.getContext('webgl2', attrs);
  const renderer = context
    ? new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        stencil: true,
        preserveDrawingBuffer,
        powerPreference: 'high-performance',
      })
    : new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        stencil: true,
        preserveDrawingBuffer,
        powerPreference: 'high-performance',
      });
  renderer.autoClear = false;
  // Reading link logs waits for the driver on every new program; the deterministic mode keeps the check.
  renderer.debug.checkShaderErrors = mode === 'deterministic';
  return renderer;
}

function mountLoadingBadge(cfg: RuntimeConfigMeasurement['loadingBadge']): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('div');
  el.id = 'p3r-loading-badge';
  el.textContent = 'LOADING...';
  el.style.position = 'fixed';
  el.style.right = `${cfg.rightPx}px`;
  el.style.bottom = `${cfg.bottomPx}px`;
  el.style.padding = `${cfg.padYPx}px ${cfg.padXPx}px`;
  el.style.fontSize = `${cfg.fontSizePx}px`;
  el.style.fontWeight = '700';
  el.style.letterSpacing = '0.12em';
  el.style.fontFamily = 'system-ui, -apple-system, sans-serif';
  el.style.color = cfg.textCss;
  el.style.background = cfg.bgCss;
  el.style.borderLeft = `${cfg.borderWidthPx * 2}px solid ${cfg.borderCss}`;
  el.style.transform = `skewX(${cfg.skewDeg}deg)`;
  el.style.pointerEvents = 'none';
  el.style.zIndex = String(cfg.zIndex);
  el.style.display = 'none';
  document.body.appendChild(el);
  return el;
}

function resolveCueForAction(action: Action): string | null {
  if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
    return '0';
  }
  if (action === 'confirm' || action.startsWith('open.')) {
    return 'cue.confirm';
  }
  if (action === 'cancel') {
    return 'cue.cancel';
  }
  if (
    action === 'prevTab' ||
    action === 'nextTab' ||
    action === 'prevSubTab' ||
    action === 'nextSubTab' ||
    action === 'detail' ||
    action === 'option' ||
    action === 'bgToggle'
  ) {
    return 'cue.page';
  }
  return null;
}

export function createApp(config: AppConfig): P3RApp {
  const { canvas, mode } = config;
  const runtimeMeas = getRuntimeMeas();
  const clock = createClock(mode, meta.fps);
  const input = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
    canvasElement: canvas,
    pointerDeadzonePx: mode === 'realtime' ? runtimeMeas.pointerDeadzonePx : 0,
    desktopPcBindings: mode === 'realtime',
    toLogical: (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) * meta.logicalWidth) / rect.width,
        y: ((clientY - rect.top) * meta.logicalHeight) / rect.height,
      };
    },
  });

  const fsm = createMenuMachine(menuGraph, clock);
  const audio = createAudio(generatedAudio);
  const screens = new Map<ScreenId, ScreenModule>();

  if (mode === 'realtime') {
    audio.startBgm(audio.getSettings().bgmTrackId || runtimeMeas.campBgmTrackId);
    audio.prepare();
  }

  const renderer = createWebGL2Renderer(canvas, mode);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(
    0,
    meta.logicalWidth,
    meta.logicalHeight,
    0,
    -1,
    1,
  );

  const surfaces = createScreenSurfaces(renderer);
  const campWipe = campWipeTracker;
  let campWipeRenderer: ReturnType<typeof createCampWipeRenderer> | null = null;
  let wipeSeq = 0;
  let capturedWipeKey: string | null = null;
  /** Debug: route the single-screen path through an offscreen surface (pixel-identity check for wipe transitions). */
  const debugOffscreenScreens =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('offscreenScreens') === '1';

  // Reference fixture boot state so initial boot parameters are anchored to Ground Truth.
  void fixture;

  // ADR 0007: Both deterministic and realtime modes render at native 1920x1080 (DPR = 1).
  const currentDpr = 1;
  let seekReplayMode = false;
  let isReady = false;
  let disposed = false;
  let pendingRealtimeRender = false;
  let awaitingPreloadFor: SubStateId | null = null;
  /** Screen drawn during the loading hold; null keeps the last picture, undefined means no hold. */
  let heldScreen: ScreenId | null | undefined;
  let loadingBadgeTimer: ReturnType<typeof setTimeout> | null = null;
  const loadingBadgeEl = mode === 'realtime' ? mountLoadingBadge(runtimeMeas.loadingBadge) : null;

  /** Upload textures created by preloads now, while the previous frame is held, not on the next screen's first frame. */
  const warmedScreens = new Set<ScreenId>(['root']);

  async function warmScreenRender(screenId: ScreenId): Promise<void> {
    const mod = screens.get(screenId);
    if (!mod || warmedScreens.has(screenId)) return;
    warmedScreens.add(screenId);
    const warmSurface = surfaces.surface('wipe-new');
    const drawOffScreen = (): void => {
      setScreenOutputTarget(warmSurface);
      try {
        mod.render(clock.frame);
      } finally {
        setScreenOutputTarget(null);
      }
    };
    compileInsteadOfDraw(renderer, drawOffScreen);
    await programsLinked(renderer, nextFrame);
    await nextIdle();
    // The visitor may have opened this very screen meanwhile; drawing it again would only cost a frame.
    if (!disposed && fsm.state().screenId !== screenId) drawOffScreen();
  }

  function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }

  let isPrefetchDone = mode !== 'realtime';

  function uploadPendingTextures(maxCount?: number): void {
    for (const tex of takePendingTextureUploads(maxCount)) {
      renderer.initTexture(tex);
    }
  }

  /** Next idle moment, but never while a screen change or its loading hold needs the main thread. */
  function nextIdle(): Promise<void> {
    return new Promise((resolve) => {
      const attempt = (): void => {
        const busy = awaitingPreloadFor !== null || campWipe.active(fsm.state().screenId, clock.frame) !== null;
        if (busy && !disposed) {
          setTimeout(attempt, runtimeMeas.loadingIndicatorDelayMs);
          return;
        }
        resolve();
      };
      if (window.requestIdleCallback) {
        window.requestIdleCallback(attempt, { timeout: runtimeMeas.prefetchIdleTimeoutMs });
      } else {
        window.setTimeout(attempt, 1);
      }
    });
  }

  /** Taken from the queue by the background, not on the GPU yet. */
  const backgroundUploads = new Set<THREE.Texture>();

  /** Decode off-thread and upload in slices; a short decode-ahead keeps few decoded copies in memory. */
  async function uploadPendingInBackground(): Promise<void> {
    const inFlight: THREE.Texture[] = [];
    while (!disposed) {
      for (const tex of takePendingTextureUploads(DECODE_AHEAD - inFlight.length)) {
        predecodeTexture(tex);
        backgroundUploads.add(tex);
        inFlight.push(tex);
      }
      const next = inFlight.shift();
      if (!next) return;
      await uploadTextureSliced(renderer, next, nextIdle);
      backgroundUploads.delete(next);
    }
  }

  /** Put an opening screen's textures on the GPU behind the loading hold, decoded off the main thread. */
  async function uploadScreenTextures(screenId: ScreenId, queuedBefore: ReadonlySet<THREE.Texture>): Promise<void> {
    const textures = takeScreenTextureUploads(warmedScreens.has(screenId), queuedBefore, backgroundUploads);
    textures.forEach(predecodeTexture);
    const pace = createFramePacer(UPLOAD_MS_PER_FRAME, nextFrame);
    for (const tex of textures) {
      await pace();
      await uploadTextureSliced(renderer, tex, pace);
    }
    warmedScreens.add(screenId);
  }

  /** Background downloads pause here while the player waits for a screen, so that screen gets the connection. */
  const playerScreenWaiters: Array<() => void> = [];
  function waitForPlayerScreen(): Promise<void> {
    if (awaitingPreloadFor === null) return Promise.resolve();
    return new Promise((resolve) => playerScreenWaiters.push(resolve));
  }
  function setLoadingHold(subStateId: SubStateId | null): void {
    awaitingPreloadFor = subStateId;
    if (subStateId === null) {
      heldScreen = undefined;
      playerScreenWaiters.splice(0).forEach((resolve) => resolve());
    }
    if (canvas.dataset) {
      canvas.dataset.loadingHold = subStateId !== null ? '1' : '0';
    }
    if (loadingBadgeTimer !== null) {
      clearTimeout(loadingBadgeTimer);
      loadingBadgeTimer = null;
    }
    if (subStateId === null) {
      if (loadingBadgeEl) loadingBadgeEl.style.display = 'none';
      return;
    }
    if (loadingBadgeEl) {
      loadingBadgeTimer = setTimeout(() => {
        if (!disposed && awaitingPreloadFor === subStateId && loadingBadgeEl) {
          loadingBadgeEl.style.display = 'block';
        }
      }, runtimeMeas.loadingIndicatorDelayMs);
    }
  }

  // Glyph switching & pointer routing are realtime-only so deterministic replay/verify frames stay unaffected.
  const unsubDevice =
    mode === 'realtime'
      ? input.onDeviceChange((device, brand) => setKeyHelpGlyphPlatform(glyphPlatformForDevice(device, brand)))
      : null;
  const unsubPointer =
    mode === 'realtime'
      ? input.onPointer((ev) => {
          if (!isReady || seekReplayMode || awaitingPreloadFor !== null) return;
          if (ev.type === 'down') {
            audio.unlock();
          }
          const active = screens.get(fsm.state().screenId);
          const handled = active?.onPointer?.(ev, clock.frame) === true;
          if (!handled) {
            handleKeyHelpPointer(ev, (act) => input.inject(act));
          }
        })
      : null;

  const appRef: P3RApp = {
    clock,
    input,
    fsm,
    audio,
    renderer,
    scene,
    camera,
    ready: Promise.resolve(),
    get dpr(): number {
      return currentDpr;
    },
    registerScreen,
    getScreen: (id: ScreenId) => screens.get(id),
    getAllScreens: () => [...screens.values()],
    setSeekReplayMode: (active: boolean) => {
      seekReplayMode = active;
    },
    prefetchDone: () => isPrefetchDone,
    renderFrame,
    updateViewport,
    dispose,
  };

  function applyRendererSizing(): void {
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(meta.logicalWidth, meta.logicalHeight, false);
  }

  function updateViewport(): void {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const viewportAspect = vw / vh;

    let cssWidth: number;
    let cssHeight: number;
    if (viewportAspect > TARGET_ASPECT) {
      cssHeight = vh;
      cssWidth = vh * TARGET_ASPECT;
    } else {
      cssWidth = vw;
      cssHeight = vw / TARGET_ASPECT;
    }

    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    if (isReady) {
      renderFrame(clock.frame);
    }
  }

  function renderFrame(frame = clock.frame): void {
    // Realtime only: the target sub-state's textures are still loading (no blank/flat boxes), so the root stays live or
    // the previous frame stays on canvas.
    if (awaitingPreloadFor !== null) {
      if (heldScreen) {
        setLiveSubframe(clock.subframe);
        screens.get(heldScreen)?.render(frame);
      }
      return;
    }
    setLiveSubframe(clock.subframe);
    const current = fsm.state().screenId;
    const active = screens.get(current);
    const wipe = campWipe.active(current, frame);
    const outgoing = wipe ? screens.get(wipe.from) : undefined;
    if (active && wipe && outgoing) {
      // Outgoing first, so the incoming screen's per-frame state (hit regions, overlays) is the one left standing.
      const oldSurface = surfaces.surface('wipe-old');
      const newSurface = surfaces.surface('wipe-new');
      const activeWipeKey = `${wipeSeq}:${wipe.from}->${current}`;
      const freezeOutgoing = wipe.from === 'root' && mode !== 'realtime';
      const needOldRender = mode !== 'realtime' || capturedWipeKey !== activeWipeKey;
      try {
        if (needOldRender) {
          setScreenOutputTarget(oldSurface);
          // The game freezes the root when it leaves; the return wipe keeps the sub-screen running.
          if (wipe.fromPage) outgoing.renderPage?.(wipe.fromPage, frame);
          else outgoing.render(freezeOutgoing ? frame - wipe.elapsed : frame);
          capturedWipeKey = activeWipeKey;
        }
        setScreenOutputTarget(newSurface);
        active.render(frame);
      } finally {
        setScreenOutputTarget(null);
      }
      campWipeRenderer ??= createCampWipeRenderer(renderer);
      if (wipe.kind === 'change') {
        campWipeRenderer.render(oldSurface.texture, newSurface.texture, wipe.elapsed);
      } else {
        campWipeRenderer.renderClose(oldSurface.texture, newSurface.texture, wipe.elapsed);
      }
    } else if (active) {
      capturedWipeKey = null;
      if (debugOffscreenScreens) {
        const surface = surfaces.surface('screen-a');
        setScreenOutputTarget(surface);
        try {
          active.render(frame);
        } finally {
          setScreenOutputTarget(null);
        }
        surfaces.blitToCanvas(surface);
      } else {
        active.render(frame);
      }
    }
    if (scene.children.length > 0) {
      renderer.render(scene, camera);
    }
  }

  function registerScreen(mod: ScreenModule): void {
    mod.setContext?.(appRef);
    screens.set(mod.id, mod);
    const current = fsm.state();
    if (current.screenId === mod.id) {
      mod.enter(current, clock.frame);
      if (isReady) {
        renderFrame(clock.frame);
      }
    }
  }

  const onFirstGesture = (ev: Event): void => {
    if (ev.type === 'pointerdown' && ev.target && ev.target !== canvas) return;
    audio.unlock();
    window.removeEventListener('keydown', onFirstGesture);
    window.removeEventListener('pointerdown', onFirstGesture);
  };
  window.addEventListener('keydown', onFirstGesture);
  window.addEventListener('pointerdown', onFirstGesture);

  const unsubInput = input.on((action) => {
    if (mode === 'realtime') {
      audio.unlock();
      const cue = resolveCueForAction(action);
      if (cue) {
        audio.play(cue, clock.frame);
      }
    }
    const prev = fsm.state();
    // During deterministic timeline seek(), segment entry inputs at seg.start already transitioned fsm via setState().
    const isSegmentEntryTrigger = seekReplayMode && clock.frame === prev.enteredAt;
    let consumed = false;
    if (!isSegmentEntryTrigger) {
      consumed = screens.get(prev.screenId)?.onAction?.(action, clock.frame) === true;
    }
    if (!seekReplayMode && !consumed) {
      const handled = fsm.dispatch(action);
      const next = fsm.state();
      if (handled && prev.subStateId !== next.subStateId && mode === 'deterministic') {
        input.lock(generatedInput.repeat.keyLockFrame);
      }
    }
  });

  const unsubTransition = fsm.onTransition(({ from, to }) => {
    if (from.screenId !== to.screenId) {
      wipeSeq += 1;
      screens.get(from.screenId)?.exit(to, clock.frame);
      screens.get(to.screenId)?.enter(from, clock.frame);
      campWipe.onScreenChange(from.screenId, to.screenId, clock.frame, mode === 'realtime');
    }
    const pageWipe =
      from.screenId === to.screenId ? (screens.get(to.screenId)?.pageWipe?.(from.subStateId, to.subStateId) ?? null) : null;
    if (from.screenId === to.screenId && from.subStateId !== to.subStateId) {
      if (pageWipe) wipeSeq += 1;
      campWipe.onPageChange(to.screenId, from.subStateId, pageWipe, clock.frame, mode === 'realtime');
    }
    if (!seekReplayMode && from.subStateId !== to.subStateId) {
      const transitionFrame = clock.frame;
      const targetScreen = screens.get(to.screenId);
      const holdFrame = mode === 'realtime';
      const queuedBefore = pendingTextureUploadSnapshot();
      if (holdFrame) {
        heldScreen = screenShownDuringHold(heldScreen, from.screenId, to.screenId);
        setLoadingHold(to.subStateId);
      }
      void Promise.all([
        preloadState(to.subStateId),
        targetScreen?.preload?.(to.subStateId) ?? Promise.resolve(),
      ])
        .then(() => (holdFrame ? uploadScreenTextures(to.screenId, queuedBefore) : undefined))
        .catch((err: unknown) => console.warn('preload failed; will retry on next entry', err))
        .then(() => {
          if (awaitingPreloadFor === to.subStateId) setLoadingHold(null);
          if (!seekReplayMode && isReady && fsm.state().subStateId === to.subStateId) {
            if (holdFrame && (from.screenId !== to.screenId || pageWipe) && clock.frame > transitionFrame) {
              wipeSeq += 1;
              targetScreen?.enter(from, clock.frame);
              campWipe.restart(to.screenId, clock.frame, true);
            }
            if (!holdFrame || clock.frame > transitionFrame) {
              renderFrame(clock.frame);
            }
          }
        });
    }
  });

  const unsubClock = clock.onFrame((frame) => {
    if (!seekReplayMode && isReady) {
      if (mode === 'realtime') {
        if (!pendingRealtimeRender) {
          pendingRealtimeRender = true;
          queueMicrotask(() => {
            pendingRealtimeRender = false;
            if (!seekReplayMode && isReady) {
              renderFrame(clock.frame);
            }
          });
        }
      } else {
        renderFrame(frame);
      }
    }
  });

  registerScreen(createRootScreen());
  registerScreen(createSkillScreen());
  registerScreen(createItemScreen());
  registerScreen(createEquipScreen());
  registerScreen(createPersonaScreen());
  registerScreen(createQuestScreen());
  registerScreen(createSocialLinkScreen());
  registerScreen(createStatsScreen());
  registerScreen(createCalendarScreen());
  registerScreen(createSystemScreen());
  applyRendererSizing();
  updateViewport();
  window.addEventListener('resize', updateViewport);

  let idlePrefetchTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleBackgroundPrefetch(): void {
    if (mode !== 'realtime' || typeof window === 'undefined') return;
    const queue: Array<{ readonly screenId: ScreenId; readonly subStateId: SubStateId }> = [
      { screenId: 'skill', subStateId: 'skill.partySelect' },
      { screenId: 'item', subStateId: 'item.list' },
      { screenId: 'stats', subStateId: 'stats.partyList' },
      { screenId: 'equip', subStateId: 'equip.partyList' },
      { screenId: 'quest', subStateId: 'quest.requests' },
      { screenId: 'calendar', subStateId: 'calendar.monthGrid' },
      { screenId: 'system', subStateId: 'system.top' },
      { screenId: 'socialLink', subStateId: 'socialLink.list' },
      { screenId: 'persona', subStateId: 'persona.list' },
    ];
    /** Image files come down in their own chain, so the network never waits for the GPU uploads below. */
    const downloadScreenImages = (ids: readonly SubStateId[]): Promise<void> =>
      preloadInOrder(ids, preloadState, waitForPlayerScreen, () => disposed);
    let pendingWarmScreen: ScreenId | null = null;
    const warmStepDelayMs = runtimeMeas.loadingIndicatorDelayMs;
    const drainStepDelayMs = runtimeMeas.prefetchStepDelayMs / runtimeMeas.loadingIndicatorDelayMs > 0
      ? Math.min(runtimeMeas.prefetchStepDelayMs, runtimeMeas.loadingIndicatorDelayMs)
      : runtimeMeas.prefetchStepDelayMs;
    const runNext = (): void => {
      if (disposed) return;
      if (queue.length === 0 && !hasPendingTextureUploads() && pendingWarmScreen === null) {
        isPrefetchDone = true;
        return;
      }
      const idle =
        (
          window as Window & {
            requestIdleCallback?: (cb: () => void) => number;
          }
        ).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1));
      idle(() => {
        if (disposed) return;
        const curScreen = fsm.state().screenId;
        if (awaitingPreloadFor !== null || campWipe.active(curScreen, clock.frame) !== null) {
          idlePrefetchTimer = setTimeout(runNext, warmStepDelayMs);
          return;
        }
        if (hasPendingTextureUploads()) {
          void uploadPendingInBackground().then(() => {
            if (!disposed) idlePrefetchTimer = setTimeout(runNext, 1);
          });
          return;
        }
        if (pendingWarmScreen !== null) {
          const targetId = pendingWarmScreen;
          pendingWarmScreen = null;
          void warmScreenRender(targetId).then(() => {
            if (!disposed) idlePrefetchTimer = setTimeout(runNext, 1);
          });
          return;
        }
        const next = queue.shift();
        if (!next) {
          isPrefetchDone = true;
          return;
        }
        const nextScreen = screens.get(next.screenId);
        void Promise.all([
          preloadState(next.subStateId),
          nextScreen?.preload?.(next.subStateId) ?? Promise.resolve(),
        ])
          .catch(() => undefined)
          .then(() => {
            pendingWarmScreen = next.screenId;
            if (!disposed) {
              idlePrefetchTimer = setTimeout(runNext, drainStepDelayMs);
            }
          });
      });
    };
    idlePrefetchTimer = setTimeout(() => {
      const targetCharId = getPlaygroundState().characterId;
      void characterAssetPool.prefetchCharacter(targetCharId).catch(() => undefined);
      void downloadScreenImages(queue.map((entry) => entry.subStateId));
      runNext();
    }, runtimeMeas.prefetchInitialDelayMs);
  }

  if (loadingBadgeEl) loadingBadgeEl.style.display = 'block';
  const rootScreen = screens.get('root');
  const ready = Promise.all([
    preloadState('root.idle'),
    // A replay may jump to any screen as soon as it is ready, so it waits for the fonts the root does not need.
    mode === 'deterministic' ? loadBootFonts() : Promise.resolve(),
    rootScreen?.preload?.('root.idle') ?? Promise.resolve(),
  ]).then(async () => {
    if (mode === 'realtime') {
      const immediately = (): Promise<void> => Promise.resolve();
      await Promise.all(takePendingTextureUploads().map((tex) => uploadTextureSliced(renderer, tex, immediately)));
    }
  }).then(() => {
    if (mode === 'realtime') {
      uploadPendingTextures();
      const warmOld = surfaces.surface('wipe-old');
      const warmNew = surfaces.surface('wipe-new');
      setScreenOutputTarget(warmOld);
      try {
        screens.get('root')?.render(clock.frame);
      } finally {
        setScreenOutputTarget(null);
      }
      campWipeRenderer ??= createCampWipeRenderer(renderer);
      campWipeRenderer.render(warmOld.texture, warmNew.texture, 1);
      campWipeRenderer.renderClose(warmOld.texture, warmNew.texture, 1);
    }
    if (mode === 'realtime') {
      if (loadingBadgeEl) loadingBadgeEl.style.display = 'none';
      // The clock ran while files loaded; without this the opening would start somewhere in its middle.
      if (fsm.state().screenId === 'root' && fsm.state().enteredAt === 0) clock.reset(0);
    }
    isReady = true;
    renderFrame(clock.frame);
    scheduleBackgroundPrefetch();
  });
  (appRef as { ready: Promise<void> }).ready = ready;

  function dispose(): void {
    disposed = true;
    setLoadingHold(null);
    surfaces.dispose();
    campWipeRenderer?.dispose();
    if (idlePrefetchTimer !== null) {
      clearTimeout(idlePrefetchTimer);
      idlePrefetchTimer = null;
    }
    loadingBadgeEl?.remove();
    window.removeEventListener('resize', updateViewport);
    window.removeEventListener('keydown', onFirstGesture);
    window.removeEventListener('pointerdown', onFirstGesture);
    unsubClock();
    unsubTransition();
    unsubInput();
    unsubDevice?.();
    unsubPointer?.();
    audio.dispose();
    input.dispose();
    clock.dispose();
    renderer.dispose();
  }

  return appRef;
}
