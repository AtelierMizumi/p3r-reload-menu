import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const GENERATED_DIR = resolve(REPO_ROOT, 'src/generated');
const PROVENANCE_PATH = resolve(GENERATED_DIR, 'provenance.json');
const INDEX_TS_PATH = resolve(GENERATED_DIR, 'index.ts');
const SCHEMA_PATH = resolve(REPO_ROOT, 'pipeline/p3r/schemas/provenance.schema.json');
const REGISTRY_PATH = resolve(REPO_ROOT, 'data/footage-registry.json');
const ENV_PATH = resolve(REPO_ROOT, '.env');

const REQUIRED_DOMAINS = [
  'meta',
  'layout',
  'params',
  'curves',
  'sprites',
  'plg',
  'uim',
  'text',
  'fonts',
  'input',
  'menuGraph',
  'camera',
  'lookAdjust',
  'characters',
  'materials',
  'audio',
  'fixture',
  'measurements',
  'assets',
] as const;

type PakProvenance = {
  kind: 'pak';
  assetPath: string;
  file: string;
  sha256: string;
  pointer: string;
};

type FootageProvenance = {
  kind: 'footage';
  footageId: string;
  frames: [number, number];
  method: string;
};

type DerivedProvenance = {
  kind: 'derived';
  from: string[];
  formula: string;
};

type ProvenanceRecord = PakProvenance | FootageProvenance | DerivedProvenance;

const SHA256_RE = /^[0-9a-f]{64}$/;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val) && !ArrayBuffer.isView(val);
}

function validateRecordShape(id: string, rec: unknown): void {
  expect(isPlainObject(rec), `provenance[${id}] must be an object`).toBe(true);
  const obj = rec as Record<string, unknown>;
  const kind = obj.kind;
  expect(['pak', 'footage', 'derived'], `provenance[${id}].kind invalid: ${String(kind)}`).toContain(kind);

  if (kind === 'pak') {
    expect(Object.keys(obj).sort()).toEqual(['assetPath', 'file', 'kind', 'pointer', 'sha256']);
    expect(typeof obj.assetPath === 'string' && obj.assetPath.length > 0).toBe(true);
    expect(typeof obj.file === 'string' && obj.file.length > 0).toBe(true);
    expect(typeof obj.sha256 === 'string' && SHA256_RE.test(obj.sha256)).toBe(true);
    expect(typeof obj.pointer === 'string' && obj.pointer.length > 0).toBe(true);
  } else if (kind === 'footage') {
    expect(Object.keys(obj).sort()).toEqual(['footageId', 'frames', 'kind', 'method']);
    expect(typeof obj.footageId === 'string' && /^[A-Za-z0-9_-]+$/.test(obj.footageId)).toBe(true);
    expect(Array.isArray(obj.frames) && obj.frames.length === 2).toBe(true);
    const [a, b] = obj.frames as unknown[];
    expect(Number.isInteger(a) && (a as number) >= 0).toBe(true);
    expect(Number.isInteger(b) && (b as number) >= 0).toBe(true);
    expect(typeof obj.method === 'string' && obj.method.length > 0).toBe(true);
  } else {
    expect(Object.keys(obj).sort()).toEqual(['formula', 'from', 'kind']);
    expect(Array.isArray(obj.from) && obj.from.length > 0).toBe(true);
    for (const src of obj.from as unknown[]) {
      expect(typeof src === 'string' && src.length > 0).toBe(true);
    }
    expect(typeof obj.formula === 'string' && obj.formula.length > 0).toBe(true);
  }
}

function hasProvenanceForPath(segments: string[], provenance: Record<string, ProvenanceRecord>): boolean {
  for (let i = segments.length; i >= 1; i--) {
    const candidate = segments.slice(0, i).join('.');
    if (candidate in provenance) {
      return true;
    }
  }
  return false;
}

function findUncoveredLeafPaths(
  node: unknown,
  segments: string[],
  provenance: Record<string, ProvenanceRecord>,
  missing: string[],
): void {
  if (hasProvenanceForPath(segments, provenance)) {
    return;
  }
  if (ArrayBuffer.isView(node)) {
    missing.push(segments.join('.'));
    return;
  }
  if (Array.isArray(node)) {
    if (node.length === 0) {
      missing.push(segments.join('.'));
      return;
    }
    for (let i = 0; i < node.length; i++) {
      findUncoveredLeafPaths(node[i], [...segments, String(i)], provenance, missing);
    }
    return;
  }
  if (isPlainObject(node)) {
    const keys = Object.keys(node);
    if (keys.length === 0) {
      missing.push(segments.join('.'));
      return;
    }
    for (const key of keys) {
      findUncoveredLeafPaths(node[key], [...segments, key], provenance, missing);
    }
    return;
  }
  missing.push(segments.join('.'));
}

function sha256File(filePath: string, cache: Map<string, string>): string {
  const cached = cache.get(filePath);
  if (cached !== undefined) return cached;
  const digest = createHash('sha256').update(readFileSync(filePath)).digest('hex');
  cache.set(filePath, digest);
  return digest;
}

describe('provenance gate', () => {
  it('validates src/generated/provenance.json, exported coverage, disk hashes, footage bounds, and derived DAG', async () => {
    expect(existsSync(PROVENANCE_PATH), 'Run `pnpm gen` to produce src/generated/provenance.json').toBe(true);
    expect(existsSync(INDEX_TS_PATH), 'Run `pnpm gen` to produce src/generated/index.ts').toBe(true);
    expect(existsSync(SCHEMA_PATH)).toBe(true);

    const schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8')) as { type: string };
    expect(schema.type).toBe('object');

    const provenance = JSON.parse(readFileSync(PROVENANCE_PATH, 'utf8')) as Record<string, ProvenanceRecord>;
    expect(isPlainObject(provenance)).toBe(true);
    expect(Object.keys(provenance).length).toBeGreaterThan(0);

    for (const [id, rec] of Object.entries(provenance)) {
      validateRecordShape(id, rec);
    }

    const envParsed = dotenv.parse(readFileSync(ENV_PATH, 'utf8'));
    const extractDir = resolve(envParsed.P3R_EXTRACT_DIR ?? process.env.P3R_EXTRACT_DIR ?? '');
    expect(extractDir.length).toBeGreaterThan(0);
    const extractPrefix = extractDir.endsWith(sep) ? extractDir : `${extractDir}${sep}`;

    const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8')) as {
      footage: Array<{ id: string; frameCount: number }>;
    };
    const frameCountById = new Map(registry.footage.map((f) => [f.id, f.frameCount]));

    const hashCache = new Map<string, string>();
    for (const [id, rec] of Object.entries(provenance)) {
      if (rec.kind === 'pak') {
        const resolvedFile = resolve(rec.file);
        expect(
          resolvedFile.startsWith(extractPrefix),
          `provenance[${id}].file (${resolvedFile}) must live under ${extractDir}`,
        ).toBe(true);
        expect(existsSync(resolvedFile), `provenance[${id}].file missing on disk: ${resolvedFile}`).toBe(true);
        expect(sha256File(resolvedFile, hashCache), `sha256 mismatch for ${id}`).toBe(rec.sha256);
      } else if (rec.kind === 'footage') {
        const fc = frameCountById.get(rec.footageId);
        expect(fc, `provenance[${id}]: unknown footageId ${rec.footageId}`).toBeDefined();
        const [startFrame, endFrame] = rec.frames;
        expect(startFrame).toBeGreaterThanOrEqual(0);
        expect(endFrame).toBeGreaterThanOrEqual(startFrame);
        expect(endFrame).toBeLessThan(fc!);
      } else {
        for (const dep of rec.from) {
          expect(dep in provenance, `provenance[${id}] references missing dependency ${dep}`).toBe(true);
        }
      }
    }

    // Cycle check across derived records
    const state = new Map<string, 'visiting' | 'visited'>();
    function visitDerived(id: string): void {
      const cur = state.get(id);
      if (cur === 'visited') return;
      expect(cur, `Circular derived provenance cycle at ${id}`).not.toBe('visiting');
      const rec = provenance[id];
      if (!rec || rec.kind !== 'derived') {
        state.set(id, 'visited');
        return;
      }
      state.set(id, 'visiting');
      for (const dep of rec.from) {
        visitDerived(dep);
      }
      state.set(id, 'visited');
    }
    for (const id of Object.keys(provenance)) {
      visitDerived(id);
    }

    // Coverage check across all exported domains of src/generated/index.ts
    const generated = (await import('../../src/generated/index')) as Record<string, unknown>;
    const missingPaths: string[] = [];
    for (const domain of REQUIRED_DOMAINS) {
      expect(domain in generated, `Missing required generated export: ${domain}`).toBe(true);
      findUncoveredLeafPaths(generated[domain], [domain], provenance, missingPaths);
    }
    expect(missingPaths.slice(0, 20)).toEqual([]);
  }, 30_000);
});
