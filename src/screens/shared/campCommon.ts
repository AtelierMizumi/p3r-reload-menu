import * as THREE from 'three';
import { measurements } from '../../generated';
import type { RgbaTuple } from '../../render/color';

export interface CampTextStyle {
  readonly fontSize: number;
  readonly widthScale: number;
  readonly columnOffset: number;
  readonly spaceEm: number;
}

export interface CampCommonMeasurement {
  /** Arrows and letters beside the tabs of an upright page. */
  readonly tabNav: {
    readonly fillSprite: number;
    readonly lineSprite: number;
    readonly lineShift: readonly number[];
    readonly turnDeg: number;
    readonly red: readonly number[];
    readonly letterOutlinePx: number;
    readonly letterSlant: number;
  };
  readonly textStyles: { readonly list: CampTextStyle; readonly body: CampTextStyle };
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly hpCyan: RgbaTuple;
    readonly spYellow: RgbaTuple;
    readonly selectedNameGlow: RgbaTuple;
    readonly selectedShadow: RgbaTuple;
  };
  readonly themeColors: Readonly<Record<string, RgbaTuple>>;
  readonly partyRowDrop: {
    readonly frames: number;
    readonly intervalFrames: number;
    readonly exponent: number;
  };
  readonly partyRow: {
    readonly startY: number;
    readonly pitchY: number;
    readonly height: number;
    readonly barLeftX: number;
    readonly barRightTopX: number;
    readonly barRightBotX: number;
    readonly roleBoxTopX: number;
    readonly roleBoxBotX: number;
    readonly roleCentreX: number;
    readonly roleCentreY: number;
    readonly roleAngleDeg: number;
    readonly roleSprites: Readonly<Record<string, number>>;
    readonly portraitX: number;
    readonly portraitY: number;
    readonly portraitScale: number;
    readonly portraitSprites: Readonly<Record<string, number>>;
    readonly selectedPortraitOffset: number;
    readonly nameCentreX: number;
    readonly nameY: number;
    readonly nameGlowBlurPx: number;
    readonly nameGlowPasses: number;
    readonly slashSpriteIndex: number;
    readonly slashX: number;
    readonly slashY: number;
    readonly slashScale: number;
    readonly lvSpriteIndex: number;
    readonly lvX: number;
    readonly lvY: number;
    readonly lvDigitStart: number;
    readonly lvDigitX: number;
    readonly lvDigitY: number;
    readonly lvDigitAdvance: number;
    readonly hpSpriteIndex: number;
    readonly hpX: number;
    readonly hpY: number;
    readonly spSpriteIndex: number;
    readonly spX: number;
    readonly spY: number;
    readonly statDigitStart: number;
    readonly hpDigitX: number;
    readonly spDigitX: number;
    readonly statDigitY: number;
    readonly statDigitAdvance: number;
    readonly lineSpriteIndex: number;
    readonly hpLineX: number;
    readonly spLineX: number;
    readonly lineY: number;
    readonly lineShadowDx: number;
    readonly lineShadowDy: number;
    readonly selectedShadowDx: number;
    readonly selectedShadowDy: number;
  };
  readonly guide: {
    readonly labelSpriteIndex: number;
    readonly labelDx: number;
    readonly labelDy: number;
    readonly lineSpriteIndex: number;
    readonly lineDx: number;
    readonly lineDy: number;
  };
}

export const CAMP_COMMON = measurements['camp-common'] as unknown as CampCommonMeasurement;

const tmpColor = new THREE.Color();

export function toLinearTuple(rgba: RgbaTuple): RgbaTuple {
  tmpColor.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [tmpColor.r, tmpColor.g, tmpColor.b, rgba[3]];
}
