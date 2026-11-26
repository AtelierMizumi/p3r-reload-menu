import { describe, expect, it } from 'vitest';
import { input as generatedInput, meta } from '../../src/generated';
import { createClock } from '../../src/engine/clock';
import { createInput } from '../../src/engine/input';

class SyntheticEventTarget {
  private listeners = new Map<string, Set<(ev: unknown) => void>>();

  addEventListener(type: string, cb: (ev: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }

  removeEventListener(type: string, cb: (ev: unknown) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  dispatch(type: string, ev: unknown): void {
    for (const cb of [...(this.listeners.get(type) ?? [])]) {
      cb(ev);
    }
  }
}

function makeKeyboardEvent(
  key: string,
  code: string,
  opts: Partial<{ repeat: boolean; shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }> = {},
) {
  return {
    key,
    code,
    repeat: opts.repeat ?? false,
    shiftKey: opts.shiftKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    altKey: opts.altKey ?? false,
    metaKey: opts.metaKey ?? false,
    preventDefault: () => undefined,
  };
}

function makeGamepad(index: number, pressedIndices: number[]) {
  const pressedSet = new Set(pressedIndices);
  const buttons = Array.from({ length: 16 }, (_, idx) => ({
    pressed: pressedSet.has(idx),
    touched: pressedSet.has(idx),
    value: pressedSet.has(idx) ? 1 : 0,
  }));
  return {
    index,
    id: 'Xbox Wireless Controller',
    mapping: 'standard',
    connected: true,
    buttons,
    axes: [0, 0, 0, 0],
    timestamp: 0,
  };
}

describe('input', () => {
  it('maps keyboard bindings from generated.input.bindings via actionAliases', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    const inputSource = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [],
    });

    const emitted: string[] = [];
    inputSource.on((action) => emitted.push(action));

    target.dispatch('keydown', makeKeyboardEvent('l', 'KeyL'));
    target.dispatch('keyup', makeKeyboardEvent('l', 'KeyL'));
    target.dispatch('keydown', makeKeyboardEvent(' ', 'Space'));
    target.dispatch('keyup', makeKeyboardEvent(' ', 'Space'));
    target.dispatch('keydown', makeKeyboardEvent('w', 'KeyW'));
    target.dispatch('keyup', makeKeyboardEvent('w', 'KeyW'));
    target.dispatch('keydown', makeKeyboardEvent('s', 'KeyS'));
    target.dispatch('keyup', makeKeyboardEvent('s', 'KeyS'));
    target.dispatch('keydown', makeKeyboardEvent('o', 'KeyO'));
    target.dispatch('keyup', makeKeyboardEvent('o', 'KeyO'));
    target.dispatch('keydown', makeKeyboardEvent('k', 'KeyK'));
    target.dispatch('keyup', makeKeyboardEvent('k', 'KeyK'));
    target.dispatch('keydown', makeKeyboardEvent('z', 'KeyZ'));
    target.dispatch('keyup', makeKeyboardEvent('z', 'KeyZ'));
    target.dispatch('keydown', makeKeyboardEvent('m', 'KeyM'));
    target.dispatch('keyup', makeKeyboardEvent('m', 'KeyM'));

    expect(emitted).toEqual([
      'confirm',
      'cancel',
      'up',
      'down',
      'detail',
      'bgToggle',
      'prevTab',
      'nextTab',
    ]);

    inputSource.dispose();
    clock.dispose();
  });

  it('emits on press and repeats held keys per generated.input.repeat frames', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    const inputSource = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [],
    });

    const events: Array<{ action: string; frame: number }> = [];
    inputSource.on((action) => events.push({ action, frame: clock.frame }));

    target.dispatch('keydown', makeKeyboardEvent('s', 'KeyS'));
    // Browser auto-repeat events must be ignored; clock drives repeat deterministically
    target.dispatch('keydown', makeKeyboardEvent('s', 'KeyS', { repeat: true }));
    expect(events).toEqual([{ action: 'down', frame: 0 }]);

    const initialDelay = generatedInput.repeat.keyLockFrame;
    const interval = generatedInput.repeat.listCursorSlideFrame;

    clock.step(initialDelay - 1);
    expect(events).toHaveLength(1);

    clock.step(1);
    expect(events).toEqual([
      { action: 'down', frame: 0 },
      { action: 'down', frame: initialDelay },
    ]);

    clock.step(interval - 1);
    expect(events).toHaveLength(2);

    clock.step(1);
    expect(events).toEqual([
      { action: 'down', frame: 0 },
      { action: 'down', frame: initialDelay },
      { action: 'down', frame: initialDelay + interval },
    ]);

    clock.step(interval);
    expect(events).toHaveLength(4);
    expect(events[3]).toEqual({ action: 'down', frame: initialDelay + interval * 2 });

    target.dispatch('keyup', makeKeyboardEvent('s', 'KeyS'));
    clock.step(initialDelay + interval * 2);
    expect(events).toHaveLength(4);

    inputSource.dispose();
    clock.dispose();
  });

  it('ignores actions during lock windows to prevent double navigation', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    const inputSource = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [],
    });

    const emitted: string[] = [];
    inputSource.on((action) => emitted.push(action));

    inputSource.lock(generatedInput.repeat.keyLockFrame);
    inputSource.inject('confirm');
    target.dispatch('keydown', makeKeyboardEvent('s', 'KeyS'));
    clock.step(generatedInput.repeat.keyLockFrame - 1);
    inputSource.inject('cancel');
    expect(emitted).toEqual([]);

    clock.step(1);
    inputSource.inject('confirm');
    expect(emitted).toEqual(['confirm']);

    inputSource.dispose();
    clock.dispose();
  });

  it('polls Gamepad API bindings and handles gamepadconnected/gamepaddisconnected without losing state', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    let pads: Array<ReturnType<typeof makeGamepad> | null> = [];

    const inputSource = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => pads as unknown as (Gamepad | null)[],
    });

    const emitted: Array<{ action: string; frame: number }> = [];
    inputSource.on((action) => emitted.push({ action, frame: clock.frame }));

    // Connect gamepad mid-session
    pads = [makeGamepad(0, [])];
    target.dispatch('gamepadconnected', { gamepad: pads[0] });
    clock.step(1);
    expect(emitted).toEqual([]);

    // Press A (bottom -> PM_RD -> confirm) and DPad Down (13 -> PM_LD -> down)
    pads = [makeGamepad(0, [0, 13])];
    clock.step(1);
    expect(emitted).toEqual([
      { action: 'confirm', frame: 2 },
      { action: 'down', frame: 2 },
    ]);

    // Disconnect while held -> releases cleanly without ghost repeats
    pads = [null];
    target.dispatch('gamepaddisconnected', { gamepad: makeGamepad(0, [0, 13]) });
    clock.step(generatedInput.repeat.keyLockFrame + generatedInput.repeat.listCursorSlideFrame * 2);
    expect(emitted).toHaveLength(2);

    // Reconnect and press B (1 -> PM_RR -> cancel)
    pads = [makeGamepad(0, [1])];
    target.dispatch('gamepadconnected', { gamepad: pads[0] });
    clock.step(1);
    expect(emitted).toHaveLength(3);
    expect(emitted[2].action).toBe('cancel');

    inputSource.dispose();
    clock.dispose();
  });
});
