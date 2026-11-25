import { describe, expect, it, vi } from 'vitest';
import { meta } from '../../src/generated';
import { createClock } from '../../src/engine/clock';

describe('clock', () => {
  it('starts at frame 0 and advances deterministically on step(n)', () => {
    const clock = createClock('deterministic', meta.fps);
    expect(clock.mode).toBe('deterministic');
    expect(clock.fps).toBe(meta.fps);
    expect(clock.frame).toBe(0);

    const seen: number[] = [];
    const unsub = clock.onFrame((frame) => {
      seen.push(frame);
    });

    clock.step(3);
    expect(clock.frame).toBe(3);
    expect(seen).toEqual([1, 2, 3]);

    unsub();
    clock.step(2);
    expect(clock.frame).toBe(5);
    expect(seen).toEqual([1, 2, 3]);
    clock.dispose();
  });

  it('stops notifying immediately when unsubscribed during a frame callback', () => {
    const clock = createClock('deterministic', meta.fps);
    const seen: number[] = [];
    let unsub: () => void = () => {};
    unsub = clock.onFrame((frame) => {
      seen.push(frame);
      if (frame === 2) {
        unsub();
      }
    });

    clock.step(4);
    expect(clock.frame).toBe(4);
    expect(seen).toEqual([1, 2]);
    clock.dispose();
  });

  it('rejects non-positive fps and negative/non-integer steps', () => {
    expect(() => createClock('deterministic', 0)).toThrow();
    expect(() => createClock('deterministic', -60)).toThrow();
    const clock = createClock('deterministic', meta.fps);
    expect(() => clock.step(-1)).toThrow();
    expect(() => clock.step(1.5)).toThrow();
    clock.dispose();
  });

  it('uses requestAnimationFrame cleanly in realtime mode and cancels on dispose', () => {
    const callbacks = new Map<number, (ts: number) => void>();
    let nextId = 1;
    const raf = vi.fn((cb: (ts: number) => void) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    });
    const caf = vi.fn((id: number) => {
      callbacks.delete(id);
    });

    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);

    try {
      const clock = createClock('realtime', meta.fps);
      const frames: number[] = [];
      clock.onFrame((f) => frames.push(f));

      expect(raf).toHaveBeenCalledTimes(1);
      const stepMs = 1000 / meta.fps;

      const cb1 = callbacks.get(1)!;
      callbacks.delete(1);
      cb1(0);
      expect(clock.frame).toBe(0);

      const cb2 = callbacks.get(2)!;
      callbacks.delete(2);
      cb2(stepMs + 0.1);
      expect(clock.frame).toBe(1);

      const cb3 = callbacks.get(3)!;
      callbacks.delete(3);
      cb3(stepMs * 3 + 0.2);
      expect(clock.frame).toBe(3);
      expect(frames).toEqual([1, 2, 3]);

      clock.dispose();
      expect(caf).toHaveBeenCalledWith(4);
      expect(callbacks.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
