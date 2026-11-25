import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const BINARY_ASSET_RE =
  /\.(png|jpe?g|webp|gif|mp4|webm|mkv|wav|ogg|mp3|hca|adx|awb|acb|glb|gltf|psk|psa|fbx|pmx|vrm|uasset|uexp|ubulk|pak|utoc|ucas|ttf|otf|woff2?|ufont)$/i;

const FORBIDDEN_TRACKED_PREFIXES = [
  'src/generated/',
  'node_modules/',
  'dist/',
  'test-results/',
  'playwright-report/',
  '.venv/',
  'pipeline/.venv/',
];

describe('repo-hygiene gate', () => {
  it('tracks no binary game assets or ignored generated/local paths', () => {
    const out = execSync('git ls-files', { encoding: 'utf8' });
    const files = out
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const violations = files.filter(
      (file) =>
        file === '.env' ||
        BINARY_ASSET_RE.test(file) ||
        FORBIDDEN_TRACKED_PREFIXES.some((prefix) => file.startsWith(prefix)),
    );

    expect(violations).toEqual([]);
  });
});
