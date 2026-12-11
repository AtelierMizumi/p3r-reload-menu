import { isHeroEmbedMode } from './embed/hero';
import type { PlaygroundController } from './playground/drawer';
import type { P3RReplayApi } from './replay/api';

declare global {
  interface Window {
    __P3R__: P3RReplayApi;
    __P3R_PLAYGROUND__?: PlaygroundController;
  }
}

const canvas = document.getElementById('p3r-canvas');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing #p3r-canvas element');
}

if (isHeroEmbedMode(window.location.search)) {
  void import('./embed/hero').then(({ mountHeroEmbed }) => mountHeroEmbed(canvas));
} else {
  void bootFullApp(canvas);
}

async function bootFullApp(targetCanvas: HTMLCanvasElement): Promise<void> {
  const [
    { createApp },
    { mountPlaygroundDrawer },
    {
      enablePlayground,
      getPlaygroundState,
      setPlaygroundCharacter,
      setPlaygroundPropsEnabled,
      setPlaygroundTheme,
    },
    { isPlaygroundMode },
    { createReplayApi },
  ] = await Promise.all([
    import('./app'),
    import('./playground/drawer'),
    import('./playground/state'),
    import('./playground/theme'),
    import('./replay/api'),
  ]);

  const params = new URLSearchParams(window.location.search);
  const replayId = params.get('replay');
  const frameParam = params.get('frame');
  const mode = replayId ? 'deterministic' : 'realtime';
  const playgroundActive = isPlaygroundMode(window.location.search);

  if (playgroundActive) {
    enablePlayground('kirijoCrimson');
  }

  const app = createApp({ canvas: targetCanvas, mode });

  if (playgroundActive) {
    mountPlaygroundDrawer(() => app.renderFrame(), app.audio);
    window.__P3R_PLAYGROUND__ = {
      setCharacter: setPlaygroundCharacter,
      setTheme: setPlaygroundTheme,
      setProps: setPlaygroundPropsEnabled,
      enable: enablePlayground,
      getState: getPlaygroundState,
    };
  }

  let api!: P3RReplayApi;
  const bootReady = app.ready.then(async () => {
    if (replayId && frameParam !== null) {
      const targetFrame = Number(frameParam);
      if (Number.isInteger(targetFrame) && targetFrame >= 0) {
        await api.seek(replayId, targetFrame);
      }
    }
    if (mode === 'realtime' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  });

  api = createReplayApi(app, bootReady);
  window.__P3R__ = api;
}
