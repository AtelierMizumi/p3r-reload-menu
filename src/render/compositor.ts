import * as THREE from 'three';
import { meta } from '../generated';
import type { RgbaTuple } from './color';

export type BlendMode =
  | 'normal'
  | 'additive'
  | 'AddBlend'
  | 'multiply'
  | 'subtract'
  | 'opaque'
  | 'mask'
  | 'stencil'
  | 'stencil-not-equal';

export interface BlendStateSpec {
  blending: THREE.Blending;
  stencilWrite: boolean;
  stencilFunc: THREE.StencilFunc;
  stencilRef: number;
  stencilZPass: THREE.StencilOp;
  colorWrite: boolean;
}

export interface CompositorRenderer {
  setRenderTarget(target: THREE.WebGLRenderTarget | null): void;
  getRenderTarget(): THREE.WebGLRenderTarget | null;
  clear(color?: boolean, depth?: boolean, stencil?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  getSize(target: THREE.Vector2): THREE.Vector2;
}

export interface LayerRenderContext {
  readonly renderer: CompositorRenderer;
  readonly frame: number;
  readonly target: THREE.WebGLRenderTarget | null;
  getTargetTexture(name: string): THREE.Texture | null;
  applyBlendMode(material: THREE.Material, mode: BlendMode, stencilRef?: number): void;
}

export interface LayerDef {
  id: string;
  visible?: boolean;
  blendMode?: BlendMode;
  stencilRef?: number;
  target?: string | null;
  clear?: boolean;
  scene?: THREE.Scene;
  camera?: THREE.Camera;
  render?: (ctx: LayerRenderContext) => void;
  /** Layer whose pixels stay in its target: drawn again only when this key changes. Needs a `target` of its own. */
  contentKey?: () => string;
}

export interface Compositor {
  render(frame: number): void;
  getLayerOrder(): string[];
  getTarget(name: string): THREE.WebGLRenderTarget | undefined;
  dispose(): void;
}

const POSITION_STRIDE = 3;
const UV_STRIDE = 2;
const COLOR_STRIDE = 4;

/**
 * Guard a pooled Three.js resource so transient scene cleanup helpers calling
 * `.dispose()` do not destroy GPU VBOs or shader programs mid-session.
 * Returns the original `dispose` callback for final teardown.
 */
export function guardPooledDispose<T extends { dispose(): void }>(resource: T): () => void {
  const realDispose = resource.dispose.bind(resource);
  resource.dispose = () => {
    // No-op while pooled; released via returned callback in owner dispose().
  };
  return realDispose;
}

export interface FramePolyPool {
  beginFrame(): void;
  acquirePolygon(
    points: readonly number[],
    matOrLinearColor: THREE.Material | RgbaTuple,
    x?: number,
    y?: number,
    z?: number,
    uvCoords?: readonly number[],
  ): THREE.Mesh;
  acquireTexturedQuad(
    width: number,
    height: number,
    texture: THREE.Texture,
    opacity?: number,
    x?: number,
    y?: number,
    offsetX?: number,
    offsetY?: number,
    angleRad?: number,
    tintLinear?: RgbaTuple,
  ): THREE.Mesh;
  dispose(): void;
}

interface PolySlot {
  vertexCap: number;
  indexCap: number;
  posArr: Float32Array;
  uvArr: Float32Array;
  colArr: Float32Array;
  idxArr: Uint16Array;
  posAttr: THREE.BufferAttribute;
  uvAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  idxAttr: THREE.BufferAttribute;
  geom: THREE.BufferGeometry;
  solidMat: THREE.MeshBasicMaterial;
  texMat: THREE.MeshBasicMaterial;
  mesh: THREE.Mesh;
  releaseGeom: () => void;
  releaseSolidMat: () => void;
  releaseTexMat: () => void;
}

function createPolySlot(initialVerts: number, initialIndices: number): PolySlot {
  const vertexCap = Math.max(4, initialVerts);
  const indexCap = Math.max(3, initialIndices);
  const posArr = new Float32Array(vertexCap * POSITION_STRIDE);
  const uvArr = new Float32Array(vertexCap * UV_STRIDE);
  const colArr = new Float32Array(vertexCap * COLOR_STRIDE);
  const idxArr = new Uint16Array(indexCap);

  const posAttr = new THREE.BufferAttribute(posArr, POSITION_STRIDE);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(uvArr, UV_STRIDE);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colArr, COLOR_STRIDE);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  const idxAttr = new THREE.BufferAttribute(idxArr, 1);
  idxAttr.setUsage(THREE.DynamicDrawUsage);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', posAttr);
  geom.setAttribute('uv', uvAttr);
  geom.setAttribute('color', colAttr);
  geom.setIndex(idxAttr);

  const solidMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const texMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const releaseGeom = guardPooledDispose(geom);
  const releaseSolidMat = guardPooledDispose(solidMat);
  const releaseTexMat = guardPooledDispose(texMat);
  const mesh = new THREE.Mesh(geom, solidMat);
  mesh.frustumCulled = false;

  return {
    vertexCap,
    indexCap,
    posArr,
    uvArr,
    colArr,
    idxArr,
    posAttr,
    uvAttr,
    colAttr,
    idxAttr,
    geom,
    solidMat,
    texMat,
    mesh,
    releaseGeom,
    releaseSolidMat,
    releaseTexMat,
  };
}

function ensurePolySlotCapacity(slot: PolySlot, neededVerts: number, neededIndices: number): void {
  if (neededVerts > slot.vertexCap || neededIndices > slot.indexCap) {
    slot.releaseGeom();
    const nextVerts = Math.max(neededVerts, slot.vertexCap * 2);
    const nextIdx = Math.max(neededIndices, slot.indexCap * 2);
    slot.vertexCap = nextVerts;
    slot.indexCap = nextIdx;
    slot.posArr = new Float32Array(nextVerts * POSITION_STRIDE);
    slot.uvArr = new Float32Array(nextVerts * UV_STRIDE);
    slot.colArr = new Float32Array(nextVerts * COLOR_STRIDE);
    slot.idxArr = new Uint16Array(nextIdx);
    slot.posAttr = new THREE.BufferAttribute(slot.posArr, POSITION_STRIDE);
    slot.posAttr.setUsage(THREE.DynamicDrawUsage);
    slot.uvAttr = new THREE.BufferAttribute(slot.uvArr, UV_STRIDE);
    slot.uvAttr.setUsage(THREE.DynamicDrawUsage);
    slot.colAttr = new THREE.BufferAttribute(slot.colArr, COLOR_STRIDE);
    slot.colAttr.setUsage(THREE.DynamicDrawUsage);
    slot.idxAttr = new THREE.BufferAttribute(slot.idxArr, 1);
    slot.idxAttr.setUsage(THREE.DynamicDrawUsage);
    slot.geom = new THREE.BufferGeometry();
    slot.geom.setAttribute('position', slot.posAttr);
    slot.geom.setAttribute('uv', slot.uvAttr);
    slot.geom.setAttribute('color', slot.colAttr);
    slot.geom.setIndex(slot.idxAttr);
    slot.releaseGeom = guardPooledDispose(slot.geom);
    slot.mesh.geometry = slot.geom;
  }
}

/** Create a per-screen reusable 2D polygon and textured quad mesh pool (`0` per-frame VBO alloc/delete). */
export function createFramePolyPool(): FramePolyPool {
  const slots: PolySlot[] = [];
  let cursor = 0;

  function nextSlot(verts: number, indices: number): PolySlot {
    let slot = slots[cursor];
    if (!slot) {
      slot = createPolySlot(verts, indices);
      slots.push(slot);
    } else {
      ensurePolySlotCapacity(slot, verts, indices);
    }
    cursor += 1;
    return slot;
  }

  function beginFrame(): void {
    cursor = 0;
  }

  function acquirePolygon(
    points: readonly number[],
    matOrLinearColor: THREE.Material | RgbaTuple,
    x = 0,
    y = 0,
    z = 0,
    uvCoords?: readonly number[],
  ): THREE.Mesh {
    const vertCount = Math.floor(points.length / 2);
    const triCount = Math.max(0, vertCount - 2);
    const indexCount = triCount * POSITION_STRIDE;
    const slot = nextSlot(vertCount, indexCount);

    const isMat = matOrLinearColor instanceof THREE.Material;
    const col: RgbaTuple = isMat ? [1, 1, 1, 1] : matOrLinearColor;

    for (let i = 0; i < vertCount; i += 1) {
      const pBase = i * POSITION_STRIDE;
      slot.posArr[pBase] = points[i * 2] ?? 0;
      slot.posArr[pBase + 1] = points[i * 2 + 1] ?? 0;
      slot.posArr[pBase + 2] = 0;

      const uBase = i * UV_STRIDE;
      slot.uvArr[uBase] = uvCoords ? (uvCoords[uBase] ?? 0) : 0;
      slot.uvArr[uBase + 1] = uvCoords ? (uvCoords[uBase + 1] ?? 0) : 0;

      const cBase = i * COLOR_STRIDE;
      slot.colArr[cBase] = col[0];
      slot.colArr[cBase + 1] = col[1];
      slot.colArr[cBase + 2] = col[2];
      slot.colArr[cBase + 3] = col[3];
    }

    let wIdx = 0;
    for (let i = 1; i + 1 < vertCount; i += 1) {
      slot.idxArr[wIdx] = 0;
      slot.idxArr[wIdx + 1] = i;
      slot.idxArr[wIdx + 2] = i + 1;
      wIdx += POSITION_STRIDE;
    }

    slot.posAttr.needsUpdate = true;
    slot.uvAttr.needsUpdate = true;
    slot.colAttr.needsUpdate = true;
    slot.idxAttr.needsUpdate = true;
    slot.geom.setDrawRange(0, indexCount);

    slot.mesh.material = isMat ? matOrLinearColor : slot.solidMat;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.set(1, 1, 1);
    slot.mesh.visible = indexCount > 0;
    return slot.mesh;
  }

  function acquireTexturedQuad(
    width: number,
    height: number,
    texture: THREE.Texture,
    opacity = 1,
    x = 0,
    y = 0,
    offsetX = 0,
    offsetY = 0,
    angleRad = 0,
    tintLinear: RgbaTuple = [1, 1, 1, 1],
  ): THREE.Mesh {
    const quadVerts = 4;
    const quadIndices = 4 + 2;
    const slot = nextSlot(quadVerts, quadIndices);

    const x0 = offsetX;
    const y0 = offsetY;
    const x1 = offsetX + width;
    const y1 = offsetY + height;

    slot.posArr[0] = x0;
    slot.posArr[1] = y0;
    slot.posArr[2] = 0;
    slot.posArr[3] = x1;
    slot.posArr[4] = y0;
    slot.posArr[3 + 2] = 0;
    slot.posArr[3 + 3] = x0;
    slot.posArr[3 + 4] = y1;
    slot.posArr[4 + 4] = 0;
    slot.posArr[4 + 4 + 1] = x1;
    slot.posArr[4 + 4 + 2] = y1;
    slot.posArr[4 + 4 + 3] = 0;

    slot.uvArr[0] = 0;
    slot.uvArr[1] = 0;
    slot.uvArr[2] = 1;
    slot.uvArr[3] = 0;
    slot.uvArr[4] = 0;
    slot.uvArr[4 + 1] = 1;
    slot.uvArr[4 + 2] = 1;
    slot.uvArr[4 + 3] = 1;

    for (let i = 0; i < quadVerts; i += 1) {
      const cBase = i * COLOR_STRIDE;
      slot.colArr[cBase] = tintLinear[0];
      slot.colArr[cBase + 1] = tintLinear[1];
      slot.colArr[cBase + 2] = tintLinear[2];
      slot.colArr[cBase + 3] = tintLinear[3];
    }

    slot.idxArr[0] = 0;
    slot.idxArr[1] = 1;
    slot.idxArr[2] = 2;
    slot.idxArr[3] = 2;
    slot.idxArr[4] = 1;
    slot.idxArr[4 + 1] = 3;

    slot.posAttr.needsUpdate = true;
    slot.uvAttr.needsUpdate = true;
    slot.colAttr.needsUpdate = true;
    slot.idxAttr.needsUpdate = true;
    slot.geom.setDrawRange(0, quadIndices);

    const hadMap = slot.texMat.map !== null;
    slot.texMat.map = texture;
    slot.texMat.opacity = opacity;
    if (!hadMap) {
      slot.texMat.needsUpdate = true;
    }

    slot.mesh.material = slot.texMat;
    slot.mesh.position.set(x, y, 0);
    slot.mesh.rotation.set(0, 0, angleRad);
    slot.mesh.scale.set(1, 1, 1);
    slot.mesh.visible = true;
    return slot.mesh;
  }

  function dispose(): void {
    for (const slot of slots) {
      slot.releaseGeom();
      slot.releaseSolidMat();
      slot.releaseTexMat();
    }
    slots.length = 0;
    cursor = 0;
  }

  return {
    beginFrame,
    acquirePolygon,
    acquireTexturedQuad,
    dispose,
  };
}

/** Map a P3R UI blend mode or mask/stencil pass to Three.js blending and stencil settings. */
export function resolveBlendState(mode: BlendMode, stencilRef = 1): BlendStateSpec {
  switch (mode) {
    case 'additive':
    case 'AddBlend':
      return {
        blending: THREE.AdditiveBlending,
        stencilWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'multiply':
      return {
        blending: THREE.MultiplyBlending,
        stencilWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'subtract':
      return {
        blending: THREE.SubtractiveBlending,
        stencilWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'opaque':
      return {
        blending: THREE.NoBlending,
        stencilWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'mask':
      return {
        blending: THREE.NormalBlending,
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.ReplaceStencilOp,
        colorWrite: false,
      };
    case 'stencil':
      return {
        blending: THREE.NormalBlending,
        stencilWrite: true,
        stencilFunc: THREE.EqualStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'stencil-not-equal':
      return {
        blending: THREE.NormalBlending,
        stencilWrite: true,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
    case 'normal':
    default:
      return {
        blending: THREE.NormalBlending,
        stencilWrite: false,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef,
        stencilZPass: THREE.KeepStencilOp,
        colorWrite: true,
      };
  }
}

/** Apply a resolved blend and stencil state to a Three.js Material, triggering program update ONLY on shader-relevant changes. */
export function applyBlendState(material: THREE.Material, spec: BlendStateSpec): void {
  // Flat 2D layers: without this three.js draws every transparent double-sided mesh twice (back, then front faces) and
  // looks its program up again both times.
  material.forceSinglePass = true;
  if (material.userData.ownBlend) return;
  // three.js bakes only "opaque" (not transparent, normal blending) into the program; other blend changes are GL state.
  const wasOpaque = !material.transparent && material.blending === THREE.NormalBlending;
  material.blending = spec.blending;
  material.transparent = spec.blending !== THREE.NoBlending;
  const programChanged = wasOpaque !== (!material.transparent && material.blending === THREE.NormalBlending);
  material.stencilWrite = spec.stencilWrite;
  material.stencilFunc = spec.stencilFunc;
  material.stencilRef = spec.stencilRef;
  material.stencilZPass = spec.stencilZPass;
  material.colorWrite = spec.colorWrite;
  if (programChanged) {
    material.needsUpdate = true;
  }
}

function applySceneBlendMode(scene: THREE.Scene, mode: BlendMode, stencilRef?: number): void {
  const spec = resolveBlendState(mode, stencilRef);
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.material) return;
    if (Array.isArray(mesh.material)) {
      for (const mat of mesh.material) {
        applyBlendState(mat, spec);
      }
    } else {
      applyBlendState(mesh.material, spec);
    }
  });
}

/**
 * Where a screen's final (untargeted) layers land. null = the canvas. Camp wipe transitions point this at an offscreen
 * target so the outgoing and incoming screens can each render a full frame and be composited through the wipe mask.
 */
let screenOutputTarget: THREE.WebGLRenderTarget | null = null;

export function setScreenOutputTarget(target: THREE.WebGLRenderTarget | null): void {
  screenOutputTarget = target;
}

export function getScreenOutputTarget(): THREE.WebGLRenderTarget | null {
  return screenOutputTarget;
}

/** Query parameter listing compositor layer ids to skip, for isolating one layer's contribution. */
const HIDE_LAYERS_PARAM = 'hideLayers';

/** Parse `?hideLayers=id1,id2` into a set of layer ids (debug layer isolation). */
export function parseHiddenLayerIds(search: string): ReadonlySet<string> {
  const raw = new URLSearchParams(search).get(HIDE_LAYERS_PARAM) ?? '';
  return new Set(
    raw
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
  );
}

function hiddenLayerIdsFromLocation(): ReadonlySet<string> {
  return typeof window === 'undefined' ? new Set() : parseHiddenLayerIds(window.location.search);
}

export interface CompositorOptions {
  /**
   * Debug layer isolation: these layers still clear their target but draw nothing, so their
   * contribution can be measured against footage. Defaults to `?hideLayers=` in the page URL.
   */
  readonly hiddenLayerIds?: ReadonlySet<string>;
}

/** Create an ordered 2D layer compositor with named render targets and blend/stencil passes. */
export function createCompositor(
  renderer: CompositorRenderer,
  layers: LayerDef[],
  options: CompositorOptions = {},
): Compositor {
  const hiddenLayerIds = options.hiddenLayerIds ?? hiddenLayerIdsFromLocation();
  const orderedLayers = [...layers];
  const targets = new Map<string, THREE.WebGLRenderTarget>();
  const sizeVec = new THREE.Vector2();
  const drawnKeys = new Map<string, string>();

  function ensureTarget(name: string): THREE.WebGLRenderTarget {
    let rt = targets.get(name);
    if (!rt) {
      renderer.getSize(sizeVec);
      const width = sizeVec.x > 0 ? sizeVec.x : meta.logicalWidth;
      const height = sizeVec.y > 0 ? sizeVec.y : meta.logicalHeight;
      rt = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: true,
      });
      targets.set(name, rt);
    }
    return rt;
  }

  function getTargetTexture(name: string): THREE.Texture | null {
    return targets.get(name)?.texture ?? null;
  }

  function applyBlendMode(material: THREE.Material, mode: BlendMode, stencilRef?: number): void {
    applyBlendState(material, resolveBlendState(mode, stencilRef));
  }

  function render(frame: number): void {
    for (const layer of orderedLayers) {
      if (layer.visible === false) continue;
      if (layer.contentKey) {
        const key = layer.contentKey();
        if (drawnKeys.get(layer.id) === key) continue;
        drawnKeys.set(layer.id, key);
      }

      const rt = layer.target ? ensureTarget(layer.target) : screenOutputTarget;
      renderer.setRenderTarget(rt);

      if (layer.clear) {
        renderer.clear(true, true, true);
      }

      if (hiddenLayerIds.has(layer.id)) continue;

      if (layer.render) {
        layer.render({
          renderer,
          frame,
          target: rt,
          getTargetTexture,
          applyBlendMode,
        });
      }

      if (layer.scene && layer.camera) {
        if (layer.blendMode) {
          applySceneBlendMode(layer.scene, layer.blendMode, layer.stencilRef);
        }
        renderer.render(layer.scene, layer.camera);
      }
    }

    renderer.setRenderTarget(screenOutputTarget);
  }

  function dispose(): void {
    for (const rt of targets.values()) {
      rt.dispose();
    }
    targets.clear();
  }

  return {
    render,
    getLayerOrder: () => orderedLayers.map((l) => l.id),
    getTarget: (name: string) => targets.get(name),
    dispose,
  };
}

/** Create a Y-down 2D orthographic camera matching P3R logical screen coordinates (0..width, 0..height). */
export function create2DCamera(
  width = meta.logicalWidth,
  height = meta.logicalHeight,
): THREE.OrthographicCamera {
  return new THREE.OrthographicCamera(0, width, 0, height, -1, 1);
}

/** Create a Three.js Scene for a compositor layer. */
export function create2DScene(name = ''): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = name;
  return scene;
}

/** Create a Three.js WebGLRenderer configured for deterministic 2D compositing. */
export function create2DWebGLRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    stencil: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(meta.logicalWidth, meta.logicalHeight, false);
  renderer.autoClear = false;
  return renderer;
}

export interface ImageTextureOptions {
  readonly colorSpace?: THREE.ColorSpace;
  readonly wrap?: THREE.Wrapping;
}

const sharedImageTextures = new WeakMap<HTMLImageElement, Map<string, THREE.Texture>>();
const pendingTextureUploads = new Set<THREE.Texture>();

/**
 * Textures created since the last call, not yet guaranteed to be on the GPU. The app uploads them
 * with `renderer.initTexture` behind the loading badge or in idle time, so a screen's first frame
 * does not pay for the upload in the middle of its enter animation.
 */
export function takePendingTextureUploads(maxCount?: number): THREE.Texture[] {
  if (typeof maxCount !== 'number' || maxCount < 0) {
    const out = [...pendingTextureUploads];
    pendingTextureUploads.clear();
    return out;
  }
  const out: THREE.Texture[] = [];
  for (const tex of pendingTextureUploads) {
    if (out.length >= maxCount) break;
    out.push(tex);
    pendingTextureUploads.delete(tex);
  }
  return out;
}

/** The textures queued right now, to tell later which ones a screen change added. */
export function pendingTextureUploadSnapshot(): ReadonlySet<THREE.Texture> {
  return new Set(pendingTextureUploads);
}

/**
 * Take the textures an opening screen has to wait for. A screen drawn before has its textures on the GPU, so only
 * those queued since `queuedBefore` count; the rest belong to other screens and stay for idle time. A new screen also
 * waits for the ones in `uploading`: the background holds them but pauses now, and a draw would decode them again.
 */
export function takeScreenTextureUploads(
  drawnBefore: boolean,
  queuedBefore: ReadonlySet<THREE.Texture>,
  uploading: ReadonlySet<THREE.Texture> = new Set(),
): THREE.Texture[] {
  if (!drawnBefore) return [...new Set([...uploading, ...takePendingTextureUploads()])];
  const out = [...pendingTextureUploads].filter((tex) => !queuedBefore.has(tex));
  for (const tex of out) pendingTextureUploads.delete(tex);
  return out;
}

/** Queue a texture created outside createImageTexture for the same early upload. */
export function queueTextureUpload(tex: THREE.Texture): void {
  pendingTextureUploads.add(tex);
}

export function hasPendingTextureUploads(): boolean {
  return pendingTextureUploads.size > 0;
}

/**
 * Wrap a decoded HTMLImageElement into a Three.js Texture with DirectX/UE top-down UV orientation.
 *
 * Every screen and every Camp backdrop loads the same `T_UI_Camp_*` atlases. One texture per
 * (image, sampler settings) means each atlas is uploaded to the GPU once, instead of again on the
 * first frame of every screen, where a 4096x2048 upload stalls the screen transition.
 */
export function createImageTexture(
  image: HTMLImageElement,
  flipY = false,
  options: ImageTextureOptions = {},
): THREE.Texture {
  const colorSpace = options.colorSpace ?? THREE.NoColorSpace;
  const wrap = options.wrap ?? THREE.ClampToEdgeWrapping;
  const key = `${flipY}|${colorSpace}|${wrap}`;
  let byKey = sharedImageTextures.get(image);
  if (!byKey) {
    byKey = new Map();
    sharedImageTextures.set(image, byKey);
  }
  const cached = byKey.get(key);
  if (cached) return cached;

  const tex = new THREE.Texture(image);
  tex.flipY = flipY;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = colorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.needsUpdate = true;
  byKey.set(key, tex);
  pendingTextureUploads.add(tex);
  return tex;
}

/** Create a Three.js Mesh with optional 2D world position. */
export function createMesh2D(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Create a basic unlit 2D material for textured or vertex-colored primitives. */
export function createBasicMaterial2D(options: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...options,
  });
}

/** Create a fullscreen quad geometry spanning [0, width] x [0, height] in Y-down screen space. */
export function createFullscreenQuadGeometry(
  width = meta.logicalWidth,
  height = meta.logicalHeight,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0,
    width, 0, 0,
    0, height, 0,
    width, height, 0,
  ]);
  const uvs = new Float32Array([
    0, 1,
    1, 1,
    0, 0,
    1, 0,
  ]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  return geom;
}
