import * as THREE from 'three';
import type { SpriteFrame } from '../generated/sprites';
import { unpackRgbaU32, type RgbaTuple } from './color';

export { unpackRgbaU32 } from './color';

export type SpriteDef = SpriteFrame;

export interface Transform2D {
  x: number;
  y: number;
  z?: number;
  scaleX?: number;
  scaleY?: number;
  angleDeg?: number;
  originX?: number;
  originY?: number;
  color?: RgbaTuple;
}

export interface SpriteDrawRecord {
  texture: string;
  uvRect: [number, number, number, number];
  quadCount: number;
  matrix: THREE.Matrix4;
  colors: [RgbaTuple, RgbaTuple, RgbaTuple, RgbaTuple];
}

interface TextureBucket {
  positions: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
  geometry: THREE.BufferGeometry | null;
}

export interface SpriteBatch {
  readonly draws: readonly SpriteDrawRecord[];
  getGeometry(texture: string): THREE.BufferGeometry | undefined;
  getTextures(): string[];
  buildMeshes(
    resolveTexture: (url: string) => THREE.Texture | null,
    materialFactory?: (tex: THREE.Texture | null, url: string) => THREE.Material,
  ): THREE.Group;
  clear(): void;
}

const VERTEX_STRIDE = 3;
const UV_STRIDE = 2;
const COLOR_STRIDE = 4;

/** Compute a 2D affine matrix (translation * Z-rotation * scale) in screen-space coordinates. */
export function computeTransformMatrix2D(xf: Transform2D): THREE.Matrix4 {
  const sx = xf.scaleX ?? 1;
  const sy = xf.scaleY ?? 1;
  const rad = (xf.angleDeg ?? 0) * THREE.MathUtils.DEG2RAD;
  const z = xf.z ?? 0;

  const mat = new THREE.Matrix4();
  const rot = new THREE.Matrix4().makeRotationZ(rad);
  const scale = new THREE.Matrix4().makeScale(sx, sy, 1);
  mat.makeTranslation(xf.x, xf.y, z).multiply(rot).multiply(scale);
  return mat;
}

function multiplyRgba(a: RgbaTuple, b: RgbaTuple): RgbaTuple {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2], a[3] * b[3]];
}

function bilerpRgba(
  tl: RgbaTuple,
  tr: RgbaTuple,
  bl: RgbaTuple,
  br: RgbaTuple,
  tx: number,
  ty: number,
): RgbaTuple {
  const itx = 1 - tx;
  const ity = 1 - ty;
  return [
    (tl[0] * itx + tr[0] * tx) * ity + (bl[0] * itx + br[0] * tx) * ty,
    (tl[1] * itx + tr[1] * tx) * ity + (bl[1] * itx + br[1] * tx) * ty,
    (tl[2] * itx + tr[2] * tx) * ity + (bl[2] * itx + br[2] * tx) * ty,
    (tl[3] * itx + tr[3] * tx) * ity + (bl[3] * itx + br[3] * tx) * ty,
  ];
}

function pushQuad(
  bucket: TextureBucket,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  cTL: RgbaTuple,
  cTR: RgbaTuple,
  cBL: RgbaTuple,
  cBR: RgbaTuple,
  mat: THREE.Matrix4,
): void {
  const baseIndex = bucket.positions.length / VERTEX_STRIDE;
  const corners: Array<[number, number, number, number, RgbaTuple]> = [
    [x0, y0, u0, v0, cTL],
    [x1, y0, u1, v0, cTR],
    [x0, y1, u0, v1, cBL],
    [x1, y1, u1, v1, cBR],
  ];

  const vec = new THREE.Vector3();
  for (const [lx, ly, u, v, col] of corners) {
    vec.set(lx, ly, 0).applyMatrix4(mat);
    bucket.positions.push(vec.x, vec.y, vec.z);
    bucket.uvs.push(u, v);
    bucket.colors.push(col[0], col[1], col[2], col[3]);
  }

  bucket.indices.push(
    baseIndex,
    baseIndex + 1,
    baseIndex + 2,
    baseIndex + 2,
    baseIndex + 1,
    baseIndex + 3,
  );
}

/** Create an empty 2D sprite batch that groups quads by texture URL. */
export function createSpriteBatch(): SpriteBatch {
  const draws: SpriteDrawRecord[] = [];
  const buckets = new Map<string, TextureBucket>();

  function getOrCreateBucket(texture: string): TextureBucket {
    let bucket = buckets.get(texture);
    if (!bucket) {
      bucket = { positions: [], uvs: [], colors: [], indices: [], geometry: null };
      buckets.set(texture, bucket);
    }
    bucket.geometry = null;
    return bucket;
  }

  function getGeometry(texture: string): THREE.BufferGeometry | undefined {
    const bucket = buckets.get(texture);
    if (!bucket) return undefined;
    if (!bucket.geometry) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(new Float32Array(bucket.positions), VERTEX_STRIDE),
      );
      geom.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(bucket.uvs), UV_STRIDE),
      );
      geom.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(new Float32Array(bucket.colors), COLOR_STRIDE),
      );
      geom.setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(bucket.indices), 1));
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      bucket.geometry = geom;
    }
    return bucket.geometry;
  }

  function buildMeshes(
    resolveTexture: (url: string) => THREE.Texture | null,
    materialFactory?: (tex: THREE.Texture | null, url: string) => THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();
    for (const url of buckets.keys()) {
      const geom = getGeometry(url);
      if (!geom) continue;
      const tex = resolveTexture(url);
      if (tex) {
        tex.flipY = false;
      }
      const mat = materialFactory
        ? materialFactory(tex, url)
        : new THREE.MeshBasicMaterial({
            map: tex,
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.name = url;
      group.add(mesh);
    }
    return group;
  }

  function clear(): void {
    draws.length = 0;
    for (const bucket of buckets.values()) {
      bucket.geometry?.dispose();
    }
    buckets.clear();
  }

  const batch: SpriteBatch = {
    draws,
    getGeometry,
    getTextures: () => [...buckets.keys()],
    buildMeshes,
    clear,
  };

  // Expose internal bucket helper via Symbol-free non-enumerable or WeakMap
  BATCH_BUCKETS.set(batch, getOrCreateBucket);
  return batch;
}

const BATCH_BUCKETS = new WeakMap<SpriteBatch, (texture: string) => TextureBucket>();

/** Append a sprite quad (or 9-slice patch grid when stretchLen is non-zero) into a SpriteBatch. */
export function drawSprite(batch: SpriteBatch, sprite: SpriteDef, xf: Transform2D): void {
  const getBucket = BATCH_BUCKETS.get(batch);
  if (!getBucket) {
    throw new Error('Invalid SpriteBatch instance');
  }

  const baseW = sprite.scalingSize[0] > 0 ? sprite.scalingSize[0] : sprite.width;
  const baseH = sprite.scalingSize[1] > 0 ? sprite.scalingSize[1] : sprite.height;
  const ox = xf.originX ?? 0;
  const oy = xf.originY ?? 0;
  const tint = xf.color;

  const rawCorners: [RgbaTuple, RgbaTuple, RgbaTuple, RgbaTuple] = [
    unpackRgbaU32(sprite.rgba[0]),
    unpackRgbaU32(sprite.rgba[1]),
    unpackRgbaU32(sprite.rgba[2]),
    unpackRgbaU32(sprite.rgba[3]),
  ];
  const cornerColors: [RgbaTuple, RgbaTuple, RgbaTuple, RgbaTuple] = tint
    ? [
        multiplyRgba(rawCorners[0], tint),
        multiplyRgba(rawCorners[1], tint),
        multiplyRgba(rawCorners[2], tint),
        multiplyRgba(rawCorners[3], tint),
      ]
    : rawCorners;

  const mat = computeTransformMatrix2D(xf);
  const bucket = getBucket(sprite.texture);
  const [left, top, right, bottom] = sprite.stretchLen;
  const hasStretch = left !== 0 || top !== 0 || right !== 0 || bottom !== 0;

  let quadCount = 0;

  if (!hasStretch) {
    const x0 = -ox * baseW;
    const x1 = (1 - ox) * baseW;
    const y0 = -oy * baseH;
    const y1 = (1 - oy) * baseH;
    pushQuad(
      bucket,
      x0,
      y0,
      x1,
      y1,
      sprite.u0,
      sprite.v0,
      sprite.u1,
      sprite.v1,
      cornerColors[0],
      cornerColors[1],
      cornerColors[2],
      cornerColors[3],
      mat,
    );
    quadCount = 1;
  } else {
    const sx = xf.scaleX ?? 1;
    const sy = xf.scaleY ?? 1;
    const dstW = baseW * Math.abs(sx);
    const dstH = baseH * Math.abs(sy);
    const signX = sx < 0 ? -1 : 1;
    const signY = sy < 0 ? -1 : 1;

    const noScaleMat = computeTransformMatrix2D({
      ...xf,
      scaleX: signX,
      scaleY: signY,
    });

    const clampL = Math.min(Math.max(0, left), dstW);
    const clampR = Math.min(Math.max(0, right), Math.max(0, dstW - clampL));
    const clampT = Math.min(Math.max(0, top), dstH);
    const clampB = Math.min(Math.max(0, bottom), Math.max(0, dstH - clampT));

    const du = sprite.u1 - sprite.u0;
    const dv = sprite.v1 - sprite.v0;
    const srcW = sprite.width > 0 ? sprite.width : 1;
    const srcH = sprite.height > 0 ? sprite.height : 1;

    const xs = [
      -ox * dstW,
      -ox * dstW + clampL,
      (1 - ox) * dstW - clampR,
      (1 - ox) * dstW,
    ];
    const ys = [
      -oy * dstH,
      -oy * dstH + clampT,
      (1 - oy) * dstH - clampB,
      (1 - oy) * dstH,
    ];
    const us = [
      sprite.u0,
      sprite.u0 + du * (clampL / srcW),
      sprite.u1 - du * (clampR / srcW),
      sprite.u1,
    ];
    const vs = [
      sprite.v0,
      sprite.v0 + dv * (clampT / srcH),
      sprite.v1 - dv * (clampB / srcH),
      sprite.v1,
    ];
    const txs = [0, dstW > 0 ? clampL / dstW : 0, dstW > 0 ? (dstW - clampR) / dstW : 1, 1];
    const tys = [0, dstH > 0 ? clampT / dstH : 0, dstH > 0 ? (dstH - clampB) / dstH : 1, 1];

    for (let r = 0; r < 3; r++) {
      if (ys[r + 1] <= ys[r]) continue;
      for (let c = 0; c < 3; c++) {
        if (xs[c + 1] <= xs[c]) continue;
        const cTL = bilerpRgba(
          cornerColors[0],
          cornerColors[1],
          cornerColors[2],
          cornerColors[3],
          txs[c],
          tys[r],
        );
        const cTR = bilerpRgba(
          cornerColors[0],
          cornerColors[1],
          cornerColors[2],
          cornerColors[3],
          txs[c + 1],
          tys[r],
        );
        const cBL = bilerpRgba(
          cornerColors[0],
          cornerColors[1],
          cornerColors[2],
          cornerColors[3],
          txs[c],
          tys[r + 1],
        );
        const cBR = bilerpRgba(
          cornerColors[0],
          cornerColors[1],
          cornerColors[2],
          cornerColors[3],
          txs[c + 1],
          tys[r + 1],
        );
        pushQuad(
          bucket,
          xs[c],
          ys[r],
          xs[c + 1],
          ys[r + 1],
          us[c],
          vs[r],
          us[c + 1],
          vs[r + 1],
          cTL,
          cTR,
          cBL,
          cBR,
          noScaleMat,
        );
        quadCount += 1;
      }
    }
  }

  (batch.draws as SpriteDrawRecord[]).push({
    texture: sprite.texture,
    uvRect: [sprite.u0, sprite.v0, sprite.u1, sprite.v1],
    quadCount,
    matrix: mat,
    colors: cornerColors,
  });
}
