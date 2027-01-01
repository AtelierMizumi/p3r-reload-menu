import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDrawThrottle } from '../../../src/embed/hero';
import { createClock } from '../../../src/engine/clock';

const MENU_FPS = 60;
const REFRESHES = 200;

/** Menu frames the embed draws on a display with a steady refresh rate, starting from `startFrame`. */
function drawnFrames(refreshHz: number, startFrame: number, stride: number, restBetween = false): number[] {
  let tick: FrameRequestCallback = () => {};
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    tick = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const clock = createClock('realtime', MENU_FPS);
  clock.reset(startFrame);
  const throttle = createDrawThrottle();
  const drawn: number[] = [];
  let stepped = false;
  clock.onFrame(() => {
    stepped = true;
  });
  for (let i = 0; i <= REFRESHES; i += 1) {
    stepped = false;
    tick(1000 + (i * 1000) / refreshHz);
    // Like the embed: however many frames the clock caught up on, only the last one may be drawn.
    if (stepped && throttle.due(clock.frame, stride, restBetween)) drawn.push(clock.frame);
  }
  clock.dispose();
  return drawn;
}

describe('embed draw throttle', () => {
  afterEach(() => vi.unstubAllGlobals());

  const cases = [2, 4].flatMap((stride) =>
    [60, 30, 20, 15].flatMap((hz) => Array.from({ length: stride }, (_, start) => ({ stride, hz, start }))),
  );

  it.each(cases)('keeps drawing with stride $stride at $hz Hz from frame $start', ({ stride, hz, start }) => {
    const framesPerRefresh = MENU_FPS / hz;
    const drawn = drawnFrames(hz, start, stride);

    // Every picture comes on the first refresh that is at least `stride` frames after the last one.
    const expectedGap = Math.ceil(stride / framesPerRefresh) * framesPerRefresh;
    const gaps = new Set(drawn.slice(1).map((frame, i) => frame - drawn[i]!));
    expect([...gaps]).toEqual([expectedGap]);
  });

  it.each([0, 1, 2, 3])('leaves every other refresh free for the page on a slow CPU rasteriser, from frame %i', (start) => {
    // 15 Hz: each refresh is already 4 frames, so the stride alone would draw on all of them.
    const drawn = drawnFrames(15, start, 4, true);
    expect(new Set(drawn.slice(1).map((frame, i) => frame - drawn[i]!))).toEqual(new Set([8]));
  });

  it('does not rest longer than the stride already does', () => {
    const drawn = drawnFrames(60, 1, 4, true);
    expect(new Set(drawn.slice(1).map((frame, i) => frame - drawn[i]!))).toEqual(new Set([4]));
  });

  it('draws every request when nothing is throttled, also twice within one frame', () => {
    const throttle = createDrawThrottle();
    expect([7, 7, 8].map((frame) => throttle.due(frame, 1))).toEqual([true, true, true]);
  });

  it('counts unthrottled pictures, so turning eco on does not draw again at once', () => {
    const throttle = createDrawThrottle();
    throttle.due(10, 1);
    expect(throttle.due(11, 2)).toBe(false);
    expect(throttle.due(12, 2)).toBe(true);
  });
});
