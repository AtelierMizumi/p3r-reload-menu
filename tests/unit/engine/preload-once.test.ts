import { describe, expect, it } from 'vitest';
import { createRetryableOnce } from '../../../src/engine/preload';

describe('createRetryableOnce (BUG-LOAD-01)', () => {
  it('retries after a failed task instead of latching done', async () => {
    let calls = 0;
    const once = createRetryableOnce(async () => {
      calls += 1;
      if (calls === 1) throw new Error('network');
    });

    await expect(once()).rejects.toThrow('network');
    await expect(once()).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });

  it('runs a successful task once and shares the in-flight promise', async () => {
    let calls = 0;
    const once = createRetryableOnce(async () => {
      calls += 1;
    });

    await Promise.all([once(), once()]);
    await once();
    expect(calls).toBe(1);
  });
});
