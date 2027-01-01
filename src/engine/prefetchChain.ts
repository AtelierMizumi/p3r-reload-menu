/**
 * Downloads screens one after another in the background. Before each screen it waits for `waitTurn`,
 * so a screen the player has just opened gets the connection first, and it stops once `isStopped` is true.
 * A failed download is skipped, so one bad file never ends the chain.
 */
export async function preloadInOrder<T>(
  ids: readonly T[],
  preload: (id: T) => Promise<unknown>,
  waitTurn: () => Promise<void>,
  isStopped: () => boolean,
): Promise<void> {
  for (const id of ids) {
    await waitTurn();
    if (isStopped()) return;
    await preload(id).catch(() => undefined);
  }
}
