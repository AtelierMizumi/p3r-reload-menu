import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { createInput } from '../../../src/engine/input';
import {
  input as generatedInput,
  layout,
  measurements,
  menuGraph,
  meta,
  params,
  plg,
  sprites,
  uim,
} from '../../../src/generated';
import { createRootScreen, ROOT_MENU_ITEMS, suitekiFrameIndex } from '../../../src/screens/root';
import { evaluateEasing } from '../../../src/screens/shared/easing';

describe('shared easing evaluator', () => {
  it('evaluates EOneAnimType curves from generated.measurements', () => {
    const curveTypes = [
      'Linear',
      'CurveUp1',
      'CurveUp2',
      'CurveUp3',
      'CurveDown1',
      'CurveDown2',
      'EaseInOut',
      'EaseOut1',
    ] as const;

    for (const type of curveTypes) {
      expect(evaluateEasing(type, 0)).toBeCloseTo(0, 5);
      expect(evaluateEasing(type, 1)).toBeCloseTo(1, 5);
      const mid = evaluateEasing(type, 0.5);
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(1);
    }

    expect(evaluateEasing('Sin180', 0)).toBeCloseTo(0, 4);
    expect(evaluateEasing('Sin180', 0.5)).toBeCloseTo(1, 2);
    expect(evaluateEasing('Sin180', 1)).toBeCloseTo(0, 3);
  });
});

describe('screen/root (root.idle)', () => {
  it('exposes root.idle subState and verifies all required generated assets exist', () => {
    const root = createRootScreen();
    expect(root.id).toBe('root');
    expect(root.subStates).toEqual(['root.idle']);
    expect('root.idle' in menuGraph.subStates).toBe(true);

    expect(ROOT_MENU_ITEMS).toHaveLength(9);
    for (const item of ROOT_MENU_ITEMS) {
      expect(layout.DT_UILayout_CampRoot[item.layoutKey]).toBeDefined();
      expect(layout.DT_UILayout_CampRoot[item.helpLayoutKey]).toBeDefined();
      expect(layout.DT_UITriangularCursor_CampRoot[item.whiteCursorKey]).toBeDefined();
      expect(layout.DT_UITriangularCursor_CampRoot[item.redCursorKey]).toBeDefined();
      expect(sprites.SPR_UI_Camp.frames['0'][item.spriteIndex]).toBeDefined();
    }

    expect(params.DT_CampParamTop.NewRow).toBeDefined();
    expect(params.DT_CampParamCommon.NewRow).toBeDefined();
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'TitleLogo_MAIN')).toBe(true);
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Top_Num_0')).toBe(true);
    expect(uim.UIM_UI_Camp_In).toBeDefined();
    expect(uim.UIM_UI_Camp_Loop_L).toBeDefined();
    expect(measurements['field-backdrop']).toBeDefined();
  });

  it('handles up/down cursor navigation with wrap-around and keeps root.idle on cancel (D1)', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const input = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: null,
      getGamepads: () => [],
    });
    const root = createRootScreen();

    expect(root.getSelectedIndex()).toBe(0);
    expect(root.getSelectedItem().id).toBe('skill');

    root.onAction?.('down', 10);
    expect(root.getSelectedIndex()).toBe(1);
    expect(root.getSelectedItem().id).toBe('item');

    root.onAction?.('up', 20);
    expect(root.getSelectedIndex()).toBe(0);
    expect(root.getSelectedItem().id).toBe('skill');

    // Wrap up from SKILL -> SYSTEM (8)
    root.onAction?.('up', 30);
    expect(root.getSelectedIndex()).toBe(8);
    expect(root.getSelectedItem().id).toBe('system');

    // Wrap down from SYSTEM -> SKILL (0)
    root.onAction?.('down', 40);
    expect(root.getSelectedIndex()).toBe(0);

    // Deviation D1: cancel on root.idle stays in root.idle and preserves cursor
    root.onAction?.('down', 50);
    expect(fsm.dispatch('cancel')).toBe(true);
    root.onAction?.('cancel', 50);
    expect(fsm.state().subStateId).toBe('root.idle');
    expect(root.getSelectedIndex()).toBe(1);

    root.reset?.();
    expect(root.getSelectedIndex()).toBe(0);

    input.dispose();
    clock.dispose();
  });

  it('keeps the Suiteki sprite active through footage f171 and clears it at f172', () => {
    const elapsed = (frame: number) => frame - 138;
    expect(suitekiFrameIndex(elapsed(137))).toBeNull();
    expect(suitekiFrameIndex(elapsed(138))).toBe(140);
    expect(suitekiFrameIndex(elapsed(168))).not.toBeNull();
    expect(suitekiFrameIndex(elapsed(171))).toBe(149);
    expect(suitekiFrameIndex(elapsed(172))).toBeNull();
  });

  it('maps suiteki water splash to T_UI_Camp_03/04/05 sprites 140..149 instead of Fortune card texture', () => {
    const suiteki = (measurements['root-layout'] as {
      readonly suiteki: {
        readonly startSpriteIndex: number;
        readonly frameCount: number;
        readonly scaleX: number;
        readonly scaleY: number;
      };
    }).suiteki;
    expect(suiteki.startSpriteIndex).toBe(140);
    expect(suiteki.frameCount).toBe(10);

    const campFrames = sprites.SPR_UI_Camp.frames['0'];
    for (let offset = 0; offset < suiteki.frameCount; offset += 1) {
      const spr = campFrames[suiteki.startSpriteIndex + offset];
      expect(spr).toBeDefined();
      expect(spr.width).toBe(960);
      expect(spr.height).toBe(948);
      expect(spr.texture).toMatch(/T_UI_Camp_0[345]_texture\.png$/);
    }
  });

  it('draws selected black root label after white cursor mask using stencil-not-equal and guards initial bounce', () => {
    const src = readFileSync(resolve(__dirname, '../../../src/screens/root/index.ts'), 'utf8');
    const maskIdx = src.indexOf("id: 'root-white-cursor-mask'");
    const blackIdx = src.indexOf("id: 'root-selected-black-spr'");
    const redIdx = src.indexOf("id: 'root-selected-spr'");
    expect(maskIdx).toBeGreaterThan(-1);
    expect(blackIdx).toBeGreaterThan(maskIdx);
    expect(redIdx).toBeGreaterThan(blackIdx);
    expect(src).toContain("blendMode: 'stencil-not-equal'");
    expect(src).toContain('TopInWhiteCursorWait');
  });
});
