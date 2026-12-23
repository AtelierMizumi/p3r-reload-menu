import * as THREE from 'three';
import { measurements, meta, plg, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import { buildPlgMesh } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch } from '../../render/spr';
import type { TextStyleDef } from '../../render/text';
import { evaluateAnimFrames, type EOneAnimType } from '../shared/easing';
import { toPoints } from '../shared/polygon';
import { SPRITES_ABOVE_SHAPES, type LabelFactory } from '../shared/tilted';
import type { StatsSocialSnapshot } from './data';

interface Span {
  readonly wait: number;
  readonly frames: number;
}

interface StatLayout {
  readonly centre: readonly number[];
  readonly color: RgbaTuple;
  readonly circleWait: number;
  readonly digit: readonly number[];
  readonly nameSprite: number;
  readonly name: readonly number[];
  readonly pillSprite: number;
  readonly pill: readonly number[];
  /** How far number and name stand from their place at the very start, and at the very end. */
  readonly digitFrom: readonly number[];
  readonly nameFrom: readonly number[];
  readonly digitTo: readonly number[];
  readonly nameTo: readonly number[];
}

type StatKey = 'charm' | 'courage' | 'academics';

export interface SocialStatsLayout {
  readonly closeFrames: number;
  readonly dim: { readonly alpha: number; readonly in: Span; readonly out: Span };
  readonly sheet: {
    readonly centre: readonly number[];
    readonly points: readonly number[];
    readonly color: RgbaTuple;
    readonly shadowScale: number;
    readonly shadowAlpha: number;
    readonly curve: EOneAnimType;
    readonly in: Span;
    readonly out: Span;
  };
  readonly title: { readonly shape: string; readonly at: readonly number[]; readonly angleDeg: number; readonly from: readonly number[]; readonly out: Span };
  readonly circles: { readonly curve: EOneAnimType; readonly inFrames: number; readonly outFrames: number };
  readonly rings: { readonly growth: number; readonly width: number; readonly alpha: number; readonly up: number; readonly stay: number; readonly down: number; readonly interval: number };
  readonly words: { readonly angleDeg: number; readonly scale: number; readonly curve: EOneAnimType; readonly in: Span; readonly out: Span };
  readonly max: { readonly sprite: number; readonly at: readonly number[] };
  readonly pills: { readonly angleDeg: number; readonly textShift: number; readonly textTop: number; readonly textStyle: TextStyleDef; readonly in: Span; readonly out: Span };
  readonly prism: {
    readonly centre: readonly number[];
    readonly points: readonly number[];
    readonly fill: RgbaTuple;
    readonly glowSprites: readonly number[];
    readonly glowScale: number;
    readonly glowAlpha: number;
    readonly outlineWidth: number;
    readonly fringes: readonly { readonly color: RgbaTuple; readonly shift: readonly number[] }[];
    readonly fringeLag: number;
    readonly curve: EOneAnimType;
    readonly turnDeg: number;
    readonly in: Span;
    readonly outTurnDeg: number;
    readonly out: Span;
  };
  readonly stats: Readonly<Record<StatKey, StatLayout>>;
}

const HALF = 1 / 2;
const CIRCLE_STEPS = 2 ** 3 * 2 ** 4;
const L = (measurements['stats-layout'] as unknown as { socialStats: SocialStatsLayout }).socialStats;
const WHITE: RgbaTuple = [1, 1, 1, 1];
const ORDER: readonly StatKey[] = ['charm', 'courage', 'academics'];

const ramp = (elapsed: number, { wait, frames }: Span): number => Math.min(1, Math.max(0, (elapsed - wait) / frames));

/** The page opening (`closing` false) or folding away over the character page, in frames since the button. */
export interface SocialClock {
  readonly elapsed: number;
  readonly closing: boolean;
}

/** How much of the dimming lies over the character page. */
export function socialDim({ elapsed, closing }: SocialClock): number {
  return closing ? 1 - ramp(elapsed, L.dim.out) : ramp(elapsed, L.dim.in);
}

/** The size of a stat's circle as a share of its full size. */
export function circleGrowth(stat: StatKey, { elapsed, closing }: SocialClock): number {
  const { curve, inFrames, outFrames } = L.circles;
  return closing
    ? 1 - evaluateAnimFrames(curve, elapsed, 0, outFrames)
    : evaluateAnimFrames(curve, elapsed, L.stats[stat].circleWait, inFrames);
}

export function createSocialStatsPage(): {
  draw(args: {
    target: THREE.Object3D;
    snapshot: StatsSocialSnapshot;
    clock: SocialClock;
    labels: LabelFactory;
    resolveTexture: (url: string) => THREE.Texture | null;
  }): void;
  clear(): void;
} {
  const frames = sprites.SPR_UI_Camp.frames['0'];
  const { shapes } = plg.PLG_UI_Camp;
  const wordBatch = createSpriteBatch();
  const pillBatch = createSpriteBatch();
  const glowBatch = createSpriteBatch();

  const material = (color: RgbaTuple, alpha: number, additive = false): THREE.MeshBasicMaterial => {
    const mat = createBasicMaterial2D({ opacity: color[3] * alpha });
    mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    if (additive) {
      mat.blending = THREE.AdditiveBlending;
      mat.userData.ownBlend = true;
    }
    return mat;
  };
  const layer = (parent: THREE.Object3D, order: number): THREE.Group => {
    const group = new THREE.Group();
    group.renderOrder = order;
    parent.add(group);
    return group;
  };
  // Sprites sort by their own group, so the group a batch hands out needs the order itself.
  const spritesAt = (parent: THREE.Object3D, batch: SpriteBatch, order: number, resolve: (url: string) => THREE.Texture | null): void => {
    const built = batch.buildMeshes(resolve);
    built.renderOrder = order;
    parent.add(built);
  };
  const polygon = (points: readonly number[], mat: THREE.Material): THREE.Mesh =>
    createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(toPoints(points))), mat);
  const place = (mesh: THREE.Mesh, at: readonly number[], scale: number, angleDeg = 0): THREE.Mesh => {
    mesh.position.set(at[0], at[1], 0);
    mesh.scale.set(scale, scale, 1);
    mesh.rotation.z = THREE.MathUtils.degToRad(angleDeg);
    return mesh;
  };
  /** Triangle outline whose outer corners are the given points around the origin. */
  const outline = (points: readonly number[], width: number, mat: THREE.Material): THREE.Mesh => {
    const corners = toPoints(points);
    const run = corners[0].distanceTo(corners[1]);
    const area = Math.abs(corners[0].clone().sub(corners[2]).cross(corners[1].clone().sub(corners[2])));
    const around = run + corners[1].distanceTo(corners[2]) + corners[2].distanceTo(corners[0]);
    const inner = 1 - (width * around) / area;
    const a = corners[0].distanceTo(corners[1]);
    const b = corners[1].distanceTo(corners[2]);
    const c = corners[2].distanceTo(corners[0]);
    const mid = corners[0].clone().multiplyScalar(b).add(corners[1].clone().multiplyScalar(c)).add(corners[2].clone().multiplyScalar(a)).divideScalar(around);
    const shape = new THREE.Shape(corners);
    shape.holes.push(new THREE.Path(corners.map((p) => p.clone().sub(mid).multiplyScalar(inner).add(mid)).reverse()));
    return createMesh2D(new THREE.ShapeGeometry(shape), mat);
  };

  function drawSheet(root: THREE.Object3D, clock: SocialClock): void {
    const dim = socialDim(clock) * L.dim.alpha;
    const back = layer(root, 0);
    if (dim > 0) {
      const { logicalWidth: w, logicalHeight: h } = meta;
      back.add(polygon([0, 0, w, 0, w, h, 0, h], material([0, 0, 0, 1], dim)));
    }
    const S = L.sheet;
    const size = clock.closing ? 1 - ramp(clock.elapsed, S.out) : evaluateAnimFrames(S.curve, clock.elapsed, S.in.wait, S.in.frames);
    if (size <= 0) return;
    back.add(place(polygon(S.points, material([0, 0, 0, 1], S.shadowAlpha)), S.centre, size * S.shadowScale));
    back.add(place(polygon(S.points, material(S.color, 1)), S.centre, size));
  }

  function ringAlpha(elapsed: number): number {
    const { up, stay, down, interval, alpha } = L.rings;
    const at = elapsed % (up + stay + down + interval);
    return alpha * Math.min(1, at / up, Math.max(0, (up + stay + down - at) / down));
  }

  function drawCircles(root: THREE.Object3D, snapshot: StatsSocialSnapshot, clock: SocialClock): void {
    const group = layer(root, SPRITES_ABOVE_SHAPES);
    for (const key of ORDER) {
      const { centre, color, circleWait } = L.stats[key];
      const grown = circleGrowth(key, clock);
      if (grown <= 0) continue;
      // The disc is as large as the outline of the next rank.
      const rank = shapes.find((shape) => shape.name === `Rank${snapshot[key].rank + 1}`);
      const radius = (rank?.maxX ?? 0) * grown;
      group.add(place(createMesh2D(new THREE.CircleGeometry(radius, CIRCLE_STEPS), material(color, 1, true)), centre, 1));
      const pulse = snapshot[key].isMax ? 0 : ringAlpha(Math.max(0, clock.elapsed - circleWait));
      if (pulse > 0) {
        const outer = radius * L.rings.growth;
        const ring = new THREE.RingGeometry(Math.max(0, outer - L.rings.width), outer, CIRCLE_STEPS);
        group.add(place(createMesh2D(ring, material(color, pulse, true)), centre, 1));
      }
    }
  }

  function drawPrism(root: THREE.Object3D, clock: SocialClock, resolveTexture: (url: string) => THREE.Texture | null): void {
    const P = L.prism;
    const at = (lag: number): { size: number; turn: number } => {
      if (clock.closing) {
        const t = ramp(clock.elapsed, P.out);
        return { size: 1 - t, turn: P.outTurnDeg * t };
      }
      const t = evaluateAnimFrames(P.curve, clock.elapsed, P.in.wait + lag, P.in.frames);
      return { size: t, turn: P.turnDeg * (1 - t) };
    };
    const main = at(0);
    if (main.size <= 0) return;
    const group = layer(root, SPRITES_ABOVE_SHAPES + 1);
    group.add(place(polygon(P.points, material(P.fill, 1, true)), P.centre, main.size, main.turn));
    const late = at(P.fringeLag);
    for (const { color, shift } of P.fringes) {
      if (late.size <= 0) continue;
      const mesh = outline(P.points, P.outlineWidth, material(color, 1, true));
      group.add(place(mesh, [P.centre[0] + shift[0], P.centre[1] + shift[1]], late.size, late.turn));
    }
    group.add(place(outline(P.points, P.outlineWidth, material(WHITE, 1)), P.centre, main.size, main.turn));
    const size = P.glowScale * main.size;
    for (const index of P.glowSprites) {
      const spr = frames[index];
      if (spr) drawSprite(glowBatch, spr, { x: P.centre[0], y: P.centre[1], scaleX: size, scaleY: size, originX: HALF, originY: HALF, angleDeg: main.turn, color: [1, 1, 1, P.glowAlpha] });
    }
    spritesAt(root, glowBatch, SPRITES_ABOVE_SHAPES + 2, resolveTexture);
  }

  return {
    draw({ target, snapshot, clock, labels, resolveTexture }) {
      const root = new THREE.Group();
      target.add(root);
      drawSheet(root, clock);
      drawCircles(root, snapshot, clock);
      drawPrism(root, clock, resolveTexture);

      const W = L.words;
      const settled = clock.closing
        ? 1 - evaluateAnimFrames(W.curve, clock.elapsed, W.out.wait, W.out.frames)
        : evaluateAnimFrames(W.curve, clock.elapsed, W.in.wait, W.in.frames);
      if (settled > 0) {
        const words = layer(root, SPRITES_ABOVE_SHAPES + 2 + 1);
        const moved = (at: readonly number[], from: readonly number[], to: readonly number[]): readonly [number, number] => {
          const away = clock.closing ? to : from;
          return [at[0] + away[0] * (1 - settled), at[1] + away[1] * (1 - settled)];
        };
        const shape = (name: string, at: readonly number[], scale: number, angleDeg: number, alpha = settled): void => {
          const found = shapes.filter((s) => s.name === name).pop();
          if (found) words.add(place(createMesh2D(buildPlgMesh(found), material(WHITE, alpha)), at, scale, angleDeg));
        };
        const word = (index: number, [x, y]: readonly number[]): void => {
          const spr = frames[index];
          if (spr) drawSprite(wordBatch, spr, { x, y, scaleX: W.scale, scaleY: W.scale, originX: HALF, originY: HALF, angleDeg: W.angleDeg, color: [1, 1, 1, settled] });
        };
        const titleAlpha = clock.closing ? 1 - ramp(clock.elapsed, L.title.out) : settled;
        if (titleAlpha > 0) shape(L.title.shape, moved(L.title.at, L.title.from, L.title.from), 1, L.title.angleDeg, titleAlpha);
        for (const key of ORDER) {
          const S = L.stats[key];
          shape(`Status_${snapshot[key].rank}`, moved(S.digit, S.digitFrom, S.digitTo), W.scale, W.angleDeg);
          word(S.nameSprite, moved(S.name, S.nameFrom, S.nameTo));
          if (snapshot[key].isMax) {
            const [dx, dy] = [L.max.at[0] - L.stats.charm.name[0], L.max.at[1] - L.stats.charm.name[1]];
            word(L.max.sprite, moved([S.name[0] + dx, S.name[1] + dy], S.nameFrom, S.nameTo));
          }
        }
        spritesAt(root, wordBatch, words.renderOrder, resolveTexture);
      }

      const Q = L.pills;
      const pills = clock.closing ? 1 - ramp(clock.elapsed, Q.out) : ramp(clock.elapsed, Q.in);
      if (pills > 0) {
        const texts = layer(root, SPRITES_ABOVE_SHAPES + 2 + 3);
        for (const key of ORDER) {
          const { pill, pillSprite } = L.stats[key];
          const spr = frames[pillSprite];
          if (spr) drawSprite(pillBatch, spr, { x: pill[0], y: pill[1], originX: HALF, originY: HALF, angleDeg: Q.angleDeg, color: [1, 1, 1, pills] });
          const label = labels.text(snapshot[key].title, Q.textStyle, WHITE, Q.textShift, Q.textTop, { alpha: pills, centred: true });
          if (!label) continue;
          const line = new THREE.Group();
          line.position.set(pill[0], pill[1], 0);
          line.rotation.z = THREE.MathUtils.degToRad(Q.angleDeg);
          line.renderOrder = texts.renderOrder;
          line.add(label);
          texts.add(line);
        }
        spritesAt(root, pillBatch, SPRITES_ABOVE_SHAPES + 2 + 2, resolveTexture);
      }
    },
    clear() {
      wordBatch.clear();
      pillBatch.clear();
      glowBatch.clear();
    },
  };
}
