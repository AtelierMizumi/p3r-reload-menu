import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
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

it('keeps the files of the live version however old they are, and for 7 days after it is replaced', () => {
  const root = mkdtempSync(join(tmpdir(), 'p3r-assets-'));
  const [dist, archive] = [join(root, 'dist'), join(root, 'archive')];
  const script = resolve(__dirname, '../../scripts/keep-recent-assets.mjs');
  const build = (file: string): void => {
    rmSync(dist, { recursive: true, force: true });
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'assets', file), file);
    execFileSync('node', [script, dist, archive]);
  };
  const deployed = (): void => void execFileSync('node', [script, '--live', dist, archive]);
  const age = (file: string): void => {
    const old = new Date(Date.now() - 9 * 24 * 3600 * 1000);
    utimesSync(join(archive, file), old, old);
  };
  const ships = (file: string): boolean => existsSync(join(dist, 'assets', file));
  try {
    build('app-1.js');
    deployed();
    age('app-1.js');
    build('app-dry-run.js'); // built, never deployed: app-1 is still what visitors get
    expect(ships('app-1.js')).toBe(true);

    build('app-2.js');
    expect(ships('app-1.js')).toBe(true);
    deployed();
    build('app-3.js');
    expect(ships('app-1.js')).toBe(true); // replaced just now, although built 9 days ago

    age('app-1.js');
    build('app-4.js');
    expect(ships('app-1.js')).toBe(false);
    expect(readdirSync(join(dist, 'assets')).filter((name) => name.startsWith('.'))).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
