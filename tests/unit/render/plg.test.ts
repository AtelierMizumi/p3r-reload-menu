import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { plg } from '../../../src/generated';
import { buildPlgMesh, unpackPlgColor } from '../../../src/render/plg';

describe('2D vector primitive (PLG)', () => {
  it('builds BufferGeometry matching vertexCount, indexCount, and boundingBox of PLG_UI_Camp shapes', () => {
    const campPlg = plg.PLG_UI_Camp;
    expect(campPlg.shapes.length).toBeGreaterThan(10);

    for (const shape of campPlg.shapes.slice(0, 6)) {
      const geom = buildPlgMesh(shape);
      expect(geom).toBeInstanceOf(THREE.BufferGeometry);

      const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = geom.getAttribute('color') as THREE.BufferAttribute;
      const idxAttr = geom.getIndex();

      expect(posAttr.count).toBe(shape.vertexCount);
      expect(colAttr.count).toBe(shape.vertexCount);
      expect(colAttr.itemSize).toBe(4);
      expect(idxAttr).not.toBeNull();
      expect(idxAttr!.count).toBe(shape.indexCount);

      geom.computeBoundingBox();
      expect(geom.boundingBox!.min.x).toBeCloseTo(shape.minX, 3);
      expect(geom.boundingBox!.min.y).toBeCloseTo(shape.minY, 3);
      expect(geom.boundingBox!.max.x).toBeCloseTo(shape.maxX, 3);
      expect(geom.boundingBox!.max.y).toBeCloseTo(shape.maxY, 3);
    }
  });

  it('unpacks PLG 0xRRGGBBAA vertex colors including feathered transparent edges', () => {
    const topNum1 = plg.PLG_UI_Camp.shapes.find((s) => s.name === 'Top_Num_1')!;
    expect(topNum1).toBeDefined();

    const geom = buildPlgMesh(topNum1);
    const colAttr = geom.getAttribute('color') as THREE.BufferAttribute;

    let opaqueCount = 0;
    let featherCount = 0;
    for (let i = 0; i < topNum1.vertexCount; i++) {
      const packed = topNum1.colors[i] >>> 0;
      const [r, g, b, a] = unpackPlgColor(packed);
      expect(colAttr.getX(i)).toBeCloseTo(r, 6);
      expect(colAttr.getY(i)).toBeCloseTo(g, 6);
      expect(colAttr.getZ(i)).toBeCloseTo(b, 6);
      expect(colAttr.getW(i)).toBeCloseTo(a, 6);
      if (packed === 0xffffffff) {
        expect(a).toBe(1);
        opaqueCount += 1;
      } else if (packed === 0xffffff00) {
        expect(r).toBe(1);
        expect(g).toBe(1);
        expect(b).toBe(1);
        expect(a).toBe(0);
        featherCount += 1;
      }
    }

    expect(opaqueCount).toBeGreaterThan(0);
    expect(featherCount).toBeGreaterThan(0);
  });
});
