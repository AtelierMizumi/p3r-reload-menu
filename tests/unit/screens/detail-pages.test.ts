import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { outsideWindow, toPoints } from '../../../src/screens/shared/polygon';
import { circleGrowth, socialDim } from '../../../src/screens/stats/socialStatsPage';
import { cardOutlineAt, miniCardAt } from '../../../src/screens/stats/theurgyPage';
import { measurements, plg, sprites } from '../../../src/generated';

const area = (points: readonly THREE.Vector2[]): number => Math.abs(THREE.ShapeUtils.area([...points]));
const total = (pieces: readonly (readonly THREE.Vector2[])[]): number => pieces.reduce((sum, p) => sum + area(p), 0);

describe('window cut out of a convex sheet', () => {
  const sheet = toPoints([0, 0, 100, 0, 100, 100, 0, 100]);

  it('covers the sheet less the window, without overlap', () => {
    expect(total(outsideWindow(sheet, toPoints([40, 40, 60, 40, 60, 60, 40, 60])))).toBeCloseTo(100 * 100 - 20 * 20, 3);
  });

  it('cuts only the part of a window that lies on the sheet, and nothing without a window', () => {
    expect(total(outsideWindow(sheet, toPoints([90, 40, 120, 40, 120, 60, 90, 60])))).toBeCloseTo(100 * 100 - 10 * 20, 3);
    expect(total(outsideWindow(sheet, []))).toBeCloseTo(100 * 100, 3);
  });
});

describe('THEURGY card', () => {
  const keys = [[9, 0, 0], [15, 1, 0], [18, 1, 1]] as const;

  it('draws its outline as a line first and opens it afterwards', () => {
    expect(cardOutlineAt(keys, 9).length).toBe(0);
    expect(cardOutlineAt(keys, 12)).toEqual({ length: 0.5, openness: 0 });
    expect(cardOutlineAt(keys, 40)).toEqual({ length: 1, openness: 1 });
  });

  it('spreads the neighbours evenly to both sides', () => {
    const [cx, cy] = miniCardAt(0);
    const [rx, ry] = miniCardAt(1);
    const [lx, ly] = miniCardAt(-1);
    expect((rx + lx) / 2).toBeCloseTo(cx, 6);
    expect((ry + ly) / 2).toBeCloseTo(cy, 6);
    expect(rx).toBeGreaterThan(cx);
  });
});

describe('SOCIAL STATS page (footage f3975-4022 opening, f4144-4168 folding away)', () => {
  const open = (elapsed: number) => ({ elapsed, closing: false });
  const close = (elapsed: number) => ({ elapsed, closing: true });

  it('grows Charm, then Courage, then Academics', () => {
    expect(circleGrowth('charm', open(10))).toBeGreaterThan(0);
    expect(circleGrowth('courage', open(10))).toBe(0);
    expect(circleGrowth('courage', open(20))).toBeGreaterThan(0);
    expect(circleGrowth('academics', open(20))).toBe(0);
    for (const stat of ['charm', 'courage', 'academics'] as const) {
      expect(circleGrowth(stat, open(60))).toBe(1);
      expect(circleGrowth(stat, close(0))).toBe(1);
      expect(circleGrowth(stat, close(5))).toBe(0);
    }
  });

  it('dims the character page at once and gives it back complete', () => {
    const { closeFrames } = (measurements['stats-layout'] as unknown as { socialStats: { closeFrames: number } }).socialStats;
    expect(socialDim(open(0))).toBe(0);
    expect(socialDim(open(3))).toBe(1);
    expect(socialDim(close(0))).toBe(1);
    expect(socialDim(close(closeFrames + 1))).toBe(0);
  });

  it('uses shapes and sprites that exist in the extracted sheets', () => {
    const L = (measurements['stats-layout'] as unknown as {
      socialStats: { title: { shape: string }; stats: Record<string, { nameSprite: number; pillSprite: number }> };
    }).socialStats;
    const names = plg.PLG_UI_Camp.shapes.map((s) => s.name);
    expect(names).toContain(L.title.shape);
    for (const stat of Object.values(L.stats)) {
      for (const index of [stat.nameSprite, stat.pillSprite]) expect(sprites.SPR_UI_Camp.frames['0'][index]).toBeDefined();
    }
  });
});
