import { expect, test, type BrowserContext } from '@playwright/test';

interface PlayedCueEvent {
  url: string;
  tsMs: number;
  loop: boolean;
  cueGain: number;
  seGain: number;
  masterGain: number;
  effectiveGain: number;
}

declare global {
  interface Window {
    __AUDIO_EVENTS__: PlayedCueEvent[];
  }
}

async function installAudioEventHook(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const events: PlayedCueEvent[] = [];
    window.__AUDIO_EVENTS__ = events;

    const bufferToUrl = new WeakMap<AudioBuffer, string>();
    const rawToUrl = new WeakMap<ArrayBuffer, string>();
    const nodeGainValue = new WeakMap<AudioNode, number>();
    const nodeTarget = new WeakMap<AudioNode, AudioNode[]>();

    const trace: string[] = [];
    (window as unknown as { __TRACE__: string[] }).__TRACE__ = trace;

    const origFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/audio/')) trace.push(`fetchStart:${url}`);
      const res = await origFetch(input, init);
      if (url.includes('/audio/')) {
        trace.push(`fetchResp:${url}:${res.status}:${res.ok}`);
        const origBuf = res.arrayBuffer.bind(res);
        res.arrayBuffer = async () => {
          const ab = await origBuf();
          trace.push(`ab:${url}:${ab.byteLength}`);
          rawToUrl.set(ab, url);
          return ab;
        };
      }
      return res;
    };

    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const OrigAC = win.AudioContext ?? win.webkitAudioContext;
    if (!OrigAC) return;

    const origDecode = OrigAC.prototype.decodeAudioData;
    OrigAC.prototype.decodeAudioData = function (
      audioData: ArrayBuffer,
      successCallback?: DecodeSuccessCallback,
      errorCallback?: DecodeErrorCallback,
    ) {
      const url = rawToUrl.get(audioData) ?? 'unknown';
      if (typeof successCallback === 'function') {
        return origDecode.call(
          this,
          audioData,
          (decoded) => {
            bufferToUrl.set(decoded, url);
            successCallback(decoded);
          },
          errorCallback,
        );
      }
      return origDecode.call(this, audioData).then(
        (decoded) => {
          trace.push(`decoded:${url}:${decoded.duration}`);
          bufferToUrl.set(decoded, url);
          return decoded;
        },
        (err) => {
          trace.push(`decodeErr:${url}:${String(err)}`);
          console.error('DECODE ERR:', url, err);
          throw err;
        },
      );
    };

    const origCreateGain = OrigAC.prototype.createGain;
    OrigAC.prototype.createGain = function () {
      const g = origCreateGain.call(this);
      nodeGainValue.set(g, g.gain.value);
  const origConnect = g.connect.bind(g);
      g.connect = function (dest: unknown, ...rest: unknown[]) {
        const list = nodeTarget.get(g) ?? [];
        if (dest && typeof dest === 'object') list.push(dest as AudioNode);
        nodeTarget.set(g, list);
        return (origConnect as (...a: unknown[]) => unknown)(dest, ...rest) as never;
      } as typeof g.connect;
      return g;
    };

    const acCount = { count: 0, state: 'none' };
    (window as unknown as { __AC_DIAG__: typeof acCount }).__AC_DIAG__ = acCount;
    const WrappedAC = class extends OrigAC {
      constructor(options?: AudioContextOptions) {
        super(options);
        acCount.count += 1;
        acCount.state = this.state;
        this.addEventListener('statechange', () => {
          acCount.state = this.state;
        });
      }
    };
    win.AudioContext = WrappedAC;

    const origCreateBS = OrigAC.prototype.createBufferSource;
    OrigAC.prototype.createBufferSource = function () {
      const src = origCreateBS.call(this);
      const origConnect = src.connect.bind(src);
      src.connect = function (dest: unknown, ...rest: unknown[]) {
        const list = nodeTarget.get(src) ?? [];
        if (dest && typeof dest === 'object') list.push(dest as AudioNode);
        nodeTarget.set(src, list);
        return (origConnect as (...a: unknown[]) => unknown)(dest, ...rest) as never;
      } as typeof src.connect;

      const origStart = src.start.bind(src);
      src.start = function (...args: Parameters<AudioBufferSourceNode['start']>) {
        const url = src.buffer ? (bufferToUrl.get(src.buffer) ?? 'unknown') : 'none';
        const chain: number[] = [];
        let cur: AudioNode | undefined = (nodeTarget.get(src) ?? [])[0];
        let guard = 0;
        while (cur && guard < 8) {
          guard += 1;
          if (cur instanceof GainNode) {
            chain.push(cur.gain.value);
          }
          cur = (nodeTarget.get(cur) ?? [])[0];
        }
        let product = 1;
        for (const g of chain) product *= g;
        events.push({
          url,
          tsMs: performance.now(),
          loop: src.loop,
          cueGain: chain.length >= 3 ? chain[0] : 1,
          seGain: chain.length >= 2 ? chain[chain.length - 2] : (chain[0] ?? 1),
          masterGain: chain.length >= 1 ? chain[chain.length - 1] : 1,
          effectiveGain: product,
        });
        return origStart(...args);
      };
      return src;
    };
  });
}

test('mouse hover across root menu items plays cursor SFX, mouse click plays ok_1, cancel plays cancel', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  await installAudioEventHook(context);
  const page = await context.newPage();

  await page.goto('/');
  await page.waitForFunction(() => window.__P3R__ !== undefined);
  await page.evaluate(() => window.__P3R__.ready);

  // User gesture to unlock WebAudio on canvas right side (starts BGM once)
  await page.mouse.click(1500, 500);
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__AUDIO_EVENTS__.filter((e) => e.loop).length),
      { timeout: 5_000 },
    )
    .toBe(1);

  // Move mouse onto SKILL (0), then ITEM (1), then EQUIP (2) in logical 1920x1080 coords
  // menuGroupOrigin = (898, 396); SKILL=(898,396), ITEM=(940,451), EQUIP=(917,507)
  const beforeIdx = await page.evaluate(() => window.__AUDIO_EVENTS__.length);

  await page.mouse.move(898, 396);
  await page.waitForTimeout(80);
  await page.mouse.move(940, 451);
  await page.waitForTimeout(120);
  await page.mouse.move(917, 507);

  await expect
    .poll(
      async () =>
        page.evaluate(
          (start) =>
            window.__AUDIO_EVENTS__
              .slice(start)
              .filter((e) => !e.loop && e.url.includes('0000_Sys_Cursor')).length,
          beforeIdx,
        ),
      { timeout: 5_000 },
    )
    .toBeGreaterThanOrEqual(2);

  const hoverEvents = await page.evaluate(
    (start) =>
      window.__AUDIO_EVENTS__
        .slice(start)
        .filter((e) => !e.loop && e.url.includes('0000_Sys_Cursor')),
    beforeIdx,
  );
  for (const ev of hoverEvents) {
    expect(ev.cueGain, 'Hover cursor cueGain must apply audio-gains.json attenuation (< 0.25)').toBeLessThan(0.25);
  }

  // Click EQUIP to enter sub-screen via mouse click (must trigger 0001_ok_1 once)
  const preClickIdx = await page.evaluate(() => window.__AUDIO_EVENTS__.length);
  await page.mouse.click(917, 507);
  await page.waitForFunction(() => window.__P3R__.state().screenId === 'equip', undefined, {
    timeout: 15_000,
  });

  await expect
    .poll(
      async () =>
        page.evaluate(
          (start) =>
            window.__AUDIO_EVENTS__
              .slice(start)
              .filter((e) => !e.loop && e.url.includes('0001_ok_1')).length,
          preClickIdx,
        ),
      { timeout: 5_000 },
    )
    .toBe(1);

  // Cancel back to root (must trigger 0002_cancel once)
  const preCancelIdx = await page.evaluate(() => window.__AUDIO_EVENTS__.length);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__P3R__.state().screenId === 'root', undefined, {
    timeout: 15_000,
  });

  await expect
    .poll(
      async () =>
        page.evaluate(
          (start) =>
            window.__AUDIO_EVENTS__
              .slice(start)
              .filter((e) => !e.loop && e.url.includes('0002_cancel')).length,
          preCancelIdx,
        ),
      { timeout: 5_000 },
    )
    .toBe(1);

  const totalBgm = await page.evaluate(
    () => window.__AUDIO_EVENTS__.filter((e) => e.loop).length,
  );
  expect(totalBgm, 'Looping BGM must start exactly once').toBe(1);

  await context.close();
});
