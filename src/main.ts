import { createApp } from './app';
import { createReplayApi, type P3RReplayApi } from './replay/api';

declare global {
  interface Window {
    __P3R__: P3RReplayApi;
  }
}

const canvas = document.getElementById('p3r-canvas');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing #p3r-canvas element');
}

const params = new URLSearchParams(window.location.search);
const replayId = params.get('replay');
const frameParam = params.get('frame');
const mode = replayId ? 'deterministic' : 'realtime';

const app = createApp({ canvas, mode });

let api!: P3RReplayApi;
const bootReady = app.ready.then(async () => {
  if (replayId && frameParam !== null) {
    const targetFrame = Number(frameParam);
    if (Number.isInteger(targetFrame) && targetFrame >= 0) {
      await api.seek(replayId, targetFrame);
    }
  }
});

api = createReplayApi(app, bootReady);
window.__P3R__ = api;
