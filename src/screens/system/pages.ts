import * as THREE from 'three';
import { measurements, meta, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { CAMP_COMMON } from '../shared/campCommon';
import { evaluateAnimFrames, type EOneAnimType } from '../shared/easing';
import { toPoints } from '../shared/polygon';
import { drawTabNav, type TabNavLayout } from '../shared/tabNav';
import { createLabelFactory } from '../shared/tilted';
import type { SaveSlotEntry } from './data';

interface Timing {
  readonly curve: EOneAnimType;
  readonly wait: number;
  readonly frames: number;
}

interface SheetLook {
  /** Where the colour starts to change and the sheet's lower edge, both as x + y. */
  readonly from: number;
  readonly edge: number;
  /** The sheet's upper edge, as x - y. */
  readonly top: number;
  readonly start: readonly number[];
  readonly end: readonly number[];
}

interface ListLook {
  readonly rowTop: number;
  readonly rowPitch: number;
  readonly right: number;
  readonly height: number;
  readonly radius: number;
  readonly redShift: readonly number[];
  readonly text: readonly number[];
  readonly color: RgbaTuple;
  readonly alignRight?: boolean;
  readonly bullet?: readonly number[];
  /** White corner of the board that lies over the red plate. */
  readonly overRed?: number;
}

export interface SystemPagesLayout {
  readonly board: { readonly white: number; readonly edge: number; readonly top: number; readonly color: RgbaTuple };
  readonly shade: { readonly top: RgbaTuple; readonly bottom: RgbaTuple; readonly span: number };
  /** System menu backdrop: lift + classroom light * gain, plus the light on the water. */
  readonly recolor: { readonly lift: readonly number[]; readonly gain: readonly number[]; readonly water: readonly number[]; readonly waterSpan: readonly number[] };
  /** Row of DT_CampHologramTable per page; a page without one has no shards. */
  readonly shards: Readonly<Record<string, string>>;
  readonly sheets: Readonly<Record<string, SheetLook>>;
  readonly sheetSlide: Timing;
  readonly listFade: Timing;
  readonly redLag: Timing;
  readonly slotRedLag: Timing;
  readonly lists: { readonly entries: ListLook; readonly config: ListLook };
  readonly colors: { readonly text: RgbaTuple; readonly red: RgbaTuple; readonly slot: RgbaTuple; readonly slotText: RgbaTuple; readonly slotBlue: RgbaTuple; readonly slotRed: RgbaTuple; readonly gold: RgbaTuple; readonly dimZero: RgbaTuple; readonly greyZero: RgbaTuple; readonly tabs: RgbaTuple };
  readonly scrollbar: { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly border: number; readonly thumb: number };
  readonly tabs: TabNavLayout & {
    readonly bar: readonly number[];
    readonly first: number;
    readonly pitch: number;
    readonly y: number;
  };
  readonly prompts: Readonly<Record<string, readonly number[]>>;
  readonly slots: {
    readonly left: number;
    readonly top: number;
    readonly pitch: number;
    readonly width: number;
    readonly height: number;
    readonly selected: { readonly left: number; readonly lift: number; readonly height: number; readonly blueTop: number; readonly blueBottom: number };
    readonly redShift: readonly number[];
    readonly plain: SlotLook;
    readonly picked: SlotLook;
    readonly bar: readonly number[];
    readonly player: readonly number[];
    readonly playerSlant: number;
    readonly playTime: readonly number[];
    readonly difficulty: readonly number[];
    readonly none: readonly number[];
    readonly fadeWait: number;
    readonly fadeStep: number;
    readonly fadeFrames: number;
    readonly fadeDrop: number;
  };
  readonly band: { readonly slope: number; readonly bottom: number; readonly top: number; readonly rise: readonly number[]; readonly riseFrames: number; readonly fallWait: number; readonly fallFrames: number; readonly navy: RgbaTuple };
  /** Frames before the rows show when the page itself opens. */
  readonly listWait: Readonly<Record<string, number>>;
  readonly settleFrames: number;
  readonly word: { readonly wait: number; readonly frames: number; readonly from: readonly number[]; readonly curve: EOneAnimType };
}

interface SlotLook {
  readonly number: readonly number[];
  readonly numberScale: number;
  readonly month: readonly number[];
  readonly day: readonly number[];
  readonly onesStep: number;
  readonly dateScale: number;
  readonly weekday: readonly number[];
  readonly weekdayText: readonly number[];
  readonly weekdayScale: number;
  readonly time: readonly number[];
  readonly moon: readonly number[];
  readonly moonScale: number;
  readonly place: readonly number[];
  readonly lv: readonly number[];
  readonly lvDigits: readonly number[];
  readonly lvAdvance: number;
  readonly clock: readonly number[];
  readonly clockAdvance: number;
  readonly colonAdvance: number;
  readonly colonShift: number;
}

const P = (measurements['system-layout'] as unknown as { pages: SystemPagesLayout }).pages;
export const SYSTEM_PAGES = P;
const S = (measurements['system-layout'] as unknown as { sprites: Record<string, number> }).sprites;
const HALF = 1 / 2;
const WHITE: RgbaTuple = [1, 1, 1, 1];
const BLACK: RgbaTuple = [0, 0, 0, 1];

const SHEET_VERT = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Colour runs along the diagonal (or straight down) in display space, the way the game's colour atlas is read. */
const SHEET_FRAG = /* glsl */ `
uniform vec4 uStart;
uniform vec4 uEnd;
uniform vec2 uAxis;
uniform vec2 uSpan;
varying vec2 vAt;
vec3 decode(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
void main() {
  float t = clamp((dot(vAt, uAxis) - uSpan.x) / max(uSpan.y - uSpan.x, 0.001), 0.0, 1.0);
  vec4 c = mix(uStart, uEnd, t);
  gl_FragColor = vec4(decode(c.rgb), c.a);
  #include <colorspace_fragment>
}
`;

const mixed = (a: number, b: number, t: number): number => a + (b - a) * t;
const progress = ({ curve, wait, frames }: Timing, elapsed: number): number => evaluateAnimFrames(curve, elapsed, wait, frames);

/** The coloured sheet between two pages, `elapsed` frames after the change. */
export function sheetBetween(from: string, to: string, elapsed: number): SheetLook {
  const a = P.sheets[from] ?? P.sheets[to];
  const b = P.sheets[to];
  const t = progress(P.sheetSlide, elapsed);
  return {
    from: mixed(a.from, b.from, t),
    edge: mixed(a.edge, b.edge, t),
    top: mixed(a.top, b.top, t),
    start: a.start.map((v, i) => mixed(v, b.start[i], t)),
    end: a.end.map((v, i) => mixed(v, b.end[i], t)),
  };
}

/** Rows the red plate still trails behind the white one after a move; 0 when it has caught up. */
export function redTrail(fromRow: number, toRow: number, elapsed: number, lag: Timing = P.redLag): number {
  return (fromRow - toRow) * (1 - progress(lag, elapsed));
}

/** Height of the white band's edge at the left border while REWIND opens: up to cover the menu, then down from below. */
export function bandEdge(elapsed: number): { readonly rising: number | null; readonly lower: number } {
  const B = P.band;
  if (elapsed < B.riseFrames) return { rising: mixed(B.rise[0], B.rise[1], elapsed / B.riseFrames), lower: meta.logicalHeight };
  const t = 1 - Math.min(1, Math.max(0, (elapsed - B.fallWait) / B.fallFrames));
  return { rising: null, lower: B.bottom + (meta.logicalHeight - B.bottom) * t * t };
}

export interface PageClock {
  /** Frames since the page opened. */
  readonly open: number;
  /** Frames since the cursor last moved, and the row it came from. */
  readonly moved: number;
  readonly fromRow: number;
}

type Resolve = (url: string) => THREE.Texture | null;

export function createSystemPages(resolveTexture: Resolve): {
  slantBoard(target: THREE.Object3D, sheet: SheetLook): void;
  tabs(target: THREE.Object3D, labels: readonly number[], active: number): void;
  list(
    target: THREE.Object3D,
    look: ListLook,
    rows: readonly string[],
    selected: number,
    clock: PageClock,
    scroll?: { readonly first: number; readonly total: number },
  ): void;
  slots(target: THREE.Object3D, entries: readonly SaveSlotEntry[], first: number, selected: number, clock: PageClock): void;
  band(target: THREE.Object3D, elapsed: number): void;
  clear(): void;
} {
  const camp = sprites.SPR_UI_Camp.frames['0'] as unknown as readonly SpriteDef[];
  const save = sprites.SPR_UI_SaveLoad_00.frames['0'] as unknown as readonly SpriteDef[];
  const labels = createLabelFactory();
  const pool: SpriteBatch[] = [];
  let used = 0;

  const nextBatch = (): SpriteBatch => {
    if (!pool[used]) pool.push(createSpriteBatch());
    used += 1;
    return pool[used - 1];
  };
  const material = (color: RgbaTuple, alpha = 1): THREE.MeshBasicMaterial => {
    const mat = createBasicMaterial2D({ opacity: color[3] * alpha });
    mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return mat;
  };
  const linear = (color: RgbaTuple, alpha = 1): RgbaTuple => {
    const c = new THREE.Color().setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    return [c.r, c.g, c.b, color[3] * alpha];
  };
  const layer = (target: THREE.Object3D, order: number): THREE.Group => {
    const group = new THREE.Group();
    group.renderOrder = order;
    target.add(group);
    return group;
  };
  const place = (target: THREE.Object3D, batch: SpriteBatch, order: number): void => {
    const built = batch.buildMeshes(resolveTexture);
    built.renderOrder = order;
    target.add(built);
  };
  const polygon = (points: readonly number[], mat: THREE.Material): THREE.Mesh => createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(toPoints(points))), mat);
  const box = (x0: number, y0: number, x1: number, y1: number, mat: THREE.Material): THREE.Mesh => polygon([x0, y0, x1, y0, x1, y1, x0, y1], mat);
  const gradient = (points: readonly number[], start: readonly number[], end: readonly number[], axis: readonly [number, number], span: readonly [number, number]): THREE.Mesh =>
    polygon(
      points,
      new THREE.ShaderMaterial({
        uniforms: {
          uStart: { value: new THREE.Vector4(start[0], start[1], start[2], start[3] ?? 1) },
          uEnd: { value: new THREE.Vector4(end[0], end[1], end[2], end[3] ?? 1) },
          uAxis: { value: new THREE.Vector2(...axis) },
          uSpan: { value: new THREE.Vector2(...span) },
        },
        vertexShader: SHEET_VERT,
        fragmentShader: SHEET_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
  /** Plate running in from the left border with its right corners rounded. */
  const plate = (right: number, top: number, bottom: number, radius: number, mat: THREE.Material): THREE.Mesh => {
    const shape = new THREE.Shape();
    shape.moveTo(-radius, top);
    shape.lineTo(right - radius, top);
    shape.quadraticCurveTo(right, top, right, top + radius);
    shape.lineTo(right, bottom - radius);
    shape.quadraticCurveTo(right, bottom, right - radius, bottom);
    shape.lineTo(-radius, bottom);
    return createMesh2D(new THREE.ShapeGeometry(shape, 2 ** 3), mat);
  };
  /** Region under the diagonals x + y = edge and x - y = top, from the left border on. */
  const wedge = (edge: number, top: number): number[] => {
    const h = meta.logicalHeight;
    const corner: readonly [number, number] = [(edge + top) / 2, (edge - top) / 2];
    return corner[1] > 0 ? [0, 0, top, 0, ...corner, edge - h, h, edge - h, 2 * h, 0, 2 * h] : [0, 0, edge, 0, edge - h, h, edge - h, 2 * h, 0, 2 * h];
  };

  const shade = (target: THREE.Object3D): void => {
    const { logicalWidth: w, logicalHeight: h } = meta;
    target.add(gradient([0, 0, w, 0, w, h, 0, h], P.shade.top, P.shade.bottom, [0, 1], [0, P.shade.span]));
  };

  return {
    slantBoard(target, sheet) {
      const group = layer(target, 0);
      const h = meta.logicalHeight;
      shade(group);
      group.add(polygon(wedge(P.board.edge, P.board.top), material(P.board.color)));
      group.add(gradient(sheet.edge < h ? [0, 0, sheet.edge, 0, 0, sheet.edge] : wedge(sheet.edge, sheet.top), sheet.start, sheet.end, [1, 1], [sheet.from, sheet.edge]));
      group.add(polygon([0, 0, P.board.white, 0, 0, P.board.white], material(WHITE)));
    },

    tabs(target, tabLabels, active) {
      const T = P.tabs;
      const batch = nextBatch();
      const ink = nextBatch();
      const centred = (to: SpriteBatch, index: number, x: number, y: number, color: RgbaTuple): void => {
        if (camp[index]) drawSprite(to, camp[index], { x, y, originX: HALF, originY: HALF, color: linear(color) });
      };
      centred(batch, S.tabBgPill, T.bar[0], T.bar[1], P.colors.tabs);
      centred(batch, S.tabActivePill, T.first + active * T.pitch, T.y, WHITE);
      tabLabels.forEach((index, i) => centred(ink, index, T.first + i * T.pitch, T.y, i === active ? BLACK : WHITE));
      const letters = drawTabNav(T, batch, ink, labels);
      letters.renderOrder = 2 + 2;
      target.add(letters);
      place(target, batch, 2 + 1);
      place(target, ink, 2 + 2);
    },

    list(target, look, rows, selected, clock, scroll) {
      const alpha = Math.min(1, progress(P.listFade, clock.open));
      if (alpha <= 0) return;
      const plates = layer(target, 1);
      const texts = layer(target, 2);
      const dots = nextBatch();
      const first = scroll?.first ?? 0;
      const top = look.rowTop + (selected - first) * look.rowPitch;
      const redTop = top + look.redShift[1] + redTrail(clock.fromRow, selected - first, clock.moved) * look.rowPitch;
      plates.add(plate(look.right + look.redShift[0], redTop, redTop + look.height, look.radius, material(P.colors.red, alpha)));
      if (look.overRed) {
        const from = look.rowTop + look.redShift[1];
        plates.add(polygon([0, from, look.overRed - from, from, 0, look.overRed], material(WHITE)));
      }
      plates.add(plate(look.right, top, top + look.height, look.radius, material(WHITE, alpha)));
      rows.forEach((row, i) => {
        const y = look.rowTop + i * look.rowPitch;
        const color = i + first === selected ? BLACK : look.color;
        const mesh = labels.text(row, CAMP_COMMON.textStyles.list, color, look.text[0], y + look.text[1], { alpha });
        if (mesh) {
          if (look.alignRight) {
            mesh.geometry.computeBoundingBox();
            mesh.position.x -= mesh.geometry.boundingBox?.max.x ?? 0;
          }
          texts.add(mesh);
        }
        const dot = camp[S.bulletDot];
        if (look.bullet && dot) {
          const [x, dy, scale] = look.bullet;
          drawSprite(dots, dot, { x, y: y + dy, scaleX: scale, scaleY: scale, originX: HALF, originY: HALF, color: linear(color, alpha) });
        }
      });
      place(target, dots, 2);
      if (scroll && scroll.total > rows.length) {
        const B = P.scrollbar;
        const travel = B.height - B.border * 2 - B.thumb;
        const y = B.y + B.border + (travel * scroll.first) / (scroll.total - rows.length);
        plates.add(box(B.x, B.y, B.x + B.width, B.y + B.height, material(BLACK, alpha)));
        plates.add(box(B.x + B.border, y, B.x + B.width - B.border, y + B.thumb, material(WHITE, alpha)));
      }
    },

    slots(target, entries, first, selected, clock) {
      const K = P.slots;
      const drawSlot = (entry: SaveSlotEntry, row: number, picked: boolean): void => {
        const age = clock.open - K.fadeWait - row * K.fadeStep;
        const t = Math.min(1, Math.max(0, age / K.fadeFrames));
        if (t <= 0) return;
        const look = picked ? K.picked : K.plain;
        const order = picked ? 2 + 2 : 1;
        const left = picked ? K.selected.left : K.left;
        const height = picked ? K.selected.height : K.height;
        const top = K.top + row * K.pitch + (picked ? K.selected.lift : 0) - K.fadeDrop * (1 - t);
        const right = left + K.width;
        const plates = layer(target, order);
        if (picked) {
          const [dx, dy] = K.redShift;
          const redTop = top + dy + redTrail(clock.fromRow, row, clock.moved, P.slotRedLag) * K.pitch;
          plates.add(box(left + dx, redTop, right + dx, redTop + height, material(P.colors.slotRed, t)));
          plates.add(box(left, top, right, top + height, material(WHITE, t)));
          plates.add(polygon([left, top, K.selected.blueTop, top, K.selected.blueBottom, top + height, left, top + height], material(P.colors.slotBlue, t)));
        } else {
          plates.add(box(left, top, right, top + height, material(P.colors.slot, t)));
        }
        const under = nextBatch();
        const over = nextBatch();
        const main = picked ? WHITE : P.colors.slotText;
        const cut = picked ? P.colors.slotBlue : P.colors.slot;
        const ink = picked ? BLACK : P.colors.slotText;
        const put = (to: SpriteBatch, index: number, at: readonly number[], color: RgbaTuple, scale = 1, centred = true): void => {
          const spr = save[index];
          if (!spr) return;
          const origin = centred ? HALF : 0;
          drawSprite(to, spr, { x: at[0], y: top + at[1], scaleX: scale, scaleY: scale, originX: origin, originY: origin, color: linear(color, t) });
        };
        put(under, S.saveLoadCornerTriangle, [left, 0], main, 1, false);
        const slotNumber = String(entry.slot);
        const digitStep = (save[S.saveLoadTimeDigitBase]?.width ?? 0) * look.numberScale;
        [...slotNumber].forEach((ch, i) =>
          put(over, S.saveLoadTimeDigitBase + Number(ch), [look.number[0] + i * digitStep, look.number[1]], cut, look.numberScale),
        );
        if (entry.empty) {
          put(over, S.saveLoadNoneSlot, K.none, main, 1, false);
        } else {
          put(over, S.saveLoadMonthBase + entry.month - 1, look.month, main, look.dateScale);
          const day = String(entry.day);
          put(over, S.saveLoadDateDigitBase + Number(day[0]), look.day, main, look.dateScale);
          if (day.length > 1) put(over, S.saveLoadDateDigitBase + Number(day[1]), [look.day[0] + look.onesStep, look.day[1]], main, look.dateScale);
          put(under, S.saveLoadWeekdayTriangle, look.weekday, main, look.weekdayScale);
          put(over, S.saveLoadWeekdayBase + entry.weekdayIndex, look.weekdayText, cut, look.weekdayScale);
          put(over, S.saveLoadTimeOfDayBase + entry.timeOfDayIndex, look.time, main);
          if (picked) put(under, S.saveLoadFullMoon, look.moon, P.colors.gold, look.moonScale);
          put(over, S.saveLoadMoonBase + entry.moonAge, look.moon, ink, look.moonScale);
          put(over, S.saveLoadLvLabel, look.lv, ink, 1, false);
          [...String(entry.level)].forEach((ch, i) => put(over, S.saveLoadLvDigitBase + Number(ch), [look.lvDigits[0] + i * look.lvAdvance, look.lvDigits[1]], ink, 1, false));
          let x = look.clock[0];
          [...entry.playTimeText].forEach((ch, i) => {
            const isColon = ch === ':';
            const color = i === 0 && ch === '0' ? (picked ? P.colors.greyZero : P.colors.dimZero) : ink;
            put(over, isColon ? S.saveLoadColon : S.saveLoadTimeDigitBase + Number(ch), [x + (isColon ? look.colonShift : 0), look.clock[1]], color, 1, false);
            x += isColon ? look.colonAdvance : look.clockAdvance;
          });
          const words = layer(target, order + 2);
          const say = (text: string, at: readonly number[], color: RgbaTuple, slant = 0): void => {
            const mesh = labels.text(text, CAMP_COMMON.textStyles.list, color, at[0], top + at[1], { alpha: t, slant });
            if (mesh) words.add(mesh);
          };
          say(entry.locationName, look.place, main);
          if (picked) {
            put(under, S.saveLoadLocationBar, K.bar, BLACK, 1, false);
            put(under, S.saveLoadDifficultyBase + entry.difficultyIndex, K.difficulty, WHITE, 1, false);
            put(over, S.saveLoadPlayTimeLabel, K.playTime, P.colors.greyZero, 1, false);
            say(entry.playerName, K.player, BLACK, K.playerSlant);
          }
        }
        place(target, under, order);
        place(target, over, order + 1);
      };
      entries.forEach((entry, row) => {
        if (row + first !== selected) drawSlot(entry, row, false);
      });
      const current = entries[selected - first];
      if (current) drawSlot(current, selected - first, true);
    },

    band(target, elapsed) {
      const { logicalWidth: w, logicalHeight: h } = meta;
      const B = P.band;
      const run = B.slope * w;
      const { rising, lower } = bandEdge(elapsed);
      if (rising !== null) {
        target.add(polygon([0, rising, w, rising + run, w, h * 2, 0, h * 2], material(WHITE)));
        return;
      }
      target.add(polygon([0, -h, w, -h, w, lower + run, 0, lower], material(WHITE)));
      if (lower < h) target.add(polygon([0, -h, w, -h, w, B.top + run, 0, B.top], material(B.navy)));
    },

    clear() {
      for (const batch of pool) batch.clear();
      used = 0;
    },
  };
}
