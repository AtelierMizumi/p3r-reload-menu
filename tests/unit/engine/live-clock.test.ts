import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClock, type Clock } from '../../../src/engine/clock';

/** Drives a realtime clock with a list of display timestamps and returns the steps taken at each one. */
function drive(timestamps: readonly number[]): { clock: Clock; steps: number[]; times: number[] } {
  let pending: ((ts: number) => void) | null = null;
  vi.stubGlobal('requestAnimationFrame', (cb: (ts: number) => void) => {
    pending = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  const clock = createClock('realtime', 60);
  const steps: number[] = [];
  const times: number[] = [];
  let before = 0;
  for (const ts of timestamps) {
    const cb = pending as ((ts: number) => void) | null;
    pending = null;
    cb?.(ts);
    steps.push(clock.frame - before);
    times.push(clock.frame + clock.subframe);
    before = clock.frame;
  }
  return { clock, steps, times };
}

const ticks = (hz: number, count: number, jitterMs = 0): number[] =>
  Array.from({ length: count }, (_, i) => (i * 1000) / hz + (i % 2 === 0 ? jitterMs : -jitterMs));

afterEach(() => vi.unstubAllGlobals());

describe('realtime clock pacing', () => {
  it('advances exactly one frame per refresh on a 60 Hz display with timestamp jitter', () => {
    const { steps } = drive(ticks(60, 240, 0.4));
    expect(steps.slice(1).every((s) => s === 1)).toBe(true);
  });

  it('advances on every second refresh of a 120 Hz display, never 1 then 3', () => {
    const { steps } = drive(ticks(119.982, 480, 0.2));
    const gaps: number[] = [];
    let last = -1;
    steps.forEach((s, i) => {
      if (s === 0) return;
      expect(s).toBe(1);
      if (last >= 0) gaps.push(i - last);
      last = i;
    });
    expect(new Set(gaps)).toEqual(new Set([2]));
  });

  it('keeps the right speed and reports the time inside the frame on a 144 Hz display', () => {
    const { times } = drive(ticks(144, 1441));
    expect(times.at(-1)).toBeCloseTo(600, 0);
    for (let i = 2; i < times.length; i += 1) expect(times[i]! - times[i - 1]!).toBeCloseTo(60 / 144, 1);
  });

  it('never runs backwards and only slows down across a stall', () => {
    const { times } = drive([0, 17, 33, 50, 900, 917, 933, 1300, 1317]);
    for (let i = 1; i < times.length; i += 1) expect(times[i]!).toBeGreaterThanOrEqual(times[i - 1]!);
    expect(times[4]! - times[3]!).toBeLessThanOrEqual(5);
  });
});
