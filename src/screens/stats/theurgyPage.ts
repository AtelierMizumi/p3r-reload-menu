import * as THREE from 'three';
import { measurements, plg, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import { buildPlgMesh } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch } from '../../render/spr';
import { buildTextRun, type TextStyleDef } from '../../render/text';
import { evaluateAnimFrames, type EOneAnimType } from '../shared/easing';
import { toPoints } from '../shared/polygon';
import { SPRITES_ABOVE_SHAPES, TILT, createTiltedGroup, type LabelFactory } from '../shared/tilted';
import type { StatsTheurgyEntry } from './data';

type Keys = readonly (readonly [frame: number, length: number, openness: number])[];

export interface TheurgyLayout {
  readonly slideFrames: number;
  readonly slideCurve: EOneAnimType;
  /** Sideways the slide runs ahead of its own curve: 1 - (1 - t) ** power. */
  readonly slidePowerX: number;
  /** The lower black bar left of the number runs out of view on this page. */
  readonly lowerTailShift: number;
  readonly redLineBlend: readonly number[];
  /** A member change moves the number this much sooner than on the character page, and clears the glass this much later. */
  readonly numberLead: number;
  readonly clearLag: number;
  readonly coverLag: number;
  /** The L / R arrows stand this much further out. */
  readonly arrowSpread: number;
  readonly cardShift: readonly number[];
  readonly portraitShift: readonly number[];
  readonly shadowShift: readonly number[];
  readonly glassShift: readonly number[];
  readonly discShift: readonly number[];
  readonly floorShift: readonly number[];
  readonly navShift: readonly number[];
  readonly floorGap: readonly number[];
  /** Left of the portrait the glass is flat slate: the card behind it ends out of sight. Screen x where that fades out. */
  readonly slate: { readonly color: RgbaTuple; readonly solidTo: number; readonly goneAt: number };
  /** The portrait alone darkens from this screen height down. */
  readonly dim: { readonly top: number; readonly alpha: number; readonly color: RgbaTuple };
  readonly watermark: { readonly shape: string; readonly at: readonly number[]; readonly scale: number; readonly color: RgbaTuple };
  readonly tab: {
    readonly pillSprite: number;
    readonly pill: readonly number[];
    readonly wordSprite: number;
    readonly word: readonly number[];
    readonly badgeAt: readonly number[];
    readonly slide: number;
    readonly slideWait: number;
    readonly slideFrames: number;
    readonly wait: number;
    readonly frames: number;
  };
  readonly tabHit: readonly number[];
  readonly name: readonly number[];
  readonly nameWait: number;
  readonly nameFrames: number;
  readonly personality: {
    readonly headerSprite: number;
    readonly headerSheet: readonly number[];
    readonly sparkleShape: string;
    readonly sparkles: readonly (readonly number[])[];
    readonly sparkleScale: number;
    readonly sparkleColor: RgbaTuple;
    readonly flavor: readonly number[];
    readonly lineStep: number;
    readonly maxWidth: number;
    readonly trait: readonly number[];
    readonly textColor: RgbaTuple;
    readonly shadowColor: RgbaTuple;
    readonly shadow: readonly number[];
    readonly wait: number;
    readonly frames: number;
  };
  readonly card: {
    readonly angleDeg: number;
    readonly centre: readonly number[];
    readonly backSprite: number;
    readonly backColor: RgbaTuple;
    readonly artSprite: number;
    readonly silhouetteColor: RgbaTuple;
    readonly attrIconOffset: number;
    readonly glowSprite: number;
    readonly side: readonly number[];
    readonly top: readonly number[];
    readonly outlineCentre: readonly number[];
    readonly outlineWidth: number;
    /** While the frame is still shut its two sides read as one thicker line. */
    readonly closedWidth: number;
    readonly openWait: number;
    readonly openKeys: Keys;
    readonly changeKeys: Keys;
    readonly artWait: number;
    readonly artFrames: number;
    readonly miniCentre: readonly number[];
    readonly miniStep: readonly number[];
    readonly miniFarStep: readonly number[];
    readonly miniWait: number;
    readonly miniFrames: number;
    readonly changeFrames: number;
    readonly changeCurve: EOneAnimType;
  };
  readonly arrows: {
    readonly chevronSprite: number;
    readonly fillSprite: number;
    readonly fillColor: RgbaTuple;
    readonly left: readonly number[];
    readonly right: readonly number[];
    readonly fillLeft: readonly number[];
    readonly fillRight: readonly number[];
    readonly wait: number;
    readonly frames: number;
  };
  readonly skill: {
    readonly name: readonly number[];
    readonly infoPillSprite: number;
    readonly infoWordSprite: number;
    readonly info: readonly number[];
    readonly text: readonly number[];
    readonly lineStep: readonly number[];
    readonly maxWidth: number;
    readonly wait: number;
    readonly frames: number;
  };
  readonly changeWait: number;
  readonly changeFrames: number;
  readonly promptSprite: number;
  readonly promptX: number;
  readonly textStyles: Readonly<Record<'name' | 'skill' | 'personality' | 'description', TextStyleDef>>;
}

const HALF = 1 / 2;
const HALF_TURN_DEG = THREE.MathUtils.radToDeg(Math.PI);
const L = (measurements['stats-layout'] as unknown as { theurgy: TheurgyLayout }).theurgy;
const ATTR_STRIPES = (measurements['stats-layout'] as unknown as { characterMap: { theurgiaAttrStripes: Record<string, number | undefined> } })
  .characterMap.theurgiaAttrStripes;
const WHITE: RgbaTuple = [1, 1, 1, 1];
const BLACK: RgbaTuple = [0, 0, 0, 1];

const ramp = (elapsed: number, wait: number, frames: number): number => Math.min(1, Math.max(0, (elapsed - wait) / frames));

/** Outline of the card at a moment of its opening: how long its sides are and how far it is open. */
export function cardOutlineAt(keys: Keys, elapsed: number): { length: number; openness: number } {
  const last = keys[keys.length - 1];
  if (elapsed >= last[0]) return { length: last[1], openness: last[2] };
  const next = Math.max(1, keys.findIndex(([frame]) => frame > elapsed));
  const a = keys[next - 1];
  const b = keys[next];
  const t = (elapsed - a[0]) / (b[0] - a[0]);
  return { length: a[1] + (b[1] - a[1]) * t, openness: a[2] + (b[2] - a[2]) * t };
}

/** Where a neighbouring card stands, `offset` places away from the selected one. */
export function miniCardAt(offset: number): readonly [number, number] {
  const near = Math.min(1, Math.abs(offset)) * Math.sign(offset);
  const far = Math.max(0, Math.abs(offset) - 1) * Math.sign(offset);
  const { miniCentre: c, miniStep: n, miniFarStep: f } = L.card;
  return [c[0] + n[0] * near + f[0] * far, c[1] + n[1] * near + f[1] * far];
}

function wrapLines(text: string, style: TextStyleDef, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const line = lines.length > 0 ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length > 0 && buildTextRun(line, TILT.textFontId, style).width <= maxWidth) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

/** How far each clock has run, in frames; `sinceMember` and `sinceSkill` are null until that change happens on this page. */
export interface TheurgyClock {
  readonly sinceOpen: number;
  readonly sinceMember: number | null;
  readonly sinceSkill: number | null;
}

export interface TheurgyPageArgs {
  readonly target: THREE.Object3D;
  readonly ownerName: string;
  readonly entries: readonly StatsTheurgyEntry[];
  readonly selected: number;
  readonly previous: number;
  readonly clock: TheurgyClock;
  readonly labels: LabelFactory;
  readonly resolveTexture: (url: string) => THREE.Texture | null;
}

/** What the THEURGY page adds on top of the shifted character sheet: name, personality, skill cards and description. */
export function createTheurgyPage(): { draw(args: TheurgyPageArgs): void; clear(): void } {
  const frames = sprites.SPR_UI_Camp_Theurgia.frames['0'];
  const sheetBatch = createSpriteBatch();
  const cardBatch = createSpriteBatch();
  const arrowBatch = createSpriteBatch();
  const linear = new THREE.Color();
  const tint = (color: RgbaTuple, alpha: number): RgbaTuple => {
    linear.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return [linear.r, linear.g, linear.b, color[3] * alpha];
  };
  const layer = (parent: THREE.Object3D, order: number): THREE.Group => {
    const group = new THREE.Group();
    group.renderOrder = order;
    parent.add(group);
    return group;
  };
  const flat = (points: readonly number[], color: RgbaTuple): THREE.Mesh => {
    const mat = createBasicMaterial2D({ opacity: color[3] });
    mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(toPoints(points))), mat);
  };
  const put = (batch: SpriteBatch, index: number, at: readonly number[], color: RgbaTuple, angleDeg = 0): void => {
    const spr = frames[index];
    if (spr) drawSprite(batch, spr, { x: at[0], y: at[1], originX: HALF, originY: HALF, angleDeg, color });
  };

  function drawOutline(parent: THREE.Object3D, length: number, openness: number, alpha: number): void {
    const { side, top, outlineCentre: c } = L.card;
    const width = openness > 0 ? L.card.outlineWidth : L.card.closedWidth;
    const s = [side[0] * length * HALF, side[1] * length * HALF];
    const t = [top[0] * openness * HALF, top[1] * openness * HALF];
    const corners = [
      [c[0] - s[0] - t[0], c[1] - s[1] - t[1]],
      [c[0] - s[0] + t[0], c[1] - s[1] + t[1]],
      [c[0] + s[0] + t[0], c[1] + s[1] + t[1]],
      [c[0] + s[0] - t[0], c[1] + s[1] - t[1]],
    ];
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % corners.length];
      const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (run < 1) return;
      const ex = ((to[0] - from[0]) / run) * width * HALF;
      const ey = ((to[1] - from[1]) / run) * width * HALF;
      parent.add(
        flat(
          [
            from[0] - ex + ey, from[1] - ey - ex,
            to[0] + ex + ey, to[1] + ey - ex,
            to[0] + ex - ey, to[1] + ey + ex,
            from[0] - ex - ey, from[1] - ey + ex,
          ],
          [1, 1, 1, alpha],
        ),
      );
    });
  }

  function drawCards(args: TheurgyPageArgs, root: THREE.Object3D, body: number): void {
    const { entries, selected, previous, clock, resolveTexture } = args;
    const active = entries[selected];
    if (!active) return;
    const K = L.card;
    const change = clock.sinceSkill;
    const opening = clock.sinceMember === null && change === null;
    const reveal = opening ? ramp(clock.sinceOpen, K.artWait, K.artFrames) : change !== null ? ramp(change, 0, K.changeFrames) : body;
    const outline = opening
      ? cardOutlineAt(K.openKeys, clock.sinceOpen - K.openWait)
      : cardOutlineAt(K.changeKeys, change ?? K.changeFrames);
    const outlineAlpha = opening ? (clock.sinceOpen >= K.openWait ? 1 : 0) : change !== null ? 1 : body;

    const moved = change === null ? 1 : evaluateAnimFrames(K.changeCurve, change, 0, K.changeFrames);
    const centre = previous + (selected - previous) * moved;
    const order = entries.map((_, i) => i).filter((i) => i !== selected);
    order.sort((a, b) => Math.abs(b - selected) - Math.abs(a - selected));
    for (const i of order) {
      const alpha = opening ? ramp(clock.sinceOpen, K.miniWait + Math.abs(i - selected) - 1, K.miniFrames) : change !== null ? 1 : body;
      const sprite = ATTR_STRIPES[String(entries[i].attr)];
      if (sprite !== undefined && alpha > 0) put(cardBatch, sprite, miniCardAt(i - centre), [1, 1, 1, alpha], K.angleDeg);
    }
    if (reveal > 0) {
      put(cardBatch, K.backSprite, K.centre, tint(K.backColor, reveal), K.angleDeg);
      put(cardBatch, K.artSprite, K.centre, [1, 1, 1, reveal], K.angleDeg);
      put(cardBatch, active.silhouetteSpriteIndex, K.centre, tint(K.silhouetteColor, reveal), K.angleDeg);
      const stripe = ATTR_STRIPES[String(active.attr)];
      if (stripe !== undefined) put(cardBatch, stripe + K.attrIconOffset, K.centre, [1, 1, 1, reveal], K.angleDeg);
    }
    if (outlineAlpha > 0) put(cardBatch, K.glowSprite, K.outlineCentre, [1, 1, 1, outlineAlpha * outline.openness], K.angleDeg);
    layer(root, SPRITES_ABOVE_SHAPES).add(cardBatch.buildMeshes(resolveTexture));
    if (outlineAlpha > 0) drawOutline(layer(root, SPRITES_ABOVE_SHAPES + 1), outline.length, outline.openness, outlineAlpha);

    const arrows = entries.length > 1 ? (opening ? ramp(clock.sinceOpen, L.arrows.wait, L.arrows.frames) : change !== null ? 1 : body) : 0;
    if (arrows > 0) {
      const A = L.arrows;
      put(arrowBatch, A.fillSprite, A.fillLeft, tint(A.fillColor, arrows));
      put(arrowBatch, A.fillSprite, A.fillRight, tint(A.fillColor, arrows), HALF_TURN_DEG);
      put(arrowBatch, A.chevronSprite, A.left, [1, 1, 1, arrows]);
      put(arrowBatch, A.chevronSprite, A.right, [1, 1, 1, arrows], HALF_TURN_DEG);
      layer(root, SPRITES_ABOVE_SHAPES + 2).add(arrowBatch.buildMeshes(resolveTexture));
    }
  }

  return {
    draw(args) {
      const { target, entries, selected, clock, labels, resolveTexture } = args;
      const active = entries[selected] ?? entries[0];
      const body = clock.sinceMember === null ? 1 : ramp(clock.sinceMember, L.changeWait, L.changeFrames);
      const since = (wait: number, count: number): number => (clock.sinceMember === null ? ramp(clock.sinceOpen, wait, count) : body);
      const styles = L.textStyles;

      const sheet = createTiltedGroup();
      const sheetSprites = layer(sheet, SPRITES_ABOVE_SHAPES);
      const sheetText = layer(sheet, SPRITES_ABOVE_SHAPES + 2);
      const root = new THREE.Group();
      target.add(root, sheet);
      const label = (parent: THREE.Object3D, mesh: THREE.Mesh | null): void => {
        if (mesh) parent.add(mesh);
      };

      const nameAlpha = clock.sinceMember === null ? ramp(clock.sinceOpen, L.nameWait, L.nameFrames) : 1;
      if (nameAlpha > 0) label(sheetText, labels.text(args.ownerName, styles.name, WHITE, L.name[0], L.name[1], { alpha: nameAlpha, centred: true, slant: CARD_SLANT }));
      if (!active) return;

      const P = L.personality;
      const personality = since(P.wait, P.frames);
      if (personality > 0) {
        const header = frames[P.headerSprite];
        if (header) drawSprite(sheetBatch, header, { x: P.headerSheet[0], y: P.headerSheet[1], color: tint(BLACK, personality) });
        const spark = plg.PLG_UI_Camp_Theurgia.shapes.find((shape) => shape.name === P.sparkleShape);
        const marks = layer(root, SPRITES_ABOVE_SHAPES);
        if (spark) {
          for (const [x, y] of P.sparkles) {
            const mat = createBasicMaterial2D({ opacity: personality });
            mat.color.setRGB(P.sparkleColor[0], P.sparkleColor[1], P.sparkleColor[2], THREE.SRGBColorSpace);
            const mesh = createMesh2D(buildPlgMesh(spark), mat, x, y, 0);
            mesh.scale.set(P.sparkleScale, P.sparkleScale, 1);
            marks.add(mesh);
          }
        }
        const words = layer(root, SPRITES_ABOVE_SHAPES + 2);
        const lines = wrapLines(active.flavorText, styles.personality, P.maxWidth).map((line, i) => [line, P.flavor[0], P.flavor[1] + i * P.lineStep] as const);
        for (const [line, x, y] of [...lines, [active.characteristicName, P.trait[0], P.trait[1]] as const]) {
          label(words, labels.text(line, styles.personality, P.shadowColor, x + P.shadow[0], y + P.shadow[1], { alpha: personality }));
          label(words, labels.text(line, styles.personality, P.textColor, x, y, { alpha: personality }));
        }
      }

      drawCards({ ...args, selected: Math.min(selected, entries.length - 1) }, root, body);

      const S = L.skill;
      const text = since(S.wait, S.frames);
      if (text > 0) {
        const ink = tint(BLACK, text);
        put(sheetBatch, S.infoPillSprite, S.info, ink);
        put(sheetBatch, S.infoWordSprite, S.info, ink);
        label(sheetText, labels.text(active.name, styles.skill, P.textColor, S.name[0], S.name[1], { alpha: text, centred: true, slant: CARD_SLANT }));
        wrapLines(active.description, styles.description, S.maxWidth).forEach((line, i) =>
          label(sheetText, labels.text(line, styles.description, BLACK, S.text[0] + i * S.lineStep[0], S.text[1] + i * S.lineStep[1], { alpha: text, slant: CARD_SLANT })),
        );
      }
      sheetSprites.add(sheetBatch.buildMeshes(resolveTexture));
    },
    clear() {
      sheetBatch.clear();
      cardBatch.clear();
      arrowBatch.clear();
    },
  };
}

const CARD_SLANT = (measurements['stats-layout'] as unknown as { characterDetail: { info: { slant: number } } }).characterDetail.info.slant;
