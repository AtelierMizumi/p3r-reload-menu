import { describe, expect, it } from 'vitest';
import { input as generatedInput, meta } from '../../src/generated';
import { createClock } from '../../src/engine/clock';
import { createInput, detectGamepadBrand } from '../../src/engine/input';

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

function key(k: string, code = k) {
  let prevented = false;
  return {
    key: k,
    code,
    repeat: false,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    preventDefault: () => {
      prevented = true;
    },
    get defaultPrevented() {
      return prevented;
    },
  };
}

function setup() {
  const target = new SyntheticEventTarget();
  const clock = createClock('deterministic', meta.fps);
  const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
    target: target as unknown as Window,
    getGamepads: () => [],
  });
  const emitted: string[] = [];
  source.on((a) => emitted.push(a));
  return { target, clock, source, emitted };
}

describe('PC keyboard alias layer (BUG-INPUT-02)', () => {
  it('maps arrows, Enter, Escape, Backspace, Q, Tab, F and brackets to logical actions', () => {
    const { target, clock, source, emitted } = setup();
    const pairs: Array<[string, string]> = [
      ['ArrowUp', 'up'],
      ['ArrowDown', 'down'],
      ['ArrowLeft', 'left'],
      ['ArrowRight', 'right'],
      ['Enter', 'confirm'],
      ['Escape', 'cancel'],
      ['Backspace', 'cancel'],
      ['q', 'prevTab'],
      ['Tab', 'nextTab'],
      ['f', 'detail'],
      ['[', 'prevSubTab'],
      [']', 'nextSubTab'],
    ];
    for (const [k, expected] of pairs) {
      emitted.length = 0;
      target.dispatch('keydown', key(k));
      target.dispatch('keyup', key(k));
      expect(emitted, k).toEqual([expected]);
    }
    source.dispose();
    clock.dispose();
  });

  it('prevents browser defaults for keys it handles', () => {
    const { target, clock, source } = setup();
    const ev = key('ArrowDown');
    target.dispatch('keydown', ev);
    expect(ev.defaultPrevented).toBe(true);
    source.dispose();
    clock.dispose();
  });
});

describe('active input device tracking (BUG-INPUT-03)', () => {
  it('starts on gamepad (XSX default) and switches to kbm on the first keyboard event', () => {
    const { target, clock, source } = setup();
    const seen: string[] = [];
    source.onDeviceChange((d) => seen.push(d));
    expect(source.getActiveDevice()).toBe('gamepad');

    target.dispatch('keydown', key('Enter'));
    target.dispatch('keyup', key('Enter'));
    target.dispatch('keydown', key('Enter'));
    expect(source.getActiveDevice()).toBe('kbm');
    expect(seen).toEqual(['kbm']);

    source.dispose();
    clock.dispose();
  });

  it('switches back to gamepad when a gamepad button is pressed', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    let pressed = false;
    const pad = () => [
      {
        index: 0,
        connected: true,
        buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed && i === 0, touched: false, value: 0 })),
        axes: [0, 0, 0, 0],
      },
    ];
    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: pad as unknown as () => ArrayLike<Gamepad | null>,
    });
    target.dispatch('keydown', key('Enter'));
    expect(source.getActiveDevice()).toBe('kbm');
    pressed = true;
    clock.step(1);
    expect(source.getActiveDevice()).toBe('gamepad');
    source.dispose();
    clock.dispose();
  });

  it('detects Xbox, PS4, and PS5 gamepad brands from navigator.getGamepads ids and updates on switch', () => {
    expect(detectGamepadBrand('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xsx');
    expect(detectGamepadBrand('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('ps4');
    expect(detectGamepadBrand('Sony DualShock 4 Controller')).toBe('ps4');
    expect(detectGamepadBrand('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps5');
    expect(detectGamepadBrand('Sony Interactive Entertainment DualSense Edge')).toBe('ps5');

    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    let currentPad: { connected: boolean; index: number; id: string; buttons: Array<{ pressed: boolean }>; axes: number[] } | null = {
      connected: true,
      index: 0,
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
      axes: [0, 0, 0, 0],
    };

    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [currentPad] as unknown as ArrayLike<Gamepad | null>,
    });
    const deviceEvents: Array<{ device: string; brand: string }> = [];
    source.onDeviceChange((d, brand) => deviceEvents.push({ device: d, brand }));

    target.dispatch('keydown', { key: 'Enter', code: 'Enter', preventDefault: () => undefined });
    expect(source.getActiveDevice()).toBe('kbm');

    // Press Circle / FaceButton_Right (index 1) on PS5 DualSense
    currentPad.buttons[1] = { pressed: true };
    clock.step(1);
    expect(source.getActiveDevice()).toBe('gamepad');
    expect(source.getActiveGamepadBrand()).toBe('ps5');
    expect(deviceEvents.at(-1)).toEqual({ device: 'gamepad', brand: 'ps5' });

    // Switch mid-session to PS4 DualShock 4 and press Cross / FaceButton_Bottom (index 0)
    currentPad = {
      connected: true,
      index: 0,
      id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
      buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 })),
      axes: [0, 0, 0, 0],
    };
    clock.step(1);
    expect(source.getActiveGamepadBrand()).toBe('ps4');
    expect(deviceEvents.at(-1)).toEqual({ device: 'gamepad', brand: 'ps4' });

    source.dispose();
    clock.dispose();
  });

  it('polls Left Stick axes with deadzone and held repeat intervals', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    const pad = {
      connected: true,
      index: 0,
      id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
      axes: [0, 0, 0, 0],
    };
    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [pad] as unknown as ArrayLike<Gamepad | null>,
    });
    const emitted: string[] = [];
    source.on((a) => emitted.push(a));

    // Sub-deadzone stick drift does not emit or switch device
    target.dispatch('keydown', { key: 'Enter', code: 'Enter', preventDefault: () => undefined });
    target.dispatch('keyup', { key: 'Enter', code: 'Enter', preventDefault: () => undefined });
    emitted.length = 0;
    pad.axes = [0.25, -0.3, 0, 0];
    clock.step(1);
    expect(emitted).toEqual([]);
    expect(source.getActiveDevice()).toBe('kbm');

    // Push Left Stick down past deadzone (+0.85) -> emits 'down' and switches to gamepad
    pad.axes = [0, 0.85, 0, 0];
    clock.step(1);
    expect(emitted).toEqual(['down']);
    expect(source.getActiveDevice()).toBe('gamepad');

    // Hold stick down past initialDelay + repeatInterval -> repeats 'down'
    const initialDelay = Math.max(1, generatedInput.repeat.keyLockFrame);
    const repeatInterval = Math.max(1, generatedInput.repeat.listCursorSlideFrame);
    clock.step(initialDelay);
    expect(emitted).toEqual(['down', 'down']);
    clock.step(repeatInterval);
    expect(emitted).toEqual(['down', 'down', 'down']);

    // Release stick to neutral, then push left (-0.8) -> emits 'left'
    pad.axes = [0, 0, 0, 0];
    clock.step(1);
    pad.axes = [-0.8, 0, 0, 0];
    clock.step(1);
    expect(emitted.at(-1)).toBe('left');

    source.dispose();
    clock.dispose();
  });
});

describe('pointer layer (BUG-INPUT-01)', () => {
  it('right-click (contextmenu) emits cancel and suppresses the native menu', () => {
    const { target, clock, source, emitted } = setup();
    const ev = key('contextmenu');
    target.dispatch('contextmenu', ev);
    expect(emitted).toEqual(['cancel']);
    expect(ev.defaultPrevented).toBe(true);
    source.dispose();
    clock.dispose();
  });

  it('wheel emits up/down by direction and suppresses page scroll', () => {
    const { target, clock, source, emitted } = setup();
    const down = { deltaY: 1, preventDefault: () => undefined };
    const up = { deltaY: -1, preventDefault: () => undefined };
    target.dispatch('wheel', down);
    target.dispatch('wheel', down);
    expect(emitted).toEqual(['down']);
    for (let i = 0; i < meta.fps; i += 1) clock.step(1);
    target.dispatch('wheel', up);
    expect(emitted).toEqual(['down', 'up']);
    source.dispose();
    clock.dispose();
  });

  it('forwards pointer positions converted to 1920x1080 logical coordinates', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('deterministic', meta.fps);
    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [],
      toLogical: (cx: number, cy: number) => ({ x: cx * 2, y: cy * 2 }),
    });
    const points: Array<{ type: string; x: number; y: number }> = [];
    source.onPointer((p) => points.push(p));
    target.dispatch('pointermove', { clientX: 10, clientY: 20, button: 0 });
    target.dispatch('pointerdown', { clientX: 30, clientY: 40, button: 0 });
    // Right-click (button 2) must NOT emit a left-click PointerInput down event
    target.dispatch('pointerdown', { clientX: 50, clientY: 60, button: 2 });
    expect(points).toEqual([
      { type: 'move', x: 20, y: 40 },
      { type: 'down', x: 60, y: 80 },
    ]);
    expect(source.getActiveDevice()).toBe('kbm');
    source.dispose();
    clock.dispose();
  });

  it('applies Desktop PC bindings in realtime mode (Space confirm, Q/E tabs, R option, Z/C subtabs, V bgToggle) without Space=cancel trap', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('realtime', meta.fps);
    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      getGamepads: () => [],
    });
    const emitted: string[] = [];
    source.on((a) => emitted.push(a));

    const pairs: Array<[string, string, string]> = [
      [' ', 'Space', 'confirm'],
      ['Enter', 'Enter', 'confirm'],
      ['Escape', 'Escape', 'cancel'],
      ['Backspace', 'Backspace', 'cancel'],
      ['q', 'KeyQ', 'prevTab'],
      ['e', 'KeyE', 'nextTab'],
      ['f', 'KeyF', 'detail'],
      ['r', 'KeyR', 'option'],
      ['z', 'KeyZ', 'prevSubTab'],
      ['c', 'KeyC', 'nextSubTab'],
      ['v', 'KeyV', 'bgToggle'],
    ];
    for (const [k, code, expected] of pairs) {
      emitted.length = 0;
      target.dispatch('keydown', key(k, code));
      target.dispatch('keyup', key(k, code));
      expect(emitted, `${k} (${code})`).toEqual([expected]);
    }
    source.dispose();
    clock.dispose();
  });

  it('enforces >= 4px pointer movement deadzone and canvasElement isolation', () => {
    const target = new SyntheticEventTarget();
    const clock = createClock('realtime', meta.fps);
    const fakeCanvas = { id: 'p3r-canvas' } as unknown as EventTarget;
    const fakeDrawer = { id: 'p3r-playground-drawer' } as unknown as EventTarget;
    const source = createInput(generatedInput.bindings, generatedInput.repeat, clock, {
      target: target as unknown as Window,
      canvasElement: fakeCanvas,
      pointerDeadzonePx: 4,
      getGamepads: () => [],
    });
    const actions: string[] = [];
    const points: Array<{ type: string; x: number; y: number }> = [];
    source.on((a) => actions.push(a));
    source.onPointer((p) => points.push(p));

    // Events targeting #p3r-playground-drawer are ignored completely
    target.dispatch('pointerdown', { target: fakeDrawer, clientX: 100, clientY: 100, button: 0 });
    target.dispatch('contextmenu', { target: fakeDrawer, preventDefault: () => undefined });
    target.dispatch('wheel', { target: fakeDrawer, deltaY: 100, preventDefault: () => undefined });
    expect(actions).toEqual([]);
    expect(points).toEqual([]);
    expect(source.getActiveDevice()).toBe('gamepad');

    // Sub-4px jitter on canvas does not steal device or emit move
    target.dispatch('pointermove', { target: fakeCanvas, clientX: 200, clientY: 200, movementX: 1, movementY: 0 });
    target.dispatch('pointermove', { target: fakeCanvas, clientX: 202, clientY: 201, movementX: 2, movementY: 1 });
    expect(points).toEqual([]);
    expect(source.getActiveDevice()).toBe('gamepad');

    // >= 4px movement switches device to kbm and emits move
    target.dispatch('pointermove', { target: fakeCanvas, clientX: 206, clientY: 200, movementX: 4, movementY: -1 });
    expect(points).toEqual([{ type: 'move', x: 206, y: 200 }]);
    expect(source.getActiveDevice()).toBe('kbm');

    source.dispose();
    clock.dispose();
  });
});
