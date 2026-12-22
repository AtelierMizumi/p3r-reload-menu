import { describe, expect, it } from 'vitest';
import { measurements } from '../../../src/generated';
import { partyRowDropFrames, partyRowDropY } from '../../../src/screens/shared/partyPanel';
import { partyFocusSlide, streakEntryAngleRad } from '../../../src/screens/skill';

const TO_720 = 2 / 3;

describe('party rows fall in on screen entry (footage skill f263-276, item f597-613)', () => {
  it('follows the measured offsets of one row, within a pixel at 1280x720', () => {
    const footage = [-67, -47, -32, -23, -15, -9, -6, -3, -1, 0];
    footage.forEach((want, n) => {
      const got = partyRowDropY(n, 0, 1, -100)!;
      expect(Math.abs(got * TO_720 - want), `frame ${n}`).toBeLessThanOrEqual(1.5);
    });
    expect(partyRowDropY(12, 0, 1, -100)).toBeCloseTo(0, 9);
  });

  it('starts with the bottom row, two frames per row, and hides rows that have not started', () => {
    expect(partyRowDropY(0, 8, 9, -100)).toBeCloseTo(-100, 6);
    expect(partyRowDropY(0, 7, 9, -100)).toBeNull();
    expect(partyRowDropY(2, 7, 9, -100)).toBeCloseTo(-100, 6);
    expect(partyRowDropY(15, 0, 9, -100)).toBeNull();
    expect(partyRowDropY(partyRowDropFrames(9), 0, 9, -100)).toBeCloseTo(0, 9);
  });
});

describe('skill entry motion (footage)', () => {
  it('sweeps the light streaks to their rest angle', () => {
    // [frames after the change at f253, streak angle modulo a quarter turn]
    for (const [elapsed, want] of [[19, 68.7], [23, 27.9], [25, 45], [27, 49.5], [35, 51.5], [90, 51.5]] as const) {
      const deg = (((streakEntryAngleRad(elapsed) * 180) / Math.PI) % 90 + 90) % 90;
      expect(Math.abs(deg - want), `+${elapsed}`).toBeLessThan(7);
    }
  });

  it('slides the list from its party position into place after confirm (f370 change)', () => {
    const m = measurements['skill-layout'] as {
      skillList: { partyFocusShiftX: number };
      timing: { listFocusSlideFrames: number };
    };
    for (const [elapsed, left] of [[0, 17], [2, 4], [4, 0]] as const) {
      const got = (1 - partyFocusSlide(elapsed, m.timing.listFocusSlideFrames)) * m.skillList.partyFocusShiftX * TO_720;
      expect(Math.abs(got - left), `+${elapsed}`).toBeLessThan(3);
    }
  });
});
