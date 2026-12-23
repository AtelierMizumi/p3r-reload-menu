import * as THREE from 'three';
import { sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import type { LabelFactory } from './tilted';
import { CAMP_COMMON } from './campCommon';

/** Where a page puts its L / R letters and the red arrows beside them, in screen pixels. */
export interface TabNavLayout {
  readonly letterL: readonly number[];
  readonly letterR: readonly number[];
  readonly chevronLeft: readonly number[];
  readonly chevronRight: readonly number[];
}

const HALF = 1 / 2;

/** L and R with their arrows, for pages that are not tilted. Arrows go into the two batches, the letters are returned. */
export function drawTabNav(at: TabNavLayout, plates: SpriteBatch, ink: SpriteBatch, labels: LabelFactory, alpha = 1): THREE.Group {
  const N = CAMP_COMMON.tabNav;
  const frames = sprites.SPR_UI_Camp.frames['0'] as unknown as readonly SpriteDef[];
  const red = new THREE.Color().setRGB(N.red[0], N.red[1], N.red[2], THREE.SRGBColorSpace);
  const redTint: RgbaTuple = [red.r, red.g, red.b, alpha];
  for (const [[x, y], side] of [[at.chevronLeft, 1], [at.chevronRight, -1]] as const) {
    const shared = { angleDeg: side > 0 ? 0 : N.turnDeg, originX: HALF, originY: HALF };
    const [fill, line] = [frames[N.fillSprite], frames[N.lineSprite]];
    if (fill) drawSprite(plates, fill, { ...shared, x, y, color: redTint });
    if (line) drawSprite(ink, line, { ...shared, x: x + N.lineShift[0] * side, y: y + N.lineShift[1] * side, color: [1, 1, 1, alpha] });
  }
  const letters = new THREE.Group();
  for (const [letter, box] of [['L', at.letterL], ['R', at.letterR]] as const) {
    const mesh = labels.letter(letter, box, N.letterOutlinePx, alpha, N.letterSlant);
    if (mesh) letters.add(mesh);
  }
  return letters;
}
