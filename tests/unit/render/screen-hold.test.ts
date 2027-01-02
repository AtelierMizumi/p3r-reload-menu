import { describe, expect, it } from 'vitest';
import { createFramePacer, screenShownDuringHold } from '../../../src/render/screenHold';

describe('texture uploads behind the loading hold', () => {
  function setup(budgetMs: number) {
    let now = 0;
    let frames = 0;
    const pace = createFramePacer(
      budgetMs,
      async () => {
        frames += 1;
      },
      () => now,
    );
    return { pace, work: (ms: number) => (now += ms), frames: () => frames };
  }

  it('moves to the next frame once the budget is spent', async () => {
    const t = setup(4);
    const startedIn: number[] = [];
    for (let i = 0; i < 3; i++) {
      await t.pace();
      startedIn.push(t.frames());
      t.work(8);
    }
    expect(startedIn).toEqual([0, 1, 2]);
  });

  it('puts small uploads in one frame', async () => {
    const t = setup(4);
    const startedIn: number[] = [];
    for (let i = 0; i < 5; i++) {
      await t.pace();
      startedIn.push(t.frames());
      t.work(1);
    }
    expect(startedIn).toEqual([0, 0, 0, 0, 1]);
  });
});

describe('screen drawn while the next one loads', () => {
  it('keeps the root moving while a sub-screen opens', () => {
    expect(screenShownDuringHold(undefined, 'root', 'item')).toBe('root');
  });

  it('keeps the last picture when a sub-screen is left or changes page', () => {
    expect(screenShownDuringHold(undefined, 'system', 'system')).toBeNull();
    expect(screenShownDuringHold(undefined, 'item', 'root')).toBeNull();
    expect(screenShownDuringHold(undefined, 'root', 'root')).toBeNull();
  });

  it('never switches to a screen that was still loading when the player left it', () => {
    expect(screenShownDuringHold('root', 'item', 'root')).toBe('root');
    expect(screenShownDuringHold(null, 'system', 'root')).toBeNull();
  });
});
