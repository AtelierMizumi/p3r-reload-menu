import { describe, expect, it } from 'vitest';
import { createSceneRequests } from '../../../src/embed/sceneRequests';

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

describe('embed scene requests', () => {
  it('starts a scene once when the host repeats the same request during a page change', async () => {
    const started: string[] = [];
    const repeated: string[] = [];
    const requests = createSceneRequests<string>({
      ready: () => null,
      start: (id) => started.push(id),
      repeat: (id) => repeated.push(id),
    });
    for (let i = 0; i < 6; i += 1) requests.request('journal', 'framing');
    await flush();
    expect(started).toEqual(['journal']);
    expect(repeated).toHaveLength(5);
  });

  it('keeps the current scene until the next one is loaded, then starts only the latest', async () => {
    const started: string[] = [];
    const release = new Map<string, () => void>();
    const requests = createSceneRequests<number>({
      ready: (id) => new Promise<void>((resolve) => release.set(id, resolve)),
      start: (id, framing) => started.push(`${id}:${framing}`),
      repeat: () => undefined,
    });
    requests.request('journal', 1);
    requests.request('projects', 2);
    requests.request('projects', 3);
    release.get('journal')!();
    await flush();
    expect(started).toEqual([]);
    release.get('projects')!();
    await flush();
    expect(started).toEqual(['projects:3']);
  });

  it('can return to an earlier scene and still starts when loading fails', async () => {
    const started: string[] = [];
    const requests = createSceneRequests<null>({
      ready: (id) => (id === 'journal' ? Promise.reject(new Error('offline')) : null),
      start: (id) => started.push(id),
      repeat: () => undefined,
    });
    requests.request('main', null);
    requests.request('journal', null);
    await flush();
    requests.request('main', null);
    expect(started).toEqual(['main', 'journal', 'main']);
  });
});
