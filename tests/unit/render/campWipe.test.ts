import { describe, expect, it } from 'vitest';
import { measurements, plg } from '../../../src/generated';
import {
  campCloseBubbles,
  campWalletVisible,
  campWipeHole,
  campWipeHoleScale,
  changeWipeHoleScale,
  closeHoleScale,
  createCampWipeTracker,
  exitTintScale,
  isChangeWipe,
  isCloseWipe,
} from '../../../src/screens/shared/campWipe';
import { evaluateAnimFrames } from '../../../src/screens/shared/easing';

const meas = (measurements['camp-wipe'] as { change: { maskShape: string; holeFrames: number; holeEndScale: number } })
  .change;

describe('camp screen-change wipe timing (footage-fit, native Wipe_In_Mask_B shape)', () => {
  it('uses a mask shape that exists in PLG_UI_Camp', () => {
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === meas.maskShape)).toBe(true);
  });

  it('grows the hole from nothing to the full-cover scale over holeFrames, ease-in', () => {
    expect(changeWipeHoleScale(0)).toBe(0);
    expect(changeWipeHoleScale(meas.holeFrames)).toBeCloseTo(meas.holeEndScale, 6);
    const half = changeWipeHoleScale(meas.holeFrames / 2);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(meas.holeEndScale / 2);
    for (let f = 1; f <= meas.holeFrames; f++) {
      expect(changeWipeHoleScale(f)).toBeGreaterThan(changeWipeHoleScale(f - 1));
    }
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
    expect(tracker.active('skill', 253)).toEqual({ from: 'root', elapsed: 0 });
    expect(tracker.active('skill', 260)).toEqual({ from: 'root', elapsed: 7 });
    expect(tracker.active('skill', 253 + meas.holeFrames)).toBeNull();
    expect(tracker.active('item', 260)).toBeNull();
  });

  it('a later start frame (realtime preload hold) restarts the wipe; non-wipe changes clear it', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'skill', 253);
    tracker.restart('skill', 258);
    expect(tracker.active('skill', 258)).toEqual({ from: 'root', elapsed: 0 });
    tracker.onScreenChange('skill', 'item', 300);
    expect(tracker.active('item', 301)).toBeNull();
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
    expect(tracker.active('root', 501)).toEqual({ from: 'skill', elapsed: 0 });
    expect(tracker.active('root', 501 + close.holeFrames)).toBeNull();
  });

  it('uses the close anchor (footage-fit) for sub -> root and the change anchor for root -> sub', () => {
    const anchors = (measurements['camp-wipe'] as { change: { anchorPx: number[] }; close: { anchorPx: number[] } });
    expect(campWipeHole('skill', 5).anchorPx).toEqual(anchors.close.anchorPx);
    expect(campWipeHole('root', 5).anchorPx).toEqual(anchors.change.anchorPx);
    expect(anchors.close.anchorPx).not.toEqual(anchors.change.anchorPx);
    expect(campWipeHole('skill', 5).scale).toBeCloseTo(closeHoleScale(5), 9);
  });

  it('picks the hole scale curve from the direction of the wipe', () => {
    expect(campWipeHoleScale('root', 5)).toBeCloseTo(changeWipeHoleScale(5), 9);
    expect(campWipeHoleScale('skill', 5)).toBeCloseTo(closeHoleScale(5), 9);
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

describe('camp root exit tint (Wipe_In_Mask_A over the outgoing root)', () => {
  const exit = (
    measurements['camp-wipe'] as {
      exit: {
        maskShape: string;
        animType: string;
        frames: number;
        endScale: number;
        leadFrames: number;
        walletHideElapsed: number;
      };
    }
  ).exit;

  it('uses a mask shape that exists in PLG_UI_Camp', () => {
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === exit.maskShape)).toBe(true);
  });

  it('starts the tint leadFrames before the screen change (footage: tint leads the hole by one frame)', () => {
    expect(exit.leadFrames).toBeGreaterThan(0);
    expect(exitTintScale(-exit.leadFrames)).toBe(0);
    expect(exitTintScale(0)).toBeGreaterThan(0);
    expect(exitTintScale(0)).toBeCloseTo(
      evaluateAnimFrames(exit.animType, exit.leadFrames, 0, exit.frames) * exit.endScale,
      6,
    );
  });

  it('scales the tint blob with the native EOneAnimType curve up to the native end scale', () => {
    expect(exitTintScale(exit.frames - exit.leadFrames)).toBeCloseTo(exit.endScale, 6);
    expect(exitTintScale(exit.frames + 4)).toBeCloseTo(exit.endScale, 6);
    expect(exitTintScale(1)).toBeCloseTo(
      evaluateAnimFrames(exit.animType, 1 + exit.leadFrames, 0, exit.frames) * exit.endScale,
      6,
    );
  });

  it('hides the root wallet from walletHideElapsed frames into the wipe (footage: wallet gone from f254)', () => {
    expect(exit.walletHideElapsed).toBeGreaterThan(0);
    expect(campWalletVisible(null)).toBe(true);
    expect(campWalletVisible(exit.walletHideElapsed - 1)).toBe(true);
    expect(campWalletVisible(exit.walletHideElapsed)).toBe(false);
    expect(campWalletVisible(meas.holeFrames - 1)).toBe(false);
  });

  it('tells the outgoing screen how far into the wipe it is', () => {
    const tracker = createCampWipeTracker();
    tracker.onScreenChange('root', 'skill', 253);
    expect(tracker.outgoing('root', 255)).toBe(2);
    expect(tracker.outgoing('skill', 255)).toBeNull();
    expect(tracker.outgoing('root', 252)).toBeNull();
    expect(tracker.outgoing('root', 253 + meas.holeFrames)).toBeNull();
  });
});
