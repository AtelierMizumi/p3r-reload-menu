import * as THREE from 'three';
import { type RgbaTuple } from '../../render/color';
import { createMesh2D, guardPooledDispose } from '../../render/compositor';
import { layoutText, type GlyphPosition, type GlyphRun } from '../../render/text';

export interface RenderedTextEntry {
  readonly texture: THREE.CanvasTexture;
  readonly width: number;
  readonly height: number;
  readonly geom: THREE.BufferGeometry;
  readonly mat: THREE.MeshBasicMaterial;
  readonly releaseGeom: () => void;
  readonly releaseMat: () => void;
}

interface WrappedLine {
  readonly glyphs: readonly GlyphPosition[];
  readonly width: number;
}

/** Item colours are stored as sRGB, so they reach the canvas unconverted. */
function srgbTupleToStyle(rgba: RgbaTuple): string {
  return new THREE.Color().setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace).getStyle();
}

const HALF = 1 / 2;
const THIRD = 1 / 3;

function splitWordsFromGlyphs(glyphs: readonly GlyphPosition[]): Array<GlyphPosition[]> {
  const tokens: Array<GlyphPosition[]> = [];
  let current: GlyphPosition[] = [];
  for (const g of glyphs) {
    if (g.char === '\n') {
      if (current.length > 0) {
        tokens.push(current);
        current = [];
      }
      tokens.push([g]);
      continue;
    }
    if (g.char === ' ') {
      if (current.length > 0) {
        tokens.push(current);
        current = [];
      }
      tokens.push([g]);
      continue;
    }
    current.push(g);
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function wrapGlyphRun(run: GlyphRun, maxWidth: number): WrappedLine[] {
  if (maxWidth <= 0) {
    const linesByBreak: WrappedLine[] = [];
    let currentLine: GlyphPosition[] = [];
    let curW = 0;
    for (const g of run.glyphs) {
      if (g.char === '\n') {
        linesByBreak.push({ glyphs: currentLine, width: curW });
        currentLine = [];
        curW = 0;
        continue;
      }
      currentLine.push(g);
      curW += g.advance;
    }
    if (currentLine.length > 0 || linesByBreak.length === 0) {
      linesByBreak.push({ glyphs: currentLine, width: curW });
    }
    return linesByBreak;
  }

  const tokens = splitWordsFromGlyphs(run.glyphs);
  const lines: WrappedLine[] = [];
  let lineGlyphs: GlyphPosition[] = [];
  let lineWidth = 0;

  for (const token of tokens) {
    if (token.length === 1 && token[0].char === '\n') {
      lines.push({ glyphs: lineGlyphs, width: lineWidth });
      lineGlyphs = [];
      lineWidth = 0;
      continue;
    }
    const isSpace = token.length === 1 && token[0].char === ' ';
    if (isSpace && lineGlyphs.length === 0) {
      continue;
    }
    let tokenW = 0;
    for (const g of token) tokenW += g.advance;
    if (lineGlyphs.length > 0 && !isSpace && lineWidth + tokenW > maxWidth) {
      lines.push({ glyphs: lineGlyphs, width: lineWidth });
      lineGlyphs = [...token];
      lineWidth = tokenW;
    } else {
      lineGlyphs.push(...token);
      lineWidth += tokenW;
    }
  }
  if (lineGlyphs.length > 0 || lines.length === 0) {
    lines.push({ glyphs: lineGlyphs, width: lineWidth });
  }
  return lines;
}

function renderWrappedGlyphRun(
  run: GlyphRun,
  color: RgbaTuple,
  maxWidth: number,
  lineHeightOverride: number,
): RenderedTextEntry {
  const canvas = document.createElement('canvas');
  const lines = wrapGlyphRun(run, maxWidth);
  const lineHeight = lineHeightOverride > 0 ? lineHeightOverride : run.fontSize + run.rowOffset;
  let maxW = 1;
  for (const line of lines) {
    maxW = Math.max(maxW, line.width);
  }
  canvas.width = Math.max(1, Math.ceil(maxW + run.italicOffset + 2));
  canvas.height = Math.max(1, Math.ceil(lines.length * lineHeight + run.fontSize * THIRD));

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${run.fontSize}px "${run.fontFamily}"`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = srgbTupleToStyle(color);
    ctx.globalAlpha = Math.min(1, Math.max(0, color[3]));

    const skew = run.fontSize > 0 ? -run.italicOffset / run.fontSize : 0;
    for (let li = 0; li < lines.length; li += 1) {
      let cursorX = 0;
      const y = li * lineHeight;
      for (const glyph of lines[li].glyphs) {
        ctx.save();
        ctx.translate(cursorX + glyph.leftAdjustment, y);
        if (skew !== 0) {
          ctx.transform(1, 0, skew, 1, 0, 0);
        }
        if (run.widthScale !== 1) {
          ctx.scale(run.widthScale, 1);
        }
        ctx.fillText(glyph.char, 0, 0);
        ctx.restore();
        cursorX += glyph.advance;
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const geom = new THREE.BufferGeometry();
  const w = canvas.width;
  const h = canvas.height;
  geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 0, w, 0, 0, 0, h, 0, w, h, 0]), 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return {
    texture,
    width: w,
    height: h,
    geom,
    mat,
    releaseGeom: guardPooledDispose(geom),
    releaseMat: guardPooledDispose(mat),
  };
}

export interface TextSpriteCache {
  draw(
    scene: THREE.Scene,
    opts: {
      fontId: string;
      textId: string;
      x: number;
      y: number;
      fontSize: number;
      color: RgbaTuple;
      widthScale?: number;
      columnOffset?: number;
      spaceEm?: number;
      italic?: boolean;
      maxWidth?: number;
      lineHeight?: number;
      alignCenter?: boolean;
      alpha?: number;
    },
  ): void;
  dispose(): void;
}

/** Cache CanvasTextures and draw top-down 2D text quads into a Three.js Scene. */
export function createTextSpriteCache(): TextSpriteCache {
  const entries = new Map<string, RenderedTextEntry>();

  function getOrCreate(
    fontId: string,
    textId: string,
    fontSize: number,
    color: RgbaTuple,
    widthScale: number,
    italic: boolean,
    maxWidth: number,
    lineHeight: number,
    columnOffset: number,
    spaceEm: number | undefined,
  ): RenderedTextEntry | null {
    if (typeof document === 'undefined') return null;
    const key = [
      fontId,
      textId,
      fontSize,
      widthScale,
      italic ? 1 : 0,
      maxWidth,
      lineHeight,
      columnOffset,
      spaceEm ?? '',
      color[0],
      color[1],
      color[2],
      color[3],
    ].join('|');
    const cached = entries.get(key);
    if (cached) return cached;

    const run = layoutText(fontId, textId, {
      fontSize,
      widthScale,
      columnOffset,
      spaceEm,
      italic,
    });
    const rendered = renderWrappedGlyphRun(run, color, maxWidth, lineHeight);
    entries.set(key, rendered);
    return rendered;
  }

  function draw(
    scene: THREE.Scene,
    opts: {
      fontId: string;
      textId: string;
      x: number;
      y: number;
      fontSize: number;
      color: RgbaTuple;
      widthScale?: number;
      columnOffset?: number;
      spaceEm?: number;
      italic?: boolean;
      maxWidth?: number;
      lineHeight?: number;
      alignCenter?: boolean;
      alpha?: number;
    },
  ): void {
    const entry = getOrCreate(
      opts.fontId,
      opts.textId,
      opts.fontSize,
      opts.color,
      opts.widthScale ?? 1,
      opts.italic ?? false,
      opts.maxWidth ?? 0,
      opts.lineHeight ?? 0,
      opts.columnOffset ?? 0,
      opts.spaceEm,
    );
    if (!entry) return;

    entry.mat.opacity = opts.alpha ?? 1;
    const drawX = opts.alignCenter ? opts.x - entry.width * HALF : opts.x;
    scene.add(createMesh2D(entry.geom, entry.mat, drawX, opts.y, 0));
  }

  function dispose(): void {
    for (const entry of entries.values()) {
      entry.releaseGeom();
      entry.releaseMat();
      entry.texture.dispose();
    }
    entries.clear();
  }

  return { draw, dispose };
}
