import * as THREE from 'three';
import { measurements, meta, plg } from '../../generated';
import type { ScreenId, SubStateId } from '../../engine/fsm';
import { create2DCamera } from '../../render/compositor';
import type { RgbaTuple } from '../../render/color';
import { buildPlgMesh } from '../../render/plg';
import { createFullscreenClipQuad } from '../../render/screenSurface';

/**
 * Camp screen-change wipe (root -> sub-screen). At the change the root is frozen into a capture, then two native PLG
 * blobs grow (and turn) from one anchor:
 * - Wipe_In_Mask_A shows the capture zoomed about the screen centre and multiplied by the Camp blue;
 * - Wipe_In_Mask_B, a few frames later and on top, shows the incoming screen.
 * Shapes, mask threshold and the hole wait are native; anchor, per-frame scales, turn, zoom and colour are measured on
 * ten openings in the footage (see camp-wipe.json notes).
 */
interface CampChangeWipeMeasurement {
  readonly maskShape: string;
  /** Blob origin on screen (1920x1080, y down), shared by both blobs. */
  readonly anchorPx: readonly [number, number];
  /** Frames the blobs run ahead of the screen change. */
  readonly leadFrames: number;
  /** Frames the hole starts after the capture blob. */
  readonly waitFrames: number;
  /** Hole scale at each 60 fps frame. */
  readonly scalePerFrame: readonly number[];
  /** Turn of both blobs: degrees per unit of scale, zero at scale 1. */
  readonly rotationDegPerScale: number;
  readonly realtimeDurationMs?: number;
  /** MM_UI_OneMask: clamp((maskAlpha - threshold) * gain). */
  readonly maskAlphaThreshold: number;
  readonly maskAlphaGain: number;
  readonly capture: {
    readonly maskShape: string;
    readonly scalePerFrame: readonly number[];
    /** Zoom of the frozen root about the screen centre. */
    readonly zoom: number;
    /** sRGB 0..1 factor on the frozen root. */
    readonly multiplyColor: RgbaTuple;
  };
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
};
const meas = wipeMeas.change;
const closeMeas = wipeMeas.close;

/** One wipe blob: scale and turn about the anchor. */
export interface WipeBlob {
  readonly scale: number;
  readonly rotationRad: number;
}

/** Frames from the screen change until the incoming screen covers everything. */
export const CHANGE_WIPE_FRAMES = meas.waitFrames + meas.scalePerFrame.length - 1 - meas.leadFrames;

function sampleScale(samples: readonly number[], frame: number): number {
  if (frame <= 0) return 0;
  const last = samples.length - 1;
  if (frame >= last) return samples[last];
  const i = Math.floor(frame);
  return samples[i] + (samples[i + 1] - samples[i]) * (frame - i);
}

function blobAt(samples: readonly number[], frame: number): WipeBlob {
  const scale = sampleScale(samples, frame);
  return { scale, rotationRad: THREE.MathUtils.degToRad(meas.rotationDegPerScale * (scale - 1)) };
}

/** Blob that shows the incoming screen, `elapsed` frames after the screen change. */
export function changeWipeHole(elapsed: number): WipeBlob {
  return blobAt(meas.scalePerFrame, elapsed + meas.leadFrames - meas.waitFrames);
}

/** Blob that shows the zoomed blue capture of the root. */
export function changeWipeCapture(elapsed: number): WipeBlob {
  return blobAt(meas.capture.scalePerFrame, elapsed + meas.leadFrames);
}

/** Hole scale of the sub-screen -> root reveal (same blob, its own footage-fit curve). */
export function closeHoleScale(elapsed: number): number {
  if (elapsed <= 0) return 0;
  const t = Math.min(1, elapsed / closeMeas.holeFrames);
  return closeMeas.holeEndScale * Math.pow(t, closeMeas.holeExponent);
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

export function isChangeWipe(from: ScreenId, to: ScreenId): boolean {
  return from === 'root' && to !== 'root';
}

export function isCloseWipe(from: ScreenId, to: ScreenId): boolean {
  return from !== 'root' && to === 'root';
}

/** `change` is the blue bubble into a sub-screen, `close` the two bubbles on the way back. */
export type CampWipeKind = 'change' | 'close';

export interface ActiveCampWipe {
  readonly from: ScreenId;
  readonly kind: CampWipeKind;
  /** Set when the wipe runs between two pages of one screen: the page being left. */
  readonly fromPage: SubStateId | null;
  readonly elapsed: number;
}

/** Remembers the last screen change; the wipe phase is a pure function of its start frame and the current frame. */
export interface CampWipeTracker {
  onScreenChange(from: ScreenId, to: ScreenId, frame: number, realtime?: boolean): void;
  /** A page change inside one screen; `kind` null means this one has no wipe and ends a running page wipe. */
  onPageChange(screen: ScreenId, fromPage: SubStateId, kind: CampWipeKind | null, frame: number, realtime?: boolean): void;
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
    kind: CampWipeKind;
    fromPage: SubStateId | null;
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
    const duration = wipe.kind === 'change' ? CHANGE_WIPE_FRAMES : closeMeas.holeFrames;
    if (wipe.realtime) {
      const durationMs =
        wipe.kind === 'change'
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
          ? { from, to, kind: from === 'root' ? 'change' : 'close', fromPage: null, start: frame, realtime, startMs: readNowMs() }
          : null;
    },
    onPageChange(screen, fromPage, kind, frame, realtime = false) {
      if (kind) {
        wipe = { from: screen, to: screen, kind, fromPage, start: frame, realtime, startMs: readNowMs() };
      } else if (wipe?.fromPage) {
        wipe = null;
      }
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
      return elapsed === null ? null : { from: wipe.from, kind: wipe.kind, fromPage: wipe.fromPage, elapsed };
    },
    outgoing(screen, frame) {
      if (!wipe || wipe.fromPage || wipe.from !== screen) return null;
      return elapsedAt(frame);
    },
  };
}

/** The app's wipe state. */
export const campWipeTracker = createCampWipeTracker();

/** Renders one PLG blob, at the shared anchor, into an alpha mask target. */
interface PlgMaskTarget {
  readonly texture: THREE.Texture;
  render(blob: WipeBlob): void;
  dispose(): void;
}

function createPlgMaskTarget(renderer: THREE.WebGLRenderer, shapeName: string): PlgMaskTarget {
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
  mesh.position.set(meas.anchorPx[0], meas.anchorPx[1], 0);
  scene.add(mesh);
  if (typeof renderer?.compile === 'function') {
    renderer.compile(scene, cam);
  }
  const savedClear = new THREE.Color();

  function render(blob: WipeBlob): void {
    mesh.scale.set(blob.scale, blob.scale, 1);
    mesh.rotation.z = blob.rotationRad;
    mesh.visible = blob.scale > 0;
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

export const CHANGE_WIPE_FRAG = /* glsl */ `
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform sampler2D uHoleMask;
uniform sampler2D uCaptureMask;
uniform float uCaptureZoom;
uniform vec3 uCaptureColor;
uniform float uThreshold;
uniform float uGain;
varying vec2 vUv;
float inside(sampler2D mask) {
  return clamp((texture2D(mask, vUv).a - uThreshold) * uGain, 0.0, 1.0);
}
void main() {
  // The surfaces hold sRGB bytes, so the measured sRGB factor applies directly.
  vec4 capture = texture2D(uOld, (vUv - 0.5) / uCaptureZoom + 0.5);
  capture.rgb *= uCaptureColor;
  vec4 outgoing = mix(texture2D(uOld, vUv), capture, inside(uCaptureMask));
  gl_FragColor = mix(outgoing, texture2D(uNew, vUv), inside(uHoleMask));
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

export interface CampWipeRenderer {
  /** Composite the frozen root and the incoming screen to the canvas, `elapsed` frames after the change. */
  render(oldTex: THREE.Texture, newTex: THREE.Texture, elapsed: number): void;
  /** Composite the outgoing sub-screen and incoming root screen via the 2 opposite-corner SDF reveal bubbles. */
  renderClose(oldTex: THREE.Texture, newTex: THREE.Texture, elapsed: number): void;
  dispose(): void;
}

export function createCampWipeRenderer(renderer: THREE.WebGLRenderer): CampWipeRenderer {
  const holeMask = createPlgMaskTarget(renderer, meas.maskShape);
  const captureMask = createPlgMaskTarget(renderer, meas.capture.maskShape);
  const [captureR, captureG, captureB] = meas.capture.multiplyColor;
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeom = createFullscreenClipQuad();
  const quadMat = new THREE.ShaderMaterial({
    uniforms: {
      uOld: { value: null },
      uNew: { value: null },
      uHoleMask: { value: holeMask.texture },
      uCaptureMask: { value: captureMask.texture },
      uCaptureZoom: { value: meas.capture.zoom },
      uCaptureColor: { value: new THREE.Vector3(captureR, captureG, captureB) },
      uThreshold: { value: meas.maskAlphaThreshold },
      uGain: { value: meas.maskAlphaGain },
    },
    vertexShader: CLIP_QUAD_VERT,
    fragmentShader: CHANGE_WIPE_FRAG,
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

  function render(oldTex: THREE.Texture, newTex: THREE.Texture, elapsed: number): void {
    holeMask.render(changeWipeHole(elapsed));
    captureMask.render(changeWipeCapture(elapsed));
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
    holeMask.dispose();
    captureMask.dispose();
    quadGeom.dispose();
    quadMat.dispose();
    closeMat.dispose();
  }

  return { render, renderClose, dispose };
}
