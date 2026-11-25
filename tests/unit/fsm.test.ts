import { describe, expect, it } from 'vitest';
import { menuGraph, meta } from '../../src/generated';
import { createClock } from '../../src/engine/clock';
import { createMenuMachine } from '../../src/engine/fsm';

describe('menu FSM', () => {
  it('boots into root.idle and tracks screenId, subStateId, enteredAt, and frame', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);

    expect(fsm.state()).toEqual({
      screenId: 'root',
      subStateId: 'root.idle',
      enteredAt: 0,
      frame: 0,
    });

    clock.step(10);
    expect(fsm.state()).toEqual({
      screenId: 'root',
      subStateId: 'root.idle',
      enteredAt: 0,
      frame: 10,
    });

    expect(fsm.dispatch('open.skill')).toBe(true);
    expect(fsm.state()).toEqual({
      screenId: 'skill',
      subStateId: 'skill.partySelect',
      enteredAt: 10,
      frame: 10,
    });

    clock.step(5);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state()).toEqual({
      screenId: 'skill',
      subStateId: 'skill.targetSelect',
      enteredAt: 15,
      frame: 15,
    });

    clock.dispose();
  });

  it('keeps root.idle when cancel is dispatched on root.idle (Deviation D1)', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);

    clock.step(12);
    fsm.dispatch('cancel');
    expect(fsm.state()).toEqual({
      screenId: 'root',
      subStateId: 'root.idle',
      enteredAt: 0,
      frame: 12,
    });
    clock.dispose();
  });

  it('reaches every state and exercises every edge in generated.menuGraph from root.idle', () => {
    const allStates = Object.keys(menuGraph.subStates);
    const adj = new Map<string, Array<{ action: string; to: string }>>();
    for (const edge of menuGraph.edges) {
      const list = adj.get(edge.from) ?? [];
      list.push({ action: edge.action, to: edge.to });
      adj.set(edge.from, list);
    }

    // BFS shortest paths from root.idle to every subState
    const pathTo = new Map<string, string[]>();
    pathTo.set('root.idle', []);
    const queue = ['root.idle'];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curPath = pathTo.get(cur)!;
      for (const edge of adj.get(cur) ?? []) {
        if (!pathTo.has(edge.to)) {
          pathTo.set(edge.to, [...curPath, edge.action]);
          queue.push(edge.to);
        }
      }
    }

    expect(new Set(pathTo.keys())).toEqual(new Set(allStates));

    // Verify every single edge in menuGraph can actually be traversed via createMenuMachine
    for (const edge of menuGraph.edges) {
      const clock = createClock('deterministic', meta.fps);
      const fsm = createMenuMachine(menuGraph, clock);
      for (const action of pathTo.get(edge.from)!) {
        clock.step(1);
        expect(fsm.dispatch(action)).toBe(true);
      }
      expect(fsm.state().subStateId).toBe(edge.from);
      clock.step(1);
      expect(fsm.dispatch(edge.action)).toBe(true);
      expect(fsm.state().subStateId).toBe(edge.to);
      expect(fsm.state().screenId).toBe(
        (menuGraph.subStates as Record<string, { screenId: string }>)[edge.to].screenId,
      );
      clock.dispose();
    }
  });

  it('supports setState for deterministic seek and rejects unknown subStates', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);

    clock.step(200);
    fsm.setState('persona.status', 1612);
    expect(fsm.state()).toEqual({
      screenId: 'persona',
      subStateId: 'persona.status',
      enteredAt: 1612,
      frame: 200,
    });

    expect(() => fsm.setState('nonexistent.state' as never, 0)).toThrow();
    clock.dispose();
  });
});
