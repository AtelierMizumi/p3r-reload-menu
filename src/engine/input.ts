import { input as generatedInput, measurements } from '../generated';
import type { Clock } from './clock';

export type Action = string;

export type InputBindings = typeof generatedInput.bindings;
export type InputRepeatConfig = typeof generatedInput.repeat;

export type InputDevice = 'kbm' | 'gamepad';
export type GamepadBrand = 'xsx' | 'ps4' | 'ps5';

export function detectGamepadBrand(id: string | undefined | null): GamepadBrand {
  const s = (id ?? '').toLowerCase();
  if (!s) return 'xsx';
  // Sony DualSense / DualSense Edge (Vendor 054c, Products 0ce6 / 0df2)
  if (
    s.includes('dualsense') ||
    s.includes('ps5') ||
    (s.includes('054c') && (s.includes('0ce6') || s.includes('0df2')))
  ) {
    return 'ps5';
  }
  // Sony DualShock 4 (Vendor 054c, Products 05c4 / 09cc / 0ba0) or generic Sony Wireless Controller
  if (
    s.includes('dualshock') ||
    s.includes('ps4') ||
    s.includes('playstation') ||
    s.includes('054c') ||
    s.includes('sony')
  ) {
    return 'ps4';
  }
  return 'xsx';
}

export interface PointerInput {
  type: 'move' | 'down';
  /** Logical 1920x1080 coordinates (via InputOptions.toLogical). */
  x: number;
  y: number;
}

export interface InputSource {
  on(cb: (a: Action) => void): () => void;
  onDeviceChange(cb: (d: InputDevice, brand: GamepadBrand) => void): () => void;
  onPointer(cb: (p: PointerInput) => void): () => void;
  getActiveDevice(): InputDevice;
  getActiveGamepadBrand(): GamepadBrand;
  inject(a: Action): void;
  lock(frames: number): void;
  reset(): void;
  dispose(): void;
}

export interface InputOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  /** Optional canvas element to strictly isolate pointer, wheel, and contextmenu events. */
  canvasElement?: EventTarget | null;
  /** Minimum pointer movement in CSS pixels required before emitting hover/device change. */
  pointerDeadzonePx?: number;
  /** Use Web PC Binding overrides (defaults to true in realtime mode, false in deterministic replay). */
  desktopPcBindings?: boolean;
  getGamepads?: () => ArrayLike<Gamepad | null>;
  actionAliases?: Record<string, string>;
  /** Maps client (viewport) pixels to logical 1920x1080 coordinates. */
  toLogical?: (clientX: number, clientY: number) => { x: number; y: number };
}

/**
 * Deterministic Replay fallback aliases layered on top of raw UE bindings.
 */
const REPLAY_PC_KEY_ALIASES: ReadonlyArray<{ key: string; action: string }> = [
  { key: 'ArrowUp', action: 'up' },
  { key: 'ArrowDown', action: 'down' },
  { key: 'ArrowLeft', action: 'left' },
  { key: 'ArrowRight', action: 'right' },
  { key: 'Enter', action: 'confirm' },
  { key: 'Escape', action: 'cancel' },
  { key: 'Backspace', action: 'cancel' },
  { key: 'q', action: 'prevTab' },
  { key: 'Tab', action: 'nextTab' },
  { key: 'f', action: 'detail' },
  { key: '[', action: 'prevSubTab' },
  { key: ']', action: 'nextSubTab' },
];

/**
 * Ergonomic Desktop PC Bindings active in Realtime Mode (ADR 0007 / Deviation D5).
 * Removes raw UE debug traps (`SpaceBar -> cancel`, `E -> option`, `Z -> prevTab`).
 */
const REALTIME_DESKTOP_KEY_ALIASES: ReadonlyArray<{ tokens: readonly string[]; action: string }> = [
  { tokens: ['w', 'keyw', 'arrowup'], action: 'up' },
  { tokens: ['s', 'keys', 'arrowdown'], action: 'down' },
  { tokens: ['a', 'keya', 'arrowleft'], action: 'left' },
  { tokens: ['d', 'keyd', 'arrowright'], action: 'right' },
  { tokens: ['enter', 'numpadenter', ' ', 'space', 'spacebar', 'l', 'keyl'], action: 'confirm' },
  { tokens: ['escape', 'backspace'], action: 'cancel' },
  { tokens: ['q', 'keyq'], action: 'prevTab' },
  { tokens: ['e', 'keye', 'tab', 'm', 'keym'], action: 'nextTab' },
  { tokens: ['f', 'keyf', 'o', 'keyo'], action: 'detail' },
  { tokens: ['r', 'keyr'], action: 'option' },
  { tokens: ['z', 'keyz', '[', 'bracketleft'], action: 'prevSubTab' },
  { tokens: ['c', 'keyc', ']', 'bracketright'], action: 'nextSubTab' },
  { tokens: ['v', 'keyv', 'k', 'keyk'], action: 'bgToggle' },
];

/** Raw UE keys suppressed in Realtime Mode so Desktop PC Bindings do not double-fire conflicting actions. */
const REALTIME_SUPPRESSED_UE_KEYS = new Set(['SpaceBar', 'E', 'Z']);

// Standard W3C Gamepad button indices (Xbox layout per Spec R2), aligned to UE Gamepad_* names.
const STANDARD_GAMEPAD_BUTTON_KEYS = [
  'Gamepad_FaceButton_Bottom',
  'Gamepad_FaceButton_Right',
  'Gamepad_FaceButton_Left',
  'Gamepad_FaceButton_Top',
  'Gamepad_LeftShoulder',
  'Gamepad_RightShoulder',
  'Gamepad_LeftTrigger',
  'Gamepad_RightTrigger',
  'Gamepad_Special_Left',
  'Gamepad_Special_Right',
  'Gamepad_LeftThumbstick',
  'Gamepad_RightThumbstick',
  'Gamepad_DPad_Up',
  'Gamepad_DPad_Down',
  'Gamepad_DPad_Left',
  'Gamepad_DPad_Right',
] as const;

const SPECIAL_KEYBOARD_ALIASES: Record<string, string[]> = {
  SpaceBar: [' ', 'Space', 'Spacebar', 'SpaceBar'],
  Comma: [',', 'Comma'],
  Period: ['.', 'Period'],
};

function getDefaultDeadzonePx(): number {
  const meas = measurements['root-layout'] as
    | { readonly runtime?: { readonly pointerDeadzonePx?: number } }
    | undefined;
  return meas?.runtime?.pointerDeadzonePx ?? 4;
}

function buildReverseAliases(aliases: Record<string, string>): Map<string, string> {
  const reverse = new Map<string, string>();
  for (const [logical, raw] of Object.entries(aliases)) {
    // Prefer 'detail' over 'menuOpen' for PM_RU while inside Camp Menu.
    if (!reverse.has(raw) || logical === 'detail') {
      reverse.set(raw, logical);
    }
  }
  return reverse;
}

function normalizeUeKeyTokens(ueKey: string): Set<string> {
  const tokens = new Set<string>();
  const special = SPECIAL_KEYBOARD_ALIASES[ueKey];
  if (special) {
    for (const s of special) {
      tokens.add(s.toLowerCase());
    }
    return tokens;
  }
  if (ueKey.length === 1) {
    const upper = ueKey.toUpperCase();
    tokens.add(upper.toLowerCase());
    tokens.add(`key${upper}`.toLowerCase());
    return tokens;
  }
  tokens.add(ueKey.toLowerCase());
  return tokens;
}

interface KeyboardBindingEntry {
  action: string;
  keyTokens: Set<string>;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  cmd: boolean;
}

interface HeldState {
  nextRepeatFrame: number;
}

function getDefaultStickDeadzone(): number {
  const meas = measurements['root-layout'] as
    | { readonly runtime?: { readonly stickDeadzone?: number } }
    | undefined;
  return meas?.runtime?.stickDeadzone ?? 1 / 2;
}

const LEFT_STICK_DIRECTIONS: ReadonlyArray<{
  readonly key: string;
  readonly axis: 0 | 1;
  readonly sign: 1 | -1;
  readonly action: Action;
}> = [
  { key: 'stick_up', axis: 1, sign: -1, action: 'up' },
  { key: 'stick_down', axis: 1, sign: 1, action: 'down' },
  { key: 'stick_left', axis: 0, sign: -1, action: 'left' },
  { key: 'stick_right', axis: 0, sign: 1, action: 'right' },
];

// Non-passive so preventDefault() on wheel is honoured (Chrome treats window wheel listeners as passive by default).
const WHEEL_LISTENER_OPTIONS: AddEventListenerOptions = { passive: false };

export function createInput(
  bindings: InputBindings,
  repeat: InputRepeatConfig,
  clock: Clock,
  options: InputOptions = {},
): InputSource {
  const aliases = options.actionAliases ?? generatedInput.actionAliases;
  const reverseAliases = buildReverseAliases(aliases);
  const initialDelay = Math.max(1, repeat.keyLockFrame);
  const repeatInterval = Math.max(1, repeat.listCursorSlideFrame);
  const desktopPcMode = options.desktopPcBindings ?? clock.mode === 'realtime';
  const deadzonePx =
    options.pointerDeadzonePx !== undefined
      ? options.pointerDeadzonePx
      : clock.mode === 'realtime'
        ? getDefaultDeadzonePx()
        : 0;
  const canvasElement = options.canvasElement ?? null;

  const listeners = new Set<(a: Action) => void>();
  const heldKeyboard = new Map<string, HeldState>();
  const heldGamepad = new Map<string, { padIndex: number; btnIndex: number; state: HeldState }>();
  const heldStick = new Map<string, { padIndex: number; action: Action; state: HeldState }>();
  const prevGamepadPressed = new Map<string, boolean>();
  const prevStickPressed = new Map<string, boolean>();

  let lockedUntilFrame = 0;
  // Starts as gamepad to match the XSX glyph default; the first keyboard/pointer event switches it.
  let activeDevice: InputDevice = 'gamepad';
  let activeGamepadBrand: GamepadBrand = 'xsx';
  let pointerAnchorClient: { x: number; y: number } | null = null;
  const deviceListeners = new Set<(d: InputDevice, brand: GamepadBrand) => void>();
  const pointerListeners = new Set<(p: PointerInput) => void>();
  const toLogical = options.toLogical ?? ((cx: number, cy: number) => ({ x: cx, y: cy }));

  function setDevice(next: InputDevice, nextBrand: GamepadBrand = activeGamepadBrand): void {
    if (next === activeDevice && nextBrand === activeGamepadBrand) return;
    activeDevice = next;
    activeGamepadBrand = nextBrand;
    for (const cb of [...deviceListeners]) cb(next, nextBrand);
  }

  function emitPointer(p: PointerInput): void {
    for (const cb of [...pointerListeners]) cb(p);
  }

  function toCanonicalAction(rawOrLogical: string): Action {
    return reverseAliases.get(rawOrLogical) ?? rawOrLogical;
  }

  function isLocked(): boolean {
    return clock.frame < lockedUntilFrame;
  }

  function emit(action: Action): void {
    const canonical = toCanonicalAction(action);
    for (const cb of [...listeners]) {
      if (listeners.has(cb)) {
        cb(canonical);
      }
    }
  }

  function tryEmit(action: Action): void {
    if (isLocked()) return;
    emit(action);
  }

  const desktopOverrideTokens = new Set<string>(
    REALTIME_DESKTOP_KEY_ALIASES.flatMap((entry) => entry.tokens),
  );

  // Build keyboard lookup table from extracted bindings.
  const keyboardEntries: KeyboardBindingEntry[] = [];
  for (const rows of Object.values(bindings.keyboard ?? {})) {
    for (const row of rows) {
      if ('action' in row && typeof row.key === 'string') {
        const rowTokens = normalizeUeKeyTokens(row.key);
        if (desktopPcMode) {
          let overridden = REALTIME_SUPPRESSED_UE_KEYS.has(row.key);
          if (!overridden) {
            for (const tok of rowTokens) {
              if (desktopOverrideTokens.has(tok)) {
                overridden = true;
                break;
              }
            }
          }
          if (overridden) {
            continue;
          }
        }
        keyboardEntries.push({
          action: toCanonicalAction(row.action),
          keyTokens: rowTokens,
          shift: Boolean(row.shift),
          ctrl: Boolean(row.ctrl),
          alt: Boolean(row.alt),
          cmd: Boolean(row.cmd),
        });
      }
    }
  }

  if (desktopPcMode) {
    for (const entry of REALTIME_DESKTOP_KEY_ALIASES) {
      keyboardEntries.push({
        action: toCanonicalAction(entry.action),
        keyTokens: new Set(entry.tokens),
        shift: false,
        ctrl: false,
        alt: false,
        cmd: false,
      });
    }
  } else {
    for (const alias of REPLAY_PC_KEY_ALIASES) {
      keyboardEntries.push({
        action: toCanonicalAction(alias.action),
        keyTokens: new Set([alias.key.toLowerCase()]),
        shift: false,
        ctrl: false,
        alt: false,
        cmd: false,
      });
    }
  }

  // Build gamepad button lookup from extracted bindings.
  const gamepadButtonActions = new Map<string, Action[]>();
  for (const rows of Object.values(bindings.gamepad ?? {})) {
    for (const row of rows) {
      if ('action' in row && typeof row.key === 'string') {
        const existing = gamepadButtonActions.get(row.key) ?? [];
        existing.push(toCanonicalAction(row.action));
        gamepadButtonActions.set(row.key, existing);
      }
    }
  }

  function matchKeyboardActions(ev: KeyboardEvent, checkModifiers: boolean): Action[] {
    const keyToken = typeof ev.key === 'string' ? ev.key.toLowerCase() : '';
    const codeToken = typeof ev.code === 'string' ? ev.code.toLowerCase() : '';
    const matched = new Set<Action>();
    for (const entry of keyboardEntries) {
      if (!entry.keyTokens.has(keyToken) && !entry.keyTokens.has(codeToken)) {
        continue;
      }
      if (checkModifiers) {
        if (
          Boolean(ev.shiftKey) !== entry.shift ||
          Boolean(ev.ctrlKey) !== entry.ctrl ||
          Boolean(ev.altKey) !== entry.alt ||
          Boolean(ev.metaKey) !== entry.cmd
        ) {
          continue;
        }
      }
      matched.add(entry.action);
    }
    return [...matched];
  }

  function isPointerEventOnCanvas(ev: Event): boolean {
    if (!canvasElement) return true;
    if (!ev.target) return true;
    return ev.target === canvasElement;
  }

  const onKeyDown = (ev: Event): void => {
    const kev = ev as KeyboardEvent;
    setDevice('kbm');
    const actions = matchKeyboardActions(kev, true);
    if (actions.length > 0) kev.preventDefault();
    if (kev.repeat || isLocked()) return;
    for (const action of actions) {
      if (!heldKeyboard.has(action)) {
        heldKeyboard.set(action, { nextRepeatFrame: clock.frame + initialDelay });
        emit(action);
      }
    }
  };

  const onKeyUp = (ev: Event): void => {
    const kev = ev as KeyboardEvent;
    const actions = matchKeyboardActions(kev, false);
    if (actions.length > 0) kev.preventDefault();
    for (const action of actions) {
      heldKeyboard.delete(action);
    }
  };

  function clearGamepadState(padIndex: number): void {
    for (const [k, entry] of [...heldGamepad.entries()]) {
      if (entry.padIndex === padIndex) {
        heldGamepad.delete(k);
      }
    }
    for (const [k, entry] of [...heldStick.entries()]) {
      if (entry.padIndex === padIndex) {
        heldStick.delete(k);
      }
    }
    const prefix = `${padIndex}:`;
    for (const key of [...prevGamepadPressed.keys()]) {
      if (key.startsWith(prefix)) {
        prevGamepadPressed.delete(key);
      }
    }
    for (const key of [...prevStickPressed.keys()]) {
      if (key.startsWith(prefix)) {
        prevStickPressed.delete(key);
      }
    }
  }

  const onPointerMove = (ev: Event): void => {
    if (!isPointerEventOnCanvas(ev)) return;
    const pev = ev as PointerEvent;
    const cx = pev.clientX ?? 0;
    const cy = pev.clientY ?? 0;

    if (deadzonePx > 0) {
      if (pointerAnchorClient === null) {
        pointerAnchorClient = { x: cx, y: cy };
        const moveMag = Math.hypot(pev.movementX ?? 0, pev.movementY ?? 0);
        if (moveMag < deadzonePx) {
          return;
        }
      } else {
        const dist = Math.hypot(cx - pointerAnchorClient.x, cy - pointerAnchorClient.y);
        if (dist < deadzonePx) {
          return;
        }
        pointerAnchorClient = { x: cx, y: cy };
      }
    }

    setDevice('kbm');
    const p = toLogical(cx, cy);
    emitPointer({ type: 'move', x: p.x, y: p.y });
  };

  const onPointerDown = (ev: Event): void => {
    if (!isPointerEventOnCanvas(ev)) return;
    const pev = ev as PointerEvent;
    if (typeof pev.button === 'number' && pev.button !== 0) return;
    pointerAnchorClient = { x: pev.clientX ?? 0, y: pev.clientY ?? 0 };
    setDevice('kbm');
    const p = toLogical(pev.clientX, pev.clientY);
    emitPointer({ type: 'down', x: p.x, y: p.y });
  };

  const onContextMenu = (ev: Event): void => {
    if (!isPointerEventOnCanvas(ev)) return;
    ev.preventDefault();
    setDevice('kbm');
    tryEmit('cancel');
  };

  // Trackpads fire dozens of wheel events per gesture: allow one list step per cursor-slide interval.
  let lastWheelStepFrame = Number.NEGATIVE_INFINITY;
  const onWheel = (ev: Event): void => {
    if (!isPointerEventOnCanvas(ev)) return;
    const wev = ev as WheelEvent;
    ev.preventDefault();
    setDevice('kbm');
    if (clock.frame - lastWheelStepFrame < repeatInterval) return;
    if (wev.deltaY > 0) {
      lastWheelStepFrame = clock.frame;
      tryEmit('down');
    } else if (wev.deltaY < 0) {
      lastWheelStepFrame = clock.frame;
      tryEmit('up');
    }
  };

  const onGamepadConnected = (ev: Event): void => {
    const gev = ev as GamepadEvent;
    if (gev.gamepad && typeof gev.gamepad.index === 'number') {
      clearGamepadState(gev.gamepad.index);
    }
  };

  const onGamepadDisconnected = (ev: Event): void => {
    const gev = ev as GamepadEvent;
    if (gev.gamepad && typeof gev.gamepad.index === 'number') {
      clearGamepadState(gev.gamepad.index);
    }
  };

  const target =
    options.target !== undefined
      ? options.target
      : typeof window !== 'undefined'
        ? window
        : null;

  if (target) {
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('gamepadconnected', onGamepadConnected);
    target.addEventListener('gamepaddisconnected', onGamepadDisconnected);
    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerdown', onPointerDown);
    target.addEventListener('contextmenu', onContextMenu);
    target.addEventListener('wheel', onWheel, WHEEL_LISTENER_OPTIONS);
  }

  function pollGamepads(frame: number): void {
    const getter =
      options.getGamepads ??
      (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? () => navigator.getGamepads()
        : null);
    if (!getter) return;

    const pads = getter();
    if (!pads) return;

    for (let padIdx = 0; padIdx < pads.length; padIdx += 1) {
      const pad = pads[padIdx];
      if (!pad || !pad.connected) continue;
      const brand = detectGamepadBrand(pad.id);

      for (let btnIdx = 0; btnIdx < STANDARD_GAMEPAD_BUTTON_KEYS.length; btnIdx += 1) {
        const ueKey = STANDARD_GAMEPAD_BUTTON_KEYS[btnIdx];
        const mappedActions = gamepadButtonActions.get(ueKey);
        if (!mappedActions || mappedActions.length === 0) continue;

        const pressed = Boolean(pad.buttons[btnIdx]?.pressed);
        const stateKey = `${pad.index}:${btnIdx}`;
        const wasPressed = prevGamepadPressed.get(stateKey) ?? false;
        prevGamepadPressed.set(stateKey, pressed);

        if (pressed && !wasPressed) {
          setDevice('gamepad', brand);
          if (!isLocked()) {
            for (const action of mappedActions) {
              const heldKey = `${stateKey}:${action}`;
              heldGamepad.set(heldKey, {
                padIndex: pad.index,
                btnIndex: btnIdx,
                state: { nextRepeatFrame: frame + initialDelay },
              });
              emit(action);
            }
          }
        } else if (!pressed && wasPressed) {
          for (const action of mappedActions) {
            heldGamepad.delete(`${stateKey}:${action}`);
          }
        }
      }

      const stickDeadzone = getDefaultStickDeadzone();
      const axes = pad.axes ?? [];
      for (const dir of LEFT_STICK_DIRECTIONS) {
        const val = axes[dir.axis] ?? 0;
        const pressed = dir.sign > 0 ? val >= stickDeadzone : val <= -stickDeadzone;
        const stateKey = `${pad.index}:${dir.key}`;
        const wasPressed = prevStickPressed.get(stateKey) ?? false;
        prevStickPressed.set(stateKey, pressed);

        if (pressed && !wasPressed) {
          setDevice('gamepad', brand);
          if (!isLocked()) {
            heldStick.set(stateKey, {
              padIndex: pad.index,
              action: dir.action,
              state: { nextRepeatFrame: frame + initialDelay },
            });
            emit(dir.action);
          }
        } else if (!pressed && wasPressed) {
          heldStick.delete(stateKey);
        }
      }
    }
  }

  const unsubClock = clock.onFrame((frame) => {
    pollGamepads(frame);

    for (const [action, held] of heldKeyboard.entries()) {
      if (frame >= held.nextRepeatFrame) {
        held.nextRepeatFrame = frame + repeatInterval;
        tryEmit(action);
      }
    }

    for (const entry of heldGamepad.values()) {
      if (frame >= entry.state.nextRepeatFrame) {
        entry.state.nextRepeatFrame = frame + repeatInterval;
        const padActions = gamepadButtonActions.get(
          STANDARD_GAMEPAD_BUTTON_KEYS[entry.btnIndex] ?? '',
        );
        if (padActions) {
          for (const action of padActions) {
            tryEmit(action);
          }
        }
      }
    }

    for (const entry of heldStick.values()) {
      if (frame >= entry.state.nextRepeatFrame) {
        entry.state.nextRepeatFrame = frame + repeatInterval;
        tryEmit(entry.action);
      }
    }
  });

  function lock(frames: number): void {
    if (frames <= 0) return;
    lockedUntilFrame = Math.max(lockedUntilFrame, clock.frame + frames);
  }

  function inject(action: Action): void {
    tryEmit(action);
  }

  function reset(): void {
    lockedUntilFrame = 0;
    pointerAnchorClient = null;
    heldKeyboard.clear();
    heldGamepad.clear();
    heldStick.clear();
    prevGamepadPressed.clear();
    prevStickPressed.clear();
  }

  function on(cb: (a: Action) => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }

  function onDeviceChange(cb: (d: InputDevice, brand: GamepadBrand) => void): () => void {
    deviceListeners.add(cb);
    return () => {
      deviceListeners.delete(cb);
    };
  }

  function onPointer(cb: (p: PointerInput) => void): () => void {
    pointerListeners.add(cb);
    return () => {
      pointerListeners.delete(cb);
    };
  }

  function getActiveDevice(): InputDevice {
    return activeDevice;
  }

  function getActiveGamepadBrand(): GamepadBrand {
    return activeGamepadBrand;
  }

  function dispose(): void {
    unsubClock();
    if (target) {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('gamepadconnected', onGamepadConnected);
      target.removeEventListener('gamepaddisconnected', onGamepadDisconnected);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('contextmenu', onContextMenu);
      target.removeEventListener('wheel', onWheel);
    }
    listeners.clear();
    deviceListeners.clear();
    pointerListeners.clear();
    reset();
  }

  return {
    on,
    onDeviceChange,
    onPointer,
    getActiveDevice,
    getActiveGamepadBrand,
    inject,
    lock,
    reset,
    dispose,
  };
}
