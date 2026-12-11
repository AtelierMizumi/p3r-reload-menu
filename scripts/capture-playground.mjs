import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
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
  throw new Error('P3R_EXTRACT_DIR is not set');
}

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitFrames(page, count) {
  const start = await page.evaluate(() => window.__P3R__.state().frame);
  await page.waitForFunction(
    ({ target }) => window.__P3R__.state().frame >= target,
    { target: start + count },
    { timeout: 60_000 },
  );
}

async function waitSettled(page, frames = 25, expectedSubState = null) {
  await page.waitForFunction(
    (sub) => {
      const c = document.getElementById('p3r-canvas');
      if (!window.__P3R__ || c?.dataset.loadingHold === '1') return false;
      return sub ? window.__P3R__.state().subStateId === sub : true;
    },
    expectedSubState,
    { timeout: 90_000 },
  );
  await waitFrames(page, frames);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function main() {
  const extractDir = resolveExtractDir();
  const outDir = join(extractDir, 'reports', 'playground');
  mkdirSync(outDir, { recursive: true });

  const port = process.env.PLAYGROUND_PORT || '4192';
  const externalUrl = process.argv[2];
  const baseUrl = externalUrl || `http://127.0.0.1:${port}`;
  let serverProc = null;

  if (!externalUrl) {
    serverProc = spawn(
      'pnpm',
      ['exec', 'vite', '--port', port, '--strictPort', '--host', '127.0.0.1'],
      { cwd: REPO_ROOT, stdio: 'ignore' },
    );
    await waitForServer(baseUrl);
  }

  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  const origin = new URL(baseUrl).origin;

  const browser = await chromium.launch({
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url ?? '';
        if (loc && !loc.startsWith(origin) && msg.text().includes('ERR_CONNECTION_REFUSED')) return;
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('response', (res) => {
      if (res.status() >= 400) badResponses.push({ url: res.url(), status: res.status() });
    });

    // 1–3: Playground mode (?mode=playground -> PC0005 Kirijo + Crimson + Props)
    await page.goto(`${baseUrl}/?mode=playground`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__P3R__?.ready && window.__P3R_PLAYGROUND__), null, {
      timeout: 120_000,
    });
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);
    // Allow async PC0005 GLB + textures + props to resolve & paint cleanly
    await new Promise((r) => setTimeout(r, 2500));
    await waitSettled(page, 20);

    const drawerVisible = await page.locator('#p3r-playground-drawer').isVisible();
    const pgState = await page.evaluate(() => window.__P3R_PLAYGROUND__.getState());
    await page.screenshot({ path: join(outDir, 'kirijo-camp-top.png') });

    // Enter Skill (item 0 on root)
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSettled(page, 25, 'skill.partySelect');
    await new Promise((r) => setTimeout(r, 1500));
    await waitSettled(page, 15, 'skill.partySelect');
    await page.screenshot({ path: join(outDir, 'kirijo-camp-skill.png') });

    // Back to root, navigate down 8x to System, enter, down 1x to Config, enter
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSettled(page, 20, 'root.idle');
    for (let i = 0; i < 8; i += 1) {
      await page.evaluate(() => window.__P3R__.input('down'));
      await waitSettled(page, 6, 'root.idle');
    }
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSettled(page, 20, 'system.top');
    await page.evaluate(() => window.__P3R__.input('down'));
    await waitSettled(page, 6, 'system.top');
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSettled(page, 25, 'system.config');
    await new Promise((r) => setTimeout(r, 1500));
    await waitSettled(page, 15, 'system.config');
    await page.screenshot({ path: join(outDir, 'kirijo-system-config.png') });

    // 4: Default URL regression (no drawer, Makoto Blue PC0051)
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__P3R__?.ready), null, { timeout: 120_000 });
    await page.waitForFunction(() => window.__P3R__ !== undefined);
    await page.evaluate(() => window.__P3R__.ready);
    await new Promise((r) => setTimeout(r, 1500));
    await waitSettled(page, 20);
    const defaultDrawerCount = await page.locator('#p3r-playground-drawer').count();
    await page.screenshot({ path: join(outDir, 'makoto-default-regression.png') });

    console.log(
      JSON.stringify(
        {
          outDir,
          drawerVisible,
          defaultDrawerCount,
          pgState,
          consoleErrors,
          pageErrors,
          badResponses,
        },
        null,
        2,
      ),
    );
    if (!drawerVisible || defaultDrawerCount !== 0 || consoleErrors.length || pageErrors.length || badResponses.length) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    if (serverProc) serverProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
