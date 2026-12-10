import { beforeEach, describe, expect, it } from 'vitest';
import {
  getMotionMode,
  isReducedMotion,
  resetMotionModeForTest,
  setMotionMode,
  subscribeMotionMode,
} from '../../../src/engine/motion';
import { measurements } from '../../../src/generated';

describe('engine/motion', () => {
  beforeEach(() => {
    resetMotionModeForTest();
  });

  it('never enables reduced motion in deterministic clock mode', () => {
    setMotionMode('reduced');
    expect(isReducedMotion('deterministic')).toBe(false);
  });

  it('persists explicit MotionMode via root-layout storageKey and notifies subscribers', () => {
    const key = (measurements['root-layout'] as { readonly runtime: { readonly motion: { readonly storageKey: string } } })
      .runtime.motion.storageKey;
    expect(key).toBe('p3r.motion.mode.v1');

    const seen: string[] = [];
    const unsub = subscribeMotionMode((mode) => {
      seen.push(mode);
    });

    expect(getMotionMode()).toBe('auto');
    expect(isReducedMotion('realtime')).toBe(false);

    setMotionMode('reduced');
    expect(getMotionMode()).toBe('reduced');
    expect(isReducedMotion('realtime')).toBe(true);

    setMotionMode('full');
    expect(getMotionMode()).toBe('full');
    expect(isReducedMotion('realtime')).toBe(false);

    unsub();
    setMotionMode('reduced');
    expect(seen).toEqual(['reduced', 'full']);
  });
});
