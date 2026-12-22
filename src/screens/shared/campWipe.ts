import * as THREE from 'three';
import { measurements, meta, plg } from '../../generated';
import type { ScreenId } from '../../engine/fsm';
import { create2DCamera } from '../../render/compositor';
import type { RgbaTuple } from '../../render/color';
import { buildPlgMesh } from '../../render/plg';
import { createFullscreenClipQuad } from '../../render/screenSurface';
import { evaluateAnimFrames } from './easing';

/**
 * Camp screen-change wipe (root -> sub-screen).
 * - Hole: the incoming screen shows through the native PLG blob Wipe_In_Mask_B, which grows from a fixed anchor until
 *   it covers the screen; the outgoing screen keeps rendering outside it.
 * - Exit tint: on the outgoing root, Wipe_In_Mask_A (same anchor) grows to its native end scale; inside it the
 *   backdrop/title turn into one flat colour and the character into a flat silhouette colour, under the menu text.
 * Shapes, mask threshold and the exit curve type are native; anchor, durations, hole curve and colours are
 * footage-fit (see camp-wipe.json notes).
 */
interface CampChangeWipeMeasurement {
  readonly maskShape: string;
  /** FOOTAGE-FIT: blob origin on screen (1920x1080), shared by the hole and the exit tint. */
  readonly anchorPx: readonly [number, number];
  /** FOOTAGE-FIT: frames from the screen change until the blob covers the screen. */
  readonly holeFrames: number;
  readonly realtimeDurationMs?: number;
  /** FOOTAGE-FIT: ease-in exponent of the blob scale. */
  readonly holeExponent: number;
  /** Scale at which the blob covers 1920x1080 from the anchor. */
  readonly holeEndScale: number;
  /** MM_UI_OneMask: clamp((maskAlpha - threshold) * gain). */
  readonly maskAlphaThreshold: number;
  readonly maskAlphaGain: number;
}

interface CampExitTintMeasurement {
  readonly maskShape: string;
  /** Native EOneAnimType (WipeChangeMaskAAnimType). */
  readonly animType: string;
  /** FOOTAGE-FIT duration (native WipeChangeMaskAFrame is 12). */
  readonly frames: number;
  readonly endScale: number;
  /** FOOTAGE-FIT: frames the tint starts before the hole (footage tint onset is one frame ahead of the screen change). */
  readonly leadFrames: number;
  /** FOOTAGE-FIT: wipe elapsed frame from which the root wallet is hidden (footage: visible f253, gone f254). */
  readonly walletHideElapsed: number;
  /** FOOTAGE-FIT sRGB 0..1. */
  readonly fillColor: RgbaTuple;
  readonly silhouetteColor: RgbaTuple;
  /** sRGB luminance band below which character ink stays dark (see notes). */
  readonly silhouetteInkBand: readonly [number, number];
}

interface CloseBubbleSpec {
  readonly centerPx: readonly [number, number];
  readonly startRadiusPx: number;
  readonly endRadiusPx: number;
  readonly exponent: number;
  readonly delayFrac: number;
}

/** FOOTAGE-FIT: the sub-screen -> root reveal (cancel input at f501 / f798: two opposite-corner circular bubbles). */
interface CampCloseWipeMeasurement {
  readonly maskShape: string;
  /** FOOTAGE-FIT: blob origin for backward-compatible curve helpers (three.js y-up, 1920x1080). */
  readonly anchorPx: readonly [number, number];
  readonly holeFrames: number;
  readonly realtimeDurationMs?: number;
  readonly holeExponent: number;
  readonly holeEndScale: number;
  readonly edgeFeatherPx: number;
  readonly bubbles: {
    readonly topRight: CloseBubbleSpec;
    readonly bottomLeft: CloseBubbleSpec;
  };
}

const wipeMeas = measurements['camp-wipe'] as {
  readonly change: CampChangeWipeMeasurement;
  readonly close: CampCloseWipeMeasurement;
  readonly exit: CampExitTintMeasurement;
};
const meas = wipeMeas.change;
const closeMeas = wipeMeas.close;
const exitMeas = wipeMeas.exit;

export const CAMP_WIPE_MASK_THRESHOLD = meas.maskAlphaThreshold;
export const CAMP_WIPE_MASK_GAIN = meas.maskAlphaGain;

export function changeWipeHoleScale(elapsed: number): number {
  if (elapsed <= 0) return 0;
  const t = Math.min(1, elapsed / meas.holeFrames);
  return meas.holeEndScale * Math.pow(t, meas.holeExponent);
}

/** Hole scale of the sub-screen -> root reveal (same blob, its own footage-fit curve). */
export function closeHoleScale(elapsed: number): number {
  if (elapsed <= 0) return 0;
  const t = Math.min(1, elapsed / closeMeas.holeFrames);
  return closeMeas.holeEndScale * Math.pow(t, closeMeas.holeExponent);
}

/** Hole blob for a wipe that started from `from`: scale and anchor (each direction has its own footage-fit values). */
export function campWipeHole(from: ScreenId, elapsed: number): { scale: number; anchorPx: readonly [number, number] } {
  return from === 'root'
    ? { scale: changeWipeHoleScale(elapsed), anchorPx: meas.anchorPx }
    : { scale: closeHoleScale(elapsed), anchorPx: closeMeas.anchorPx };
}

export interface CloseBubbleState {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

function evalBubbleRadius(spec: CloseBubbleSpec, rawFrac: number): number {
  if (rawFrac < 0) return 0;
  const delay = spec.delayFrac;
  if (rawFrac <= delay) return spec.startRadiusPx;
  const span = Math.max(1 - delay, Number.EPSILON);
  const u = Math.min(1, (rawFrac - delay) / span);
  return spec.startRadiusPx + (spec.endRadiusPx - spec.startRadiusPx) * Math.pow(u, spec.exponent);
}

/** Compute the two opposite-corner circular reveal bubbles (top-down 1920x1080 logical px) for return-to-root. */
export function campCloseBubbles(elapsed: number): {
  readonly topRight: CloseBubbleState;
  readonly bottomLeft: CloseBubbleState;
} {
  if (elapsed < 0) {
    const tr = closeMeas.bubbles.topRight;
    const bl = closeMeas.bubbles.bottomLeft;
    return {
      topRight: { x: tr.centerPx[0], y: tr.centerPx[1], r: 0 },
      bottomLeft: { x: bl.centerPx[0], y: bl.centerPx[1], r: 0 },
    };
  }
  const u = Math.min(1, elapsed / closeMeas.holeFrames);
  const tr = closeMeas.bubbles.topRight;
  const bl = closeMeas.bubbles.bottomLeft;
  return {
    topRight: { x: tr.centerPx[0], y: tr.centerPx[1], r: evalBubbleRadius(tr, u) },
    bottomLeft: { x: bl.centerPx[0], y: bl.centerPx[1], r: evalBubbleRadius(bl, u) },
  };
}

/** Hole scale for a wipe that started from `from` (root leaving for a sub-screen, or a sub-screen returning to root). */
export function campWipeHoleScale(from: ScreenId, elapsed: number): number {
  return from === 'root' ? changeWipeHoleScale(elapsed) : closeHoleScale(elapsed);
}

/** Root wallet box and digits: hidden once the root exit wipe reaches walletHideElapsed (footage-fit). */
export function campWalletVisible(elapsed: number | null): boolean {
  return elapsed === null || elapsed < exitMeas.walletHideElapsed;
}

/** `elapsed` counts from the screen change; the tint runs `leadFrames` ahead of it (footage-fit). */
export function exitTintScale(elapsed: number): number {
  return evaluateAnimFrames(exitMeas.animType, elapsed + exitMeas.leadFrames, 0, exitMeas.frames) * exitMeas.endScale;
}

/** Exit tint colours as sRGB 0..1 tuples. */
export function exitTintColors(): {
  fill: RgbaTuple;
  silhouette: RgbaTuple;
  inkBand: readonly [number, number];
} {
  return { fill: exitMeas.fillColor, silhouette: exitMeas.silhouetteColor, inkBand: exitMeas.silhouetteInkBand };
}

export function isChangeWipe(from: ScreenId, to: ScreenId): boolean {
  return from === 'root' && to !== 'root';
}

export function isCloseWipe(from: ScreenId, to: ScreenId): boolean {
  return from !== 'root' && to === 'root';
}

export interface ActiveCampWipe {
  readonly from: ScreenId;
  readonly elapsed: number;
}

/** Remembers the last screen change; the wipe phase is a pure function of its start frame and the current frame. */
export interface CampWipeTracker {
  onScreenChange(from: ScreenId, to: ScreenId, frame: number, realtime?: boolean): void;
  /** The incoming screen actually started later (realtime preload hold). */
  restart(to: ScreenId, frame: number, realtime?: boolean): void;
  /** The wipe the incoming (current) screen is in, if any. */
  active(current: ScreenId, frame: number): ActiveCampWipe | null;
  /** Frames since the wipe started, if `screen` is the outgoing screen of an active wipe. */
  outgoing(screen: ScreenId, frame: number): number | null;
}

export function createCampWipeTracker(): CampWipeTracker {
  let wipe: {
    from: ScreenId;
    to: ScreenId;
    start: number;
    realtime: boolean;
    startMs: number;
  } | null = null;
  function readNowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }
  function elapsedAt(frame: number): number | null {
    if (!wipe) return null;
    const duration = wipe.from === 'root' ? meas.holeFrames : closeMeas.holeFrames;
    if (wipe.realtime) {
      const durationMs =
        wipe.from === 'root'
          ? (meas.realtimeDurationMs ?? 0)
          : (closeMeas.realtimeDurationMs ?? 0);
      if (durationMs > 0) {
        const elapsed = ((readNowMs() - wipe.startMs) / durationMs) * duration;
        return elapsed < 0 || elapsed >= duration ? null : elapsed;
      }
    }
    const elapsed = frame - wipe.start;
    return elapsed < 0 || elapsed >= duration ? null : elapsed;
  }
  return {
    onScreenChange(from, to, frame, realtime = false) {
      wipe =
        isChangeWipe(from, to) || isCloseWipe(from, to)
          ? { from, to, start: frame, realtime, startMs: readNowMs() }
          : null;
    },
    restart(to, frame, realtime = false) {
      if (wipe && wipe.to === to) {
        wipe.start = frame;
        wipe.realtime = realtime;
        wipe.startMs = readNowMs();
      }
    },
    active(current, frame) {
      if (!wipe || wipe.to !== current) return null;
      const elapsed = elapsedAt(frame);
      return elapsed === null ? null : { from: wipe.from, elapsed };
    },
    outgoing(screen, frame) {
      if (!wipe || wipe.from !== screen) return null;
      return elapsedAt(frame);
    },
  };
}

/** The app's wipe state; the outgoing screen reads it to draw its exit tint. */
export const campWipeTracker = createCampWipeTracker();

/** Renders one PLG blob, at the shared anchor and a given scale, into an alpha mask target. */
interface PlgMaskTarget {
  readonly texture: THREE.Texture;
  render(scale: number, anchorPx?: readonly [number, number]): void;
  dispose(): void;
}

function createPlgMaskTarget(renderer: THREE.WebGLRenderer, shapeName: string, defaultAnchor: readonly [number, number]): PlgMaskTarget {
  const shape = plg.PLG_UI_Camp.shapes.find((s) => s.name === shapeName);
  if (!shape) throw new Error(`camp wipe: PLG shape ${shapeName} missing`);
  const target = new THREE.WebGLRenderTarget(meta.logicalWidth, meta.logicalHeight, { depthBuffer: false });
  const scene = new THREE.Scene();
  const cam = create2DCamera();
  const geom = buildPlgMesh(shape);
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(defaultAnchor[0], defaultAnchor[1], 0);
  scene.add(mesh);
  if (typeof renderer?.compile === 'function') {
    renderer.compile(scene, cam);
  }
  const savedClear = new THREE.Color();

  function render(scale: number, anchorPx: readonly [number, number] = defaultAnchor): void {
    mesh.position.set(anchorPx[0], anchorPx[1], 0);
    mesh.scale.set(scale, scale, 1);
    mesh.visible = scale > 0;
    const prevTarget = renderer.getRenderTarget();
    renderer.getClearColor(savedClear);
    const savedAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.render(scene, cam);
    renderer.setClearColor(savedClear, savedAlpha);
    renderer.setRenderTarget(prevTarget);
  }

  function dispose(): void {
    target.dispose();
    geom.dispose();
    mat.dispose();
  }

  return { texture: target.texture, render, dispose };
}

const CLIP_QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform sampler2D uMask;
uniform float uThreshold;
uniform float uGain;
varying vec2 vUv;
void main() {
  float m = clamp((texture2D(uMask, vUv).a - uThreshold) * uGain, 0.0, 1.0);
  gl_FragColor = mix(texture2D(uOld, vUv), texture2D(uNew, vUv), m);
}
`;

/** Single-pass AA 2-bubble SDF composite for sub-screen -> root return wipe. */
const CLOSE_TWO_BUBBLE_FRAG = /* glsl */ `
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform vec2 uResolution;
uniform vec3 uBubbleA;
uniform vec3 uBubbleB;
uniform float uFeather;
varying vec2 vUv;
void main() {
  vec2 px = vec2(vUv.x * uResolution.x, (1.0 - vUv.y) * uResolution.y);
  float d = min(length(px - uBubbleA.xy) - uBubbleA.z, length(px - uBubbleB.xy) - uBubbleB.z);
  float m = 1.0 - smoothstep(-uFeather, uFeather, d);
  gl_FragColor = mix(texture2D(uOld, vUv), texture2D(uNew, vUv), m);
}
`;

/** Flat colour inside the mask, transparent outside (normal blending over the layers below). */
const FILL_FRAG = /* glsl */ `
uniform sampler2D uMask;
uniform vec3 uColor;
uniform float uThreshold;
uniform float uGain;
varying vec2 vUv;
void main() {
  float m = clamp((texture2D(uMask, vUv).a - uThreshold) * uGain, 0.0, 1.0);
  gl_FragColor = vec4(uColor, m);
}
`;

export interface CampWipeRenderer {
  /** Composite the outgoing and incoming screen surfaces to the canvas through the forward PLG wipe mask. */
  render(oldTex: THREE.Texture, newTex: THREE.Texture, hole: { scale: number; anchorPx: readonly [number, number] }): void;
  /** Composite the outgoing sub-screen and incoming root screen via the 2 opposite-corner SDF reveal bubbles. */
  renderClose(oldTex: THREE.Texture, newTex: THREE.Texture, elapsed: number): void;
  dispose(): void;
}

export function createCampWipeRenderer(renderer: THREE.WebGLRenderer): CampWipeRenderer {
  const mask = createPlgMaskTarget(renderer, meas.maskShape, meas.anchorPx);
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeom = createFullscreenClipQuad();
  const quadMat = new THREE.ShaderMaterial({
    uniforms: {
      uOld: { value: null },
      uNew: { value: null },
      uMask: { value: mask.texture },
      uThreshold: { value: meas.maskAlphaThreshold },
      uGain: { value: meas.maskAlphaGain },
    },
    vertexShader: CLIP_QUAD_VERT,
    fragmentShader: COMPOSITE_FRAG,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  quadScene.add(new THREE.Mesh(quadGeom, quadMat));

  const closeScene = new THREE.Scene();
  const closeMat = new THREE.ShaderMaterial({
    uniforms: {
      uOld: { value: null },
      uNew: { value: null },
      uResolution: { value: new THREE.Vector2(meta.logicalWidth, meta.logicalHeight) },
      uBubbleA: { value: new THREE.Vector3(0, 0, 0) },
      uBubbleB: { value: new THREE.Vector3(0, 0, 0) },
      uFeather: { value: closeMeas.edgeFeatherPx },
    },
    vertexShader: CLIP_QUAD_VERT,
    fragmentShader: CLOSE_TWO_BUBBLE_FRAG,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  closeScene.add(new THREE.Mesh(quadGeom, closeMat));

  if (typeof renderer?.compile === 'function') {
    renderer.compile(quadScene, quadCam);
    renderer.compile(closeScene, quadCam);
  }

  function render(oldTex: THREE.Texture, newTex: THREE.Texture, hole: { scale: number; anchorPx: readonly [number, number] }): void {
    mask.render(hole.scale, hole.anchorPx);
    quadMat.uniforms.uOld.value = oldTex;
    quadMat.uniforms.uNew.value = newTex;
    renderer.setRenderTarget(null);
    renderer.render(quadScene, quadCam);
  }

  function renderClose(oldTex: THREE.Texture, newTex: THREE.Texture, elapsed: number): void {
    const bubbles = campCloseBubbles(elapsed);
    closeMat.uniforms.uOld.value = oldTex;
    closeMat.uniforms.uNew.value = newTex;
    (closeMat.uniforms.uBubbleA.value as THREE.Vector3).set(
      bubbles.topRight.x,
      bubbles.topRight.y,
      bubbles.topRight.r,
    );
    (closeMat.uniforms.uBubbleB.value as THREE.Vector3).set(
      bubbles.bottomLeft.x,
      bubbles.bottomLeft.y,
      bubbles.bottomLeft.r,
    );
    renderer.setRenderTarget(null);
    renderer.render(closeScene, quadCam);
  }

  function dispose(): void {
    mask.dispose();
    quadGeom.dispose();
    quadMat.dispose();
    closeMat.dispose();
  }

  return { render, renderClose, dispose };
}

export interface CampExitTint {
  /** Fullscreen flat-fill scene for a compositor layer (draw it under the character). */
  readonly fillScene: THREE.Scene;
  readonly fillCamera: THREE.Camera;
  readonly maskTexture: THREE.Texture;
  /** Render the mask for this wipe phase; returns false (fill hidden) when the screen is not exiting. */
  update(elapsed: number | null): boolean;
  dispose(): void;
}

export function createCampExitTint(renderer: THREE.WebGLRenderer): CampExitTint {
  const mask = createPlgMaskTarget(renderer, exitMeas.maskShape, meas.anchorPx);
  const fill = exitTintColors().fill;
  const fillScene = new THREE.Scene();
  const fillCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fillGeom = createFullscreenClipQuad();
  const fillMat = new THREE.ShaderMaterial({
    uniforms: {
      uMask: { value: mask.texture },
      uColor: { value: new THREE.Vector3(fill[0], fill[1], fill[2]) },
      uThreshold: { value: meas.maskAlphaThreshold },
      uGain: { value: meas.maskAlphaGain },
    },
    vertexShader: CLIP_QUAD_VERT,
    fragmentShader: FILL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeom, fillMat);
  fillMesh.visible = false;
  fillScene.add(fillMesh);
  if (typeof renderer?.compile === 'function') {
    renderer.compile(fillScene, fillCamera);
    mask.render(exitMeas.endScale);
    mask.render(0);
  }

  function update(elapsed: number | null): boolean {
    if (elapsed === null) {
      fillMesh.visible = false;
      return false;
    }
    mask.render(exitTintScale(elapsed));
    fillMesh.visible = true;
    return true;
  }

  function dispose(): void {
    mask.dispose();
    fillGeom.dispose();
    fillMat.dispose();
  }

  return { fillScene, fillCamera, maskTexture: mask.texture, update, dispose };
}
