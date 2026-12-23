import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSpriteBatch, drawSprite } from '../../../src/render/spr';
import { addSpritesAbove, createTiltedGroup, TILT, tiltedToScreen } from '../../../src/screens/shared/tilted';
import { sprites } from '../../../src/generated';

describe('tilted detail sheet', () => {
  // Regression: a batch keeps its mesh between rebuilds while the sheet's shapes are new, so three.js drew the older
  // sprites first and the white banner hid every number once the page had settled.
  it('orders sprites above shapes on every rebuild', () => {
    const batch = createSpriteBatch();
    for (let rebuild = 0; rebuild < 2; rebuild += 1) {
      const sheet = createTiltedGroup();
      const shape = new THREE.Mesh();
      sheet.add(shape);
      batch.clear();
      drawSprite(batch, sprites.SPR_UI_Camp.frames['0'][361], { x: 0, y: 0 });
      addSpritesAbove(sheet, batch, () => null);
      const group = sheet.children.find((child) => child !== shape);
      expect(group?.children.length).toBe(1);
      expect(group?.renderOrder).toBeGreaterThan(sheet.renderOrder);
    }
  });

  it('maps sheet offsets to the same screen point as the group transform', () => {
    const group = createTiltedGroup();
    group.updateMatrixWorld();
    const expected = new THREE.Vector3(-626, -404, 0).applyMatrix4(group.matrixWorld);
    const at = tiltedToScreen(-626, -404);
    expect(at.x).toBeCloseTo(expected.x);
    expect(at.y).toBeCloseTo(expected.y);
    expect(tiltedToScreen(0, 0)).toEqual({ x: TILT.originX, y: TILT.originY });
  });
});
