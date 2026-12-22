import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { menuGraph, meta } from '../../../src/generated';
import { createStatsScreen } from '../../../src/screens/stats';

// Regression: a cancel exit from characterDetail left cancelExitFrame set, so the next
// characterDetail (another party member) drew the full-screen grey wipe forever.
describe('screen/stats exit frames across sub-state round trips', () => {
  it('clears a stale cancel exit when characterDetail is entered again', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    expect(fsm.dispatch('open.stats')).toBe(true);
    stats.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 2049 }, 2049);
    expect(fsm.state().subStateId).toBe('stats.partyList');

    stats.onAction?.('confirm', 2441);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    stats.onAction?.('cancel', 2500);
    expect(stats.getExitFrames().cancel).toBe(2500);
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.partyList');

    stats.onAction?.('down', 2520);
    stats.onAction?.('confirm', 2540);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    expect(stats.getExitFrames().cancel).toBeNull();
    clock.dispose();
  });

  it('clears a stale confirm exit when partyList is entered again', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    expect(fsm.dispatch('open.stats')).toBe(true);
    stats.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 2049 }, 2049);

    stats.onAction?.('confirm', 2441);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(stats.getExitFrames().confirm).toBe(2441);

    stats.onAction?.('cancel', 2500);
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.partyList');

    expect(stats.getExitFrames().confirm).toBeNull();
    clock.dispose();
  });
});
