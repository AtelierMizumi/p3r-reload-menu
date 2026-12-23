import { describe, expect, it, vi } from 'vitest';
import { audio as generatedAudio, meta } from '../../src/generated';
import { createAudio } from '../../src/audio/engine';

describe('audio engine', () => {
  it('records scheduled cue times deterministically and never throws without Web Audio', () => {
    const engine = createAudio(generatedAudio);
    engine.play('cue.confirm', 10);
    engine.play('cue.cancel', 25);

    const events = engine.scheduledEvents();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      cueId: 'cue.confirm',
      frame: 10,
      timeSec: 10 / meta.fps,
    });
    expect(events[1]).toMatchObject({
      cueId: 'cue.cancel',
      frame: 25,
      timeSec: 25 / meta.fps,
    });

    // Unlocking and starting BGM in Node without AudioContext must be safe no-ops
    expect(() => engine.startBgm('bgm_001')).not.toThrow();
    expect(() => engine.unlock()).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('starts AudioContext and BGM playback only after first user input unlock (Deviation D2)', async () => {
    let contextCount = 0;
    const startedSources: Array<{ loop: boolean }> = [];
    const resumeMock = vi.fn(async () => {});
    const closeMock = vi.fn(async () => {});

    class FakeAudioContext {
      state: AudioContextState = 'suspended';
      destination = {};

      constructor() {
        contextCount += 1;
      }

      async resume(): Promise<void> {
        this.state = 'running';
        await resumeMock();
      }

      async close(): Promise<void> {
        this.state = 'closed';
        await closeMock();
      }

      async decodeAudioData(buf: ArrayBuffer): Promise<AudioBuffer> {
        return { duration: 1, length: buf.byteLength, numberOfChannels: 2, sampleRate: 48000 } as AudioBuffer;
      }

      createBufferSource(): AudioBufferSourceNode {
        const src = {
          buffer: null as AudioBuffer | null,
          loop: false,
          connect: vi.fn(),
          start: vi.fn(() => {
            startedSources.push({ loop: src.loop });
          }),
          stop: vi.fn(),
          disconnect: vi.fn(),
        };
        return src as unknown as AudioBufferSourceNode;
      }
    }

    const fetchMock = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(16),
    }));

    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', fetchMock);

    try {
      const sampleAudio = {
        ...generatedAudio,
        decodedTracks: {
          cues: {
            '1': {
              cueId: 1,
              cueKey: '1',
              name: 'ok_1',
              wav: '/@p3r/audio/cues/0001_ok_1.wav',
              ogg: '/@p3r/audio/cues/0001_ok_1.ogg',
            },
          },
          bgm: {
            bgm_test: {
              trackId: 'bgm_test',
              name: 'test_bgm',
              wav: '/@p3r/audio/bgm/bgm_test.wav',
              ogg: '/@p3r/audio/bgm/bgm_test.ogg',
            },
          },
          timelineCueMap: {
            'cue.confirm': {
              cueKey: '1',
              cueId: 1,
              cueName: 'ok_1',
              wav: '/@p3r/audio/cues/0001_ok_1.wav',
              ogg: '/@p3r/audio/cues/0001_ok_1.ogg',
            },
          },
        },
      } as unknown as typeof generatedAudio;

      // While the menu loads, the device may open and cues may load, but nothing plays or resumes.
      const early = createAudio(sampleAudio);
      early.startBgm('bgm_test');
      early.prepare();
      expect(contextCount).toBe(1);
      expect(resumeMock).not.toHaveBeenCalled();
      expect(startedSources).toHaveLength(0);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      early.unlock();
      expect(contextCount).toBe(1);
      early.dispose();
      contextCount = 0;
      startedSources.length = 0;
      for (const mock of [resumeMock, closeMock, fetchMock]) mock.mockClear();

      const engine = createAudio(sampleAudio);

      // Before user gesture: scheduledEvents records cues, but NO AudioContext or playback starts
      engine.startBgm('bgm_test');
      engine.play('cue.confirm', 5);
      expect(contextCount).toBe(0);
      expect(startedSources).toHaveLength(0);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(engine.scheduledEvents()).toHaveLength(1);

      // First user gesture unlocks Web Audio and triggers pending BGM
      engine.unlock();
      expect(contextCount).toBe(1);
      expect(resumeMock).toHaveBeenCalledTimes(1);

      // Wait for async decode/start
      await vi.waitFor(() => {
        expect(startedSources.length).toBeGreaterThanOrEqual(1);
      });
      expect(startedSources[0]).toEqual({ loop: true });

      // Subsequent cue plays through Web Audio
      engine.play('cue.confirm', 12);
      await vi.waitFor(() => {
        expect(startedSources.length).toBeGreaterThanOrEqual(2);
      });
      expect(engine.scheduledEvents()).toHaveLength(2);

      engine.dispose();
      expect(closeMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('supports Master/BGM/SE gain graph, localStorage persistence, quick mute, multi-track switching, and osu!lazer smooth focus ducking', async () => {
    const gainRamps: Array<{ label: string; value: number; endTime: number }> = [];
    const freqRamps: Array<{ value: number; endTime: number }> = [];
    let gainCounter = 0;
    const seGainValues: number[] = [];

    class FullAudioContext {
      state: AudioContextState = 'running';
      currentTime = 1.0;
      destination = {};
      async resume(): Promise<void> {}
      async close(): Promise<void> {}
      async decodeAudioData(): Promise<AudioBuffer> {
        return { duration: 1, length: 16, numberOfChannels: 2, sampleRate: 48000 } as AudioBuffer;
      }
      createBufferSource(): AudioBufferSourceNode {
        return {
          buffer: null,
          loop: false,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(),
        } as unknown as AudioBufferSourceNode;
      }
      createGain(): GainNode {
        const idx = gainCounter++;
        const label = idx === 0 ? 'master' : idx === 1 ? 'bgm' : idx === 2 ? 'bgmDuck' : idx === 3 ? 'se' : 'voice';
        const param = {
          value: 1,
          cancelScheduledValues: vi.fn(),
          setValueAtTime: vi.fn((v: number) => {
            if (label === 'se') seGainValues.push(v);
            param.value = v;
          }),
          linearRampToValueAtTime: vi.fn((v: number, t: number) => {
            param.value = v;
            gainRamps.push({ label, value: v, endTime: t });
          }),
        };
        return {
          gain: param,
          connect: vi.fn(),
          disconnect: vi.fn(),
        } as unknown as GainNode;
      }
      createBiquadFilter(): BiquadFilterNode {
        const freqParam = {
          value: 20000,
          cancelScheduledValues: vi.fn(),
          setValueAtTime: vi.fn((v: number) => {
            freqParam.value = v;
          }),
          exponentialRampToValueAtTime: vi.fn((v: number, t: number) => {
            freqParam.value = v;
            freqRamps.push({ value: v, endTime: t });
          }),
          linearRampToValueAtTime: vi.fn((v: number, t: number) => {
            freqParam.value = v;
            freqRamps.push({ value: v, endTime: t });
          }),
        };
        return {
          type: 'lowpass',
          frequency: freqParam,
          Q: { value: 1 },
          connect: vi.fn(),
          disconnect: vi.fn(),
        } as unknown as BiquadFilterNode;
      }
    }

    const storage = new Map<string, string>();
    vi.stubGlobal('AudioContext', FullAudioContext);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    });

    try {
      const engine = createAudio(generatedAudio);
      expect(engine.getSettings()).toEqual({
        masterVolume: 0.8,
        bgmVolume: 0.6,
        seVolume: 0.85,
        seMuted: false,
        bgmMuted: false,
        unfocusedDucking: 0.25,
        bgmTrackId: 'bgm_037',
      });

      const playlist = engine.getBgmTracks();
      expect(playlist.length).toBeGreaterThanOrEqual(10);
      expect(playlist[0]).toEqual({ id: 'bgm_017', title: "It's Going Down Now" });
      expect(playlist[1]).toEqual({ id: 'bgm_037', title: 'Color Your Night' });
      const bgmMap = (generatedAudio.decodedTracks as { bgm: Record<string, { ogg?: string }> }).bgm;
      for (const tr of playlist) {
        expect(bgmMap[tr.id]?.ogg).toContain('/@p3r/audio/bgm/');
      }

      const fetchSpy = vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(16),
      }));
      vi.stubGlobal('fetch', fetchSpy);

      engine.unlock();
      // The first song fades in, brought from -9.2 LUFS to the -18 LUFS every track shares.
      engine.startBgm('bgm_037');
      await vi.waitFor(() => {
        const ramp = gainRamps.find((r) => r.label === 'voice');
        expect(ramp?.value).toBeCloseTo(0.363, 3);
        expect(ramp?.endTime).toBeCloseTo(4, 5); // the stub clock stands at 1 s
      });
      expect(fetchSpy.mock.calls.length).toBeGreaterThan(9);
      engine.setFocusState(false);
      expect(gainRamps.some((r) => Math.abs(r.value - 0.25) < 1e-4)).toBe(true);
      expect(freqRamps.some((r) => r.value === 900)).toBe(true);

      engine.setFocusState(true);
      expect(gainRamps.some((r) => Math.abs(r.value - 1.0) < 1e-4)).toBe(true);
      expect(freqRamps.some((r) => r.value === 20000)).toBe(true);

      engine.setMuted(true);
      expect(engine.isMuted()).toBe(true);
      engine.setBgmTrack('bgm_017');
      expect(engine.getSettings().bgmTrackId).toBe('bgm_017');
      await vi.waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(bgmMap.bgm_017.ogg);
      });
      engine.updateSettings({ masterVolume: 0.5, seVolume: 0.7 });
      expect(seGainValues.at(-1)).toBeCloseTo(0.7, 4);
      engine.updateSettings({ seMuted: true });
      expect(seGainValues.at(-1)).toBe(0);
      expect(engine.getSettings().bgmMuted).toBe(true);
      expect(storage.size).toBe(1);

      const engineReloaded = createAudio(generatedAudio);
      expect(engineReloaded.getSettings().masterVolume).toBeCloseTo(0.5, 4);
      expect(engineReloaded.getSettings().seVolume).toBeCloseTo(0.7, 4);
      expect(engineReloaded.getSettings().bgmTrackId).toBe('bgm_017');
      expect(engineReloaded.isMuted()).toBe(true);
      expect(engineReloaded.getSettings().seMuted).toBe(true);
      engineReloaded.updateSettings({ seMuted: false });
      expect(engineReloaded.getSettings().seVolume).toBeCloseTo(0.7, 4);

      const storageKey = [...storage.keys()][0];
      const { seMuted: _oldField, ...legacy } = JSON.parse(storage.get(storageKey)!);
      storage.set(storageKey, JSON.stringify({ ...legacy, seVolume: 0 }));
      const legacyEngine = createAudio(generatedAudio);
      expect(legacyEngine.getSettings()).toMatchObject({ seMuted: false, seVolume: 0 });
      legacyEngine.dispose();

      // A visitor who only ever changed the volume before gets the new opening song and keeps the volume.
      const { revision: _revision, ...before } = JSON.parse(storage.get(storageKey)!);
      storage.set(storageKey, JSON.stringify({ ...before, masterVolume: 0.3, bgmTrackId: 'bgm_045' }));
      const migrated = createAudio(generatedAudio);
      expect(migrated.getSettings()).toMatchObject({ masterVolume: 0.3, bgmTrackId: 'bgm_037' });
      migrated.setBgmTrack('bgm_045');
      migrated.dispose();
      const chosen = createAudio(generatedAudio);
      expect(chosen.getSettings().bgmTrackId).toBe('bgm_045');
      chosen.dispose();

      engine.dispose();
      engineReloaded.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
