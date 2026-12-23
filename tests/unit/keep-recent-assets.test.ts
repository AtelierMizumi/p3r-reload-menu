import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

it('ships the files of the previous build with the new one and drops old ones', () => {
  const root = mkdtempSync(join(tmpdir(), 'p3r-assets-'));
  const [dist, archive] = [join(root, 'dist'), join(root, 'archive')];
  const build = (file: string): void => {
    rmSync(dist, { recursive: true, force: true });
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'assets', file), file);
    execFileSync('node', [resolve(__dirname, '../../scripts/keep-recent-assets.mjs'), dist, archive]);
  };
  try {
    build('app-1.js');
    build('app-2.js');
    expect(existsSync(join(dist, 'assets', 'app-1.js'))).toBe(true);
    const old = new Date(Date.now() - 8 * 24 * 3600 * 1000);
    utimesSync(join(archive, 'app-1.js'), old, old);
    build('app-3.js');
    expect(existsSync(join(dist, 'assets', 'app-1.js'))).toBe(false);
    expect(existsSync(join(dist, 'assets', 'app-2.js'))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
