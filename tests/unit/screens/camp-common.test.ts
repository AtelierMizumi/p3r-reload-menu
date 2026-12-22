import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { measurements, sprites } from '../../../src/generated';
import { createSpriteBatch } from '../../../src/render/spr';
import { buildTextRun, glyphRunCanvasHeight, layoutText } from '../../../src/render/text';
import { createGuidePrompt } from '../../../src/screens/shared/guidePrompt';
import { drawPartyRow } from '../../../src/screens/shared/partyPanel';

const measure = (ch: string, _family: string, size: number): number => (ch === ' ' ? size : size / 2);
const common = measurements['camp-common'] as unknown as {
  partyRow: Record<string, number>;
  textStyles: { list: { fontSize: number; widthScale: number; columnOffset: number; spaceEm: number } };
};

describe('text metrics', () => {
  it('leaves room under the em box so descenders are not clipped', () => {
    const run = buildTextRun('Junpei', 'Font_FOT-SkipPro-E', { fontSize: 32, measureAdvance: measure });
    expect(run.height).toBe(32);
    expect(glyphRunCanvasHeight(run)).toBeGreaterThanOrEqual(32 * 1.25);
  });

  it('applies the FSA width scale, column offset and a fixed word space', () => {
    const run = buildTextRun('a b', 'Font_FOT-SkipPro-E', {
      fontSize: 100,
      widthScale: 0.85,
      columnOffset: 2,
      spaceEm: 0.3,
      measureAdvance: measure,
    });
    expect(run.glyphs[1].advance).toBeCloseTo(100 * 0.3 * 0.85 + 2);
    expect(run.glyphs[0].advance).toBeCloseTo(50 * 0.85 + 2);
  });

  it('keeps the measured space plus its FontAdjustment padding when no word space is given', () => {
    const run = layoutText('Font_FOT-SkipPro-E', 'tables.DT_UIUseTextName.102', { fontSize: 100, measureAdvance: measure });
    const space = run.glyphs.find((g) => g.char === ' ');
    expect(space?.advance).toBe(100 + (space?.leftAdjustment ?? 0) + (space?.rightAdjustment ?? 0));
    expect(space?.rightAdjustment).toBeGreaterThan(0);
  });
});

describe('shared party row', () => {
  const member = { characterId: 'PC0002', roleId: 'ROLE_NONE', level: 40, hp: 293, sp: 261 };

  it('draws every number and label at native sprite scale', () => {
    const batch = createSpriteBatch();
    drawPartyRow(batch, batch, member, { x: 0, y: 204, selected: false });
    const scales = batch.draws.map((d) => new THREE.Vector3().setFromMatrixScale(d.matrix).x);
    const p = common.partyRow;
    const allowed = [1, p.portraitScale, p.slashScale];
    for (const s of scales) expect(allowed.some((a) => Math.abs(a - s) < 1e-6)).toBe(true);
    expect(batch.draws.length).toBe(1 + 1 + 1 + 2 + 2 + 2 + 6);
  });

  it('prints the stat digits black on the highlighted row', () => {
    const batch = createSpriteBatch();
    drawPartyRow(batch, batch, member, { x: 0, y: 204, selected: true });
    const last = batch.draws[batch.draws.length - 1];
    expect(last.colors[0].slice(0, 3)).toEqual([0, 0, 0]);
  });
});

describe('guide prompt', () => {
  it('multiplies the paired shadow sprite under the prompt instead of drawing a panel', () => {
    const guide = createGuidePrompt();
    const group = guide.build(560, 1368, 933, () => new THREE.Texture());
    const mats: THREE.Material[] = [];
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) mats.push(o.material as THREE.Material);
    });
    expect(mats.length).toBeGreaterThanOrEqual(2);
    expect(mats[0].blending).toBe(THREE.CustomBlending);
    expect(mats[0].blendSrc).toBe(THREE.ZeroFactor);
    expect(mats[0].blendDst).toBe(THREE.SrcColorFactor);
    expect(sprites.SPR_UI_Camp.frames['0'][561].width).toBe(sprites.SPR_UI_Camp.frames['0'][560].width);
    guide.dispose();
  });
});
