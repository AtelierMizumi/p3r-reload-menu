import { describe, expect, it } from 'vitest';
import { preloadInOrder } from '../../../src/engine/prefetchChain';

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('background prefetch yields to the screen the player opened', () => {
  it('starts the next screen only after the gate is open', async () => {
    let open = false;
    let release: () => void = () => undefined;
    const gate = (): Promise<void> =>
      open ? Promise.resolve() : new Promise<void>((resolve) => { release = resolve; });
    const started: string[] = [];
    const run = preloadInOrder(['a', 'b'], async (id) => { started.push(id); }, gate, () => false);
    await settle();
    expect(started).toEqual([]);
    open = true;
    release();
    await run;
    expect(started).toEqual(['a', 'b']);
  });

  it('pauses before the next screen when the player opens one during the download', async () => {
    let busy = false;
    let release: () => void = () => undefined;
    const gate = (): Promise<void> =>
      busy ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
    const started: string[] = [];
    const run = preloadInOrder(
      ['a', 'b', 'c'],
      async (id) => {
        started.push(id);
        if (id === 'a') busy = true;
      },
      gate,
      () => false,
    );
    await settle();
    expect(started).toEqual(['a']);
    busy = false;
    release();
    await run;
    expect(started).toEqual(['a', 'b', 'c']);
  });

  it('stops as soon as the app is disposed', async () => {
    let stopped = false;
    const started: string[] = [];
    await preloadInOrder(
      ['a', 'b'],
      async (id) => {
        started.push(id);
        stopped = true;
      },
      () => Promise.resolve(),
      () => stopped,
    );
    expect(started).toEqual(['a']);
  });

  it('keeps going when one preload fails', async () => {
    const started: string[] = [];
    await preloadInOrder(
      ['a', 'b'],
      async (id) => {
        started.push(id);
        if (id === 'a') throw new Error('network');
      },
      () => Promise.resolve(),
      () => false,
    );
    expect(started).toEqual(['a', 'b']);
  });
});
