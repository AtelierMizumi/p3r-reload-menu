import { describe, expect, it } from 'vitest';
import { createUimPlayer } from '../../../src/render/uim';
import { cursorUim, followTriangle, labelScale, pulseScale, scaleTriangle, type UimWidths } from '../../../src/screens/root/cursorMotion';

function widths(asset: Parameters<typeof createUimPlayer>[0]): UimWidths {
  const player = createUimPlayer(asset);
  const at = (f: number): number => {
    const pos = player.geometryAt(f).getAttribute('position');
    return pos.getX(1) - pos.getX(0);
  };
  return { frameCount: player.frameCount, scaleAt: (f) => at(f) / at(0) };
}

describe('root cursor motion (footage)', () => {
  it('glides to the next item without overshoot', () => {
    // Top edge of the white triangle, STATS move at f2006: 427 -> 552 px.
    const from = [0, 427, 0, 427, 0, 427];
    const to = [0, 552, 0, 552, 0, 552];
    const seen = [510, 538, 547, 550, 552, 552];
    let last = 427;
    seen.forEach((want, elapsed) => {
      const y = followTriangle(from, to, elapsed)[1];
      expect(Math.abs(y - want), `+${elapsed}: ${y}`).toBeLessThan(2.5);
      expect(y).toBeGreaterThan(last);
      expect(y).toBeLessThanOrEqual(552);
      last = y;
    });
  });

  it('pops the label once: 1, 1.2, 1.05, 1, two frames each', () => {
    const label = widths(cursorUim.label);
    const seen = [1, 1, 1.2, 1.2, 1.05, 1.05, 1, 1, 1];
    seen.forEach((want, elapsed) => expect(labelScale(label, elapsed)).toBeCloseTo(want, 1));
    expect(labelScale(label, 40)).toBe(1);
  });

  it('pulses the pink triangle about its own centre every 48 frames', () => {
    const pulse = widths(cursorUim.pulse);
    expect(pulseScale(pulse, 5, false)).toBe(1);
    expect(pulseScale(pulse, 18, false)).toBeCloseTo(1.1, 2);
    expect(pulseScale(pulse, 18 + 48, false)).toBeCloseTo(1.1, 2);
    expect(pulseScale(pulse, 30, false)).toBeCloseTo(1, 5);
    const tri = [1157, 345, 1075, 488, 728, 509];
    const grown = scaleTriangle(tri, 1.1);
    expect(grown[0] - tri[0]).toBeCloseTo(17, 0);
    expect((grown[1] + grown[3] + grown[5]) / 3).toBeCloseTo((tri[1] + tri[3] + tri[5]) / 3, 6);
  });
});
