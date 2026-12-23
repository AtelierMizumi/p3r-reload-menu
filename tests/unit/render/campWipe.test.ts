import { describe, expect, it } from 'vitest';
import { measurements, plg } from '../../../src/generated';
import {
  CHANGE_WIPE_FRAG,
  CHANGE_WIPE_FRAMES,
  campCloseBubbles,
  changeWipeCapture,
  changeWipeHole,
  closeHoleScale,
  createCampWipeTracker,
  isChangeWipe,
  isCloseWipe,
} from '../../../src/screens/shared/campWipe';

const meas = (
  measurements['camp-wipe'] as {
    change: {
      maskShape: string;
      anchorPx: [number, number];
      leadFrames: number;
      waitFrames: number;
      scalePerFrame: number[];
      rotationDegPerScale: number;
      realtimeDurationMs: number;
      capture: { maskShape: string; scalePerFrame: number[]; zoom: number; multiplyColor: number[] };
    };
  }
).change;

/** Blob outline radius (scale 1) towards `angle`, taken from the nearest outline vertex. */
function outlineRadius(name: string, angle: number): number {
  const shape = plg.PLG_UI_Camp.shapes.find((s) => s.name === name)!;
  let best = Infinity;
  let radius = 0;
  for (let i = 0; i < shape.vertexCount; i++) {
    // Outline vertices only: the feathered rim carries alpha 0.
    if ((shape.colors[i] & 0xff) !== 0) continue;
    const x = shape.vertices[i * 3];
    const y = shape.vertices[i * 3 + 1];
    const diff = Math.atan2(y, x) - angle;
    const off = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
    if (off < best) {
      best = off;
      radius = Math.hypot(x, y);
    }
  }
  return radius;
}

describe('camp screen-change wipe (root freezes, two turning blobs)', () => {
  it('uses mask shapes that exist in PLG_UI_Camp', () => {
    for (const name of [meas.maskShape, meas.capture.maskShape]) {
      expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === name)).toBe(true);
    }
  });

  it('hits the blob scales read from the footage (equip opening, change at f858)', () => {
    // [footage frame, capture blob, hole blob]; measured directly on the frames, not read back from the data file.
    for (const [frame, capture, hole] of [
      [863, 1.525, 0.146],
      [866, 1.812, 0.279],
      [868, 2.192, 0.542],
      [871, 2.396, 0.775],
      [873, null, 1.063],
      [876, null, 1.388],
    ] as const) {
      const near = (at: (e: number) => { scale: number }, want: number): number =>
        Math.min(...[-1, 0, 1].map((d) => Math.abs(at(frame - 858 + d).scale - want)));
      expect(near(changeWipeHole, hole), `hole f${frame}`).toBeLessThan(0.01);
      if (capture !== null) expect(near(changeWipeCapture, capture), `capture f${frame}`).toBeLessThan(0.01);
    }
  });

  it('shows the capture blob on the change frame and the hole only after the native wait', () => {
    expect(changeWipeCapture(-meas.leadFrames).scale).toBe(0);
    expect(changeWipeCapture(0).scale).toBeGreaterThan(0);
    expect(changeWipeHole(meas.waitFrames - meas.leadFrames).scale).toBe(0);
    expect(changeWipeHole(meas.waitFrames - meas.leadFrames + 1).scale).toBeGreaterThan(0);
  });

  it('grows every frame and turns with the scale, upright at scale 1', () => {
    for (let f = 1; f < CHANGE_WIPE_FRAMES; f++) {
      const prev = changeWipeHole(f - 1);
      const now = changeWipeHole(f);
      if (now.scale > 0) expect(now.scale).toBeGreaterThan(prev.scale);
      expect(now.rotationRad).toBeCloseTo((meas.rotationDegPerScale * (now.scale - 1) * Math.PI) / 180, 9);
    }
    expect(changeWipeHole(0.5 + meas.waitFrames).scale).toBeGreaterThan(changeWipeHole(meas.waitFrames).scale);
  });

  it('covers the whole screen before the wipe ends', () => {
    const [ax, ay] = meas.anchorPx;
    const end = changeWipeHole(CHANGE_WIPE_FRAMES);
    for (let k = 0; k <= 20; k++) {
      for (const [x, y] of [[96 * k, 0], [96 * k, 1080], [0, 54 * k], [1920, 54 * k]]) {
        const angle = Math.atan2(y - ay, x - ax) - end.rotationRad;
        expect(outlineRadius(meas.maskShape, angle) * end.scale, `${x},${y}`).toBeGreaterThan(Math.hypot(x - ax, y - ay));
      }
    }
  });

  it('plays as long in real time as in the game (60 fps)', () => {
    expect(Math.abs(meas.realtimeDurationMs - (CHANGE_WIPE_FRAMES / 60) * 1000)).toBeLessThan(1000 / 60 + 1);
  });

  it('draws the frozen root zoomed and multiplied by blue, under the incoming screen', () => {
    // White (255) becomes the footage silhouette blue (0,111,254); black and red both become black.
    expect(meas.capture.multiplyColor[0]).toBe(0);
    expect(Math.abs(meas.capture.multiplyColor[1] * 255 - 111)).toBeLessThan(1);
    expect(meas.capture.zoom).toBeCloseTo(1 / 0.7, 3);
    expect(CHANGE_WIPE_FRAG).toContain('/ uCaptureZoom + 0.5');
    expect(CHANGE_WIPE_FRAG.indexOf('uCaptureMask)')).toBeLessThan(CHANGE_WIPE_FRAG.lastIndexOf('uHoleMask)'));
  });

  it('only wipes when leaving root for a sub-screen', () => {
    expect(isChangeWipe('root', 'skill')).toBe(true);
    expect(isChangeWipe('root', 'item')).toBe(true);
    expect(isChangeWipe('skill', 'root')).toBe(false);
    expect(isChangeWipe('skill', 'skill')).toBe(false);
  });
});

describe('camp wipe tracker (pure function of transition frame and current frame, seek-safe)', () => {
  it('reports the outgoing screen and elapsed frames only inside the wipe window', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'skill', 253);
    expect(tracker.active('skill', 252)).toBeNull();
    expect(tracker.active('skill', 253)).toEqual({ from: 'root', kind: 'change', fromPage: null, elapsed: 0 });
    expect(tracker.active('skill', 260)).toEqual({ from: 'root', kind: 'change', fromPage: null, elapsed: 7 });
    expect(tracker.active('skill', 253 + CHANGE_WIPE_FRAMES)).toBeNull();
    expect(tracker.active('item', 260)).toBeNull();
  });

  it('a later start frame (realtime preload hold) restarts the wipe; non-wipe changes clear it', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'skill', 253);
    tracker.restart('skill', 258);
    expect(tracker.active('skill', 258)).toEqual({ from: 'root', kind: 'change', fromPage: null, elapsed: 0 });
    tracker.onScreenChange('skill', 'item', 300);
    expect(tracker.active('item', 301)).toBeNull();
  });

  it('runs between two pages of one screen, names the page being left, and never treats it as leaving the screen', () => {
    const tracker = createCampWipeTracker();
    tracker.onPageChange('stats', 'stats.characterDetail', 'change', 3622);
    expect(tracker.active('stats', 3625)).toEqual({ from: 'stats', kind: 'change', fromPage: 'stats.characterDetail', elapsed: 3 });
    expect(tracker.outgoing('stats', 3625)).toBeNull();
    tracker.onPageChange('stats', 'stats.personaDetail', null, 3630);
    expect(tracker.active('stats', 3631)).toBeNull();
  });

  it('a page change without a wipe leaves a running screen wipe alone', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'stats', 100);
    tracker.onPageChange('stats', 'stats.partyList', null, 102);
    expect(tracker.active('stats', 103)).toEqual({ from: 'root', kind: 'change', fromPage: null, elapsed: 3 });
  });
});

describe('camp close wipe (sub-screen -> root, footage-fit)', () => {
  const close = (measurements['camp-wipe'] as { close: { holeFrames: number; holeEndScale: number } }).close;

  it('is a wipe when returning from any sub-screen to root, and only then', () => {
    expect(isCloseWipe('skill', 'root')).toBe(true);
    expect(isCloseWipe('item', 'root')).toBe(true);
    expect(isCloseWipe('root', 'skill')).toBe(false);
    expect(isCloseWipe('skill', 'item')).toBe(false);
  });

  it('grows the root reveal from nothing to the full-cover scale over its own holeFrames, ease-in', () => {
    expect(closeHoleScale(0)).toBe(0);
    expect(closeHoleScale(close.holeFrames)).toBeCloseTo(close.holeEndScale, 6);
    for (let f = 1; f <= close.holeFrames; f++) {
      expect(closeHoleScale(f)).toBeGreaterThan(closeHoleScale(f - 1));
    }
  });

  it('starts the reveal on the frame the cancel input changes the screen (footage: f501)', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('skill', 'root', 501);
    expect(tracker.active('root', 500)).toBeNull();
    expect(tracker.active('root', 501)).toEqual({ from: 'skill', kind: 'close', fromPage: null, elapsed: 0 });
    expect(tracker.active('root', 501 + close.holeFrames)).toBeNull();
  });

  it('produces two opposite-corner bubbles with topRight larger than bottomLeft', () => {
    const early = campCloseBubbles(2);
    expect(early.topRight.x).toBeGreaterThan(1000);
    expect(early.topRight.y).toBeLessThan(300);
    expect(early.bottomLeft.x).toBeLessThan(700);
    expect(early.bottomLeft.y).toBeGreaterThan(700);
    expect(early.topRight.r).toBeGreaterThan(early.bottomLeft.r);
    const done = campCloseBubbles(close.holeFrames);
    expect(done.topRight.r).toBeGreaterThan(1800);
    expect(done.bottomLeft.r).toBeGreaterThan(1800);
  });
});

describe('camp wipe outgoing screen', () => {
  it('tells the outgoing screen how far into the wipe it is', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'skill', 253);
    expect(tracker.outgoing('root', 255)).toBe(2);
    expect(tracker.outgoing('skill', 255)).toBeNull();
    expect(tracker.outgoing('root', 252)).toBeNull();
    expect(tracker.outgoing('root', 253 + CHANGE_WIPE_FRAMES)).toBeNull();
  });
});
