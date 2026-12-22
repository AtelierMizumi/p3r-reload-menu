/**
 * Scene changes asked for by the host page.
 *
 * The site sends the same request several times while it changes page. Only the first one may start the scene:
 * starting it again pulls Makoto back to the first frame of the entry clip. A scene whose files are still loading
 * waits, and the current one keeps running, so nothing half-loaded is ever drawn.
 */
export interface SceneRequestHandlers<F> {
  /** null when the scene can start at once, otherwise a promise for its files. */
  ready(sceneId: string): Promise<unknown> | null;
  start(sceneId: string, framing: F): void;
  /** The scene is already on screen: only its placement may change. */
  repeat(sceneId: string, framing: F): void;
}

export interface SceneRequests<F> {
  request(sceneId: string, framing: F): void;
}

export function createSceneRequests<F>(handlers: SceneRequestHandlers<F>): SceneRequests<F> {
  let wanted: { readonly sceneId: string; framing: F; started: boolean } | null = null;

  return {
    request(sceneId: string, framing: F): void {
      if (wanted?.sceneId === sceneId) {
        wanted.framing = framing;
        if (wanted.started) handlers.repeat(sceneId, framing);
        return;
      }
      const mine = { sceneId, framing, started: false };
      wanted = mine;
      const begin = (): void => {
        if (wanted !== mine) return;
        mine.started = true;
        handlers.start(sceneId, mine.framing);
      };
      const loading = handlers.ready(sceneId);
      if (loading) void loading.then(begin, begin);
      else begin();
    },
  };
}
