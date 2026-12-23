import * as THREE from 'three';
import { measurements } from '../../generated';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import type { SpriteBatch } from '../../render/spr';
import { buildTextRun, glyphRunCanvasHeight, renderGlyphRunToTexture, type TextStyleDef } from '../../render/text';

/**
 * The two detail pages (Persona status, Stats character) are drawn on a sheet turned by one fixed angle about the screen
 * centre. Turned back level, the footage shows every native sprite there at its own size, so positions inside a tilted
 * group are plain offsets from the screen centre with scale 1.
 */
interface TiltMeasurements {
  readonly originX: number;
  readonly originY: number;
  readonly angleDeg: number;
  /** Outlines traced from footage; path units are screen pixels. */
  readonly letters: Readonly<Record<string, { readonly width: number; readonly height: number; readonly path: string } | undefined>>;
  readonly letterScale: number;
  readonly textFontId: string;
}

export const TILT = (measurements['camp-common'] as unknown as { tilt: TiltMeasurements }).tilt;

/** Render order of a sheet's sprites and labels; its shapes stay at 0. */
export const SPRITES_ABOVE_SHAPES = 1;

export function createTiltedGroup(): THREE.Group {
  const group = new THREE.Group();
  group.position.set(TILT.originX, TILT.originY, 0);
  group.rotation.z = THREE.MathUtils.degToRad(TILT.angleDeg);
  return group;
}

/** Screen point of an offset inside the tilted sheet. */
export function tiltedToScreen(x: number, y: number): { x: number; y: number } {
  const a = THREE.MathUtils.degToRad(TILT.angleDeg);
  return {
    x: TILT.originX + x * Math.cos(a) - y * Math.sin(a),
    y: TILT.originY + x * Math.sin(a) + y * Math.cos(a),
  };
}

function texturedQuad(w: number, h: number, slant = 0): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute([slant * h, 0, 0, w + slant * h, 0, 0, w, h, 0, 0, h, 0], 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geom.setIndex([0, 1, 2, 0, 2, 3]);
  return geom;
}

interface TextEntry {
  readonly tex: THREE.CanvasTexture;
  readonly w: number;
  readonly h: number;
}

export interface LabelOptions {
  readonly alpha?: number;
  readonly centred?: boolean;
  /** Sideways lean of the letters, as a share of their height. */
  readonly slant?: number;
}

export interface LabelFactory {
  /** Text in the game's font metrics; x is the left edge, or the centre when `centred`. */
  text(str: string, style: TextStyleDef, color: RgbaTuple, x: number, y: number, options?: LabelOptions): THREE.Mesh | null;
  /** The slanted L / R letter: white with a black outline, its outside edge filling the given box exactly. */
  letter(str: string, box: readonly number[], outlinePx: number, alpha?: number, slant?: number): THREE.Mesh | null;
  dispose(): void;
}

export function createLabelFactory(): LabelFactory {
  const cache = new Map<string, TextEntry>();

  function letterEntry(str: string, outlinePx: number): TextEntry | null {
    const key = `letter|${str}|${outlinePx}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const shape = TILT.letters[str];
    if (!shape) return null;
    const k = TILT.letterScale;
    const w = Math.ceil((shape.width + outlinePx * 2) * k);
    const h = Math.ceil((shape.height + outlinePx * 2) * k);
    canvas.width = w;
    canvas.height = h;
    ctx.scale(k, k);
    ctx.translate(outlinePx, outlinePx);
    const path = new Path2D(shape.path);
    ctx.lineJoin = 'miter';
    ctx.lineWidth = outlinePx * 2;
    ctx.strokeStyle = 'black';
    ctx.stroke(path);
    ctx.fillStyle = 'white';
    ctx.fill(path, 'evenodd');
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const entry = { tex, w, h };
    cache.set(key, entry);
    return entry;
  }

  return {
    text(str, style, color, x, y, { alpha = 1, centred = false, slant = 0 } = {}) {
      if (!str || typeof document === 'undefined') return null;
      const key = `${str}|${style.fontSize}|${style.widthScale}|${rgbTupleToStyle(color)}`;
      let entry = cache.get(key);
      if (!entry) {
        const run = buildTextRun(str, TILT.textFontId, style);
        const tex = renderGlyphRunToTexture(run, { color, flipY: false });
        tex.colorSpace = THREE.SRGBColorSpace;
        entry = { tex, w: Math.ceil(run.width), h: glyphRunCanvasHeight(run) };
        cache.set(key, entry);
      }
      return createMesh2D(
        texturedQuad(entry.w, entry.h, slant),
        createBasicMaterial2D({ map: entry.tex, opacity: alpha }),
        centred ? x - entry.w / 2 : x,
        y,
        0,
      );
    },
    letter(str, box, outlinePx, alpha = 1, slant = 0) {
      if (typeof document === 'undefined') return null;
      const [left, top, right, bottom] = box;
      const entry = letterEntry(str, outlinePx);
      if (!entry) return null;
      return createMesh2D(
        texturedQuad(right - left, bottom - top, slant),
        createBasicMaterial2D({ map: entry.tex, opacity: alpha }),
        left,
        top,
        0,
      );
    },
    dispose() {
      for (const entry of cache.values()) entry.tex.dispose();
      cache.clear();
    },
  };
}

/**
 * Put a sprite batch on a sheet, above the sheet's own shapes. Batches keep their mesh between rebuilds while shapes are
 * new each time, and three.js draws equal-order transparent meshes oldest first, so the order has to be explicit.
 */
export function addSpritesAbove(
  sheet: THREE.Object3D,
  batch: SpriteBatch,
  resolveTexture: (url: string) => THREE.Texture | null,
): void {
  const sprites = batch.buildMeshes(resolveTexture);
  sprites.renderOrder = SPRITES_ABOVE_SHAPES;
  sheet.add(sprites);
}
