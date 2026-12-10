import type { ClockMode } from './clock';
import { measurements } from '../generated';

export type MotionMode = 'auto' | 'full' | 'reduced';
type MotionListener = (mode: MotionMode) => void;

interface MotionConfig {
  readonly storageKey: string;
}

const listeners = new Set<MotionListener>();
let overrideMode: MotionMode = 'auto';
let loadedFromStorage = false;

function getStorageKey(): string {
  const rootMeas = measurements['root-layout'] as {
    readonly runtime?: { readonly motion?: MotionConfig };
  };
  return rootMeas.runtime?.motion?.storageKey ?? 'p3r.motion.mode.v1';
}

function readStoredMode(): MotionMode {
  if (loadedFromStorage) return overrideMode;
  loadedFromStorage = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(getStorageKey());
      if (raw === 'auto' || raw === 'full' || raw === 'reduced') {
        overrideMode = raw;
      }
    }
  } catch {
    // Ignore storage access restrictions.
  }
  return overrideMode;
}

function writeStoredMode(mode: MotionMode): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (mode === 'auto') {
        window.localStorage.removeItem(getStorageKey());
      } else {
        window.localStorage.setItem(getStorageKey(), mode);
      }
    }
  } catch {
    // Ignore storage access restrictions.
  }
}

export function getMotionMode(): MotionMode {
  return readStoredMode();
}

export function setMotionMode(mode: MotionMode): void {
  loadedFromStorage = true;
  if (overrideMode === mode) return;
  overrideMode = mode;
  writeStoredMode(mode);
  for (const listener of listeners) {
    listener(mode);
  }
}

export function subscribeMotionMode(listener: MotionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function prefersSystemReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Resolve whether reduced motion is active for the given clock mode.
 * Deterministic replay/verify mode always evaluates `false` so frame-exact verification stays unaffected.
 */
export function isReducedMotion(clockMode: ClockMode): boolean {
  if (clockMode === 'deterministic') return false;
  const mode = readStoredMode();
  if (mode === 'reduced') return true;
  if (mode === 'full') return false;
  return prefersSystemReducedMotion();
}

export function resetMotionModeForTest(): void {
  loadedFromStorage = false;
  overrideMode = 'auto';
  listeners.clear();
  writeStoredMode('auto');
}
