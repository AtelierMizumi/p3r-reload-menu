import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { uim } from '../../../src/generated';
import { createPooledUimGeometry, createUimPlayer } from '../../../src/render/uim';

describe('2D animated mesh primitive (UIM)', () => {
  it('uploads pooled vertex, UV and index data when switching between Camp meshes', () => {
    const defs = [uim.UIM_UI_Camp_In, uim.UIM_UI_Camp_Top_WaterLight_a_00];
    const pool = createPooledUimGeometry(defs);
    for (const [index, frame] of [[0, 0], [0, 37], [1, 0], [0, 1]]) {
      const def = defs[index];
      const reference = createUimPlayer(def).geometryAt(frame);
      pool.setDefAndFrame(index, frame);
      expect(pool.geometry.getIndex()!.array.slice(0, def.indexNum)).toEqual(reference.getIndex()!.array);
      for (const attr of def.hasUv ? ['position', 'uv'] : ['position']) {
        const expected = reference.getAttribute(attr).array;
        expect(pool.geometry.getAttribute(attr).array.slice(0, expected.length)).toEqual(expected);
      }
      reference.dispose();
    }
    pool.geometry.dispose();
  });

  it('evaluates UIM_UI_Camp_In (geomFormat=4 with UVs) at frame 0, mid-frame, fractional frame, and last frame', () => {
    const def = uim.UIM_UI_Camp_In;
    const player = createUimPlayer(def);

    expect(player.frameCount).toBe(def.frameNum);
    expect(player.coordinate).toBe(def.coordinate);

    const g0 = player.geometryAt(0);
    const gMid = player.geometryAt(37);
    const gLast = player.geometryAt(player.frameCount - 1);

    expect(g0).toBeInstanceOf(THREE.BufferGeometry);
    expect(g0.getIndex()!.count).toBe(def.indexNum);

    const pos0 = g0.getAttribute('position') as THREE.BufferAttribute;
    const uv0 = g0.getAttribute('uv') as THREE.BufferAttribute;
    const posMid = gMid.getAttribute('position') as THREE.BufferAttribute;
    const posLast = gLast.getAttribute('position') as THREE.BufferAttribute;

    expect(pos0.count).toBe(def.vertexNum);
    expect(uv0.count).toBe(def.vertexNum);

    const lastBase = (def.frameNum - 1) * def.vertexNum * 2;
    const midBase = 37 * def.vertexNum * 2;
    for (let v = 0; v < def.vertexNum; v++) {
      const gx = def.geomVertices[v * 4];
      const gy = def.geomVertices[v * 4 + 1];
      const gu = def.geomVertices[v * 4 + 2];
      const gv = def.geomVertices[v * 4 + 3];

      expect(pos0.getX(v)).toBeCloseTo(gx + def.animVertices[v * 2], 5);
      expect(pos0.getY(v)).toBeCloseTo(gy + def.animVertices[v * 2 + 1], 5);
      expect(uv0.getX(v)).toBeCloseTo(gu, 5);
      expect(uv0.getY(v)).toBeCloseTo(gv, 5);

      expect(posMid.getX(v)).toBeCloseTo(gx + def.animVertices[midBase + v * 2], 5);
      expect(posMid.getY(v)).toBeCloseTo(gy + def.animVertices[midBase + v * 2 + 1], 5);

      expect(posLast.getX(v)).toBeCloseTo(gx + def.animVertices[lastBase + v * 2], 5);
      expect(posLast.getY(v)).toBeCloseTo(gy + def.animVertices[lastBase + v * 2 + 1], 5);
    }

    // Fractional interpolation between frame 10 and frame 11
    const g10 = player.geometryAt(10).getAttribute('position') as THREE.BufferAttribute;
    const g11 = player.geometryAt(11).getAttribute('position') as THREE.BufferAttribute;
    const g10Half = player.geometryAt(10.5).getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < def.vertexNum; v++) {
      expect(g10Half.getX(v)).toBeCloseTo((g10.getX(v) + g11.getX(v)) / 2, 4);
      expect(g10Half.getY(v)).toBeCloseTo((g10.getY(v) + g11.getY(v)) / 2, 4);
    }
  });

  it('evaluates geomFormat=1 UIMs (cursor bounce and coordinate=3 WaterLight) and clamps out-of-range frames', () => {
    const bounceDef = uim.UIM_UI_Camp_Cursor_In_Bounce;
    const bounce = createUimPlayer(bounceDef);
    expect(bounce.frameCount).toBe(8);
    expect(bounce.coordinate).toBe(0);

    const posUnder = bounce.geometryAt(-5).getAttribute('position') as THREE.BufferAttribute;
    const pos0 = bounce.geometryAt(0).getAttribute('position') as THREE.BufferAttribute;
    const pos1 = bounce.geometryAt(1).getAttribute('position') as THREE.BufferAttribute;
    const posOver = bounce.geometryAt(99).getAttribute('position') as THREE.BufferAttribute;
    const posLast = bounce.geometryAt(bounce.frameCount - 1).getAttribute('position') as THREE.BufferAttribute;

    expect(posUnder.getX(0)).toBeCloseTo(pos0.getX(0), 5);
    expect(pos1.getX(0) - pos0.getX(0)).toBeCloseTo(10, 5);
    expect(posLast.getX(0) - pos0.getX(0)).toBeCloseTo(20, 5);
    expect(posOver.getX(0)).toBeCloseTo(posLast.getX(0), 5);

    const wlDef = uim.UIM_UI_Camp_Top_WaterLight_a_00;
    const wl = createUimPlayer(wlDef);
    expect(wl.frameCount).toBe(1);
    expect(wl.coordinate).toBe(3);
    const wlGeom = wl.geometryAt(0);
    expect(wlGeom.getAttribute('position').count).toBe(wlDef.vertexNum);
    expect(wlGeom.getIndex()!.count).toBe(wlDef.indexNum);
  });
});

describe('UIM updateGeometryAt topology (BUG-SHADE-01 part 3)', () => {
  it('rebuilds index and uv when a shared target switches to a def with equal vertexNum but different indices', () => {
    const base = uim.UIM_UI_Camp_In;
    const defA = { ...base, indices: new Uint16Array(base.indices) };
    const reversed = new Uint16Array(base.indices.length);
    for (let i = 0; i < base.indices.length; i++) reversed[i] = base.indices[base.indices.length - 1 - i];
    const defB = { ...base, indices: reversed };

    const playerA = createUimPlayer(defA);
    const playerB = createUimPlayer(defB);
    const target = playerA.geometryAt(0);
    playerB.updateGeometryAt(0, target);

    const idx = target.getIndex()!.array as Uint16Array;
    expect(Array.from(idx.slice(0, 8))).toEqual(Array.from(reversed.slice(0, 8)));
  });
});
