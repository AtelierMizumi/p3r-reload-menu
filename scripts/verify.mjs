import { spawnSync } from 'node:child_process';

function parseArgs(argv) {
  let screen = null;
  let footage = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--screen' && i + 1 < argv.length) {
      screen = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--screen=')) {
      screen = arg.slice('--screen='.length);
    } else if (arg === '--footage' && i + 1 < argv.length) {
      footage = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--footage=')) {
      footage = arg.slice('--footage='.length);
    }
  }
  return { screen, footage };
}

function run(cmd, args, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  return res.status ?? 1;
}

const { screen, footage } = parseArgs(process.argv.slice(2));

const pwEnv = {};
if (screen) pwEnv.P3R_VERIFY_SCREEN = screen;
if (footage) pwEnv.P3R_VERIFY_FOOTAGE = footage;

const pwStatus = run('pnpm', ['exec', 'playwright', 'test', 'e2e/checkpoints.spec.ts'], pwEnv);
if (pwStatus !== 0) {
  process.exit(pwStatus);
}

const commonVerifyArgs = [];
if (footage) commonVerifyArgs.push('--footage', footage);
if (screen) commonVerifyArgs.push('--screen', screen);

const visualStatus = run('uv', ['run', '--project', 'pipeline', 'p3r', 'verify', 'visual', ...commonVerifyArgs]);
const timingStatus = run('uv', ['run', '--project', 'pipeline', 'p3r', 'verify', 'timing', ...commonVerifyArgs]);

const galleryArgs = ['run', '--project', 'pipeline', 'p3r', 'report', 'gallery'];
if (footage) galleryArgs.push('--footage', footage);
const galleryStatus = run('uv', galleryArgs);

if (visualStatus !== 0) process.exit(visualStatus);
if (timingStatus !== 0) process.exit(timingStatus);
if (galleryStatus !== 0) process.exit(galleryStatus);
