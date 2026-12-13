import * as THREE from 'three';
import { plg } from '../generated';
import type { RgbaTuple } from '../render/color';
import { createMesh2D } from '../render/compositor';
import { createPlgMaterial } from '../render/plg';
import { srgbToLinearTuple } from '../screens/persona/data';
import { createTintedPlgGeometry, getSystemLayout } from '../screens/system/helpers';

export interface SystemBoardShape {
  readonly shapeName: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly color: RgbaTuple;
}

/**
 * The white board and grey wordmark the game draws behind Makoto on the BGM sub-state of the system
 * screen, in back-to-front order. Placements and colors come from the footage-measured system layout.
 */
export function resolveSystemBoardShapes(): readonly SystemBoardShape[] {
  const m = getSystemLayout();
  return [
    {
      shapeName: 'WhiteBoard',
      x: m.config.whiteBoard.x,
      y: m.config.whiteBoard.y,
      scale: m.config.whiteBoard.scale,
      color: m.colors.white,
    },
    {
      shapeName: 'BGM',
      x: m.config.bgmPlg.x,
      y: m.config.bgmPlg.y,
      scale: m.config.bgmPlg.scale,
      color: m.colors.plgWatermarkGrey,
    },
  ];
}

/** Add the board shapes to a 2D scene. The caller owns visibility; dispose releases the GPU buffers. */
export function buildSystemBoardLayer(scene: THREE.Scene): { dispose(): void } {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  for (const shape of resolveSystemBoardShapes()) {
    const def = plg.PLG_UI_Camp.shapes.find((s) => s.name === shape.shapeName);
    if (!def) {
      throw new Error(`p3r embed: PLG shape ${shape.shapeName} is missing from the extracted game data`);
    }
    const geom = createTintedPlgGeometry(def, srgbToLinearTuple(shape.color));
    const mat = createPlgMaterial(shape.color[3]);
    const mesh = createMesh2D(geom, mat, shape.x, shape.y, 0);
    mesh.scale.set(shape.scale, shape.scale, 1);
    scene.add(mesh);
    geometries.push(geom);
    materials.push(mat);
  }
  return {
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
