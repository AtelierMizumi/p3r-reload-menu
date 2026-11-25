import { meta } from '../generated';
import type { audio as generatedAudio } from '../generated';

export type GeneratedAudio = typeof generatedAudio;

export interface ScheduledAudioEvent {
  readonly cueId: string;
  readonly resolvedCueId: number | null;
  readonly frame: number;
  readonly timeSec: number;
  readonly url: string | null;
}

export interface AudioEngine {
  play(cueId: string | number, frame: number): void;
  startBgm(trackId: string): void;
  unlock(): void;
  scheduledEvents(): readonly ScheduledAudioEvent[];
  dispose(): void;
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

export function createAudio(cues: GeneratedAudio): AudioEngine {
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

  let ctx: AudioContext | null = null;
  let unlocked = false;
  let disposed = false;
  let pendingBgmTrackId: string | null = null;
  let activeBgmTrackId: string | null = null;
  let activeBgmSource: AudioBufferSourceNode | null = null;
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

  function ensureContext(): AudioContext | null {
    if (disposed || !unlocked) return null;
    if (ctx) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    ctx = new Ctor();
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

  function stopBgmSource(): void {
    if (!activeBgmSource) return;
    try {
      activeBgmSource.stop();
      activeBgmSource.disconnect();
    } catch {
      // Source may already be stopped.
    }
    activeBgmSource = null;
    activeBgmTrackId = null;
  }

  function triggerCuePlayback(url: string): void {
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    void loadAudioBuffer(audioCtx, url).then((buf) => {
      if (!buf || disposed || !ctx) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      activeCueSources.add(src);
      src.onended = () => {
        activeCueSources.delete(src);
      };
      src.start();
    });
  }

  function triggerBgmPlayback(trackId: string): void {
    if (disposed || !unlocked) return;
    if (activeBgmTrackId === trackId && activeBgmSource) return;
    const url = resolveBgmUrl(trackId);
    if (!url) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;

    stopBgmSource();
    activeBgmTrackId = trackId;
    void loadAudioBuffer(audioCtx, url).then((buf) => {
      if (!buf || disposed || !ctx || activeBgmTrackId !== trackId) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ctx.destination);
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
    if (unlocked && url) {
      triggerCuePlayback(url);
    }
  }

  function startBgm(trackId: string): void {
    if (disposed) return;
    pendingBgmTrackId = trackId;
    if (unlocked) {
      triggerBgmPlayback(trackId);
    }
  }

  function unlock(): void {
    if (disposed) return;
    unlocked = true;
    const audioCtx = ensureContext();
    if (audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      void audioCtx.resume();
    }
    if (pendingBgmTrackId) {
      triggerBgmPlayback(pendingBgmTrackId);
    }
  }

  function scheduledEvents(): readonly ScheduledAudioEvent[] {
    return [...events];
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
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
  }

  return {
    play,
    startBgm,
    unlock,
    scheduledEvents,
    dispose,
  };
}
