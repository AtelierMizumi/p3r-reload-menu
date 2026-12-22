import { isHeroEmbedMode } from './embed/mode';
import type { PlaygroundController } from './playground/drawer';
import type { P3RReplayApi } from './replay/api';

declare global {
  interface Window {
    __P3R__: P3RReplayApi;
    __P3R_PLAYGROUND__?: PlaygroundController;
  }
}

const BOOT_RETRY_KEY = 'p3r-boot-retries';
const MAX_BOOT_RETRIES = 4;
const MS_PER_SECOND = (4 + 4 + 2) ** 3;
/** Two seconds, then four, six and eight. */
const BOOT_RETRY_DELAY_MS = 2 * MS_PER_SECOND;

const canvas = document.getElementById('p3r-canvas');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing #p3r-canvas element');
}

if (isHeroEmbedMode(window.location.search)) {
  void import('./embed/hero').then(({ mountHeroEmbed }) => {
    sessionStorage.removeItem(BOOT_RETRY_KEY);
    return mountHeroEmbed(canvas);
  }).catch(retryBoot);
} else {
  void bootFullApp(canvas).catch(retryBoot);
}

/**
 * A page opened while a new version is spreading can ask for a script its server does not have yet. Load the page
 * again a moment later, a few times at most; the count is cleared once a boot succeeds.
 */
function retryBoot(err: unknown): void {
  console.error('p3r: boot failed', err);
  const tries = Number(sessionStorage.getItem(BOOT_RETRY_KEY) ?? 0);
  if (tries >= MAX_BOOT_RETRIES) return;
  sessionStorage.setItem(BOOT_RETRY_KEY, String(tries + 1));
  setTimeout(() => window.location.reload(), (tries + 1) * BOOT_RETRY_DELAY_MS);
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

  sessionStorage.removeItem(BOOT_RETRY_KEY);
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
