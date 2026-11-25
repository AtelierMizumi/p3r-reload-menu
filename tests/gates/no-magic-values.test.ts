import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const SRC_DIR = join(REPO_ROOT, 'src');
const ALLOWED_NUMBERS = new Set([-1, 0, 1, 2, 3, 4]);
const COLOR_HEX_RE = /#[0-9a-f]{3,8}\b/i;
const COLOR_FN_RE = /\b(rgb|rgba|hsl)\(/i;

function collectTsFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      const rel = relative(REPO_ROOT, full).replaceAll('\\', '/');
      if (rel === 'src/generated' || rel.startsWith('src/generated/')) continue;
      collectTsFiles(full, out);
    } else if (st.isFile() && full.endsWith('.ts')) {
      out.push(full);
    }
  }
}

function checkColorText(
  text: string,
  node: ts.Node,
  sf: ts.SourceFile,
  rel: string,
  violations: string[],
): void {
  const hexMatch = COLOR_HEX_RE.exec(text);
  if (hexMatch) {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    violations.push(`${rel}:${line + 1}:${hexMatch[0]}`);
  }
  const fnMatch = COLOR_FN_RE.exec(text);
  if (fnMatch) {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    violations.push(`${rel}:${line + 1}:${fnMatch[0]}`);
  }
}

describe('no-magic-values gate', () => {
  it('allows no color literals or numeric literals outside {-1,0,1,2,3,4} in src/', () => {
    const files: string[] = [];
    collectTsFiles(SRC_DIR, files);

    const violations: string[] = [];

    for (const file of files) {
      const rel = relative(REPO_ROOT, file).replaceAll('\\', '/');
      const sourceText = readFileSync(file, 'utf8');
      const sf = ts.createSourceFile(file, sourceText, ts.ScriptTarget.ES2022, true);

      const visit = (node: ts.Node): void => {
        if (
          ts.isPrefixUnaryExpression(node) &&
          node.operator === ts.SyntaxKind.MinusToken &&
          ts.isNumericLiteral(node.operand)
        ) {
          const value = -Number(node.operand.text);
          if (!ALLOWED_NUMBERS.has(value)) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            violations.push(`${rel}:${line + 1}:${value}`);
          }
          return;
        }

        if (ts.isNumericLiteral(node)) {
          const value = Number(node.text);
          if (!ALLOWED_NUMBERS.has(value)) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            violations.push(`${rel}:${line + 1}:${node.text}`);
          }
          return;
        }

        if (
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)
        ) {
          checkColorText(node.text, node, sf, rel, violations);
        }

        ts.forEachChild(node, visit);
      };

      visit(sf);
    }

    expect(violations).toEqual([]);
  });
});
