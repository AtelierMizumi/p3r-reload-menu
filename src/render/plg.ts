import * as THREE from 'three';
import type { PlgAssetDef, PlgShapeDef } from '../generated/plg';
import { unpackRgbaU32 } from './color';

export type PlgDef = PlgShapeDef;

export const unpackPlgColor = unpackRgbaU32;

const POSITION_STRIDE = 3;
const COLOR_STRIDE = 4;

/** Build a Three.js BufferGeometry from a single extracted PLG vector primitive shape. */
export function buildPlgMesh(def: PlgDef): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array(def.vertices);
  const indices = new Uint32Array(def.indices);
  const colors = new Float32Array(def.vertexCount * COLOR_STRIDE);

  for (let i = 0; i < def.vertexCount; i++) {
    const packed = i < def.colors.length ? def.colors[i] : 0;
    const [r, g, b, a] = unpackPlgColor(packed);
    const base = i * COLOR_STRIDE;
    colors[base] = r;
    colors[base + 1] = g;
    colors[base + 2] = b;
    colors[base + 3] = a;
  }

  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, POSITION_STRIDE));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, COLOR_STRIDE));
  geom.setIndex(new THREE.Uint32BufferAttribute(indices, 1));
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/** Build a map of shape-name to BufferGeometry for every shape in a PLG asset. */
export function buildPlgMeshes(asset: PlgAssetDef): Map<string, THREE.BufferGeometry> {
  const map = new Map<string, THREE.BufferGeometry>();
  for (const shape of asset.shapes) {
    map.set(shape.name, buildPlgMesh(shape));
  }
  return map;
}

/** Create a default vertex-colored transparent material suited for 2D PLG meshes. */
export function createPlgMaterial(opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
