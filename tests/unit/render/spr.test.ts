import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { sprites } from '../../../src/generated';
import {
  computeTransformMatrix2D,
  createSpriteBatch,
  drawSprite, drawSpriteSlantedEnd,
  unpackRgbaU32,
  type SpriteDef,
} from '../../../src/render/spr';

describe('2D sprite primitive (SPR)', () => {
  it('unpacks 0xRRGGBBAA uint32 colors into normalized RGBA tuples', () => {
    expect(unpackRgbaU32(0xffffffff)).toEqual([1, 1, 1, 1]);
    expect(unpackRgbaU32(0x00000000)).toEqual([0, 0, 0, 0]);
    const [r, g, b, a] = unpackRgbaU32(0x804020ff);
    expect(r).toBeCloseTo(0x80 / 255, 6);
    expect(g).toBeCloseTo(0x40 / 255, 6);
    expect(b).toBeCloseTo(0x20 / 255, 6);
    expect(a).toBeCloseTo(1, 6);
  });

  it('draws a generated SPR_UI_Camp entry with exact UVs, RGBA tint, and 2D transform matrix', () => {
    const spr = sprites.SPR_UI_Camp.frames['0'][0];
    const batch = createSpriteBatch();
    const xf = {
      x: 120,
      y: 240,
      z: 2,
      scaleX: 1.5,
      scaleY: 2.0,
      angleDeg: 30,
      originX: 0.5,
      originY: 0.5,
    };

    drawSprite(batch, spr, xf);

    expect(batch.draws.length).toBe(1);
    const draw = batch.draws[0];
    expect(draw.texture).toBe(spr.texture);
    expect(draw.uvRect).toEqual([spr.u0, spr.v0, spr.u1, spr.v1]);
    expect(draw.quadCount).toBe(1);

    const expectedMat = computeTransformMatrix2D(xf);
    expect(draw.matrix.elements).toEqual(expectedMat.elements);

    const geom = batch.getGeometry(spr.texture);
    expect(geom).toBeDefined();
    const uvAttr = geom!.getAttribute('uv') as THREE.BufferAttribute;
    expect(uvAttr.count).toBe(4);
    // TL, TR, BL, BR
    expect(uvAttr.getX(0)).toBeCloseTo(spr.u0, 6);
    expect(uvAttr.getY(0)).toBeCloseTo(spr.v0, 6);
    expect(uvAttr.getX(1)).toBeCloseTo(spr.u1, 6);
    expect(uvAttr.getY(1)).toBeCloseTo(spr.v0, 6);
    expect(uvAttr.getX(2)).toBeCloseTo(spr.u0, 6);
    expect(uvAttr.getY(2)).toBeCloseTo(spr.v1, 6);
    expect(uvAttr.getX(3)).toBeCloseTo(spr.u1, 6);
    expect(uvAttr.getY(3)).toBeCloseTo(spr.v1, 6);

    const posAttr = geom!.getAttribute('position') as THREE.BufferAttribute;
    // Center of transformed quad should equal (xf.x, xf.y, xf.z) because origin is (0.5, 0.5)
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < 4; i++) {
      cx += posAttr.getX(i);
      cy += posAttr.getY(i);
    }
    expect(cx / 4).toBeCloseTo(xf.x, 4);
    expect(cy / 4).toBeCloseTo(xf.y, 4);
    expect(posAttr.getZ(0)).toBeCloseTo(xf.z, 6);
  });

  it('applies per-corner RGBA tints and scalingSize', () => {
    const base = sprites.SPR_UI_Camp.frames['0'][437];
    expect(base.scalingSize).toEqual([328, 33]);

    const tinted: SpriteDef = {
      ...base,
      rgba: [0xff0000ff, 0x00ff00ff, 0x0000ffff, 0xffffff80],
    };
    const batch = createSpriteBatch();
    drawSprite(batch, tinted, { x: 0, y: 0 });

    const geom = batch.getGeometry(tinted.texture)!;
    const colAttr = geom.getAttribute('color') as THREE.BufferAttribute;
    expect(colAttr.getX(0)).toBeCloseTo(1, 5);
    expect(colAttr.getY(0)).toBeCloseTo(0, 5);
    expect(colAttr.getY(1)).toBeCloseTo(1, 5);
    expect(colAttr.getZ(2)).toBeCloseTo(1, 5);
    expect(colAttr.getW(3)).toBeCloseTo(0x80 / 255, 5);
  });

  it('builds 9-slice geometry when stretchLen is non-zero', () => {
    const base = sprites.SPR_UI_Camp.frames['0'][0];
    const nineSlice: SpriteDef = {
      ...base,
      width: 40,
      height: 30,
      u0: 0.1,
      v0: 0.2,
      u1: 0.5,
      v1: 0.8,
      stretchLen: [8, 6, 10, 4],
      scalingSize: [0, 0],
    };

    const batch = createSpriteBatch();
    drawSprite(batch, nineSlice, { x: 100, y: 50, scaleX: 3, scaleY: 2 });

    expect(batch.draws[0].quadCount).toBe(9);
    const geom = batch.getGeometry(nineSlice.texture)!;
    const index = geom.getIndex()!;
    expect(index.count).toBe(9 * 6);

    const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = geom.getAttribute('uv') as THREE.BufferAttribute;
    // Outer bounds should span [100, 100 + 120] x [50, 50 + 60]
    geom.computeBoundingBox();
    expect(geom.boundingBox!.min.x).toBeCloseTo(100, 4);
    expect(geom.boundingBox!.max.x).toBeCloseTo(220, 4);
    expect(geom.boundingBox!.min.y).toBeCloseTo(50, 4);
    expect(geom.boundingBox!.max.y).toBeCloseTo(110, 4);

    // First quad (top-left corner) should preserve unstretched pixel width=8 and height=6
    expect(posAttr.getX(1) - posAttr.getX(0)).toBeCloseTo(8, 4);
    expect(posAttr.getY(2) - posAttr.getY(0)).toBeCloseTo(6, 4);
    expect(uvAttr.getX(0)).toBeCloseTo(0.1, 6);
    expect(uvAttr.getY(0)).toBeCloseTo(0.2, 6);
  });
});

describe('drawSpriteSlantedEnd', () => {
  it('recolours only the right end along the slant and keeps the texture in place', () => {
    const batch = createSpriteBatch();
    const pill = sprites.SPR_UI_Camp.frames['0'][192]!;
    drawSpriteSlantedEnd(batch, pill, { x: 10, y: 20, color: [1, 1, 0, 1] }, 124, 91);
    const geom = batch.getGeometry(pill.texture)!;
    const pos = geom.getAttribute('position');
    const uv = geom.getAttribute('uv');
    const corners = [0, 1, 2, 3].map((i) => [pos.getX(i), pos.getY(i)]);
    expect(corners).toEqual([
      [10 + 124, 20],
      [10 + pill.width, 20],
      [10 + 91, 20 + pill.height],
      [10 + pill.width, 20 + pill.height],
    ]);
    for (let i = 0; i < 4; i += 1) {
      const share = (pos.getX(i) - 10) / pill.width;
      expect(uv.getX(i)).toBeCloseTo(pill.u0 + (pill.u1 - pill.u0) * share, 5);
    }
  });
});
