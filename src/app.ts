import * as THREE from 'three';
import { createAudio, type AudioEngine } from './audio/engine';
import { preloadState } from './engine/assets';
import { createClock, type Clock, type ClockMode } from './engine/clock';
import {
  createMenuMachine,
  type MenuMachine,
  type MenuState,
  type ScreenId,
  type SubStateId,
} from './engine/fsm';
import { createInput, type Action, type InputSource, type PointerInput } from './engine/input';
import { glyphPlatformForDevice, setKeyHelpGlyphPlatform } from './screens/shared/keyhelp';
import { audio as generatedAudio, fixture, input as generatedInput, menuGraph, meta } from './generated';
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
  renderFrame(frame?: number): void;
  updateViewport(): void;
  dispose(): void;
}

const TARGET_ASPECT = meta.logicalWidth / meta.logicalHeight;

function createWebGL2Renderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const attrs: WebGLContextAttributes = {
    antialias: true,
    alpha: false,
    stencil: true,
    preserveDrawingBuffer: true,
  };
  const context = canvas.getContext('webgl2', attrs);
  const renderer = context
    ? new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        stencil: true,
        preserveDrawingBuffer: true,
      })
    : new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        stencil: true,
        preserveDrawingBuffer: true,
      });
  renderer.autoClear = false;
  return renderer;
}

export function createApp(config: AppConfig): P3RApp {
  const { canvas, mode } = config;
  const clock = createClock(mode, meta.fps);
  const input = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
    toLogical: (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) * meta.logicalWidth) / rect.width,
        y: ((clientY - rect.top) * meta.logicalHeight) / rect.height,
      };
    },
  });
  // Glyph switching & pointer routing are realtime-only so deterministic replay/verify frames stay unaffected.
  const unsubDevice =
    mode === 'realtime'
      ? input.onDeviceChange((device) => setKeyHelpGlyphPlatform(glyphPlatformForDevice(device)))
      : null;
  const unsubPointer =
    mode === 'realtime'
      ? input.onPointer((ev) => {
          if (!isReady || seekReplayMode || awaitingPreloadFor !== null) return;
          audio.unlock();
          const active = screens.get(fsm.state().screenId);
          active?.onPointer?.(ev, clock.frame);
        })
      : null;
  const fsm = createMenuMachine(menuGraph, clock);
  const audio = createAudio(generatedAudio);
  const screens = new Map<ScreenId, ScreenModule>();

  const renderer = createWebGL2Renderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(
    0,
    meta.logicalWidth,
    meta.logicalHeight,
    0,
    -1,
    1,
  );

  // Reference fixture boot state so initial boot parameters are anchored to Ground Truth.
  void fixture;

  let currentDpr = mode === 'deterministic' ? 1 : Math.max(1, window.devicePixelRatio || 1);
  let seekReplayMode = false;
  let isReady = false;
  let pendingRealtimeRender = false;
  let awaitingPreloadFor: SubStateId | null = null;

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
    renderFrame,
    updateViewport,
    dispose,
  };

  function applyRendererSizing(): void {
    currentDpr = mode === 'deterministic' ? 1 : Math.max(1, window.devicePixelRatio || 1);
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

    const nextDpr = mode === 'deterministic' ? 1 : Math.max(1, window.devicePixelRatio || 1);
    if (nextDpr !== currentDpr) {
      applyRendererSizing();
    }
    if (isReady) {
      renderFrame(clock.frame);
    }
  }

  function renderFrame(frame = clock.frame): void {
    // Realtime only: keep the previous frame on canvas while the target sub-state's textures load (no blank/flat boxes).
    if (awaitingPreloadFor !== null) return;
    const active = screens.get(fsm.state().screenId);
    if (active) {
      active.render(frame);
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

  const onFirstGesture = (): void => {
    audio.unlock();
    window.removeEventListener('keydown', onFirstGesture);
    window.removeEventListener('pointerdown', onFirstGesture);
  };
  window.addEventListener('keydown', onFirstGesture);
  window.addEventListener('pointerdown', onFirstGesture);

  const unsubInput = input.on((action) => {
    if (mode === 'realtime') {
      audio.unlock();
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
      if (handled && prev.subStateId !== next.subStateId) {
        input.lock(generatedInput.repeat.keyLockFrame);
      }
    }
  });

  const unsubTransition = fsm.onTransition(({ from, to }) => {
    if (from.screenId !== to.screenId) {
      screens.get(from.screenId)?.exit(to, clock.frame);
      screens.get(to.screenId)?.enter(from, clock.frame);
    }
    if (!seekReplayMode && from.subStateId !== to.subStateId) {
      const targetScreen = screens.get(to.screenId);
      const holdFrame = mode === 'realtime';
      if (holdFrame) awaitingPreloadFor = to.subStateId;
      void Promise.all([
        preloadState(to.subStateId),
        targetScreen?.preload?.(to.subStateId) ?? Promise.resolve(),
      ])
        .catch((err: unknown) => console.warn('preload failed; will retry on next entry', err))
        .then(() => {
          if (awaitingPreloadFor === to.subStateId) awaitingPreloadFor = null;
          if (!seekReplayMode && isReady && fsm.state().subStateId === to.subStateId) {
            renderFrame(clock.frame);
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

  const rootScreen = screens.get('root');
  const ready = Promise.all([
    preloadState('root.idle'),
    rootScreen?.preload?.('root.idle') ?? Promise.resolve(),
  ]).then(() => {
    isReady = true;
    renderFrame(clock.frame);
  });
  (appRef as { ready: Promise<void> }).ready = ready;

  function dispose(): void {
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
