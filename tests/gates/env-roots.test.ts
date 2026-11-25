import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const ENV_PATH = resolve(REPO_ROOT, '.env');

describe('env-roots gate', () => {
  it('defines exact P3R environment roots in .env and has no git remote', () => {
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
    expect(execSync('git remote', { cwd: REPO_ROOT, encoding: 'utf8' }).trim()).toBe('');
  });
});
