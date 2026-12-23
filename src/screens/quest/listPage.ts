import * as THREE from 'three';
import { measurements, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import { createSpriteBatch, drawSprite, type SpriteDef } from '../../render/spr';
import type { TextStyleDef } from '../../render/text';
import { CAMP_COMMON } from '../shared/campCommon';
import { toPoints } from '../shared/polygon';
import { createLabelFactory } from '../shared/tilted';
import { drawTabNav, type TabNavLayout } from '../shared/tabNav';
import type { QuestListItem, QuestTab } from './data';

interface TabLook {
  readonly text: RgbaTuple;
  readonly picked: RgbaTuple;
  readonly board: RgbaTuple;
  readonly shape: RgbaTuple;
  readonly grid: RgbaTuple;
  readonly strip: RgbaTuple;
}

export interface QuestListLayout {
  readonly looks: Readonly<Record<QuestTab, TabLook>>;
  readonly white: RgbaTuple;
  readonly topBand: readonly number[];
  readonly leftBand: readonly number[];
  readonly board: readonly number[];
  readonly strip: readonly number[];
  /** The missing persons board, laid over the requests one. */
  readonly secondBoard: readonly number[];
  readonly shade: { readonly points: readonly number[]; readonly color: RgbaTuple };
  readonly lattice: { readonly at: readonly number[]; readonly u: readonly number[]; readonly v: readonly number[]; readonly reach: number; readonly width: number; readonly dot: number };
  readonly nav: TabNavLayout;
  readonly tabs: { readonly bar: readonly number[]; readonly barColor: RgbaTuple; readonly y: number; readonly requests: number; readonly missingPersons: number };
  readonly headers: { readonly y: number; readonly x: readonly number[]; readonly color: RgbaTuple; readonly sorted: RgbaTuple; readonly triangle: readonly number[]; readonly triangleColor: RgbaTuple; readonly sort: readonly number[]; readonly sortColor: RgbaTuple };
  readonly rows: {
    readonly top: number;
    readonly pitch: number;
    readonly height: number;
    readonly left: number;
    readonly right: number;
    readonly radius: number;
    readonly redLift: number;
    readonly red: RgbaTuple;
    readonly number: readonly number[];
    readonly numberStep: number;
    readonly numberWide: number;
    readonly titleStyle: TextStyleDef;
    readonly title: readonly number[];
    readonly unknown: readonly number[];
    readonly dash: readonly number[];
    readonly month: readonly number[];
    readonly dayStep: number;
    readonly digitStep: number;
    readonly status: readonly number[];
    readonly statusColors: Readonly<Record<string, RgbaTuple>>;
    readonly statusInk: RgbaTuple;
    readonly badge: readonly number[];
  };
  readonly scrollbar: { readonly box: readonly number[]; readonly border: number; readonly minThumb: number };
  readonly lower: { readonly heading: readonly number[]; readonly headingColor: RgbaTuple; readonly bullet: readonly number[]; readonly text: readonly number[]; readonly lineStep: number; readonly dashes: readonly number[] };
  readonly fade: { readonly openWait: number; readonly openFrames: number; readonly tabFrames: number };
}

export const QUEST_LIST = (measurements['quest-layout'] as unknown as { page: QuestListLayout }).page;
const S = (measurements['quest-layout'] as unknown as { sprites: Record<string, number> }).sprites;
const HALF = 1 / 2;
const CURVE_STEPS = 2 ** 3;
const BLACK: RgbaTuple = [0, 0, 0, 1];

/** Opacity of the rows: the board comes in first when the screen opens, a tab change only fades. */
export function listAlpha(sinceOpen: number, sinceTab: number | null): number {
  const F = QUEST_LIST.fade;
  const t = sinceTab === null ? (sinceOpen - F.openWait) / F.openFrames : (sinceTab + 1) / F.tabFrames;
  return Math.min(1, Math.max(0, t));
}

/** Part of the track the thumb fills: one step per possible scroll position. */
export function thumbHeight(track: number, total: number, visible: number): number {
  return Math.max(QUEST_LIST.scrollbar.minThumb, track / (Math.max(0, total - visible) + 1));
}

const STATUS_LABEL: Readonly<Record<string, string>> = {
  QUEST_AVAILABLE: 'statusAvailable',
  QUEST_IN_PROGRESS: 'statusInProgress',
  QUEST_REPORT: 'statusReport',
  QUEST_DONE: 'statusDone',
  QUEST_EXPIRED: 'statusExpired',
  MISSING_SEARCHING: 'statusSearching',
  MISSING_RESCUED: 'statusRescued',
  MISSING_DISCONTINUED: 'statusDiscontinued',
  MISSING_UNKNOWN: 'statusUnknown',
};

export interface QuestListArgs {
  readonly tab: QuestTab;
  readonly items: readonly QuestListItem[];
  readonly cursor: number;
  readonly scroll: number;
  readonly visible: number;
  readonly sortedByStatus: boolean;
  readonly alpha: number;
}

export function createQuestListPage(resolveTexture: (url: string) => THREE.Texture | null): {
  /** Bands, board and tile lattice: everything under the dark silhouettes. */
  drawBoard(target: THREE.Object3D, tab: QuestTab): void;
  drawList(target: THREE.Object3D, args: QuestListArgs): void;
  clear(): void;
  dispose(): void;
} {
  const L = QUEST_LIST;
  const frames = sprites.SPR_UI_Camp.frames['0'] as unknown as readonly SpriteDef[];
  const labels = createLabelFactory();
  const plates = createSpriteBatch();
  const ink = createSpriteBatch();

  const material = (color: RgbaTuple, alpha = 1): THREE.MeshBasicMaterial => {
    const mat = createBasicMaterial2D({ opacity: color[3] * alpha });
    mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return mat;
  };
  const linear = (color: RgbaTuple, alpha: number): RgbaTuple => {
    const c = new THREE.Color().setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return [c.r, c.g, c.b, color[3] * alpha];
  };
  const polygon = (points: readonly number[], mat: THREE.Material): THREE.Mesh => createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(toPoints(points))), mat);
  const box = (x0: number, y0: number, x1: number, y1: number, mat: THREE.Material): THREE.Mesh => polygon([x0, y0, x1, y0, x1, y1, x0, y1], mat);
  const plate = (left: number, top: number, right: number, bottom: number, r: number, mat: THREE.Material): THREE.Mesh => {
    const shape = new THREE.Shape();
    shape.moveTo(left + r, top);
    shape.lineTo(right - r, top);
    shape.quadraticCurveTo(right, top, right, top + r);
    shape.lineTo(right, bottom - r);
    shape.quadraticCurveTo(right, bottom, right - r, bottom);
    shape.lineTo(left + r, bottom);
    shape.quadraticCurveTo(left, bottom, left, bottom - r);
    shape.lineTo(left, top + r);
    shape.quadraticCurveTo(left, top, left + r, top);
    return createMesh2D(new THREE.ShapeGeometry(shape, CURVE_STEPS), mat);
  };

  return {
    drawBoard(target, tab) {
      const look = L.looks[tab];
      const isSecond = tab === 'missingPersons';
      const outline = isSecond ? L.secondBoard : L.board;
      target.add(polygon(L.shade.points, material(L.shade.color)));
      target.add(polygon(L.leftBand, material(L.white)));
      target.add(polygon(L.board, material(L.looks.requests.board)));
      if (isSecond) target.add(polygon(outline, material(look.board)));
      const G = L.lattice;
      // Lines run past the board; the stencil-free cut is done by keeping every piece inside the board's own edges.
      const inside = (p: THREE.Vector2): boolean => {
        const pts = toPoints(outline);
        return pts.every((a, i) => pts[(i + 1) % pts.length].clone().sub(a).cross(p.clone().sub(a)) >= 0);
      };
      const run = (dir: readonly number[], step: readonly number[]): void => {
        const d = new THREE.Vector2(dir[0], dir[1]);
        const across = new THREE.Vector2(-d.y, d.x).normalize().multiplyScalar(G.width * HALF);
        for (let k = -G.reach; k <= G.reach; k += 1) {
          const at = new THREE.Vector2(G.at[0] + step[0] * k, G.at[1] + step[1] * k);
          const steps = G.reach * 2 ** 4 * 2;
          let from: THREE.Vector2 | null = null;
          let last: THREE.Vector2 | null = null;
          for (let s = 0; s <= steps; s += 1) {
            const p = at.clone().addScaledVector(d, (s / steps) * 2 * G.reach - G.reach);
            if (inside(p)) {
              from ??= p;
              last = p;
            }
          }
          if (!from || !last) continue;
          const q = [from.clone().add(across), last.clone().add(across), last.clone().sub(across), from.clone().sub(across)];
          target.add(createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(q)), material(look.grid)));
        }
      };
      run(G.u, G.v);
      run(G.v, G.u);
      for (let i = -G.reach; i <= G.reach; i += 1) {
        for (let j = -G.reach; j <= G.reach; j += 1) {
          const p = new THREE.Vector2(G.at[0] + G.u[0] * i + G.v[0] * j, G.at[1] + G.u[1] * i + G.v[1] * j);
          if (inside(p)) target.add(createMesh2D(new THREE.CircleGeometry(G.dot, CURVE_STEPS * 2), material(look.grid), p.x, p.y, 0));
        }
      }
      if (!isSecond) target.add(polygon(L.strip, material(look.strip)));
    },

    drawList(target, { tab, items, cursor, scroll, visible, sortedByStatus, alpha }) {
      const look = L.looks[tab];
      const shapes = new THREE.Group();
      const words = new THREE.Group();
      target.add(shapes);
      const put = (index: number, x: number, y: number, color: RgbaTuple, opts: { centred?: boolean; scale?: number; wide?: number; under?: boolean; fade?: number } = {}): void => {
        const spr = frames[index];
        if (!spr) return;
        const origin = opts.centred ? HALF : 0;
        const scale = opts.scale ?? 1;
        drawSprite(opts.under ? plates : ink, spr, { x, y, scaleX: scale * (opts.wide ?? 1), scaleY: scale, originX: origin, originY: origin, color: linear(color, opts.fade ?? alpha) });
      };

      const T = L.tabs;
      put(S.tabBgPill, T.bar[0], T.bar[1], T.barColor, { centred: true, under: true, fade: 1 });
      put(S.tabActivePill, T[tab], T.y, L.white, { centred: true, under: true, fade: 1 });
      put(S.tabRequestsLabel, T.requests, T.y, tab === 'requests' ? BLACK : L.white, { centred: true, fade: 1 });
      put(S.tabMissingLabel, T.missingPersons, T.y, tab === 'missingPersons' ? BLACK : L.white, { centred: true, fade: 1 });
      const letters = drawTabNav(L.nav, plates, ink, labels);

      const H = L.headers;
      put(S.sortTriangle, H.triangle[0], H.triangle[1], H.triangleColor, { under: true });
      put(S.sortLabel, H.sort[0], H.sort[1], H.sortColor);
      [S.colNo, tab === 'requests' ? S.colQuest : S.colName, S.colDeadline, S.colStatus].forEach((index, i, all) => {
        const isSorted = sortedByStatus ? i === all.length - 1 : i === 0;
        put(index, H.x[i], H.y, isSorted ? H.sorted : H.color, { centred: true });
      });

      const R = L.rows;
      items.slice(scroll, scroll + visible).forEach((item, row) => {
        const top = R.top + row * R.pitch;
        const picked = row + scroll === cursor;
        const color = picked ? look.picked : look.text;
        if (picked) {
          shapes.add(plate(R.left, top - R.redLift, R.right, top + R.height - R.redLift, R.radius, material(R.red, alpha)));
          shapes.add(plate(R.left, top, R.right, top + R.height, R.radius, material(L.white, alpha)));
        }
        const digits = String(item.questNo);
        [...digits].forEach((ch, i) => put(S.digitSlantBase + Number(ch), R.number[0] + (i - (digits.length - 1) * HALF) * R.numberStep, top + R.number[1], color, { centred: true, wide: R.numberWide }));
        const hidden = item.kind === 'missingPersons' && item.isNew;
        if (hidden) {
          put(S.newBadge, R.badge[0], top + R.badge[1], L.white, { scale: R.badge[2] });
          put(S.unknownName, R.unknown[0], top + R.unknown[1], color);
        } else {
          const title = labels.text(item.titleText, R.titleStyle, color, R.title[0], top + R.title[1], { alpha });
          if (title) words.add(title);
        }
        if (item.deadlineMonth > 0 && item.deadlineDay > 0) {
          const day = String(item.deadlineDay);
          put(S.monthBase + item.deadlineMonth - 1, R.month[0], top + R.month[1], color);
          [...day].forEach((ch, i) => put(S.digitBoldBase + Number(ch), R.month[0] + R.dayStep + i * R.digitStep, top + R.month[1], color));
        } else {
          put(S.dash, R.dash[0], top + R.dash[1], color, { centred: true });
        }
        const isRequest = item.kind === 'requests';
        const pill = isRequest ? (picked ? BLACK : (R.statusColors[item.statusId] ?? R.statusColors.QUEST_IN_PROGRESS)) : color;
        put(isRequest ? S.statusSolid : S.statusOutline, R.status[0], top + R.status[1], pill, { under: true });
        put(S[STATUS_LABEL[item.statusId]] ?? S.statusUnknown, R.status[0], top + R.status[1], isRequest ? (picked ? L.white : R.statusInk) : color);
      });

      const [x0, y0, x1, y1] = L.scrollbar.box;
      const edge = L.scrollbar.border;
      const track = y1 - y0 - edge * 2;
      // Entries are numbered through; the ones not met yet are missing from the list but still count for the bar.
      const thumb = thumbHeight(track, Math.max(...items.map((item) => item.questNo)), visible);
      const steps = Math.max(1, items.length > visible ? items.length - visible : items.length - 1);
      const at = y0 + edge + ((track - thumb) * (items.length > visible ? scroll : cursor)) / steps;
      shapes.add(box(x0, y0, x1, y1, material(BLACK, alpha)));
      shapes.add(box(x0 + edge, at, x1 - edge, at + thumb, material(L.white, alpha)));

      const W = L.lower;
      const current = items[cursor];
      put(tab === 'requests' ? S.taskHeading : S.lastSightedHeading, W.heading[0], W.heading[1], W.headingColor);
      put(S.bulletDot, W.bullet[0], W.bullet[1], L.white, { centred: true, scale: W.bullet[2] });
      if (current?.kind === 'missingPersons' && current.isNew) {
        put(S.dashedLine, W.dashes[0], W.dashes[1], look.text, { centred: true });
      } else if (current?.taskText) {
        current.taskText.split('\n').forEach((line, i) => {
          const mesh = labels.text(line, R.titleStyle, L.white, W.text[0], W.text[1] + i * W.lineStep, { alpha });
          if (mesh) words.add(mesh);
        });
      }

      const under = plates.buildMeshes(resolveTexture);
      const over = ink.buildMeshes(resolveTexture);
      under.renderOrder = 1;
      over.renderOrder = 2;
      words.renderOrder = 2;
      letters.renderOrder = 2;
      target.add(under, over, words, letters);
    },

    clear() {
      plates.clear();
      ink.clear();
    },

    dispose() {
      labels.dispose();
      plates.clear();
      ink.clear();
    },
  };
}
