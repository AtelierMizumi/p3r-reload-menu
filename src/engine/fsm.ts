import { input as generatedInput, menuGraph as generatedMenuGraph } from '../generated';
import type { Clock } from './clock';
import type { Action } from './input';

export type MenuGraph = typeof generatedMenuGraph;
export type SubStateId = keyof MenuGraph['subStates'];
export type ScreenId = MenuGraph['screens'][number]['screenId'];

export interface MenuState {
  screenId: ScreenId;
  subStateId: SubStateId;
  enteredAt: number;
  frame: number;
}

export interface TransitionEvent {
  from: MenuState;
  to: MenuState;
  action: Action;
}

export interface MenuMachine {
  dispatch(action: Action): boolean;
  setState(subStateId: SubStateId, enteredAt?: number): void;
  state(): MenuState;
  onTransition(cb: (ev: TransitionEvent) => void): () => void;
}

function buildReverseAliases(): Map<string, string> {
  const reverse = new Map<string, string>();
  for (const [logical, raw] of Object.entries(generatedInput.actionAliases)) {
    if (!reverse.has(raw) || logical === 'detail') {
      reverse.set(raw, logical);
    }
  }
  return reverse;
}

const INITIAL_SUB_STATE: SubStateId = 'root.idle';

export function createMenuMachine(graph: MenuGraph, clock: Clock): MenuMachine {
  const subStates = graph.subStates as Record<string, { screenId: ScreenId }>;
  const reverseAliases = buildReverseAliases();
  const transitionMap = new Map<string, Map<string, SubStateId>>();
  const listeners = new Set<(ev: TransitionEvent) => void>();

  for (const edge of graph.edges) {
    let byAction = transitionMap.get(edge.from);
    if (!byAction) {
      byAction = new Map<string, SubStateId>();
      transitionMap.set(edge.from, byAction);
    }
    byAction.set(edge.action, edge.to as SubStateId);
  }

  let currentSubStateId: SubStateId = INITIAL_SUB_STATE;
  let currentScreenId: ScreenId = subStates[INITIAL_SUB_STATE].screenId;
  let currentEnteredAt = clock.frame;

  function snapshot(): MenuState {
    return {
      screenId: currentScreenId,
      subStateId: currentSubStateId,
      enteredAt: currentEnteredAt,
      frame: clock.frame,
    };
  }

  function notify(from: MenuState, to: MenuState, action: Action): void {
    for (const cb of [...listeners]) {
      if (listeners.has(cb)) {
        cb({ from, to, action });
      }
    }
  }

  function dispatch(action: Action): boolean {
    const normalized = reverseAliases.get(action) ?? action;
    const nextSubStateId =
      transitionMap.get(currentSubStateId)?.get(normalized) ??
      transitionMap.get(currentSubStateId)?.get(action);

    if (!nextSubStateId) {
      return false;
    }

    const from = snapshot();
    if (nextSubStateId === currentSubStateId) {
      // Self-transition (e.g., Deviation D1: cancel on root.idle keeps root.idle).
      return true;
    }

    currentSubStateId = nextSubStateId;
    currentScreenId = subStates[nextSubStateId].screenId;
    currentEnteredAt = clock.frame;
    const to = snapshot();
    notify(from, to, normalized);
    return true;
  }

  function setState(subStateId: SubStateId, enteredAt?: number): void {
    const info = subStates[subStateId];
    if (!info) {
      throw new Error(`Unknown menu subStateId: ${String(subStateId)}`);
    }
    const from = snapshot();
    const changed = currentSubStateId !== subStateId;
    currentSubStateId = subStateId;
    currentScreenId = info.screenId;
    currentEnteredAt = enteredAt ?? clock.frame;
    if (changed) {
      notify(from, snapshot(), 'seek');
    }
  }

  function onTransition(cb: (ev: TransitionEvent) => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }

  return {
    dispatch,
    setState,
    state: snapshot,
    onTransition,
  };
}
