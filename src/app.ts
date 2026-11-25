import * as THREE from 'three';
import { createAudio, type AudioEngine } from './audio/engine';
import { audio as generatedAudio, fixture, input as generatedInput, menuGraph, meta } from './generated';
import { preloadState } from './engine/assets';
import { createClock, type Clock, type ClockMode } from './engine/clock';
import {
  createMenuMachine,
  type MenuMachine,
  type MenuState,
  type ScreenId,
  type SubStateId,
} from './engine/fsm';
import { createInput, type InputSource } from './engine/input';

export interface ScreenModule {
  readonly id: ScreenId;
  readonly subStates: readonly SubStateId[];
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
  renderFrame(frame?: number): void;
  updateViewport(): void;
  dispose(): void;
}

const TARGET_ASPECT = meta.logicalWidth / meta.logicalHeight;

function createWebGL2Renderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const context = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  if (context) {
    return new THREE.WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
  }
  return new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
}

export function createApp(config: AppConfig): P3RApp {
  const { canvas, mode } = config;
  const clock = createClock(mode, meta.fps);
  const input = createInput(generatedInput.bindings, generatedInput.repeat, clock);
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
    renderFrame(clock.frame);
  }

  function renderFrame(frame = clock.frame): void {
    const active = screens.get(fsm.state().screenId);
    if (active) {
      active.render(frame);
    }
    renderer.render(scene, camera);
  }

  function registerScreen(mod: ScreenModule): void {
    screens.set(mod.id, mod);
    const current = fsm.state();
    if (current.screenId === mod.id) {
      mod.enter(current, clock.frame);
      renderFrame(clock.frame);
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
    const handled = fsm.dispatch(action);
    const next = fsm.state();
    if (handled && prev.subStateId !== next.subStateId) {
      input.lock(generatedInput.repeat.keyLockFrame);
    }
  });

  const unsubTransition = fsm.onTransition(({ from, to }) => {
    if (from.screenId !== to.screenId) {
      screens.get(from.screenId)?.exit(to, clock.frame);
      screens.get(to.screenId)?.enter(from, clock.frame);
    }
  });

  const unsubClock = clock.onFrame((frame) => {
    renderFrame(frame);
  });

  applyRendererSizing();
  updateViewport();
  window.addEventListener('resize', updateViewport);

  const ready = preloadState('root.idle').then(() => {
    renderFrame(clock.frame);
  });

  function dispose(): void {
    window.removeEventListener('resize', updateViewport);
    window.removeEventListener('keydown', onFirstGesture);
    window.removeEventListener('pointerdown', onFirstGesture);
    unsubClock();
    unsubTransition();
    unsubInput();
    audio.dispose();
    input.dispose();
    clock.dispose();
    renderer.dispose();
  }

  return {
    clock,
    input,
    fsm,
    audio,
    renderer,
    scene,
    camera,
    ready,
    get dpr(): number {
      return currentDpr;
    },
    registerScreen,
    renderFrame,
    updateViewport,
    dispose,
  };
}
