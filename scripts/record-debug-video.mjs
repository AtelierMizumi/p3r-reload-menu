import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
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
      // Wait for Vite server bind.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitSubStateSettled(page, expectedSubState, settleFrames = 24) {
  if (expectedSubState) {
    await page.waitForFunction(
      (sub) => {
        const c = document.getElementById('p3r-canvas');
        return (
          Boolean(window.__P3R__) &&
          window.__P3R__.state().subStateId === sub &&
          c?.dataset.loadingHold !== '1'
        );
      },
      expectedSubState,
      { timeout: 30_000 },
    );
  }
  const start = await page.evaluate(() => window.__P3R__.state().frame);
  await page.waitForFunction(
    ({ target }) => Boolean(window.__P3R__) && window.__P3R__.state().frame >= target,
    { target: start + settleFrames },
    { timeout: 30_000 },
  );
}

async function captureCleanPng(page, filePath) {
  await page.evaluate(() => {
    const hud = document.getElementById('p3r-qa-hud');
    if (hud) hud.style.visibility = 'hidden';
  });
  await page.screenshot({ path: filePath });
  await page.evaluate(() => {
    const hud = document.getElementById('p3r-qa-hud');
    if (hud) hud.style.visibility = 'visible';
  });
}

async function main() {
  const extractDir = resolveExtractDir();
  const diagDir = join(extractDir, 'reports', 'diagnostics');
  const qaImgDir = join(diagDir, 'wave4-qa');
  const tmpVidDir = join(diagDir, 'tmp-video');
  mkdirSync(diagDir, { recursive: true });
  mkdirSync(qaImgDir, { recursive: true });
  rmSync(tmpVidDir, { recursive: true, force: true });
  mkdirSync(tmpVidDir, { recursive: true });

  const showHud = process.env.P3R_VIDEO_HUD !== '0';
  const port = process.env.DEBUG_VIDEO_PORT || '4197';
  const externalUrl = process.argv[2];
  const baseUrl = externalUrl || `http://127.0.0.1:${port}`;
  let serverProc = null;

  if (!externalUrl) {
    serverProc = spawn(
      'pnpm',
      ['exec', 'vite', '--port', port, '--strictPort', '--host', '127.0.0.1'],
      { cwd: REPO_ROOT, stdio: 'ignore', detached: true },
    );
    await waitForServer(baseUrl);
  }

  const browser = await chromium.launch({
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'],
  });

  let videoObj = null;
  const targetWebm = join(diagDir, 'debug-walkthrough.webm');

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      recordVideo: {
        dir: tmpVidDir,
        size: { width: 1920, height: 1080 },
      },
    });

    await context.addInitScript((enableHud) => {
      const stats = {
        compileShader: 0,
        createBuffer: 0,
        deleteBuffer: 0,
        audioSources: 0,
      };
      window.__QA_VIDEO_STATS__ = stats;

      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        const ctx = origGetContext.call(this, type, attrs);
        if (ctx && (type === 'webgl2' || type === 'webgl') && !ctx.__qaVidWrapped) {
          ctx.__qaVidWrapped = true;
          for (const key of ['compileShader', 'createBuffer', 'deleteBuffer']) {
            const orig = ctx[key];
            if (typeof orig === 'function') {
              ctx[key] = function (...args) {
                stats[key] += 1;
                return orig.apply(ctx, args);
              };
            }
          }
        }
        return ctx;
      };

      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const origBS = AC.prototype.createBufferSource;
        AC.prototype.createBufferSource = function (...args) {
          const src = origBS.apply(this, args);
          const origStart = src.start;
          src.start = function (...sArgs) {
            stats.audioSources += 1;
            return origStart.apply(this, sArgs);
          };
          return src;
        };
      }

      if (!enableHud) return;
      const mountHud = () => {
        if (document.getElementById('p3r-qa-hud')) return;
        const hud = document.createElement('div');
        hud.id = 'p3r-qa-hud';
        hud.style.cssText =
          'position:fixed;left:18px;bottom:18px;z-index:9999;padding:8px 14px;' +
          'background:rgba(4,10,26,0.82);border-left:3px solid #26C8FF;color:#E8F4FF;' +
          'font:600 13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;pointer-events:none;';
        document.body.appendChild(hud);
        const tick = () => {
          const st = window.__P3R__?.state?.();
          if (st) {
            hud.textContent =
              `P3R QA | ${st.screenId} (${st.subStateId}) | f=${st.frame} | ` +
              `GL sh=${stats.compileShader} vbo+${stats.createBuffer}/-${stats.deleteBuffer} | ` +
              `audio=${stats.audioSources}`;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', mountHud);
      } else {
        mountHud();
      }
    }, showHud);

    const page = await context.newPage();
    videoObj = page.video();

    // 1. Root
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(() => window.__P3R__.ready);
    await page.mouse.click(1500, 500);
    await waitSubStateSettled(page, 'root.idle', 30);
    await captureCleanPng(page, join(qaImgDir, 'root.png'));

    // 1b. Skill (3-step camp skill flow)
    await page.evaluate(() => window.__P3R__.input('open.skill'));
    await waitSubStateSettled(page, 'skill.partySelect', 20);
    await captureCleanPng(page, join(qaImgDir, 'skill.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 2. Item (item.list + item.targetSelect)
    await page.evaluate(() => window.__P3R__.input('open.item'));
    await waitSubStateSettled(page, 'item.list', 30);
    await captureCleanPng(page, join(qaImgDir, 'item.list.png'));
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'item.targetSelect', 18);
    await captureCleanPng(page, join(qaImgDir, 'item.targetSelect.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'item.list', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 3. Equip -> slotSelect -> itemList -> detailCompare
    await page.evaluate(() => window.__P3R__.input('open.equip'));
    await waitSubStateSettled(page, 'equip.partyList', 18);
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'equip.slotSelect', 16);
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'equip.itemList', 16);
    await page.evaluate(() => window.__P3R__.input('detail'));
    await waitSubStateSettled(page, 'equip.detailCompare', 20);
    await captureCleanPng(page, join(qaImgDir, 'equip.detailCompare.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'equip.itemList', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'equip.slotSelect', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'equip.partyList', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 4. Persona -> status (Seiryu Lv 42)
    await page.evaluate(() => window.__P3R__.input('open.persona'));
    await waitSubStateSettled(page, 'persona.list', 20);
    await page.evaluate(() => window.__P3R__.input('detail'));
    await waitSubStateSettled(page, 'persona.status', 28);
    await captureCleanPng(page, join(qaImgDir, 'persona.status.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'persona.list', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 5. Stats -> characterDetail
    await page.evaluate(() => window.__P3R__.input('open.stats'));
    await waitSubStateSettled(page, 'stats.partyList', 20);
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'stats.characterDetail', 24);
    await captureCleanPng(page, join(qaImgDir, 'stats.characterDetail.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'stats.partyList', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 6. Quest -> missingPersons -> quest.detail
    await page.evaluate(() => window.__P3R__.input('open.quest'));
    await waitSubStateSettled(page, 'quest.requests', 18);
    await page.evaluate(() => window.__P3R__.input('nextTab'));
    await waitSubStateSettled(page, 'quest.missingPersons', 14);
    await page.evaluate(() => window.__P3R__.input('detail'));
    await waitSubStateSettled(page, 'quest.detail', 18);
    await captureCleanPng(page, join(qaImgDir, 'quest.detail.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, null, 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 7. Social Link -> detail (walk down to Empress / Mitsuru if present or open detail)
    await page.evaluate(() => window.__P3R__.input('open.socialLink'));
    await waitSubStateSettled(page, 'socialLink.list', 20);
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'socialLink.detail', 24);
    await captureCleanPng(page, join(qaImgDir, 'socialLink.detail.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'socialLink.list', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 8. Calendar -> navigate to 1/2010 -> jobInfo
    await page.evaluate(() => window.__P3R__.input('open.calendar'));
    await waitSubStateSettled(page, 'calendar.monthGrid', 18);
    for (let i = 0; i < 4; i += 1) {
      await page.evaluate(() => window.__P3R__.input('nextTab'));
      await waitSubStateSettled(page, 'calendar.monthGrid', 8);
    }
    await page.evaluate(() => window.__P3R__.input('detail'));
    await waitSubStateSettled(page, 'calendar.jobInfo', 18);
    await captureCleanPng(page, join(qaImgDir, 'calendar.jobInfo.png'));
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'calendar.monthGrid', 10);
    await page.evaluate(() => window.__P3R__.input('cancel'));
    await waitSubStateSettled(page, 'root.idle', 12);

    // 9. System -> top & dictionary (with detail modal open)
    await page.evaluate(() => window.__P3R__.input('open.system'));
    await waitSubStateSettled(page, 'system.top', 24);
    await captureCleanPng(page, join(qaImgDir, 'system.top.png'));
    await page.evaluate(() => window.__P3R__.input('open.dictionary'));
    await waitSubStateSettled(page, 'system.dictionary', 18);
    await page.evaluate(() => window.__P3R__.input('confirm'));
    await waitSubStateSettled(page, 'system.dictionary', 14);
    await captureCleanPng(page, join(qaImgDir, 'system.dictionary.png'));

    // 10. Playground (?mode=playground -> PC0005 Mitsuru F_camp)
    await page.goto(`${baseUrl}/?mode=playground`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(() => window.__P3R__.ready);
    await new Promise((r) => setTimeout(r, 2500));
    await waitSubStateSettled(page, 'root.idle', 24);
    await captureCleanPng(page, join(qaImgDir, 'playground-pc0005-fcamp.png'));

    await context.close();
    if (videoObj) {
      const recordedPath = await videoObj.path();
      copyFileSync(recordedPath, targetWebm);
    }
  } finally {
    await browser.close();
    rmSync(tmpVidDir, { recursive: true, force: true });
    if (serverProc?.pid) {
      try {
        process.kill(-serverProc.pid, 'SIGTERM');
      } catch {
        serverProc.kill('SIGTERM');
      }
    }
  }

  const sizeBytes = existsSync(targetWebm) ? statSync(targetWebm).size : 0;
  if (sizeBytes <= 0) {
    throw new Error(`Failed to write non-empty walkthrough video: ${targetWebm}`);
  }
  console.log(
    JSON.stringify(
      {
        videoPath: targetWebm,
        videoSizeMiB: Number((sizeBytes / 1024 / 1024).toFixed(2)),
        qaScreenshotsDir: qaImgDir,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
