import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
// The owner's repository is the only place this code may be fetched from or pushed to.
const ALLOWED_REMOTE = /^(?:https:\/\/github\.com\/|git@github\.com:)AtelierMizumi\/p3r-reload-menu(?:\.git)?$/;
const ENV_PATH = resolve(REPO_ROOT, '.env');

describe('env-roots gate', () => {
  it('defines exact P3R environment roots in .env and only its own GitHub repository as git remote', () => {
    expect(existsSync(ENV_PATH)).toBe(true);
    const parsed = dotenv.parse(readFileSync(ENV_PATH, 'utf8'));

    expect(parsed.P3R_EXTRACT_DIR).toBe(
      '/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2',
    );
    expect(parsed.P3R_LEGACY_RE_DIR).toBe(
      '/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11',
    );
    expect(parsed.P3R_PAKS_DIR).toBe(
      '/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks',
    );
    // `git remote -v` prints every fetch and push URL: "<name>\t<url> (fetch|push)".
    const urls = execSync('git remote -v', { cwd: REPO_ROOT, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split(/\s+/)[1] ?? '');
    expect(urls.filter((url) => !ALLOWED_REMOTE.test(url))).toEqual([]);
  });
});
