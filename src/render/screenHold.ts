import type { ScreenId } from '../engine/fsm';

/**
 * Spreads main-thread work over frames: resolves at once while the current frame has budget left, otherwise on the
 * next frame. Callers take turns (await, work, await...); they must not run in parallel.
 */
export function createFramePacer(
  budgetMs: number,
  nextFrame: () => Promise<void>,
  now: () => number = () => performance.now(),
): () => Promise<void> {
  let frameStart = now();
  return async () => {
    if (now() - frameStart < budgetMs) return;
    await nextFrame();
    frameStart = now();
  };
}

/**
 * Screen to keep drawing while the one being opened loads; null keeps the last picture. Only the root stays live: it
 * draws the same whatever the menu state is, while sub-screens pick their page from it. `held` is the answer of a hold
 * that is still running (undefined: none): the player then sees that one, not the half-loaded `from`.
 */
export function screenShownDuringHold(
  held: ScreenId | null | undefined,
  from: ScreenId,
  to: ScreenId,
): ScreenId | null {
  if (held !== undefined) return held;
  return from === 'root' && to !== 'root' ? from : null;
}
