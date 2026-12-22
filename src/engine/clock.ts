export type ClockMode = 'realtime' | 'deterministic';

export interface Clock {
  readonly mode: ClockMode;
  readonly fps: number;
  readonly frame: number;
  /** Live time already spent inside the current frame, 0 to 1; always 0 in deterministic mode. */
  readonly subframe: number;
  step(n: number): void;
  reset(frame?: number): void;
  onFrame(cb: (frame: number) => void): () => void;
  dispose(): void;
}

// 1000 ms/s derived using allowed constants {-1, 0, 1, 2, 3, 4} per ADR 0003.
const TEN = 4 + 4 + 2;
const MS_PER_SECOND = TEN * TEN * TEN;
const MAX_CATCHUP_STEPS = 4;
/** Refresh intervals this close to a multiple of half a frame count as exactly that multiple. */
const SNAP_TOLERANCE = 1 / (4 * 4);
/** Guards the step count against float rounding when whole intervals add up to a frame. */
const STEP_EPSILON = 1 / MS_PER_SECOND;

/**
 * Display timestamps jitter by a fraction of a millisecond. Taken literally, a 60 or 120 Hz display would get no step
 * on one refresh and two on the next, which reads as a stutter, so near-multiples of half a frame are made exact.
 */
export function snapInterval(deltaMs: number, frameDurationMs: number): number {
  const half = frameDurationMs / 2;
  const snapped = Math.round(deltaMs / half) * half;
  return snapped > 0 && Math.abs(deltaMs - snapped) <= frameDurationMs * SNAP_TOLERANCE ? snapped : deltaMs;
}

export function createClock(mode: ClockMode, fps: number): Clock {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError(`Clock fps must be a positive finite number, got ${fps}`);
  }

  let currentFrame = 0;
  let disposed = false;
  let rafId: number | null = null;
  let lastTimestampMs: number | null = null;
  let accumulatorMs = 0;
  const frameDurationMs = MS_PER_SECOND / fps;
  const listeners = new Set<(frame: number) => void>();

  function emitFrame(frame: number): void {
    for (const cb of [...listeners]) {
      if (listeners.has(cb)) {
        cb(frame);
      }
    }
  }

  function step(n: number): void {
    if (!Number.isInteger(n) || n < 0) {
      throw new RangeError(`Clock step count must be a non-negative integer, got ${n}`);
    }
    for (let i = 0; i < n; i += 1) {
      if (disposed) break;
      currentFrame += 1;
      emitFrame(currentFrame);
    }
  }

  function reset(frame = 0): void {
    if (!Number.isInteger(frame) || frame < 0) {
      throw new RangeError(`Clock reset frame must be a non-negative integer, got ${frame}`);
    }
    currentFrame = frame;
    lastTimestampMs = null;
    accumulatorMs = 0;
  }

  function onFrame(cb: (frame: number) => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }

  function scheduleTick(): void {
    if (disposed || mode !== 'realtime') return;
    if (typeof globalThis.requestAnimationFrame !== 'function') return;
    rafId = globalThis.requestAnimationFrame((timestampMs) => {
      rafId = null;
      if (disposed) return;
      if (lastTimestampMs === null) {
        lastTimestampMs = timestampMs;
      } else {
        const rawDelta = timestampMs - lastTimestampMs;
        lastTimestampMs = timestampMs;
        if (rawDelta > 0) {
          const clampedDelta = Math.min(rawDelta, MS_PER_SECOND);
          accumulatorMs += snapInterval(clampedDelta, frameDurationMs);
          const rawSteps = Math.floor(accumulatorMs / frameDurationMs + STEP_EPSILON);
          if (rawSteps > 0) {
            const steps = Math.min(rawSteps, MAX_CATCHUP_STEPS);
            accumulatorMs =
              steps === MAX_CATCHUP_STEPS ? 0 : Math.max(0, accumulatorMs - steps * frameDurationMs);
            step(steps);
          }
        }
      }
      scheduleTick();
    });
  }

  if (mode === 'realtime') {
    scheduleTick();
  }

  function dispose(): void {
    disposed = true;
    if (rafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(rafId);
      rafId = null;
    }
    listeners.clear();
  }

  return {
    mode,
    fps,
    get frame(): number {
      return currentFrame;
    },
    get subframe(): number {
      return Math.min(1, accumulatorMs / frameDurationMs);
    },
    step,
    reset,
    onFrame,
    dispose,
  };
}
