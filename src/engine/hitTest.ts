import type { Action, PointerInput } from './input';

export type HitBounds =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  | { readonly kind: 'poly'; readonly points: readonly number[] };

export interface HitHandlers {
  readonly onHover?: (frame: number) => boolean | void;
  readonly onClick?: (frame: number) => boolean | void;
}

export interface HitRegion extends HitHandlers {
  readonly id: string;
  readonly bounds: HitBounds;
}

export interface HitRegionRegistry {
  clear(): void;
  size(): number;
  add(region: HitRegion): void;
  addRect(id: string, x: number, y: number, w: number, h: number, handlers: HitHandlers): void;
  addPoly(id: string, points: readonly number[], handlers: HitHandlers): void;
  hitTest(x: number, y: number): HitRegion | null;
  handlePointer(ev: PointerInput, frame: number): boolean;
}

/** Return true if (px, py) lies inside the axis-aligned rectangle [x, x+w] x [y, y+h]. */
export function pointInRect(px: number, py: number, x: number, y: number, w: number, h: number): boolean {
  return w > 0 && h > 0 && px >= x && px <= x + w && py >= y && py <= y + h;
}

/** Return true if (px, py) lies inside a 2D polygon defined by flat [x0, y0, x1, y1, ...] points. */
export function pointInPolygon(px: number, py: number, points: readonly number[]): boolean {
  const count = Math.floor(points.length / 2);
  if (count < 3) return false;
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const xi = points[i * 2] ?? 0;
    const yi = points[i * 2 + 1] ?? 0;
    const xj = points[j * 2] ?? 0;
    const yj = points[j * 2 + 1] ?? 0;
    const crosses = (yi > py) !== (yj > py);
    if (crosses) {
      const xHit = ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (px < xHit) inside = !inside;
    }
  }
  return inside;
}

function hitBounds(px: number, py: number, bounds: HitBounds): boolean {
  if (bounds.kind === 'rect') {
    return pointInRect(px, py, bounds.x, bounds.y, bounds.w, bounds.h);
  }
  return pointInPolygon(px, py, bounds.points);
}

/** Create a per-frame 2D hit-region registry supporting top-most priority hover and click dispatch. */
export function createHitRegionRegistry(): HitRegionRegistry {
  const regions: HitRegion[] = [];

  function clear(): void {
    regions.length = 0;
  }

  function add(region: HitRegion): void {
    regions.push(region);
  }

  function addRect(id: string, x: number, y: number, w: number, h: number, handlers: HitHandlers): void {
    regions.push({ id, bounds: { kind: 'rect', x, y, w, h }, ...handlers });
  }

  function addPoly(id: string, points: readonly number[], handlers: HitHandlers): void {
    regions.push({ id, bounds: { kind: 'poly', points }, ...handlers });
  }

  function hitTest(x: number, y: number): HitRegion | null {
    for (let i = regions.length - 1; i >= 0; i -= 1) {
      const r = regions[i];
      if (r && hitBounds(x, y, r.bounds)) {
        return r;
      }
    }
    return null;
  }

  function handlePointer(ev: PointerInput, frame: number): boolean {
    const hit = hitTest(ev.x, ev.y);
    if (!hit) return false;
    if (ev.type === 'move') {
      const res = hit.onHover?.(frame);
      return res !== false;
    }
    const res = hit.onClick?.(frame);
    return res !== false;
  }

  return {
    clear,
    size: () => regions.length,
    add,
    addRect,
    addPoly,
    hitTest,
    handlePointer,
  };
}

/**
 * Dispatch an action from a pointer click: injects through `app.input` when
 * available in live runtime, or falls back directly to `onAction` and
 * `app.fsm.dispatch` in headless unit tests.
 */
export function triggerScreenAction(
  app: {
    readonly input?: { inject(action: Action): void };
    readonly fsm?: { dispatch(action: Action): boolean };
  } | null,
  onAction: ((action: Action, frame: number) => boolean | void) | undefined,
  action: Action,
  frame: number,
): void {
  if (app?.input) {
    app.input.inject(action);
    return;
  }
  const handled = onAction?.(action, frame);
  if (handled !== true) {
    app?.fsm?.dispatch(action);
  }
}

/** Play the cursor hover SFX once when pointer hover moves selection in realtime mode. */
export function notifyHoverSelectionChange(
  app:
    | {
        readonly clock?: { readonly mode: string };
        readonly audio?: { play(cueId: string | number, frame: number): void };
      }
    | null,
  frame: number,
): void {
  if (app?.clock?.mode === 'realtime') {
    app.audio?.play('0', frame);
  }
}

/** Play a realtime UI cue directly when a pointer click changes state without app.input.inject(). */
export function notifyRealtimeCue(
  app:
    | {
        readonly clock?: { readonly mode: string };
        readonly audio?: { play(cueId: string | number, frame: number): void };
      }
    | null,
  cueId: string | number,
  frame: number,
): void {
  if (app?.clock?.mode === 'realtime') {
    app.audio?.play(cueId, frame);
  }
}

