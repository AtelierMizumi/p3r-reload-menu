import { assets, fixture, fonts, measurements, text } from '../../generated';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import type { KeyHelpEntry } from '../shared/keyhelp';

export type { RgbaTuple };

export interface SocialLinkMemberSpec {
  readonly nameKey: string;
  readonly descKey: string;
  readonly listSprite: number;
  readonly bustupKey: string;
}

export interface ArcanaEntrySpec {
  readonly socialLinkId: string;
  readonly arcanaNum: number;
  readonly romanSprite: number;
  readonly nameSprite: number;
  readonly communityName: string;
  readonly outlineKey: string;
  readonly tarotIndex: string;
  readonly bustupByRank?: readonly string[];
  readonly members: readonly SocialLinkMemberSpec[];
}

export interface SocialLinkMeasurement {
  readonly id: string;
  readonly footageId: string;
  readonly frames: readonly [number, number];
  readonly fonts?: {
    readonly primary: string;
    readonly fallback: string;
    readonly bumper: string;
  };
  readonly screen: {
    readonly width: number;
    readonly height: number;
    readonly listVisibleRows: number;
    readonly memberVisibleRows: number;
    readonly maxStars: number;
    readonly fontOutlineId: number;
    readonly fontProfileId: number;
    readonly fontBumperId: number;
    readonly half: number;
    readonly maxColorChannel: number;
    readonly degHalfCircle: number;
    readonly degFullCircle: number;
    readonly cmPerMeter: number;
    readonly fps: number;
    readonly charPadWidth: number;
  };
  readonly colors: Record<string, RgbaTuple>;
  readonly sprites: Record<string, number>;
  readonly plg: {
    readonly commuTitle: string;
    readonly parallelogram: string;
    readonly ripples: string;
    readonly scrollBarBase: string;
  };
  readonly keyHelp: {
    readonly listEntries: readonly KeyHelpEntry[];
    readonly detailEntries: readonly KeyHelpEntry[];
    readonly promptX: number;
    readonly promptY: number;
    readonly promptScale: number;
    readonly promptShadowOffsetX: number;
    readonly promptShadowOffsetY: number;
    readonly guideLabelX: number;
    readonly guideLabelY: number;
    readonly guideLabelScale: number;
    readonly guideLineX: number;
    readonly guideLineY: number;
    readonly guideLineScaleX: number;
    readonly guideLineScaleY: number;
  };
  readonly wedgeList: {
    readonly topLeftX: number;
    readonly topLeftY: number;
    readonly midLeftX: number;
    readonly midLeftY: number;
    readonly bottomLeftX: number;
    readonly bottomLeftY: number;
    readonly rightX: number;
    readonly rightBottomY: number;
    readonly commuCutoutX: number;
    readonly commuCutoutY: number;
    readonly commuCutoutScale: number;
    readonly commuCutoutAngleDeg: number;
    readonly shadowOffsetX: number;
    readonly shadowOffsetY: number;
    readonly charaShadowOffsetX: number;
    readonly charaShadowOffsetY: number;
  };
  readonly wedgeDetail: {
    readonly topLeftX: number;
    readonly topLeftY: number;
    readonly bottomLeftX: number;
    readonly bottomLeftY: number;
    readonly rightX: number;
  };
  readonly floatingCards: {
    readonly count: number;
    readonly width: number;
    readonly height: number;
    readonly minScale: number;
    readonly maxScale: number;
    readonly minFrames: number;
    readonly maxFrames: number;
    readonly waitMin: number;
    readonly waitMax: number;
    readonly rotAxisMin: number;
    readonly rotAxisMax: number;
    readonly baseY: number;
    readonly minX: number;
    readonly maxX: number;
    readonly driftY: number;
    readonly driftX: number;
  };
  readonly list: {
    readonly titleX: number;
    readonly titleY: number;
    readonly titleScale: number;
    readonly titleAngleDeg: number;
    readonly baseX: number;
    readonly baseY: number;
    readonly rowPitchX: number;
    readonly rowPitchY: number;
    readonly selectedShiftX: number;
    readonly rowWidth: number;
    readonly rowSkewX: number;
    readonly topBarHeight: number;
    readonly bottomBarHeight: number;
    readonly bottomBarOffsetX: number;
    readonly bottomBarOffsetY: number;
    readonly redShadowOffsetX: number;
    readonly redShadowOffsetY: number;
    readonly redTopPad: number;
    readonly cardIconOffsetX: number;
    readonly cardIconOffsetY: number;
    readonly cardIconScale: number;
    readonly cardIconAngleDeg: number;
    readonly romanOffsetX: number;
    readonly romanOffsetY: number;
    readonly romanScale: number;
    readonly romanAngleDeg: number;
    readonly arcanaNameOffsetX: number;
    readonly arcanaNameOffsetY: number;
    readonly arcanaNameScale: number;
    readonly rankLabelOffsetX: number;
    readonly rankLabelOffsetY: number;
    readonly rankLabelScale: number;
    readonly rankDigitOffsetX: number;
    readonly rankDigitOffsetY: number;
    readonly rankDigitScale: number;
    readonly maxBadgeOffsetX: number;
    readonly maxBadgeOffsetY: number;
    readonly maxBadgeScale: number;
    readonly communityNameOffsetX: number;
    readonly communityNameOffsetY: number;
    readonly communityNameFontSize: number;
    readonly communityNameMaxWidth: number;
    readonly scrollbarX: number;
    readonly scrollbarY: number;
    readonly scrollbarHeight: number;
    readonly scrollbarWidth: number;
    readonly scrollbarSlantDx: number;
    readonly scrollbarThumbPad: number;
    readonly enterSlideFrames: number;
    readonly enterOffsetX: number;
    readonly cursorSlideFrames: number;
    readonly exitSlideFrames: number;
  };
  readonly detail: {
    readonly bannerBgX: number;
    readonly bannerBgY: number;
    readonly bannerBgWidth: number;
    readonly bannerBgHeight: number;
    readonly bannerSlantDx: number;
    readonly commuPlgX: number;
    readonly commuPlgY: number;
    readonly commuPlgScaleX: number;
    readonly commuPlgScaleY: number;
    readonly commuPlgAngleDeg: number;
    readonly chevronLeftX: number;
    readonly chevronRightX: number;
    readonly chevronY: number;
    readonly chevronScale: number;
    readonly chevronOscAmpPx: number;
    readonly chevronHalfCycleFrames: number;
    readonly bumperLeftX: number;
    readonly bumperRightX: number;
    readonly bumperY: number;
    readonly bumperFontSize: number;
    readonly bumperOutlinePx: number;
    readonly blackBarTopY: number;
    readonly blackBarBottomY: number;
    readonly blackBarLeftX: number;
    readonly blackBarRightTopX: number;
    readonly blackBarRightBottomX: number;
    readonly communityNameX: number;
    readonly communityNameY: number;
    readonly communityNameFontSize: number;
    readonly communityNameMaxWidth: number;
    readonly whiteCardTopY: number;
    readonly whiteCardBottomY: number;
    readonly whiteCardRightTopX: number;
    readonly whiteCardRightBottomX: number;
    readonly whiteCardShadowHeight: number;
    readonly arcanaChipCenterX: number;
    readonly arcanaChipCenterY: number;
    readonly arcanaChipWidth: number;
    readonly arcanaChipHeight: number;
    readonly arcanaChipAngleDeg: number;
    readonly arcanaLabelScale: number;
    readonly arcanaNameX: number;
    readonly arcanaNameY: number;
    readonly arcanaNameScale: number;
    readonly rankLabelX: number;
    readonly rankLabelY: number;
    readonly rankLabelScale: number;
    readonly rankDigitX: number;
    readonly rankDigitY: number;
    readonly rankDigitScale: number;
    readonly maxBadgeX: number;
    readonly maxBadgeY: number;
    readonly maxBadgeScale: number;
    readonly starStartX: number;
    readonly starY: number;
    readonly starStepX: number;
    readonly starFilledScale: number;
    readonly starEmptyScale: number;
    readonly outlineX: number;
    readonly outlineY: number;
    readonly outlineMaxWidth: number;
    readonly outlineFontSize: number;
    readonly outlineLineHeight: number;
    readonly outlineShadowOffsetX: number;
    readonly outlineShadowOffsetY: number;
    readonly outlineShadowBlur: number;
    readonly memberListLabelX: number;
    readonly memberListLabelY: number;
    readonly memberListLabelScale: number;
    readonly memberBoxX: number;
    readonly memberBoxY: number;
    readonly memberBoxWidth: number;
    readonly memberBoxRowHeight: number;
    readonly memberBoxPadY: number;
    readonly memberBoxSlantDx: number;
    readonly memberRedBorderPad: number;
    readonly memberBorderThickness: number;
    readonly memberTextX: number;
    readonly memberTextFontSize: number;
    readonly memberScrollbarX: number;
    readonly memberScrollbarWidth: number;
    readonly bustupX: number;
    readonly bustupY: number;
    readonly bustupSize: number;
    readonly bustupShadowOffsetX: number;
    readonly bustupShadowOffsetY: number;
    readonly profileAccentX: number;
    readonly profileAccentY: number;
    readonly profileAccentWidth: number;
    readonly profileAccentHeight: number;
    readonly profileNameX: number;
    readonly profileNameY: number;
    readonly profileNameScale: number;
    readonly profileNameMaxWidth: number;
    readonly profileNameFontSize: number;
    readonly profileBoxTopLeftX: number;
    readonly profileBoxTopRightX: number;
    readonly profileBoxTopY: number;
    readonly profileBoxBottomLeftX: number;
    readonly profileBoxBottomRightX: number;
    readonly profileBoxBottomY: number;
    readonly profileDescX: number;
    readonly profileDescY: number;
    readonly profileDescMaxWidth: number;
    readonly profileDescFontSize: number;
    readonly profileDescLineHeight: number;
    readonly heroOffsetX: number;
    readonly heroOffsetY: number;
    readonly heroCameraOffsetY: number;
    readonly heroCameraOffsetZ: number;
    readonly enterDetailFrames: number;
    readonly enterBustupFrames: number;
    readonly bustupChangeFrames: number;
    readonly exitDetailFrames: number;
  };
  readonly tarot3d: {
    readonly meshKey: string;
    readonly backsideTexKey: string;
    readonly frontTexPrefix: string;
    readonly frontTexExt: string;
    readonly bustupTexPrefix: string;
    readonly bustupTexExt: string;
    readonly animCommuStart: string;
    readonly animCommuLoop: string;
    readonly animListStart: string;
    readonly animListLoop: string;
    readonly animListCancel: string;
    readonly cardFillColor: RgbaTuple;
    readonly texSize: number;
    readonly innerMarginX: number;
    readonly innerMarginY: number;
    readonly charaAnimListStart: string;
    readonly charaAnimListLoop: string;
    readonly charaAnimListCancel: string;
    readonly charaAnimDetailStart: string;
    readonly charaAnimDetailLoop: string;
  };
  readonly protagonistDefaultFirst: string;
  readonly protagonistDefaultLast: string;
  readonly arcanaEntries: readonly ArcanaEntrySpec[];
}

export const SL_MEAS = measurements['sociallink-layout'] as unknown as SocialLinkMeasurement;

export function resolveSocialLinkFontFamily(): string {
  const faces = fonts.faces as Record<string, { readonly family?: string } | undefined>;
  const primaryKey = SL_MEAS.fonts?.primary ?? 'FOT-SkipPro-E';
  const fallbackKey = SL_MEAS.fonts?.fallback ?? 'Font_FOT-SkipStd-E';
  return faces[primaryKey]?.family ?? faces[fallbackKey]?.family ?? 'sans-serif';
}

export interface SocialLinkMember {
  readonly name: string;
  readonly rawDescription: string;
  readonly description: string;
  readonly listSprite: number;
  readonly bustupTexKey: string;
}

export interface SocialLinkEntry {
  readonly socialLinkId: string;
  readonly arcanaNum: number;
  readonly romanSprite: number;
  readonly nameSprite: number;
  readonly communityName: string;
  readonly rank: number;
  readonly maxRank: number;
  readonly isMax: boolean;
  readonly isReversed: boolean;
  readonly isBroken: boolean;
  readonly outlineText: string;
  readonly tarotTexKey: string;
  readonly bustupTexKey: string;
  readonly members: readonly SocialLinkMember[];
}

const OUTLINE_BMD = (text.bmd.BMD_CmmOutlineHelp ?? {}) as Record<string, string>;
const PROFILE_BMD = (text.bmd.BMD_CmmProfileHelp ?? {}) as Record<string, string>;

export function getProtagonistFullName(): string {
  const firstTable = text.tables.DatPlayerFirstNameDataAsset as
    | ReadonlyArray<{ readonly mName?: { readonly LocalizedString?: string } }>
    | undefined;
  const lastTable = text.tables.DatPlayerLastNameDataAsset as
    | ReadonlyArray<{ readonly mName?: { readonly LocalizedString?: string } }>
    | undefined;
  const first = firstTable?.[0]?.mName?.LocalizedString?.trim() || SL_MEAS.protagonistDefaultFirst;
  const last = lastTable?.[0]?.mName?.LocalizedString?.trim() || SL_MEAS.protagonistDefaultLast;
  return `${first} ${last}`.trim();
}

export function formatProfileDescription(rawDesc: string): string {
  const fullName = getProtagonistFullName();
  const normalized = rawDesc.replace(/\r\n/g, '\n').trim();
  return normalized
    .replace(/before\s+,/g, `before ${fullName},`)
    .replace(/with\s+as\s+/g, `with ${fullName} as `)
    .replace(/\s{2,}/g, ` ${fullName} `);
}

export function resolveOutlineText(
  arcanaNum: number,
  rank: number,
  isReversed: boolean,
): string {
  const numStr = String(arcanaNum).padStart(SL_MEAS.screen.charPadWidth, '0');
  const suffix = isReversed ? 'REVERSE' : 'NORMAL';
  const key = `MSG_OUTLINE_${numStr}_${suffix}`;
  const raw = OUTLINE_BMD[key] ?? OUTLINE_BMD[`MSG_OUTLINE_${numStr}_NORMAL`] ?? '';
  const parts = raw
    .replace(/\r\n/g, '\n')
    .split('\n\n\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return '';
  const idx = Math.max(0, Math.min(parts.length - 1, rank - 1));
  return parts[idx] ?? '';
}

export function resolveAssetUrl(key: string): string | null {
  return (assets as Record<string, string>)[key] ?? null;
}

export function clampScrollOffset(
  selectedIndex: number,
  currentOffset: number,
  totalCount: number,
  visibleRows: number,
): number {
  const maxOffset = Math.max(0, totalCount - visibleRows);
  let next = Math.max(0, Math.min(maxOffset, currentOffset));
  if (selectedIndex < next) {
    next = selectedIndex;
  } else if (selectedIndex >= next + visibleRows) {
    next = selectedIndex - visibleRows + 1;
  }
  return Math.max(0, Math.min(maxOffset, next));
}

export function colorTupleToCss(rgba: RgbaTuple): string {
  return rgbTupleToStyle(normalizeColor(rgba));
}

export function normalizeColor(rgba: RgbaTuple, alphaScale = 1): RgbaTuple {
  const maxChannel = SL_MEAS.screen.maxColorChannel;
  return [
    rgba[0] / maxChannel,
    rgba[1] / maxChannel,
    rgba[2] / maxChannel,
    rgba[3] * alphaScale,
  ];
}

export const UNIT_HALF = SL_MEAS.screen.half;

export function resolveSocialLinkEntries(): SocialLinkEntry[] {
  const byId = new Map<string, ArcanaEntrySpec>();
  for (const spec of SL_MEAS.arcanaEntries) {
    byId.set(spec.socialLinkId, spec);
  }

  const out: SocialLinkEntry[] = [];
  for (const fx of fixture.socialLinks) {
    const id = fx.socialLinkId;
    const spec = byId.get(id);
    if (!spec) continue;
    const rank = fx.rank;
    const maxRank = fx.maxRank;
    const isMax = fx.isMax || rank >= maxRank;
    const isReversed = fx.isReversed;
    const isBroken = fx.isBroken;

    const bustupKeyBase =
      spec.bustupByRank && spec.bustupByRank.length > 0
        ? spec.bustupByRank[Math.max(0, Math.min(spec.bustupByRank.length - 1, rank))]
        : spec.members[0]?.bustupKey ?? '';

    const members: SocialLinkMember[] = spec.members.map((m) => {
      const name = (PROFILE_BMD[m.nameKey] ?? m.nameKey).trim();
      const rawDesc = (PROFILE_BMD[m.descKey] ?? '').trim();
      return {
        name,
        rawDescription: rawDesc,
        description: formatProfileDescription(rawDesc),
        listSprite: m.listSprite,
        bustupTexKey: `${SL_MEAS.tarot3d.bustupTexPrefix}${m.bustupKey}${SL_MEAS.tarot3d.bustupTexExt}`,
      };
    });

    out.push({
      socialLinkId: id,
      arcanaNum: spec.arcanaNum,
      romanSprite: spec.romanSprite,
      nameSprite: spec.nameSprite,
      communityName: spec.communityName,
      rank,
      maxRank,
      isMax,
      isReversed,
      isBroken,
      outlineText: resolveOutlineText(spec.arcanaNum, rank, isReversed),
      tarotTexKey: `${SL_MEAS.tarot3d.frontTexPrefix}${spec.tarotIndex}${SL_MEAS.tarot3d.frontTexExt}`,
      bustupTexKey: `${SL_MEAS.tarot3d.bustupTexPrefix}${bustupKeyBase}${SL_MEAS.tarot3d.bustupTexExt}`,
      members,
    });
  }
  return out;
}
