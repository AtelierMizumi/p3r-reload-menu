import { measurements, meta } from '../generated';
import type { audio as generatedAudio } from '../generated';

export type GeneratedAudio = typeof generatedAudio;

export interface ScheduledAudioEvent {
  readonly cueId: string;
  readonly resolvedCueId: number | null;
  readonly frame: number;
  readonly timeSec: number;
  readonly url: string | null;
}

export interface BgmTrackOption {
  readonly id: string;
  readonly title: string;
}

export interface AudioSettings {
  readonly masterVolume: number;
  readonly bgmVolume: number;
  readonly seVolume: number;
  readonly seMuted: boolean;
  readonly bgmMuted: boolean;
  readonly unfocusedDucking: number;
  readonly bgmTrackId: string;
}

export interface AudioEngine {
  play(cueId: string | number, frame: number): void;
  startBgm(trackId: string): void;
  /** Open the audio device silently while the menu loads; opening it on the first key press froze that press. */
  prepare(): void;
  unlock(): void;
  scheduledEvents(): readonly ScheduledAudioEvent[];
  getSettings(): AudioSettings;
  updateSettings(patch: Partial<AudioSettings>): AudioSettings;
  getBgmTracks(): readonly BgmTrackOption[];
  setBgmTrack(trackId: string): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setFocusState(focused: boolean): void;
  subscribeSettings(cb: (settings: AudioSettings) => void): () => void;
  dispose(): void;
}

interface BgmTrackMeasurement extends BgmTrackOption {
  /** Integrated loudness of the file (ITU-R BS.1770). */
  readonly lufs?: number;
}

interface AudioRuntimeConfig {
  readonly storageKey: string;
  readonly defaultMasterVolume: number;
  readonly defaultBgmVolume: number;
  readonly defaultSeVolume: number;
  readonly defaultBgmTrackId?: string;
  /** Default before the settings carried a revision; stored only because another setting was changed. */
  readonly previousDefaultBgmTrackId?: string;
  readonly bgmTracks?: readonly BgmTrackMeasurement[];
  /** Integrated loudness every track is brought to before the volume settings apply. */
  readonly bgmTargetLufs: number;
  readonly bgmFadeInSec: number;
  readonly bgmFadeOutSec: number;
  readonly defaultUnfocusedDucking: number;
  readonly focusLowpassHz: number;
  readonly unfocusedLowpassHz: number;
  readonly filterQ: number;
  readonly duckOutSec: number;
  readonly duckInSec: number;
  readonly minRampGain: number;
}

interface DecodedCueEntry {
  cueId?: number;
  cueKey?: string;
  name?: string;
  wav?: string;
  ogg?: string;
}

interface DecodedBgmEntry {
  trackId?: string;
  name?: string;
  wav?: string;
  ogg?: string;
}

interface DecodedTracksShape {
  cues?: Record<string, DecodedCueEntry>;
  bgm?: Record<string, DecodedBgmEntry>;
  timelineCueMap?: Record<
    string,
    { cueKey?: string; cueId?: number; cueName?: string; wav?: string; ogg?: string }
  >;
}

interface AudioGainEntry {
  readonly cueId?: string;
  readonly gain: number;
}

interface AudioGainsMeasurement {
  readonly defaultGain: number;
  readonly cursorChokeMs: number;
  readonly cursorFadeSec: number;
  readonly cursorCueIds?: readonly string[];
  readonly cues: Record<string, AudioGainEntry>;
}

const SETTINGS_REVISION = 2;
/** Decibels per factor ten of amplitude. */
const DB_PER_DECADE = 4 * (4 + 1);

function getAudioRuntimeConfig(): AudioRuntimeConfig {
  const rootMeas = measurements['root-layout'] as {
    readonly runtime: { readonly audio: AudioRuntimeConfig };
  };
  return rootMeas.runtime.audio;
}

function getAudioGainsConfig(): AudioGainsMeasurement {
  return measurements['audio-gains'] as unknown as AudioGainsMeasurement;
}

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function pickUrl(entry: { ogg?: string; wav?: string } | undefined): string | null {
  if (!entry) return null;
  return entry.ogg ?? entry.wav ?? null;
}

function getSafeLocalStorage(): Storage | null {
  try {
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    if (desc && 'value' in desc) {
      return (desc.value as Storage | undefined) ?? null;
    }
    if (typeof window !== 'undefined' && 'localStorage' in window) {
      return window.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

function resolveValidBgmTrackId(cfg: AudioRuntimeConfig, candidate: unknown, fallback: string): string {
  if (typeof candidate !== 'string' || !candidate) return fallback;
  const tracks = cfg.bgmTracks;
  if (!tracks || tracks.length === 0) return candidate;
  return tracks.some((t) => t.id === candidate) ? candidate : fallback;
}

function readStoredSettings(cfg: AudioRuntimeConfig): AudioSettings {
  const defaultTrackId = cfg.defaultBgmTrackId ?? '';
  const defaults: AudioSettings = {
    masterVolume: cfg.defaultMasterVolume,
    bgmVolume: cfg.defaultBgmVolume,
    seVolume: cfg.defaultSeVolume,
    seMuted: false,
    bgmMuted: false,
    unfocusedDucking: cfg.defaultUnfocusedDucking,
    bgmTrackId: defaultTrackId,
  };
  try {
    const store = getSafeLocalStorage();
    if (!store || typeof store.getItem !== 'function') return defaults;
    const raw = store.getItem(cfg.storageKey);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AudioSettings> & { revision?: number };
    const storedTrackId =
      parsed.revision === undefined && parsed.bgmTrackId === cfg.previousDefaultBgmTrackId
        ? defaults.bgmTrackId
        : parsed.bgmTrackId;
    return {
      masterVolume: clampUnit(parsed.masterVolume, defaults.masterVolume),
      bgmVolume: clampUnit(parsed.bgmVolume, defaults.bgmVolume),
      seVolume: clampUnit(parsed.seVolume, defaults.seVolume),
      seMuted: typeof parsed.seMuted === 'boolean' ? parsed.seMuted : defaults.seMuted,
      bgmMuted: typeof parsed.bgmMuted === 'boolean' ? parsed.bgmMuted : defaults.bgmMuted,
      unfocusedDucking: clampUnit(parsed.unfocusedDucking, defaults.unfocusedDucking),
      bgmTrackId: resolveValidBgmTrackId(cfg, storedTrackId, defaults.bgmTrackId),
    };
  } catch {
    return defaults;
  }
}

function writeStoredSettings(cfg: AudioRuntimeConfig, settings: AudioSettings): void {
  try {
    const store = getSafeLocalStorage();
    if (!store || typeof store.setItem !== 'function') return;
    store.setItem(cfg.storageKey, JSON.stringify({ ...settings, revision: SETTINGS_REVISION }));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function createAudio(cues: GeneratedAudio): AudioEngine {
  const cfg = getAudioRuntimeConfig();
  const gainsCfg = getAudioGainsConfig();
  const cursorSet = new Set(gainsCfg.cursorCueIds ?? []);
  const cueGainById = new Map<string, number>();
  for (const entry of Object.values(gainsCfg.cues)) {
    if (entry.cueId && !cueGainById.has(entry.cueId)) {
      cueGainById.set(entry.cueId, entry.gain);
    }
  }
  const decoded = (cues.decodedTracks ?? {}) as DecodedTracksShape;
  const cuesByKey = decoded.cues ?? {};
  const bgmById = decoded.bgm ?? {};
  const timelineMap = decoded.timelineCueMap ?? {};

  const cuesByName = new Map<string, DecodedCueEntry>();
  for (const entry of Object.values(cuesByKey)) {
    if (entry.name) {
      cuesByName.set(entry.name, entry);
    }
  }

  const events: ScheduledAudioEvent[] = [];
  const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  const settingsListeners = new Set<(s: AudioSettings) => void>();

  let settings: AudioSettings = readStoredSettings(cfg);
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let bgmGain: GainNode | null = null;
  let bgmDuckGain: GainNode | null = null;
  let seGain: GainNode | null = null;
  let bgmFilter: BiquadFilterNode | null = null;
  let windowFocused = true;
  let unlocked = false;
  let prepared = false;
  let disposed = false;
  let pendingBgmTrackId: string | null = null;
  let activeBgmTrackId: string | null = null;
  let activeBgmSource: AudioBufferSourceNode | null = null;
  let activeBgmFade: GainNode | null = null;
  let activeCursorVoice: { src: AudioBufferSourceNode; gainNode: GainNode | null } | null = null;
  let lastCursorPlayMs = -1;
  const activeCueSources = new Set<AudioBufferSourceNode>();

  function resolveCue(cueId: string | number): { resolvedId: number | null; url: string | null } {
    const key = String(cueId);
    const tlHit = timelineMap[key];
    if (tlHit) {
      return {
        resolvedId: typeof tlHit.cueId === 'number' ? tlHit.cueId : null,
        url: pickUrl(tlHit),
      };
    }

    const byKey = cuesByKey[key];
    if (byKey) {
      return {
        resolvedId: typeof byKey.cueId === 'number' ? byKey.cueId : null,
        url: pickUrl(byKey),
      };
    }

    const byName = cuesByName.get(key);
    if (byName) {
      return {
        resolvedId: typeof byName.cueId === 'number' ? byName.cueId : null,
        url: pickUrl(byName),
      };
    }

    return { resolvedId: null, url: null };
  }

  function resolveBgmUrl(trackId: string): string | null {
    const direct = bgmById[trackId];
    if (direct) return pickUrl(direct);
    for (const entry of Object.values(bgmById)) {
      if (entry.name === trackId || entry.trackId === trackId) {
        return pickUrl(entry);
      }
    }
    return null;
  }

  function syncStaticGains(): void {
    const now = ctx && typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    if (masterGain) {
      masterGain.gain.cancelScheduledValues?.(now);
      masterGain.gain.value = settings.masterVolume;
      masterGain.gain.setValueAtTime?.(settings.masterVolume, now);
    }
    if (bgmGain) {
      const targetBgm = settings.bgmMuted ? 0 : settings.bgmVolume;
      bgmGain.gain.cancelScheduledValues?.(now);
      bgmGain.gain.value = targetBgm;
      bgmGain.gain.setValueAtTime?.(targetBgm, now);
    }
    if (seGain) {
      const targetSe = settings.seMuted ? 0 : settings.seVolume;
      seGain.gain.cancelScheduledValues?.(now);
      seGain.gain.value = targetSe;
      seGain.gain.setValueAtTime?.(targetSe, now);
    }
  }

  function applyFocusDuckingRamp(focused: boolean, immediate = false): void {
    if (!ctx) return;
    const now = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
    const dur = immediate ? 0 : focused ? cfg.duckInSec : cfg.duckOutSec;
    const targetDuck = focused ? 1 : settings.unfocusedDucking;
    const targetHz = focused ? cfg.focusLowpassHz : cfg.unfocusedLowpassHz;

    if (bgmDuckGain) {
      bgmDuckGain.gain.cancelScheduledValues?.(now);
      const curVal = typeof bgmDuckGain.gain.value === 'number' ? bgmDuckGain.gain.value : 1;
      bgmDuckGain.gain.setValueAtTime?.(curVal, now);
      if (dur > 0 && typeof bgmDuckGain.gain.linearRampToValueAtTime === 'function') {
        bgmDuckGain.gain.linearRampToValueAtTime(targetDuck, now + dur);
      } else {
        bgmDuckGain.gain.value = targetDuck;
      }
    }

    if (bgmFilter) {
      bgmFilter.frequency.cancelScheduledValues?.(now);
      const curHz = Math.max(
        1,
        typeof bgmFilter.frequency.value === 'number' ? bgmFilter.frequency.value : cfg.focusLowpassHz,
      );
      bgmFilter.frequency.setValueAtTime?.(curHz, now);
      if (dur > 0 && typeof bgmFilter.frequency.exponentialRampToValueAtTime === 'function') {
        bgmFilter.frequency.exponentialRampToValueAtTime(Math.max(1, targetHz), now + dur);
      } else if (dur > 0 && typeof bgmFilter.frequency.linearRampToValueAtTime === 'function') {
        bgmFilter.frequency.linearRampToValueAtTime(targetHz, now + dur);
      } else {
        bgmFilter.frequency.value = targetHz;
      }
    }
  }

  function ensureContext(): AudioContext | null {
    if (disposed || !(unlocked || prepared)) return null;
    if (ctx) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    ctx = new Ctor();

    if (typeof ctx.createGain === 'function') {
      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      bgmDuckGain = ctx.createGain();
      seGain = ctx.createGain();

      masterGain.connect(ctx.destination);
      bgmGain.connect(masterGain);
      bgmDuckGain.connect(bgmGain);
      seGain.connect(masterGain);

      if (typeof ctx.createBiquadFilter === 'function') {
        bgmFilter = ctx.createBiquadFilter();
        bgmFilter.type = 'lowpass';
        bgmFilter.Q.value = cfg.filterQ;
        bgmFilter.frequency.value = windowFocused ? cfg.focusLowpassHz : cfg.unfocusedLowpassHz;
        bgmFilter.connect(bgmDuckGain);
      }

      syncStaticGains();
      applyFocusDuckingRamp(windowFocused, true);
    }

    return ctx;
  }

  async function loadAudioBuffer(audioCtx: AudioContext, url: string): Promise<AudioBuffer | null> {
    let pending = bufferCache.get(url);
    if (!pending) {
      pending = (async () => {
        if (typeof globalThis.fetch !== 'function') return null;
        try {
          const res = await globalThis.fetch(url);
          if (!res.ok) return null;
          const bytes = await res.arrayBuffer();
          return await audioCtx.decodeAudioData(bytes);
        } catch {
          return null;
        }
      })();
      bufferCache.set(url, pending);
    }
    return pending;
  }

  /** Gain that brings a track to the common loudness, so no song starts louder than another. */
  function trackGain(trackId: string): number {
    const lufs = cfg.bgmTracks?.find((t) => t.id === trackId)?.lufs;
    return lufs === undefined ? 1 : Math.pow(DB_PER_DECADE / 2, (cfg.bgmTargetLufs - lufs) / DB_PER_DECADE);
  }

  function stopBgmSource(): void {
    const src = activeBgmSource;
    const fade = activeBgmFade;
    // A decoded song takes tens of MB: keep only the one that plays.
    const url = activeBgmTrackId ? resolveBgmUrl(activeBgmTrackId) : null;
    if (url) bufferCache.delete(url);
    activeBgmSource = null;
    activeBgmFade = null;
    activeBgmTrackId = null;
    if (!src) return;
    try {
      if (fade && ctx && !disposed && typeof fade.gain.linearRampToValueAtTime === 'function') {
        const end = ctx.currentTime + cfg.bgmFadeOutSec;
        fade.gain.cancelScheduledValues?.(ctx.currentTime);
        fade.gain.setValueAtTime?.(fade.gain.value, ctx.currentTime);
        fade.gain.linearRampToValueAtTime(0, end);
        src.onended = () => {
          src.disconnect();
          fade.disconnect();
        };
        src.stop(end);
      } else {
        src.stop();
        src.disconnect();
      }
    } catch {
      // Source may already be stopped.
    }
  }

  function resolvePerCueGain(url: string, cueIdStr: string, resolvedId: number | null): number {
    const fileBase = url.split('/').pop() ?? '';
    const dotIdx = fileBase.lastIndexOf('.');
    const stem = dotIdx > 0 ? fileBase.slice(0, dotIdx) : fileBase;
    const byStem = gainsCfg.cues[stem]?.gain;
    if (typeof byStem === 'number') return byStem;
    if (resolvedId !== null) {
      const byResolved = cueGainById.get(String(resolvedId));
      if (typeof byResolved === 'number') return byResolved;
    }
    const byKey = cueGainById.get(cueIdStr);
    if (typeof byKey === 'number') return byKey;
    return gainsCfg.defaultGain;
  }

  function isCursorCue(url: string, cueIdStr: string, resolvedId: number | null): boolean {
    if (cursorSet.has(cueIdStr)) return true;
    if (resolvedId !== null && cursorSet.has(String(resolvedId))) return true;
    const fileBase = url.split('/').pop() ?? '';
    const dotIdx = fileBase.lastIndexOf('.');
    const stem = dotIdx > 0 ? fileBase.slice(0, dotIdx) : fileBase;
    return cursorSet.has(stem);
  }

  function stopPreviousCursorVoice(audioCtx: AudioContext): void {
    const prev = activeCursorVoice;
    if (!prev) return;
    activeCursorVoice = null;
    const now = typeof audioCtx.currentTime === 'number' ? audioCtx.currentTime : 0;
    const fadeSec = gainsCfg.cursorFadeSec;
    try {
      if (prev.gainNode && typeof prev.gainNode.gain.linearRampToValueAtTime === 'function') {
        prev.gainNode.gain.cancelScheduledValues?.(now);
        prev.gainNode.gain.setValueAtTime?.(prev.gainNode.gain.value, now);
        prev.gainNode.gain.linearRampToValueAtTime(0, now + fadeSec);
        prev.src.stop(now + fadeSec);
      } else {
        prev.src.stop();
      }
    } catch {
      // Source may already be stopped.
    }
  }

  function triggerCuePlayback(url: string, cueGainVal: number, isCursor: boolean): void {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    if (isCursor) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
      if (lastCursorPlayMs >= 0 && nowMs - lastCursorPlayMs < gainsCfg.cursorChokeMs) {
        return;
      }
      lastCursorPlayMs = nowMs;
    }
    void loadAudioBuffer(audioCtx, url).then((buf) => {
      if (!buf || disposed || !ctx || settings.seMuted) return;
      if (isCursor) {
        stopPreviousCursorVoice(ctx);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const dest: AudioNode = seGain ?? ctx.destination;
      let cueGainNode: GainNode | null = null;
      if (typeof ctx.createGain === 'function') {
        cueGainNode = ctx.createGain();
        cueGainNode.gain.value = cueGainVal;
        src.connect(cueGainNode);
        cueGainNode.connect(dest);
      } else {
        src.connect(dest);
      }
      if (isCursor) {
        activeCursorVoice = { src, gainNode: cueGainNode };
      }
      activeCueSources.add(src);
      src.onended = () => {
        activeCueSources.delete(src);
        if (activeCursorVoice?.src === src) {
          activeCursorVoice = null;
        }
      };
      src.start();
    });
  }

  function triggerBgmPlayback(trackId: string): void {
    if (disposed || !unlocked) return;
    if (activeBgmTrackId === trackId) return;
    const url = resolveBgmUrl(trackId);
    if (!url) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;

    stopBgmSource();
    activeBgmTrackId = trackId;
    void loadAudioBuffer(audioCtx, url).then((buf) => {
      if (!buf || disposed || !ctx || activeBgmTrackId !== trackId) {
        if (activeBgmTrackId === trackId && !activeBgmSource) activeBgmTrackId = null;
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const dest = bgmFilter ?? bgmDuckGain ?? bgmGain ?? ctx.destination;
      if (typeof ctx.createGain === 'function') {
        const fade = ctx.createGain();
        const level = trackGain(trackId);
        if (typeof fade.gain.linearRampToValueAtTime === 'function') {
          fade.gain.setValueAtTime?.(0, ctx.currentTime);
          fade.gain.linearRampToValueAtTime(level, ctx.currentTime + cfg.bgmFadeInSec);
        } else {
          fade.gain.value = level;
        }
        src.connect(fade);
        fade.connect(dest);
        activeBgmFade = fade;
      } else {
        src.connect(dest);
      }
      activeBgmSource = src;
      src.start();
    });
  }

  function play(cueId: string | number, frame: number): void {
    if (disposed) return;
    const { resolvedId, url } = resolveCue(cueId);
    events.push({
      cueId: String(cueId),
      resolvedCueId: resolvedId,
      frame,
      timeSec: frame / meta.fps,
      url,
    });
    if (unlocked && url && !settings.seMuted) {
      const cueKey = String(cueId);
      const gainVal = resolvePerCueGain(url, cueKey, resolvedId);
      const isCursor = isCursorCue(url, cueKey, resolvedId);
      triggerCuePlayback(url, gainVal, isCursor);
    }
  }

  function startBgm(trackId: string): void {
    if (disposed) return;
    pendingBgmTrackId = trackId;
    if (unlocked) {
      triggerBgmPlayback(trackId);
    }
  }

  /** Load every cue the menu can play, so none is late the first time. */
  function prewarmUiCues(audioCtx: AudioContext): void {
    if (settings.seMuted) return;
    const urls = new Set(Object.values(timelineMap).map(pickUrl));
    for (const url of urls) {
      if (url) void loadAudioBuffer(audioCtx, url);
    }
  }

  function prepare(): void {
    prepared = true;
    const audioCtx = ensureContext();
    if (audioCtx) prewarmUiCues(audioCtx);
  }

  function unlock(): void {
    if (disposed) return;
    if (unlocked && ctx?.state === 'running') return;
    unlocked = true;
    const audioCtx = ensureContext();
    if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      void audioCtx.resume();
    }
    if (audioCtx) {
      prewarmUiCues(audioCtx);
    }
    if (pendingBgmTrackId && activeBgmTrackId !== pendingBgmTrackId) {
      triggerBgmPlayback(pendingBgmTrackId);
    }
  }

  function getSettings(): AudioSettings {
    return { ...settings };
  }

  function notifySettings(): void {
    const snap = getSettings();
    for (const cb of [...settingsListeners]) {
      cb(snap);
    }
  }

  function updateSettings(patch: Partial<AudioSettings>): AudioSettings {
    const nextTrackId = resolveValidBgmTrackId(cfg, patch.bgmTrackId, settings.bgmTrackId);
    const trackChanged = nextTrackId !== settings.bgmTrackId;
    settings = {
      masterVolume: clampUnit(patch.masterVolume, settings.masterVolume),
      bgmVolume: clampUnit(patch.bgmVolume, settings.bgmVolume),
      seVolume: clampUnit(patch.seVolume, settings.seVolume),
      seMuted: typeof patch.seMuted === 'boolean' ? patch.seMuted : settings.seMuted,
      bgmMuted: typeof patch.bgmMuted === 'boolean' ? patch.bgmMuted : settings.bgmMuted,
      unfocusedDucking: clampUnit(patch.unfocusedDucking, settings.unfocusedDucking),
      bgmTrackId: nextTrackId,
    };
    writeStoredSettings(cfg, settings);
    syncStaticGains();
    if (!windowFocused) {
      applyFocusDuckingRamp(false);
    }
    if (trackChanged) {
      startBgm(nextTrackId);
    }
    notifySettings();
    return getSettings();
  }

  function getBgmTracks(): readonly BgmTrackOption[] {
    return (cfg.bgmTracks ?? []).map(({ id, title }) => ({ id, title }));
  }

  function setBgmTrack(trackId: string): void {
    updateSettings({ bgmTrackId: trackId });
  }

  function setMuted(muted: boolean): void {
    updateSettings({ bgmMuted: muted });
  }

  function isMuted(): boolean {
    return settings.bgmMuted;
  }

  function setFocusState(focused: boolean): void {
    if (disposed) return;
    windowFocused = focused;
    applyFocusDuckingRamp(focused, false);
  }

  function subscribeSettings(cb: (s: AudioSettings) => void): () => void {
    settingsListeners.add(cb);
    return () => {
      settingsListeners.delete(cb);
    };
  }

  const onWindowBlur = (): void => setFocusState(false);
  const onWindowFocus = (): void => setFocusState(true);
  const onVisibilityChange = (): void => {
    if (typeof document !== 'undefined') {
      setFocusState(document.visibilityState !== 'hidden');
    }
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  function scheduledEvents(): readonly ScheduledAudioEvent[] {
    return [...events];
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    settingsListeners.clear();
    stopBgmSource();
    for (const src of [...activeCueSources]) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes during teardown.
      }
    }
    activeCueSources.clear();
    bufferCache.clear();
    if (ctx && typeof ctx.close === 'function') {
      void ctx.close();
    }
    ctx = null;
    masterGain = null;
    bgmGain = null;
    bgmDuckGain = null;
    seGain = null;
    bgmFilter = null;
  }

  return {
    play,
    startBgm,
    prepare,
    unlock,
    scheduledEvents,
    getSettings,
    updateSettings,
    getBgmTracks,
    setBgmTrack,
    setMuted,
    isMuted,
    setFocusState,
    subscribeSettings,
    dispose,
  };
}
