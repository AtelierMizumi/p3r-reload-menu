import { describe, expect, it } from 'vitest';
import { plg } from '../../../src/generated';
import { getSystemLayout } from '../../../src/screens/system/helpers';
import { EMBED_SCENE_SPECS, resolveEmbedSceneSpec } from '../../../src/embed/hero';
import { resolveSystemBoardShapes } from '../../../src/embed/systemBoard';

describe('embed system board (BGM sub-state of the Camp System screen)', () => {
  it('draws the white board and the grey BGM wordmark at the footage-measured placements', () => {
    const m = getSystemLayout();
    const [board, label] = resolveSystemBoardShapes();
    expect(board).toEqual({
      shapeName: 'WhiteBoard',
      x: m.config.whiteBoard.x,
      y: m.config.whiteBoard.y,
      scale: m.config.whiteBoard.scale,
      color: m.colors.white,
    });
    expect(label).toEqual({
      shapeName: 'BGM',
      x: m.config.bgmPlg.x,
      y: m.config.bgmPlg.y,
      scale: m.config.bgmPlg.scale,
      color: m.colors.plgWatermarkGrey,
    });
  });

  it('only references PLG shapes that exist in the extracted game data', () => {
    const names = new Set(plg.PLG_UI_Camp.shapes.map((s) => s.name));
    for (const shape of resolveSystemBoardShapes()) {
      expect(names.has(shape.shapeName)).toBe(true);
    }
  });

  it('shows the board for music (BGM) only; the config scene keeps its current look', () => {
    expect(resolveEmbedSceneSpec('music').showSystemBoard).toBe(true);
    expect(resolveEmbedSceneSpec('config').showSystemBoard).toBe(false);
    expect(resolveEmbedSceneSpec('main').showSystemBoard).toBe(false);
    expect(Object.values(EMBED_SCENE_SPECS).filter((s) => s.showSystemBoard)).toHaveLength(1);
  });
});
