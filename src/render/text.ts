import * as THREE from 'three';
import { fonts, text } from '../generated';
import { rgbTupleToStyle, type RgbaTuple } from './color';
import { cssFontFamily } from './fontCss';

export type FontId = keyof typeof fonts.assets | keyof typeof fonts.faces | string;
export type TextId = string;
export type FontStylePreset = 'MediumStyle' | 'SmallStyle' | 'SSmallStyle';

export interface TextStyleDef {
  stylePreset?: FontStylePreset;
  fontSize?: number;
  scale?: number;
  widthScale?: number;
  columnOffset?: number;
  rowOffset?: number;
  italic?: boolean | 'PersonaStatus' | 'Theurgia';
  /** Advance of the space in em, before widthScale. Replaces the font's space and its FontAdjustment padding. */
  spaceEm?: number;
  measureAdvance?: (ch: string, fontFamily: string, fontSize: number) => number;
}

export interface GlyphPosition {
  char: string;
  codePoint: number;
  x: number;
  y: number;
  line: number;
  baseAdvance: number;
  leftAdjustment: number;
  rightAdjustment: number;
  advance: number;
}

export interface GlyphRun {
  text: string;
  fontId: string;
  fontFamily: string;
  fontSize: number;
  scale: number;
  widthScale: number;
  columnOffset: number;
  rowOffset: number;
  italicOffset: number;
  lineCount: number;
  width: number;
  height: number;
  glyphs: GlyphPosition[];
}

export interface RenderTextOptions {
  color?: RgbaTuple;
  canvas?: HTMLCanvasElement;
  flipY?: boolean;
  /** Soft halo behind the glyphs (selected party name). */
  glow?: { readonly color: RgbaTuple; readonly blurPx: number; readonly passes?: number };
}

const FONT_ASSETS = fonts.assets as Record<
  string,
  { legacyFontSize: number; compositeFont?: { DefaultTypeface?: { Fonts?: Array<{ Font?: { LocalFontFaceAsset?: { ObjectName?: string } } }> } } }
>;
const FONT_FACES = fonts.faces as Record<string, { family: string; url: string; bytes: number }>;

const ADJUSTMENT_BY_CODE = new Map<number, { left: number; right: number }>();
for (const entry of fonts.adjustments) {
  ADJUSTMENT_BY_CODE.set(entry.Value.Code, {
    left: entry.Value.Left_Adjustment,
    right: entry.Value.Right_Adjustment,
  });
}

const CJK_RE = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u;
const HALF = 1 / 2;
const THIRD = 1 / 3;
const DESCENDER_EM = THIRD;

function extractRowString(row: unknown): string | undefined {
  if (typeof row === 'string') return row;
  if (!row || typeof row !== 'object') return undefined;
  const obj = row as Record<string, unknown>;

  for (const field of ['Text', 'Name', 'mName', 'LocalizedString', 'SourceString']) {
    const val = obj[field];
    if (typeof val === 'string') return val;
    if (val && typeof val === 'object') {
      const nested = (val as Record<string, unknown>).LocalizedString ??
        (val as Record<string, unknown>).SourceString;
      if (typeof nested === 'string') return nested;
    }
  }
  return undefined;
}

function lookupInTable(tableName: string, key: string): string | undefined {
  const table = text.tables[tableName];
  if (!table) return undefined;
  if (Array.isArray(table)) {
    for (const row of table) {
      if (row && typeof row === 'object') {
        const rec = row as Record<string, unknown>;
        if (rec.KewWord === key || rec.Keyword === key || rec.Key === key) {
          const str = extractRowString(rec);
          if (str !== undefined) return str;
        }
      }
    }
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && idx < table.length) {
      return extractRowString(table[idx]);
    }
    return undefined;
  }
  if (typeof table === 'object') {
    const rows = table as Record<string, unknown>;
    if (key in rows) {
      return extractRowString(rows[key]);
    }
  }
  return undefined;
}

/** Resolve a TextId from generated.text (BMD, DataTables, UITextDataAsset, or name tables). */
export function resolveText(textId: TextId): string {
  const parts = textId.split('.');
  if (parts.length >= 3 && parts[0] === 'bmd') {
    const val = text.bmd[parts[1]]?.[parts.slice(2).join('.')];
    if (val !== undefined) return val;
  }
  if (parts.length >= 3 && parts[0] === 'tables') {
    const val = lookupInTable(parts[1], parts.slice(2).join('.'));
    if (val !== undefined) return val;
  }
  if (parts.length >= 3 && parts[0] === 'names') {
    const arr = text.names[parts[1]];
    const idx = Number(parts[2]);
    if (arr && Number.isInteger(idx) && idx >= 0 && idx < arr.length) {
      const val = extractRowString(arr[idx]);
      if (val !== undefined) return val;
    }
  }
  if (parts.length === 2) {
    const [ns, key] = parts;
    const bmdHit = text.bmd[ns]?.[key];
    if (bmdHit !== undefined) return bmdHit;
    const tblHit = lookupInTable(ns, key);
    if (tblHit !== undefined) return tblHit;
  }

  for (const sheet of Object.values(text.bmd)) {
    if (textId in sheet) return sheet[textId];
  }
  const uiHit = lookupInTable('UITextDataAsset', textId);
  if (uiHit !== undefined) return uiHit;

  throw new Error(`Unknown textId in generated.text: ${textId}`);
}

function resolveFontInfo(fontId: FontId): { family: string; legacyFontSize: number } {
  const asset = FONT_ASSETS[fontId];
  if (asset) {
    const objName =
      asset.compositeFont?.DefaultTypeface?.Fonts?.[0]?.Font?.LocalFontFaceAsset?.ObjectName ?? '';
    const match = /FontFace'([^']+)'/.exec(objName);
    const faceKey = match?.[1] ?? fontId.replace(/^Font_/, '').replace(/_Font$/, '');
    const face = FONT_FACES[faceKey];
    return {
      family: face?.family ?? faceKey,
      legacyFontSize: asset.legacyFontSize,
    };
  }

  const face = FONT_FACES[fontId];
  if (face) {
    const matchingAsset = Object.values(FONT_ASSETS).find((a) => {
      const objName =
        a.compositeFont?.DefaultTypeface?.Fonts?.[0]?.Font?.LocalFontFaceAsset?.ObjectName ?? '';
      return objName.includes(face.family);
    });
    return {
      family: face.family,
      legacyFontSize: matchingAsset?.legacyFontSize ?? FONT_ASSETS['Font_FOT-SkipPro-E'].legacyFontSize,
    };
  }

  throw new Error(`Unknown fontId in generated.fonts: ${fontId}`);
}

let sharedMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getBrowserMeasureContext(): CanvasRenderingContext2D | null {
  if (sharedMeasureCtx !== undefined) return sharedMeasureCtx;
  if (typeof document === 'undefined') {
    sharedMeasureCtx = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  sharedMeasureCtx = canvas.getContext('2d');
  return sharedMeasureCtx;
}

function defaultMeasureAdvance(ch: string, fontFamily: string, fontSize: number): number {
  const ctx = getBrowserMeasureContext();
  if (ctx) {
    ctx.font = `${fontSize}px ${cssFontFamily(fontFamily)}`;
    return ctx.measureText(ch).width;
  }
  if (ch === ' ') return fontSize * THIRD;
  if (CJK_RE.test(ch)) return fontSize;
  return fontSize * HALF;
}

/** Lay out a resolved game text string into positioned glyphs using FSA_FontStyle and FontAdjustmentDataAsset. */
export function layoutText(
  fontId: FontId,
  textId: TextId,
  style: TextStyleDef = {},
): GlyphRun {
  return buildTextRun(resolveText(textId), fontId, style);
}

/** Canvas height needed to draw a run without clipping glyph parts that hang below the em box. */
export function glyphRunCanvasHeight(run: GlyphRun): number {
  return Math.max(1, Math.ceil(run.height + run.fontSize * DESCENDER_EM));
}

/** Lay out a literal string with the same rules as layoutText. */
export function buildTextRun(resolved: string, fontId: FontId, style: TextStyleDef = {}): GlyphRun {
  const { family, legacyFontSize } = resolveFontInfo(fontId);

  const preset = style.stylePreset ? fonts.styles[style.stylePreset] : undefined;
  const scale = style.scale ?? preset?.Scale ?? 1;
  const widthScale = style.widthScale ?? preset?.WidthScale ?? 1;
  const presetColumnOffset =
    preset && 'ColumnOffset' in preset && typeof preset.ColumnOffset === 'number'
      ? preset.ColumnOffset
      : 0;
  const columnOffset = style.columnOffset ?? presetColumnOffset;
  const rowOffset = style.rowOffset ?? preset?.RowOffset ?? 0;
  const fontSize = style.fontSize ?? legacyFontSize * scale;

  let italicOffset = 0;
  if (style.italic === 'PersonaStatus') {
    italicOffset = fonts.styles.PersonaStatusItalicOffset;
  } else if (style.italic === 'Theurgia') {
    italicOffset = fonts.styles.TheurgiaItalicOffset;
  } else if (style.italic) {
    italicOffset = fonts.styles.ItalicOffset;
  }

  const measure = style.measureAdvance ?? defaultMeasureAdvance;
  const lineHeight = fontSize + rowOffset;

  const glyphs: GlyphPosition[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let line = 0;
  let maxWidth = 0;

  for (const ch of resolved) {
    if (ch === '\r') continue;
    if (ch === '\n') {
      maxWidth = Math.max(maxWidth, cursorX);
      cursorX = 0;
      line += 1;
      cursorY = line * lineHeight;
      continue;
    }

    const cp = ch.codePointAt(0) ?? 0;
    // Styles measured from footage (spaceEm set) match the game without the FontAdjustment padding.
    const adj = style.spaceEm !== undefined ? undefined : ADJUSTMENT_BY_CODE.get(cp);
    const leftAdj = adj?.left ?? 0;
    const rightAdj = adj?.right ?? 0;
    const baseAdvance =
      ch === ' ' && style.spaceEm !== undefined
        ? style.spaceEm * fontSize
        : measure(ch, family, fontSize);
    const scaledWidth = baseAdvance * widthScale;
    const x = cursorX + leftAdj;
    const advance = scaledWidth + leftAdj + rightAdj + columnOffset;

    glyphs.push({
      char: ch,
      codePoint: cp,
      x,
      y: cursorY,
      line,
      baseAdvance,
      leftAdjustment: leftAdj,
      rightAdjustment: rightAdj,
      advance,
    });

    cursorX += advance;
    maxWidth = Math.max(maxWidth, cursorX);
  }

  const lineCount = line + 1;
  const totalHeight = Math.max(fontSize, line * lineHeight + fontSize);

  return {
    text: resolved,
    fontId,
    fontFamily: family,
    fontSize,
    scale,
    widthScale,
    columnOffset,
    rowOffset,
    italicOffset,
    lineCount,
    width: Math.max(1, maxWidth + italicOffset),
    height: Math.max(1, totalHeight),
    glyphs,
  };
}

/** Render a computed GlyphRun onto a 2D canvas and wrap it in a THREE.CanvasTexture. */
export function renderGlyphRunToTexture(
  run: GlyphRun,
  options: RenderTextOptions = {},
): THREE.CanvasTexture {
  const canvas =
    options.canvas ??
    (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  if (!canvas) {
    throw new Error('renderGlyphRunToTexture requires a DOM document or an explicit canvas');
  }

  canvas.width = Math.max(1, Math.ceil(run.width));
  canvas.height = glyphRunCanvasHeight(run);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for text rendering');
  }

  const color = options.color ?? [1, 1, 1, 1];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `${run.fontSize}px ${cssFontFamily(run.fontFamily)}`;
  ctx.textBaseline = 'top';
  ctx.fillStyle = rgbTupleToStyle(color);
  ctx.globalAlpha = Math.min(1, Math.max(0, color[3]));

  if (options.glow) {
    ctx.shadowColor = rgbTupleToStyle(options.glow.color);
    ctx.shadowBlur = options.glow.blurPx;
  }

  const skew = run.fontSize > 0 ? -run.italicOffset / run.fontSize : 0;

  const drawGlyphs = (): void => {
    for (const glyph of run.glyphs) {
      ctx.save();
      ctx.translate(glyph.x, glyph.y);
      if (skew !== 0) {
        ctx.transform(1, 0, skew, 1, 0, 0);
      }
      if (run.widthScale !== 1) {
        ctx.scale(run.widthScale, 1);
      }
      ctx.fillText(glyph.char, 0, 0);
      ctx.restore();
    }
  };
  // One shadow pass is fainter than the glow in the footage, so it can be stacked.
  for (let pass = 0; pass < (options.glow?.passes ?? 1); pass++) drawGlyphs();

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = options.flipY ?? false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
