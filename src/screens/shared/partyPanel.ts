import { sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { drawSprite, type SpriteBatch } from '../../render/spr';
import { CAMP_COMMON, toLinearTuple } from './campCommon';

export interface PartyRowMember {
  readonly characterId: string;
  readonly roleId: string;
  /** Level, HP and SP are only read when the row shows them. */
  readonly level?: number;
  readonly hp?: number;
  readonly sp?: number;
}

export interface PartyRowPlacement {
  readonly x: number;
  readonly y: number;
  readonly selected: boolean;
  /** Right edge of the bar, top and bottom, where a screen uses a shorter row than the one with HP and SP. */
  readonly barRight?: readonly [number, number];
}

const HALF = 1 / 2;
const WHITE = toLinearTuple(CAMP_COMMON.colors.white);
const BLACK = toLinearTuple(CAMP_COMMON.colors.black);
const HP_CYAN = toLinearTuple(CAMP_COMMON.colors.hpCyan);
const SP_YELLOW = toLinearTuple(CAMP_COMMON.colors.spYellow);

/** Frames until every row of a `count`-row panel has landed. */
export function partyRowDropFrames(count: number): number {
  const d = CAMP_COMMON.partyRowDrop;
  return Math.max(0, count - 1) * d.intervalFrames + d.frames;
}

/**
 * Vertical offset of a row `elapsed` frames after its screen opened: rows fall from `inDist` (negative: above), the
 * bottom row first. Null while the row has not started yet and is not drawn.
 */
export function partyRowDropY(elapsed: number, index: number, count: number, inDist: number): number | null {
  const d = CAMP_COMMON.partyRowDrop;
  const active = elapsed - (count - 1 - index) * d.intervalFrames;
  if (active < 0) return null;
  const remaining = Math.max(0, 1 - active / d.frames);
  return inDist * Math.pow(remaining, d.exponent);
}

export interface PartyRowPolygons {
  /** Grey edge peeking out above and to the right of the highlighted row. */
  readonly shadow: readonly number[] | null;
  /** Solid bar continuing the portrait sprite to the right edge. */
  readonly bar: readonly number[];
  /** Black box behind LEADER / PARTY / NAVI. Reserve members have none, so the backdrop shows through. */
  readonly roleBox: readonly number[] | null;
}

export function partyRowPolygons(
  roleId: string,
  { x, y, selected, barRight }: PartyRowPlacement,
): PartyRowPolygons {
  const p = CAMP_COMMON.partyRow;
  const [rightTop, rightBot] = barRight ?? [p.barRightTopX, p.barRightBotX];
  const quad = (left: number, rightTop: number, rightBot: number, dx = 0, dy = 0): number[] => [
    x + left + dx, y + dy,
    x + rightTop + dx, y + dy,
    x + rightBot + dx, y + p.height + dy,
    x + left + dx, y + p.height + dy,
  ];
  return {
    shadow: selected
      ? quad(p.barLeftX, rightTop, rightBot, p.selectedShadowDx, p.selectedShadowDy)
      : null,
    bar: quad(p.barLeftX, rightTop, rightBot),
    roleBox: roleId in p.roleSprites ? quad(-x, p.roleBoxTopX, p.roleBoxBotX) : null,
  };
}

/** Draw the sprites of one party row: role badge, portrait, slash, level, HP and SP. */
export function drawPartyRow(
  portraitBatch: SpriteBatch,
  batch: SpriteBatch,
  member: PartyRowMember,
  { x, y, selected }: PartyRowPlacement,
  withStats = true,
  /** Size of the badge and portrait, for the enlarged row at the top of a sub-screen. */
  size = 1,
): void {
  const p = CAMP_COMMON.partyRow;
  const frames = sprites.SPR_UI_Camp.frames['0'];
  const ink = selected ? BLACK : WHITE;

  const put = (index: number, dx: number, dy: number, color: RgbaTuple, scale = 1): void => {
    const spr = frames[index];
    if (spr) drawSprite(batch, spr, { x: x + dx, y: y + dy, scaleX: scale, scaleY: scale, color });
  };
  const digits = (
    value: number,
    start: number,
    dx: number,
    dy: number,
    advance: number,
    color: RgbaTuple,
  ): void => {
    [...String(Math.max(0, Math.floor(value)))].forEach((ch, i) => {
      put(start + Number(ch), dx + i * advance, dy, color);
    });
  };

  const roleIndex = p.roleSprites[member.roleId];
  const roleSprite = roleIndex === undefined ? undefined : frames[roleIndex];
  if (roleSprite) {
    drawSprite(portraitBatch, roleSprite, {
      x: x + p.roleCentreX * size,
      y: y + p.roleCentreY * size,
      scaleX: size,
      scaleY: size,
      originX: HALF,
      originY: HALF,
      angleDeg: p.roleAngleDeg,
      color: WHITE,
    });
  }

  const portrait = p.portraitSprites[member.characterId];
  if (portrait !== undefined) {
    // Portrait sprites are opaque up to their right edge, so everything else goes in the batch above them.
    const spr = frames[portrait + (selected ? p.selectedPortraitOffset : 0)];
    if (spr) {
      drawSprite(portraitBatch, spr, {
        x: x + p.portraitX * size,
        y: y + p.portraitY * size,
        scaleX: p.portraitScale * size,
        scaleY: p.portraitScale * size,
        color: WHITE,
      });
    }
  }

  if (!withStats) return;
  const theme = CAMP_COMMON.themeColors[member.characterId];
  put(p.slashSpriteIndex, p.slashX, p.slashY, theme ? toLinearTuple(theme) : WHITE, p.slashScale);
  put(p.lvSpriteIndex, p.lvX, p.lvY, ink);
  digits(member.level ?? 0, p.lvDigitStart, p.lvDigitX, p.lvDigitY, p.lvDigitAdvance, ink);

  const stat = (
    label: number,
    labelX: number,
    labelY: number,
    lineX: number,
    digitX: number,
    value: number,
    color: RgbaTuple,
  ): void => {
    if (selected) put(p.lineSpriteIndex, lineX + p.lineShadowDx, p.lineY + p.lineShadowDy, BLACK);
    put(p.lineSpriteIndex, lineX, p.lineY, color);
    put(label, labelX, labelY, selected ? BLACK : color);
    digits(value, p.statDigitStart, digitX, p.statDigitY, p.statDigitAdvance, selected ? BLACK : color);
  };
  stat(p.hpSpriteIndex, p.hpX, p.hpY, p.hpLineX, p.hpDigitX, member.hp ?? 0, HP_CYAN);
  stat(p.spSpriteIndex, p.spX, p.spY, p.spLineX, p.spDigitX, member.sp ?? 0, SP_YELLOW);
}
