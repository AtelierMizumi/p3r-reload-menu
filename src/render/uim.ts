import * as THREE from 'three';
import type { UimAssetDef } from '../generated/uim';

export type UimDef = UimAssetDef;

export interface UimPlayer {
  readonly frameCount: number;
  readonly coordinate: number;
  geometryAt(frame: number): THREE.BufferGeometry;
  updateGeometryAt(frame: number, target: THREE.BufferGeometry): THREE.BufferGeometry;
}

const POSITION_STRIDE = 3;
const UV_STRIDE = 2;
const COLOR_STRIDE = 4;
const GEOM_UV_STRIDE = 4;
const GEOM_XY_STRIDE = 2;
const ANIM_XY_STRIDE = 2;

function evaluateFramePositions(def: UimDef, frame: number, out: Float32Array): void {
  const vertexNum = def.vertexNum;
  const geomStride = def.hasUv ? GEOM_UV_STRIDE : GEOM_XY_STRIDE;
  const maxFrame = Math.max(0, def.frameNum - 1);
  const clamped = Math.min(maxFrame, Math.max(0, frame));
  const f0 = Math.floor(clamped);
  const f1 = Math.min(maxFrame, f0 + 1);
  const alpha = clamped - f0;
  const invAlpha = 1 - alpha;
  const hasAnim = def.animVertices.length >= (f1 * vertexNum + vertexNum) * ANIM_XY_STRIDE;
  const base0 = f0 * vertexNum * ANIM_XY_STRIDE;
  const base1 = f1 * vertexNum * ANIM_XY_STRIDE;

  for (let v = 0; v < vertexNum; v++) {
    const gx = def.geomVertices[v * geomStride];
    const gy = def.geomVertices[v * geomStride + 1];
    let dx = 0;
    let dy = 0;
    if (hasAnim) {
      const a0 = base0 + v * ANIM_XY_STRIDE;
      const a1 = base1 + v * ANIM_XY_STRIDE;
      dx = def.animVertices[a0] * invAlpha + def.animVertices[a1] * alpha;
      dy = def.animVertices[a0 + 1] * invAlpha + def.animVertices[a1 + 1] * alpha;
    }
    const p = v * POSITION_STRIDE;
    out[p] = gx + dx;
    out[p + 1] = gy + dy;
    out[p + 2] = 0;
  }
}

function buildStaticAttributes(def: UimDef, geom: THREE.BufferGeometry): void {
  const vertexNum = def.vertexNum;
  if (def.hasUv) {
    const uvs = new Float32Array(vertexNum * UV_STRIDE);
    for (let v = 0; v < vertexNum; v++) {
      uvs[v * UV_STRIDE] = def.geomVertices[v * GEOM_UV_STRIDE + 2];
      uvs[v * UV_STRIDE + 1] = def.geomVertices[v * GEOM_UV_STRIDE + 3];
    }
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, UV_STRIDE));
  }

  const colors = new Float32Array(vertexNum * COLOR_STRIDE);
  colors.fill(1);
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, COLOR_STRIDE));
  geom.setIndex(new THREE.Uint16BufferAttribute(new Uint16Array(def.indices), 1));
}

/** Create a UIM animated mesh player that evaluates vertex deformations per frame. */
export function createUimPlayer(def: UimDef): UimPlayer {
  function geometryAt(frame: number): THREE.BufferGeometry {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(def.vertexNum * POSITION_STRIDE);
    evaluateFramePositions(def, frame, positions);
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, POSITION_STRIDE));
    buildStaticAttributes(def, geom);
    geom.userData.uimSource = def;
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  function updateGeometryAt(frame: number, target: THREE.BufferGeometry): THREE.BufferGeometry {
    const posAttr = target.getAttribute('position') as THREE.BufferAttribute | undefined;
    // Equal vertexNum is not enough: a target last built from another def has different indices/uvs.
    const sameSource = target.userData.uimSource === def;
    if (!posAttr || posAttr.count !== def.vertexNum || !sameSource) {
      const positions = new Float32Array(def.vertexNum * POSITION_STRIDE);
      evaluateFramePositions(def, frame, positions);
      target.setAttribute('position', new THREE.Float32BufferAttribute(positions, POSITION_STRIDE));
      buildStaticAttributes(def, target);
      target.userData.uimSource = def;
    } else {
      evaluateFramePositions(def, frame, posAttr.array as Float32Array);
      posAttr.needsUpdate = true;
    }
    target.computeBoundingBox();
    target.computeBoundingSphere();
    return target;
  }

  return {
    frameCount: def.frameNum,
    coordinate: def.coordinate,
    geometryAt,
    updateGeometryAt,
  };
}
