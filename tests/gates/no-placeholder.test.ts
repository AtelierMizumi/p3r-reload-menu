import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const TARGET_DIRS = ['src', 'data', 'pipeline/p3r', 'extractor'];
const SKIP_DIR_NAMES = new Set([
  'node_modules',
  '.venv',
  '__pycache__',
  'bin',
  'obj',
  '.git',
  'generated',
]);
const FORBIDDEN_RE = /\b(TODO|FIXME|XXX|placeholder|lorem|ipsum|dummy|stub|mock)\b/i;

function collectFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (SKIP_DIR_NAMES.has(entry)) continue;
      if (relative(REPO_ROOT, full) === 'tests/gates') continue;
      collectFiles(full, out);
    } else if (st.isFile()) {
      out.push(full);
    }
  }
}

describe('no-placeholder gate', () => {
  it('contains no placeholder or stub markers in source/data/pipeline/extractor', () => {
    const files: string[] = [];
    for (const relDir of TARGET_DIRS) {
      collectFiles(join(REPO_ROOT, relDir), files);
    }

    const hits: string[] = [];
    for (const file of files) {
      const rel = relative(REPO_ROOT, file);
      if (rel.startsWith('tests/gates/')) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, idx) => {
        const m = FORBIDDEN_RE.exec(line);
        if (m) {
          hits.push(`${rel}:${idx + 1}:${m[0]}`);
        }
      });
    }

    expect(hits).toEqual([]);
  });
});
