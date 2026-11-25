import * as THREE from 'three';
import { meta } from '../generated';

export type BlendMode =
  | 'normal'
  | 'additive'
  | 'AddBlend'
  | 'multiply'
  | 'subtract'
  | 'opaque'
  | 'mask'
  | 'stencil';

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
}

export interface Compositor {
  render(frame: number): void;
  getLayerOrder(): string[];
  getTarget(name: string): THREE.WebGLRenderTarget | undefined;
  dispose(): void;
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

/** Apply a resolved blend and stencil state to a Three.js Material. */
export function applyBlendState(material: THREE.Material, spec: BlendStateSpec): void {
  material.blending = spec.blending;
  material.transparent = spec.blending !== THREE.NoBlending;
  material.stencilWrite = spec.stencilWrite;
  material.stencilFunc = spec.stencilFunc;
  material.stencilRef = spec.stencilRef;
  material.stencilZPass = spec.stencilZPass;
  material.colorWrite = spec.colorWrite;
  material.needsUpdate = true;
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

/** Create an ordered 2D layer compositor with named render targets and blend/stencil passes. */
export function createCompositor(
  renderer: CompositorRenderer,
  layers: LayerDef[],
): Compositor {
  const orderedLayers = [...layers];
  const targets = new Map<string, THREE.WebGLRenderTarget>();
  const sizeVec = new THREE.Vector2();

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

      const rt = layer.target ? ensureTarget(layer.target) : null;
      renderer.setRenderTarget(rt);

      if (layer.clear) {
        renderer.clear(true, true, true);
      }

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

    renderer.setRenderTarget(null);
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

/** Wrap a decoded HTMLImageElement into a Three.js Texture with DirectX/UE top-down UV orientation. */
export function createImageTexture(image: HTMLImageElement, flipY = false): THREE.Texture {
  const tex = new THREE.Texture(image);
  tex.flipY = flipY;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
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
