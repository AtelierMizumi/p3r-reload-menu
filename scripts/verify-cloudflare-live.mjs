import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '..');

function resolveExtractDir() {
  const fromEnv = process.env.P3R_EXTRACT_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  const envFile = join(REPO_ROOT, '.env');
  if (existsSync(envFile)) {
    const parsed = dotenv.parse(readFileSync(envFile, 'utf8'));
    if (parsed.P3R_EXTRACT_DIR?.trim()) return resolve(parsed.P3R_EXTRACT_DIR.trim());
  }
  throw new Error('P3R_EXTRACT_DIR is not set in environment or .env');
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Number(sorted[idx].toFixed(3));
}

async function measureLoadAndFrames(page, targetUrl, { walkScreens }) {
  const targetOrigin = new URL(targetUrl).origin;
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const externalBlocked = [];
  const badResponses = [];
  const assetResponses = [];

  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      const locUrl = msg.location()?.url ?? '';
      if (locUrl && !locUrl.startsWith(targetOrigin) && txt.includes('ERR_CONNECTION_REFUSED')) {
        return;
      }
      consoleErrors.push(txt);
      console.error('[console.error]', locUrl, txt);
    }
  };
  const onPageError = (err) => {
    pageErrors.push(String(err));
    console.error('[pageerror]', String(err));
  };
  const onRequestFailed = (req) => {
    const info = { url: req.url(), failure: req.failure()?.errorText ?? 'unknown' };
    if (!info.url.startsWith(targetOrigin)) {
      externalBlocked.push(info);
      return;
    }
    failedRequests.push(info);
    console.error('[requestfailed]', info.url, info.failure);
  };
  const onResponse = (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400) {
      badResponses.push({ url, status });
      console.error('[badResponse]', status, url);
    }
    if (url.includes('/@p3r/')) {
      assetResponses.push({
        url,
        status,
        cacheControl: res.headers()['cache-control'] ?? '',
        cfCacheStatus: res.headers()['cf-cache-status'] ?? '',
      });
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('requestfailed', onRequestFailed);
  page.on('response', onResponse);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  const navStart = performance.now();
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__P3R__?.ready), null, { timeout: 120_000 });
  await page.evaluate(() => window.__P3R__.ready);
  const readyMs = Number((performance.now() - navStart).toFixed(2));

  const navTiming = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0];
    const canvas = document.querySelector('canvas');
    const gl = canvas ? canvas.getContext('webgl2') : null;
    let rendererStr = 'unknown';
    let vendorStr = 'unknown';
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      vendorStr = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
    }
    return {
      domContentLoadedMs: entry ? Number(entry.domContentLoadedEventEnd.toFixed(2)) : 0,
      loadEventMs: entry ? Number(entry.loadEventEnd.toFixed(2)) : 0,
      webglRenderer: rendererStr,
      webglVendor: vendorStr,
    };
  });

  await page.evaluate(() => {
    window.__perfStop = false;
    window.__perfDeltas = [];
    let lastTs = performance.now();
    const tick = (now) => {
      const dt = now - lastTs;
      lastTs = now;
      if (dt > 0 && dt < 2000) window.__perfDeltas.push(dt);
      if (!window.__perfStop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const visitedScreens = ['root'];
  const waitFrames = async (minDelta) => {
    await page.waitForFunction(
      () => document.getElementById('p3r-canvas')?.dataset.loadingHold !== '1',
      null,
      { timeout: 60_000 },
    );
    const startFrame = await page.evaluate(() => window.__P3R__.state().frame);
    await page.waitForFunction(
      ({ target }) => window.__P3R__.state().frame >= target,
      { target: startFrame + minDelta },
      { timeout: 60_000 },
    );
  };

  if (walkScreens) {
    await waitFrames(20);
    const expectedOrder = [
      'skill',
      'item',
      'equip',
      'persona',
      'stats',
      'quest',
      'socialLink',
      'calendar',
      'system',
    ];
    for (let i = 0; i < expectedOrder.length; i += 1) {
      if (i > 0) {
        await page.evaluate(() => window.__P3R__.input('down'));
        await waitFrames(10);
      }
      await page.evaluate(() => window.__P3R__.input('confirm'));
      await waitFrames(20);
      const snap = await page.evaluate(() => window.__P3R__.state());
      visitedScreens.push(snap.screenId);
      await page.evaluate(() => window.__P3R__.input('down'));
      await waitFrames(10);
      await page.evaluate(() => window.__P3R__.input('cancel'));
      await waitFrames(16);
    }
  } else {
    await waitFrames(60);
  }

  const deltas = await page.evaluate(() => {
    window.__perfStop = true;
    return [...(window.__perfDeltas ?? [])];
  });

  const cdpRaw = await cdp.send('Performance.getMetrics');
  const cdpMetrics = {};
  for (const m of cdpRaw.metrics) {
    cdpMetrics[m.name] = Number(m.value.toFixed(6));
  }

  page.off('console', onConsole);
  page.off('pageerror', onPageError);
  page.off('requestfailed', onRequestFailed);
  page.off('response', onResponse);

  const sorted = [...deltas].sort((a, b) => a - b);
  const sum = deltas.reduce((acc, v) => acc + v, 0);
  const meanMs = deltas.length > 0 ? Number((sum / deltas.length).toFixed(3)) : 0;
  const droppedGt16_67ms = deltas.filter((d) => d > 16.67).length;

  return {
    url: targetUrl,
    readyMs,
    ...navTiming,
    visitedScreens: [...new Set(visitedScreens)],
    sampleCount: deltas.length,
    meanMs,
    fps: meanMs > 0 ? Number((1000 / meanMs).toFixed(2)) : 0,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    droppedGt16_67Ratio: deltas.length > 0 ? Number((droppedGt16_67ms / deltas.length).toFixed(4)) : 0,
    JSHeapUsedSizeMB: Number(((cdpMetrics.JSHeapUsedSize ?? 0) / 1024 / 1024).toFixed(2)),
    assetRequestCount: assetResponses.length,
    assetHttp200Count: assetResponses.filter((r) => r.status === 200 || r.status === 304).length,
    cfCacheHits: assetResponses.filter((r) => r.cfCacheStatus.toUpperCase() === 'HIT').length,
    failedRequests,
    externalBlocked,
    badResponses,
    consoleErrors,
    pageErrors,
  };
}

async function verifyLiveFreshnessAndStory(baseUrl) {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const localIndexPath = join(REPO_ROOT, 'dist', 'index.html');
  let expectedBundle = null;
  if (existsSync(localIndexPath)) {
    const localHtml = readFileSync(localIndexPath, 'utf8');
    const m = localHtml.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
    expectedBundle = m ? m[0] : null;
  }

  const rootRes = await fetch(`${normalizedBase}/`, { cache: 'no-store' });
  const rootHtml = await rootRes.text();
  const liveMatch = rootHtml.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/);
  const liveBundle = liveMatch ? liveMatch[0] : null;
  const bundleMatchesLocalDist =
    expectedBundle !== null ? liveBundle === expectedBundle : liveBundle !== null;

  const swRes = await fetch(`${normalizedBase}/sw.js`, { cache: 'no-store' });
  const storyRes = await fetch(`${normalizedBase}/story/`, { cache: 'no-store' });
  const storyHtml = await storyRes.text();
  const storyContainsExpectedMarkers =
    storyRes.status === 200 &&
    storyHtml.includes('p3r-reload-menu') &&
    storyHtml.includes('F_camp');

  const imgPaths = [...new Set([...storyHtml.matchAll(/\/@p3r\/reports\/story\/[A-Za-z0-9._-]+\.webp/g)].map((m) => m[0]))];
  const storyImages = [];
  for (const imgPath of imgPaths) {
    const res = await fetch(`${normalizedBase}${imgPath}`, { method: 'HEAD', cache: 'no-store' });
    storyImages.push({
      path: imgPath,
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
    });
  }

  const allStoryImagesOk =
    storyImages.length >= 7 &&
    storyImages.every((item) => item.status === 200 && item.contentType.includes('image/webp'));

  return {
    rootStatus: rootRes.status,
    expectedBundle,
    liveBundle,
    bundleMatchesLocalDist,
    swStatus: swRes.status,
    storyStatus: storyRes.status,
    storyContainsExpectedMarkers,
    storyImageCount: storyImages.length,
    allStoryImagesOk,
    storyImages,
  };
}

async function main() {
  const baseUrl = process.argv[2] || 'https://p3r-menu.minhthuan.dev/';
  const useGpu = process.argv.includes('--gpu');
  const launchArgs = [
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    ...(useGpu ? ['--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'] : []),
  ];

  const freshness = await verifyLiveFreshnessAndStory(baseUrl);

  const browser = await chromium.launch({ headless: true, args: launchArgs });
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const coldLoad = await measureLoadAndFrames(page, baseUrl, { walkScreens: true });
    await page.goto('about:blank');
    const warmLoad = await measureLoadAndFrames(page, baseUrl, { walkScreens: false });

    const outDir = join(resolveExtractDir(), 'reports', 'perf');
    mkdirSync(outDir, { recursive: true });
    const outPath = join(outDir, 'cloudflare-live.json');
    const report = {
      checkedAt: new Date().toISOString(),
      targetUrl: baseUrl,
      freshness,
      coldLoad,
      warmLoad,
    };
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(JSON.stringify(report, null, 2));

    if (
      !freshness.bundleMatchesLocalDist ||
      freshness.swStatus !== 200 ||
      freshness.storyStatus !== 200 ||
      !freshness.storyContainsExpectedMarkers ||
      !freshness.allStoryImagesOk ||
      coldLoad.failedRequests.length > 0 ||
      coldLoad.badResponses.length > 0 ||
      coldLoad.consoleErrors.length > 0 ||
      coldLoad.pageErrors.length > 0 ||
      warmLoad.failedRequests.length > 0 ||
      warmLoad.badResponses.length > 0
    ) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

await main();
