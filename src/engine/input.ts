import { input as generatedInput } from '../generated';
import type { Clock } from './clock';

export type Action = string;

export type InputBindings = typeof generatedInput.bindings;
export type InputRepeatConfig = typeof generatedInput.repeat;

export interface InputSource {
  on(cb: (a: Action) => void): () => void;
  inject(a: Action): void;
  lock(frames: number): void;
  reset(): void;
  dispose(): void;
}

export interface InputOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  getGamepads?: () => ArrayLike<Gamepad | null>;
  actionAliases?: Record<string, string>;
}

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

  const listeners = new Set<(a: Action) => void>();
  const heldKeyboard = new Map<string, HeldState>();
  const heldGamepad = new Map<string, { padIndex: number; btnIndex: number; state: HeldState }>();
  const prevGamepadPressed = new Map<string, boolean>();

  let lockedUntilFrame = 0;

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

  // Build keyboard lookup table from extracted bindings.
  const keyboardEntries: KeyboardBindingEntry[] = [];
  for (const rows of Object.values(bindings.keyboard ?? {})) {
    for (const row of rows) {
      if ('action' in row && typeof row.key === 'string') {
        keyboardEntries.push({
          action: toCanonicalAction(row.action),
          keyTokens: normalizeUeKeyTokens(row.key),
          shift: Boolean(row.shift),
          ctrl: Boolean(row.ctrl),
          alt: Boolean(row.alt),
          cmd: Boolean(row.cmd),
        });
      }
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
    const matched: Action[] = [];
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
      matched.push(entry.action);
    }
    return matched;
  }

  const onKeyDown = (ev: Event): void => {
    const kev = ev as KeyboardEvent;
    if (kev.repeat || isLocked()) return;
    const actions = matchKeyboardActions(kev, true);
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
    const prefix = `${padIndex}:`;
    for (const key of [...prevGamepadPressed.keys()]) {
      if (key.startsWith(prefix)) {
        prevGamepadPressed.delete(key);
      }
    }
  }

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

      for (let btnIdx = 0; btnIdx < STANDARD_GAMEPAD_BUTTON_KEYS.length; btnIdx += 1) {
        const ueKey = STANDARD_GAMEPAD_BUTTON_KEYS[btnIdx];
        const mappedActions = gamepadButtonActions.get(ueKey);
        if (!mappedActions || mappedActions.length === 0) continue;

        const pressed = Boolean(pad.buttons[btnIdx]?.pressed);
        const stateKey = `${pad.index}:${btnIdx}`;
        const wasPressed = prevGamepadPressed.get(stateKey) ?? false;
        prevGamepadPressed.set(stateKey, pressed);

        if (pressed && !wasPressed) {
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
    heldKeyboard.clear();
    heldGamepad.clear();
    prevGamepadPressed.clear();
  }

  function on(cb: (a: Action) => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }

  function dispose(): void {
    unsubClock();
    if (target) {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('gamepadconnected', onGamepadConnected);
      target.removeEventListener('gamepaddisconnected', onGamepadDisconnected);
    }
    listeners.clear();
    reset();
  }

  return {
    on,
    inject,
    lock,
    reset,
    dispose,
  };
}
