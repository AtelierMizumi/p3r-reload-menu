import * as THREE from 'three';
import { meta } from '../generated';

/**
 * Offscreen surfaces a whole screen can render into (via setScreenOutputTarget), and a raw fullscreen copy back to
 * the canvas. Camp wipe transitions render the outgoing and incoming screens into two surfaces and composite them.
 * Surfaces match the canvas: 1920x1080 at DPR 1 (ADR 0007), depth + stencil for mask layers, MSAA like the
 * antialiased canvas.
 */
const SURFACE_SAMPLES = 4;

const COPY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COPY_FRAG = /* glsl */ `
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv);
}
`;

export interface ScreenSurfaces {
  /** Lazily created surface by name. */
  surface(name: string): THREE.WebGLRenderTarget;
  /** Copy a surface to the canvas unchanged. */
  blitToCanvas(target: THREE.WebGLRenderTarget): void;
  dispose(): void;
}

export function createFullscreenClipQuad(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(2, 2);
}

export function createScreenSurfaces(renderer: THREE.WebGLRenderer): ScreenSurfaces {
  const surfaces = new Map<string, THREE.WebGLRenderTarget>();
  const copyScene = new THREE.Scene();
  const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const copyGeom = createFullscreenClipQuad();
  const copyMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: null } },
    vertexShader: COPY_VERT,
    fragmentShader: COPY_FRAG,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  copyScene.add(new THREE.Mesh(copyGeom, copyMat));

  function surface(name: string): THREE.WebGLRenderTarget {
    let rt = surfaces.get(name);
    if (!rt) {
      rt = new THREE.WebGLRenderTarget(meta.logicalWidth, meta.logicalHeight, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: true,
        samples: SURFACE_SAMPLES,
      });
      // three encodes material output to sRGB only for the canvas (or an XR target). Flag the surface as one, with
      // a plain RGBA8 store, so every material writes the same bytes it would write to the canvas.
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      rt.texture.internalFormat = 'RGBA8';
      (rt as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
      surfaces.set(name, rt);
    }
    return rt;
  }

  function blitToCanvas(target: THREE.WebGLRenderTarget): void {
    copyMat.uniforms.uTex.value = target.texture;
    renderer.setRenderTarget(null);
    renderer.render(copyScene, copyCam);
  }

  function dispose(): void {
    for (const rt of surfaces.values()) rt.dispose();
    surfaces.clear();
    copyGeom.dispose();
    copyMat.dispose();
  }

  return { surface, blitToCanvas, dispose };
}
