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
});
