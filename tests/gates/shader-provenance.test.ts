import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import dotenv from 'dotenv';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const SHADERS_SRC_DIR = resolve(REPO_ROOT, 'src/render/shaders');
const PROVENANCE_PATH = resolve(REPO_ROOT, 'src/generated/provenance.json');
const ENV_PATH = resolve(REPO_ROOT, '.env');

const PROVENANCE_HEADER_RE = /^\/\/ provenance:\s*(\S+)/;

const THREE_GLSL3_VERT_PREAMBLE = `#version 300 es
precision highp float;
precision highp int;
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
in vec3 position;
in vec3 normal;
in vec2 uv;
in vec2 uv1;
in vec4 color;
in vec4 skinIndex;
in vec4 skinWeight;
`;

const THREE_GLSL3_FRAG_PREAMBLE = `#version 300 es
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
`;

type ProvenanceRecord = {
  kind: string;
  assetPath?: string;
  file?: string;
  sha256?: string;
  pointer?: string;
};

function collectGlslFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectGlslFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.glsl')) {
      out.push(full);
    }
  }
  return out.sort();
}

function sha256File(filePath: string): string {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

describe('shader-provenance gate', () => {
  it('requires every src/render/shaders/*.glsl to have valid provenance and compile cleanly as GLSL ES 3.00', () => {
    const glslFiles = collectGlslFiles(SHADERS_SRC_DIR);
    expect(glslFiles.length).toBeGreaterThan(0);
    expect(existsSync(PROVENANCE_PATH), 'Run `pnpm gen` to produce src/generated/provenance.json').toBe(true);

    const provenance = JSON.parse(readFileSync(PROVENANCE_PATH, 'utf8')) as Record<string, ProvenanceRecord>;
    const envParsed = existsSync(ENV_PATH) ? dotenv.parse(readFileSync(ENV_PATH, 'utf8')) : {};
    const extractDir = resolve(envParsed.P3R_EXTRACT_DIR ?? process.env.P3R_EXTRACT_DIR ?? '');
    expect(extractDir.length).toBeGreaterThan(0);

    const decompiledShadersRoot = resolve(extractDir, 'shaders');
    const decompiledPrefix = decompiledShadersRoot.endsWith(sep)
      ? decompiledShadersRoot
      : `${decompiledShadersRoot}${sep}`;

    for (const file of glslFiles) {
      const source = readFileSync(file, 'utf8');
      const firstLine = source.split('\n', 1)[0] ?? '';
      const match = PROVENANCE_HEADER_RE.exec(firstLine);
      expect(match, `${file} line 1 must match '// provenance: <id>'`).not.toBeNull();

      const provId = match![1]!;
      const rec = provenance[provId] ?? provenance[`shader:${provId}`];
      expect(rec, `${file}: provenance ID '${provId}' not found in src/generated/provenance.json`).toBeDefined();
      expect(rec!.kind).toBe('pak');

      const decompiledFile = resolve(rec!.file ?? '');
      expect(
        decompiledFile.startsWith(decompiledPrefix),
        `${file}: provenance file '${decompiledFile}' must reside under ${decompiledShadersRoot}`,
      ).toBe(true);
      expect(existsSync(decompiledFile), `${file}: decompiled shader missing: ${decompiledFile}`).toBe(true);
      expect(sha256File(decompiledFile), `${file}: sha256 mismatch for ${decompiledFile}`).toBe(rec!.sha256);

      const isVert = file.endsWith('.vert.glsl');
      const isFrag = file.endsWith('.frag.glsl');
      expect(isVert || isFrag, `${file} must end in .vert.glsl or .frag.glsl`).toBe(true);

      const stage = isVert ? 'vert' : 'frag';
      const preamble = isVert ? THREE_GLSL3_VERT_PREAMBLE : THREE_GLSL3_FRAG_PREAMBLE;
      expect(source).not.toMatch(/^\s*#version\b/m);

      execFileSync('glslangValidator', ['--stdin', '-S', stage], {
        input: `${preamble}\n${source}`,
        encoding: 'utf8',
      });
    }
  });
});
