import * as THREE from 'three';
import type { SpriteFrame } from '../generated/sprites';
import { unpackRgbaU32, type RgbaTuple } from './color';
import { guardPooledDispose } from './compositor';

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
  vertexCount: number;
  indexCount: number;
  vertexCapacity: number;
  indexCapacity: number;
  posArr: Float32Array;
  uvArr: Float32Array;
  colArr: Float32Array;
  idxArr: Uint32Array;
  posAttr: THREE.BufferAttribute | null;
  uvAttr: THREE.BufferAttribute | null;
  colAttr: THREE.BufferAttribute | null;
  idxAttr: THREE.BufferAttribute | null;
  geometry: THREE.BufferGeometry | null;
  releaseGeometry: (() => void) | null;
  defaultMaterial: THREE.MeshBasicMaterial | null;
  releaseMaterial: (() => void) | null;
  mesh: THREE.Mesh | null;
  active: boolean;
  dirty: boolean;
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
  dispose?(): void;
}

const VERTEX_STRIDE = 3;
const UV_STRIDE = 2;
const COLOR_STRIDE = 4;
const CORNERS_PER_QUAD = 4;
const INDICES_PER_QUAD = 4 + 2;
const HALF = 1 / 2;

const tmpVec = new THREE.Vector3();
const tmpRot = new THREE.Matrix4();
const tmpScale = new THREE.Matrix4();

/** Compute a 2D affine matrix (translation * Z-rotation * scale) in screen-space coordinates. */
export function computeTransformMatrix2D(xf: Transform2D): THREE.Matrix4 {
  const sx = xf.scaleX ?? 1;
  const sy = xf.scaleY ?? 1;
  const rad = (xf.angleDeg ?? 0) * THREE.MathUtils.DEG2RAD;
  const z = xf.z ?? 0;

  const mat = new THREE.Matrix4();
  tmpRot.makeRotationZ(rad);
  tmpScale.makeScale(sx, sy, 1);
  mat.makeTranslation(xf.x, xf.y, z).multiply(tmpRot).multiply(tmpScale);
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

function ensureStagingCapacity(bucket: TextureBucket, addVertices: number, addIndices: number): void {
  const reqVerts = bucket.vertexCount + addVertices;
  const reqIndices = bucket.indexCount + addIndices;

  if (reqVerts > bucket.posArr.length / VERTEX_STRIDE) {
    const nextCap = Math.max(reqVerts, (bucket.posArr.length / VERTEX_STRIDE) * 2);
    const nextPos = new Float32Array(nextCap * VERTEX_STRIDE);
    nextPos.set(bucket.posArr.subarray(0, bucket.vertexCount * VERTEX_STRIDE));
    bucket.posArr = nextPos;

    const nextUv = new Float32Array(nextCap * UV_STRIDE);
    nextUv.set(bucket.uvArr.subarray(0, bucket.vertexCount * UV_STRIDE));
    bucket.uvArr = nextUv;

    const nextCol = new Float32Array(nextCap * COLOR_STRIDE);
    nextCol.set(bucket.colArr.subarray(0, bucket.vertexCount * COLOR_STRIDE));
    bucket.colArr = nextCol;
  }

  if (reqIndices > bucket.idxArr.length) {
    const nextIdxCap = Math.max(reqIndices, bucket.idxArr.length * 2);
    const nextIdx = new Uint32Array(nextIdxCap);
    nextIdx.set(bucket.idxArr.subarray(0, bucket.indexCount));
    bucket.idxArr = nextIdx;
  }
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
  /** Moves the top-left corner right by this share of the width; the texture stays in place. */
  topLeftInset = 0,
): void {
  ensureStagingCapacity(bucket, CORNERS_PER_QUAD, INDICES_PER_QUAD);

  const baseIndex = bucket.vertexCount;
  const corners: Array<[number, number, number, number, RgbaTuple]> = [
    [x0 + (x1 - x0) * topLeftInset, y0, u0 + (u1 - u0) * topLeftInset, v0, cTL],
    [x1, y0, u1, v0, cTR],
    [x0, y1, u0, v1, cBL],
    [x1, y1, u1, v1, cBR],
  ];

  for (let i = 0; i < CORNERS_PER_QUAD; i += 1) {
    const [lx, ly, u, v, col] = corners[i];
    tmpVec.set(lx, ly, 0).applyMatrix4(mat);
    const vIdx = baseIndex + i;
    const pBase = vIdx * VERTEX_STRIDE;
    bucket.posArr[pBase] = tmpVec.x;
    bucket.posArr[pBase + 1] = tmpVec.y;
    bucket.posArr[pBase + 2] = tmpVec.z;

    const uBase = vIdx * UV_STRIDE;
    bucket.uvArr[uBase] = u;
    bucket.uvArr[uBase + 1] = v;

    const cBase = vIdx * COLOR_STRIDE;
    bucket.colArr[cBase] = col[0];
    bucket.colArr[cBase + 1] = col[1];
    bucket.colArr[cBase + 2] = col[2];
    bucket.colArr[cBase + 3] = col[3];
  }

  const iBase = bucket.indexCount;
  bucket.idxArr[iBase] = baseIndex;
  bucket.idxArr[iBase + 1] = baseIndex + 1;
  bucket.idxArr[iBase + 2] = baseIndex + 2;
  bucket.idxArr[iBase + 3] = baseIndex + 2;
  bucket.idxArr[iBase + 4] = baseIndex + 1;
  bucket.idxArr[iBase + 4 + 1] = baseIndex + 3;

  bucket.vertexCount += CORNERS_PER_QUAD;
  bucket.indexCount += INDICES_PER_QUAD;
  bucket.active = true;
  bucket.dirty = true;
}

function updateActiveBounds(bucket: TextureBucket, geom: THREE.BufferGeometry): void {
  const count = bucket.vertexCount;
  if (!geom.boundingBox) {
    geom.boundingBox = new THREE.Box3();
  }
  if (!geom.boundingSphere) {
    geom.boundingSphere = new THREE.Sphere();
  }
  if (count <= 0) {
    geom.boundingBox.makeEmpty();
    geom.boundingSphere.center.set(0, 0, 0);
    geom.boundingSphere.radius = 0;
    return;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i += 1) {
    const p = i * VERTEX_STRIDE;
    const x = bucket.posArr[p];
    const y = bucket.posArr[p + 1];
    const z = bucket.posArr[p + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  geom.boundingBox.min.set(minX, minY, minZ);
  geom.boundingBox.max.set(maxX, maxY, maxZ);
  const cx = (minX + maxX) * HALF;
  const cy = (minY + maxY) * HALF;
  const cz = (minZ + maxZ) * HALF;
  geom.boundingSphere.center.set(cx, cy, cz);
  const dx = maxX - cx;
  const dy = maxY - cy;
  const dz = maxZ - cz;
  geom.boundingSphere.radius = Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Create an empty 2D sprite batch that groups quads by texture URL and reuses dynamic GPU VBOs. */
export function createSpriteBatch(): SpriteBatch {
  const draws: SpriteDrawRecord[] = [];
  const buckets = new Map<string, TextureBucket>();

  function getOrCreateBucket(texture: string): TextureBucket {
    let bucket = buckets.get(texture);
    if (!bucket) {
      bucket = {
        vertexCount: 0,
        indexCount: 0,
        vertexCapacity: 0,
        indexCapacity: 0,
        posArr: new Float32Array(0),
        uvArr: new Float32Array(0),
        colArr: new Float32Array(0),
        idxArr: new Uint32Array(0),
        posAttr: null,
        uvAttr: null,
        colAttr: null,
        idxAttr: null,
        geometry: null,
        releaseGeometry: null,
        defaultMaterial: null,
        releaseMaterial: null,
        mesh: null,
        active: false,
        dirty: false,
      };
      buckets.set(texture, bucket);
    }
    return bucket;
  }

  function syncBucketGeometry(bucket: TextureBucket): THREE.BufferGeometry {
    const needRealloc =
      !bucket.geometry ||
      bucket.vertexCount > bucket.vertexCapacity ||
      bucket.indexCount > bucket.indexCapacity;

    if (needRealloc) {
      bucket.releaseGeometry?.();
      const vCap = Math.max(bucket.vertexCount, bucket.vertexCapacity * 2);
      const iCap = Math.max(bucket.indexCount, bucket.indexCapacity * 2);
      bucket.vertexCapacity = vCap;
      bucket.indexCapacity = iCap;

      const gpuPos = new Float32Array(vCap * VERTEX_STRIDE);
      gpuPos.set(bucket.posArr.subarray(0, bucket.vertexCount * VERTEX_STRIDE));
      const gpuUv = new Float32Array(vCap * UV_STRIDE);
      gpuUv.set(bucket.uvArr.subarray(0, bucket.vertexCount * UV_STRIDE));
      const gpuCol = new Float32Array(vCap * COLOR_STRIDE);
      gpuCol.set(bucket.colArr.subarray(0, bucket.vertexCount * COLOR_STRIDE));
      const gpuIdx = new Uint32Array(iCap);
      gpuIdx.set(bucket.idxArr.subarray(0, bucket.indexCount));

      bucket.posAttr = new THREE.BufferAttribute(gpuPos, VERTEX_STRIDE);
      bucket.posAttr.setUsage(THREE.DynamicDrawUsage);
      bucket.uvAttr = new THREE.BufferAttribute(gpuUv, UV_STRIDE);
      bucket.uvAttr.setUsage(THREE.DynamicDrawUsage);
      bucket.colAttr = new THREE.BufferAttribute(gpuCol, COLOR_STRIDE);
      bucket.colAttr.setUsage(THREE.DynamicDrawUsage);
      bucket.idxAttr = new THREE.BufferAttribute(gpuIdx, 1);
      bucket.idxAttr.setUsage(THREE.DynamicDrawUsage);

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', bucket.posAttr);
      geom.setAttribute('uv', bucket.uvAttr);
      geom.setAttribute('color', bucket.colAttr);
      geom.setIndex(bucket.idxAttr);
      geom.setDrawRange(0, bucket.indexCount);
      updateActiveBounds(bucket, geom);
      bucket.releaseGeometry = guardPooledDispose(geom);
      bucket.geometry = geom;
      if (bucket.mesh) {
        bucket.mesh.geometry = geom;
      }
      bucket.dirty = false;
      return geom;
    }

    const geom = bucket.geometry!;
    if (bucket.dirty && bucket.posAttr && bucket.uvAttr && bucket.colAttr && bucket.idxAttr) {
      const gpuPos = bucket.posAttr.array as Float32Array;
      const gpuUv = bucket.uvAttr.array as Float32Array;
      const gpuCol = bucket.colAttr.array as Float32Array;
      const gpuIdx = bucket.idxAttr.array as Uint32Array;

      gpuPos.set(bucket.posArr.subarray(0, bucket.vertexCount * VERTEX_STRIDE));
      gpuUv.set(bucket.uvArr.subarray(0, bucket.vertexCount * UV_STRIDE));
      gpuCol.set(bucket.colArr.subarray(0, bucket.vertexCount * COLOR_STRIDE));
      gpuIdx.set(bucket.idxArr.subarray(0, bucket.indexCount));

      // Zero trailing unused vertices so computeBoundingBox() never reads stale upper slots
      if (bucket.vertexCount < bucket.vertexCapacity && bucket.vertexCount > 0) {
        const lastX = bucket.posArr[(bucket.vertexCount - 1) * VERTEX_STRIDE];
        const lastY = bucket.posArr[(bucket.vertexCount - 1) * VERTEX_STRIDE + 1];
        const lastZ = bucket.posArr[(bucket.vertexCount - 1) * VERTEX_STRIDE + 2];
        for (let v = bucket.vertexCount; v < bucket.vertexCapacity; v += 1) {
          const p = v * VERTEX_STRIDE;
          gpuPos[p] = lastX;
          gpuPos[p + 1] = lastY;
          gpuPos[p + 2] = lastZ;
        }
      }

      bucket.posAttr.needsUpdate = true;
      bucket.uvAttr.needsUpdate = true;
      bucket.colAttr.needsUpdate = true;
      bucket.idxAttr.needsUpdate = true;
      geom.setDrawRange(0, bucket.indexCount);
      updateActiveBounds(bucket, geom);
      bucket.dirty = false;
    }
    return geom;
  }

  function getGeometry(texture: string): THREE.BufferGeometry | undefined {
    const bucket = buckets.get(texture);
    if (!bucket || !bucket.active || bucket.indexCount === 0) return undefined;
    return syncBucketGeometry(bucket);
  }

  function buildMeshes(
    resolveTexture: (url: string) => THREE.Texture | null,
    materialFactory?: (tex: THREE.Texture | null, url: string) => THREE.Material,
  ): THREE.Group {
    const group = new THREE.Group();
    for (const [url, bucket] of buckets.entries()) {
      if (!bucket.active || bucket.indexCount === 0) continue;
      const geom = syncBucketGeometry(bucket);
      const tex = resolveTexture(url);
      if (tex) {
        tex.flipY = false;
      }

      let mat: THREE.Material;
      if (materialFactory) {
        mat = materialFactory(tex, url);
      } else {
        if (!bucket.defaultMaterial) {
          bucket.defaultMaterial = new THREE.MeshBasicMaterial({
            map: tex,
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          bucket.releaseMaterial = guardPooledDispose(bucket.defaultMaterial);
        } else if (bucket.defaultMaterial.map !== tex) {
          const prevWasNull = bucket.defaultMaterial.map === null;
          bucket.defaultMaterial.map = tex;
          if (prevWasNull !== (tex === null)) {
            bucket.defaultMaterial.needsUpdate = true;
          }
        }
        mat = bucket.defaultMaterial;
      }

      if (!bucket.mesh) {
        bucket.mesh = new THREE.Mesh(geom, mat);
        bucket.mesh.name = url;
        bucket.mesh.frustumCulled = false;
      } else {
        bucket.mesh.geometry = geom;
        bucket.mesh.material = mat;
      }
      group.add(bucket.mesh);
    }
    return group;
  }

  function clear(): void {
    draws.length = 0;
    for (const bucket of buckets.values()) {
      bucket.vertexCount = 0;
      bucket.indexCount = 0;
      bucket.active = false;
      bucket.dirty = true;
    }
  }

  function dispose(): void {
    draws.length = 0;
    for (const bucket of buckets.values()) {
      bucket.releaseGeometry?.();
      bucket.releaseMaterial?.();
    }
    buckets.clear();
  }

  const batch: SpriteBatch = {
    draws,
    getGeometry,
    getTextures: () => [...buckets.entries()].filter(([, b]) => b.active).map(([k]) => k),
    buildMeshes,
    clear,
    dispose,
  };

  BATCH_BUCKETS.set(batch, getOrCreateBucket);
  return batch;
}

const BATCH_BUCKETS = new WeakMap<SpriteBatch, (texture: string) => TextureBucket>();

/**
 * Repaints the right end of a sprite in one colour, cut along a slant from `topX` to `bottomX` (sprite pixels).
 * The sprite's own alpha still shapes the result, so rounded ends stay rounded.
 */
export function drawSpriteSlantedEnd(
  batch: SpriteBatch,
  sprite: SpriteDef,
  xf: Transform2D,
  topX: number,
  bottomX: number,
): void {
  const getBucket = BATCH_BUCKETS.get(batch);
  if (!getBucket) throw new Error('Invalid SpriteBatch instance');
  const color: RgbaTuple = xf.color ?? [1, 1, 1, 1];
  const share = bottomX / sprite.width;
  pushQuad(
    getBucket(sprite.texture),
    bottomX,
    0,
    sprite.width,
    sprite.height,
    sprite.u0 + (sprite.u1 - sprite.u0) * share,
    sprite.v0,
    sprite.u1,
    sprite.v1,
    color,
    color,
    color,
    color,
    computeTransformMatrix2D(xf),
    (topX - bottomX) / (sprite.width - bottomX),
  );
}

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
