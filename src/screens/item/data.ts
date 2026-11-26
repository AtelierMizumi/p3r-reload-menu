import { fixture, measurements, text } from '../../generated';
import type { RgbaTuple } from '../../render/color';

export interface ItemLayoutMeasurement {
  readonly constants: {
    readonly percentSkillType: number;
    readonly legacyPercentSkillType: number;
    readonly partyWideTargetType: number;
    readonly percentBase: number;
  };
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly titlePlgGrey: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly tabArrowRed: RgbaTuple;
    readonly usableCyan: RgbaTuple;
    readonly unusableBlue: RgbaTuple;
    readonly selectedUnusableGrey: RgbaTuple;
    readonly descCyan: RgbaTuple;
    readonly hpCyan: RgbaTuple;
    readonly spYellow: RgbaTuple;
    readonly helpShadow: RgbaTuple;
    readonly shardPink?: RgbaTuple;
    readonly shardOrange?: RgbaTuple;
    readonly targetOverlayDim: RgbaTuple;
    readonly inactiveCursorFill: RgbaTuple;
    readonly inactiveCursorBorder: RgbaTuple;
    readonly inactiveSelectedText: RgbaTuple;
    readonly inactivePaneDim: RgbaTuple;
    readonly dialogBg: RgbaTuple;
    readonly dialogBorder: RgbaTuple;
  };
  readonly partyColors: Record<string, RgbaTuple>;
  readonly titlePlg: {
    readonly shapeName: string;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
  };
  readonly topWhiteWedge: {
    readonly vertices: readonly number[];
  };
  readonly hero: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly clipTopX: number;
    readonly clipBotX: number;
    readonly clipFeather: number;
    readonly startAnimFrames: number;
    readonly silDark: RgbaTuple;
    readonly silLight: RgbaTuple;
    readonly silAlpha: number;
    readonly shards?: ReadonlyArray<{
      readonly points: readonly number[];
      readonly tint: 'pink' | 'orange';
    }>;
  };
  readonly wipe: {
    readonly totalFrames: number;
    readonly maskScale: number;
  };
  readonly partyPanel: {
    readonly startY: number;
    readonly rowPitchY: number;
    readonly rowHeight: number;
    readonly barX: number;
    readonly barRightTopX?: number;
    readonly barRightBotX?: number;
    readonly barYOffset: number;
    readonly barScaleX: number;
    readonly barScaleY: number;
    readonly barSpriteIndex: number;
    readonly roleX: number;
    readonly roleYOffset: number;
    readonly roleScale: number;
    readonly roleAngleDeg: number;
    readonly leaderSpriteIndex: number;
    readonly partySpriteIndex: number;
    readonly naviSpriteIndex: number;
    readonly portraitX: number;
    readonly portraitYOffset: number;
    readonly portraitScale: number;
    readonly portraitStartSpriteIndex: number;
    readonly campPortraitSprites?: Record<string, number>;
    readonly nameX: number;
    readonly nameYOffset: number;
    readonly nameFontId: string;
    readonly nameFontSize: number;
    readonly slashX: number;
    readonly slashYOffset: number;
    readonly slashScale: number;
    readonly slashSpriteIndex: number;
    readonly lvX: number;
    readonly lvYOffset: number;
    readonly lvScale: number;
    readonly lvSpriteIndex: number;
    readonly lvNumX: number;
    readonly lvNumYOffset: number;
    readonly lvNumScale: number;
    readonly lvNumAdvance: number;
    readonly lvDigitStartSpriteIndex: number;
    readonly hpLabelX: number;
    readonly hpLabelYOffset: number;
    readonly hpLabelScale: number;
    readonly hpLabelSpriteIndex: number;
    readonly hpNumX: number;
    readonly hpNumYOffset: number;
    readonly hpNumScale: number;
    readonly hpNumAdvance: number;
    readonly spLabelX: number;
    readonly spLabelYOffset: number;
    readonly spLabelScale: number;
    readonly spLabelSpriteIndex: number;
    readonly spNumX: number;
    readonly spNumYOffset: number;
    readonly spNumScale: number;
    readonly spNumAdvance: number;
    readonly hpSpDigitStartSpriteIndex: number;
    readonly lineSpriteIndex: number;
    readonly hpLineX: number;
    readonly hpLineYOffset: number;
    readonly hpLineScaleX: number;
    readonly hpLineScaleY: number;
    readonly spLineX: number;
    readonly spLineYOffset: number;
    readonly spLineScaleX: number;
    readonly spLineScaleY: number;
    readonly targetCursorWidth: number;
    readonly targetCursorHeight: number;
    readonly targetCursorRedOffsetY: number;
  };
  readonly tabs: {
    readonly defaultTabIndex: number;
    readonly tabCount: number;
    readonly textIds: readonly string[];
    readonly leftArrowX: number;
    readonly leftArrowY: number;
    readonly rightArrowX: number;
    readonly rightArrowY: number;
    readonly arrowScale: number;
    readonly arrowSpriteIndex: number;
    readonly lbX: number;
    readonly lbY: number;
    readonly rbX: number;
    readonly rbY: number;
    readonly bumperScale: number;
    readonly lbSpriteIndex: number;
    readonly rbSpriteIndex: number;
    readonly titleCenterX: number;
    readonly titleY: number;
    readonly titleFontId: string;
    readonly titleFontSize: number;
    readonly dotsCenterX: number;
    readonly dotsY: number;
    readonly dotSpacing: number;
    readonly dotScale: number;
    readonly dotSpriteIndex: number;
    readonly dotActiveSpriteIndex: number;
  };
  readonly list: {
    readonly visibleRows: number;
    readonly startY: number;
    readonly rowPitchY: number;
    readonly rowHeight: number;
    readonly slantStepX: number;
    readonly cursorLeftX: number;
    readonly cursorRightX: number;
    readonly cursorTopOffset: number;
    readonly cursorRedHeight: number;
    readonly cursorRedTopOffset: number;
    readonly newBadgeX: number;
    readonly newBadgeYOffset: number;
    readonly newBadgeScale: number;
    readonly newBadgeSpriteIndex: number;
    readonly iconX: number;
    readonly iconYOffset: number;
    readonly iconScale: number;
    readonly skillCardSpriteIndex: number;
    readonly itemIconSprites: Record<ItemIconKind, number>;
    readonly nameX: number;
    readonly nameYOffset: number;
    readonly nameFontId: string;
    readonly nameFontSize: number;
    readonly qtyPillX: number;
    readonly qtyPillYOffset: number;
    readonly qtyPillScaleX: number;
    readonly qtyPillScaleY: number;
    readonly qtyPillSpriteIndex: number;
    readonly qtyBoxWidth?: number;
    readonly qtyBoxHeight?: number;
    readonly qtyBoxCornerRadius?: number;
    readonly qtyCrossX: number;
    readonly qtyCrossYOffset: number;
    readonly qtyCrossScale: number;
    readonly qtyCrossSpriteIndex: number;
    readonly qtyDigitX: number;
    readonly qtyDigitYOffset: number;
    readonly qtyDigitScale: number;
    readonly qtyDigitAdvance: number;
    readonly qtyDigitStartSpriteIndex: number;
    readonly scrollbarX: number;
    readonly scrollbarY: number;
    readonly scrollbarWidth: number;
    readonly scrollbarHeight: number;
    readonly scrollbarSkewX: number;
    readonly scrollbarBorderPx: number;
    readonly noneTextX: number;
    readonly noneTextY: number;
    readonly noneTextFontSize: number;
    readonly noneTextId: string;
    readonly inactivePaneAlpha: number;
    readonly inactiveDimPolygon: readonly number[];
  };
  readonly info: {
    readonly badgeX: number;
    readonly badgeY: number;
    readonly badgeScale: number;
    readonly badgeSpriteIndex: number;
    readonly descX: number;
    readonly descY: number;
    readonly descMaxWidth: number;
    readonly descFontId: string;
    readonly descFontSize: number;
    readonly descLineHeight: number;
  };
  readonly helpBar: {
    readonly promptListSpriteIndex: number;
    readonly promptTargetSpriteIndex: number;
    readonly promptX: number;
    readonly promptY: number;
    readonly promptScale: number;
    readonly guideSpriteIndex: number;
    readonly guideX: number;
    readonly guideY: number;
    readonly guideScale: number;
    readonly lineSpriteIndex: number;
    readonly lineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly shadowOffsetX?: number;
    readonly shadowOffsetY?: number;
  };
  readonly confirmDialog: {
    readonly boxX: number;
    readonly boxY: number;
    readonly boxWidth: number;
    readonly boxHeight: number;
    readonly borderPx: number;
    readonly titleX: number;
    readonly titleY: number;
    readonly bodyX: number;
    readonly bodyY: number;
    readonly fontId: string;
    readonly titleFontSize: number;
    readonly bodyFontSize: number;
    readonly optionWidth: number;
    readonly optionHeight: number;
    readonly yesX: number;
    readonly noX: number;
    readonly optionY: number;
    readonly optionPaddingX: number;
    readonly optionPaddingY: number;
  };
}

export interface ItemCategoryTabDef {
  readonly id: 'orderObtained' | 'consumableItems' | 'skillCards' | 'materials' | 'eventMisc';
  readonly textId: string;
}

export type ItemIconKind = 'hpSp' | 'hp' | 'sp' | 'consumable' | 'skillCard' | 'material' | 'event';

export interface ResolvedItemEntry {
  readonly itemId: string;
  quantity: number;
  isNew: boolean;
  readonly nameTextId: string;
  readonly helpTextId: string;
  readonly usableInCamp: boolean;
  readonly isSkillCard: boolean;
  readonly iconKind: ItemIconKind;
  readonly targetsAllAllies: boolean;
  readonly hpRestoreFlat: number;
  readonly hpRestorePercent: number;
  readonly spRestoreFlat: number;
  readonly spRestorePercent: number;
}

export interface PartyMemberEntry {
  readonly characterId: string;
  readonly playerNum: number;
  readonly roleId: string;
  readonly firstNameTextId: string;
  readonly level: number;
  hp: number;
  readonly maxHp: number;
  sp: number;
  readonly maxSp: number;
  readonly portraitIndex: number;
}

interface ItemCategorySource {
  readonly prefix: string;
  readonly tableName: string;
  readonly namesTable: string;
  readonly bmdSheet: string;
}

const ITEM_SOURCES: readonly ItemCategorySource[] = [
  {
    prefix: 'IT_COM_',
    tableName: 'DatItemCommonDataAsset',
    namesTable: 'DatItemCommonNameDataAsset',
    bmdSheet: 'BMD_ItemCommonHelp',
  },
  {
    prefix: 'IT_EVI_',
    tableName: 'DatItemEvitemDataAsset',
    namesTable: 'DatItemEvitemNameDataAsset',
    bmdSheet: 'BMD_ItemEvitemHelp',
  },
  {
    prefix: 'IT_SKC_',
    tableName: 'DatItemSkillcardDataAsset',
    namesTable: 'DatItemSkillcardNameDataAsset',
    bmdSheet: 'BMD_ItemSkillcardHelp',
  },
  {
    prefix: 'IT_MAT_',
    tableName: 'DatItemMaterialDataAsset',
    namesTable: 'DatItemMaterialNameDataAsset',
    bmdSheet: 'BMD_ItemMaterialHelp',
  },
  {
    prefix: 'IT_WEA_',
    tableName: 'DatItemWeaponDataAsset',
    namesTable: 'DatItemWeaponNameDataAsset',
    bmdSheet: 'BMD_ItemWeaponHelp',
  },
];

const HEX_RADIX = 4 * 4;
const HEX_PAD_WIDTH = 3;
const CAMP_USE_PLACE_MASK = 2;
const ALL_ALLIES_RE = /\ball allies\b/i;
const RESTORE_HP_RE = /\bHP\b/i;
const RESTORE_SP_RE = /\bSP\b/i;

function resolveItemIconKind(itemId: string, helpStr: string): ItemIconKind {
  if (itemId.startsWith('IT_SKC_')) return 'skillCard';
  if (itemId.startsWith('IT_MAT_')) return 'material';
  if (itemId.startsWith('IT_EVI_') || itemId.startsWith('IT_COM_WEBBOOK')) return 'event';
  const hasHp = RESTORE_HP_RE.test(helpStr);
  const hasSp = RESTORE_SP_RE.test(helpStr);
  if (hasHp && hasSp) return 'hpSp';
  if (hasHp) return 'hp';
  if (hasSp) return 'sp';
  return 'consumable';
}

export const ITEM_MEAS = measurements['item-layout'] as ItemLayoutMeasurement;

export const ITEM_TAB_DEFS: readonly ItemCategoryTabDef[] = [
  { id: 'orderObtained', textId: ITEM_MEAS.tabs.textIds[0] },
  { id: 'consumableItems', textId: ITEM_MEAS.tabs.textIds[1] },
  { id: 'skillCards', textId: ITEM_MEAS.tabs.textIds[2] },
  { id: 'materials', textId: ITEM_MEAS.tabs.textIds[3] },
  { id: 'eventMisc', textId: ITEM_MEAS.tabs.textIds[4] },
];

interface RawInventoryItem {
  readonly itemId: string;
  readonly quantity: number;
  readonly isNew?: boolean;
}

interface RawItemTableRow {
  readonly ItemDef?: string;
  readonly UsePlaceID?: number;
  readonly SkillID?: number;
  readonly HP?: number;
  readonly SP?: number;
}

interface RawSkillNormalRow {
  readonly hpn?: number;
  readonly hptype?: number;
  readonly spn?: number;
  readonly sptype?: number;
  readonly targettype?: number;
}

function resolveItemEntry(raw: RawInventoryItem): ResolvedItemEntry {
  const source = ITEM_SOURCES.find((s) => raw.itemId.startsWith(s.prefix)) ?? ITEM_SOURCES[0];
  const tableRows = (text.tables[source.tableName] as RawItemTableRow[] | undefined) ?? [];
  const rowIndex = Math.max(
    0,
    tableRows.findIndex((r) => r.ItemDef === raw.itemId),
  );
  const row = tableRows[rowIndex];
  const hexKey = `Item_${rowIndex.toString(HEX_RADIX).toUpperCase().padStart(HEX_PAD_WIDTH, '0')}`;
  const nameTextId = `names.${source.namesTable}.${rowIndex}`;
  const bmdMap = text.bmd[source.bmdSheet] ?? {};
  const helpStr = bmdMap[hexKey] ?? '';
  const helpTextId = hexKey in bmdMap ? `bmd.${source.bmdSheet}.${hexKey}` : nameTextId;

  const isSkillCard = raw.itemId.startsWith('IT_SKC_');
  const usePlaceId = Number(row?.UsePlaceID ?? 0);
  const usableInCamp = isSkillCard || (usePlaceId & CAMP_USE_PLACE_MASK) !== 0;

  const normalSkills = (text.tables.DatSkillNormalDataAsset as RawSkillNormalRow[] | undefined) ?? [];
  const skillId = Number(row?.SkillID ?? 0);
  const skillRow = skillId > 0 ? normalSkills[skillId] : undefined;
  const ic = ITEM_MEAS.constants;
  const hpType = Number(skillRow?.hptype ?? 0);
  const hpn = Number(skillRow?.hpn ?? 0);
  const spType = Number(skillRow?.sptype ?? 0);
  const spn = Number(skillRow?.spn ?? 0);
  const isHpPct = hpType === ic.percentSkillType || hpType === ic.legacyPercentSkillType;
  const isSpPct = spType === ic.percentSkillType || spType === ic.legacyPercentSkillType;
  const hpRestorePercent = !isSkillCard && isHpPct && hpn > 0 ? hpn : 0;
  const hpRestoreFlat = !isSkillCard && !isHpPct && hpn > 0 ? hpn : Number(row?.HP ?? 0);
  const spRestorePercent = !isSkillCard && isSpPct && spn > 0 ? spn : 0;
  const spRestoreFlat = !isSkillCard && !isSpPct && spn > 0 ? spn : Number(row?.SP ?? 0);
  const targetsAllAllies =
    (!isSkillCard && Number(skillRow?.targettype ?? 0) === ic.partyWideTargetType) ||
    ALL_ALLIES_RE.test(helpStr);

  return {
    itemId: raw.itemId,
    quantity: raw.quantity,
    isNew: Boolean(raw.isNew),
    nameTextId,
    helpTextId,
    usableInCamp,
    isSkillCard,
    iconKind: resolveItemIconKind(raw.itemId, helpStr),
    targetsAllAllies,
    hpRestoreFlat,
    hpRestorePercent,
    spRestoreFlat,
    spRestorePercent,
  };
}

/** Build the 5 item category lists from the generated fixture inventory. */
export function buildInitialItemTabs(): ResolvedItemEntry[][] {
  const orderObtained = fixture.items.orderObtained.map((raw) => resolveItemEntry(raw));
  const consumableItems = fixture.items.consumableItems.map((raw) => resolveItemEntry(raw));
  const skillCards = orderObtained.filter((it) => it.isSkillCard);
  const materials = orderObtained.filter((it) => it.itemId.startsWith('IT_MAT_'));
  const eventMisc = orderObtained.filter(
    (it) => it.itemId.startsWith('IT_EVI_') || it.itemId.startsWith('IT_COM_WEBBOOK'),
  );
  return [orderObtained, consumableItems, skillCards, materials, eventMisc];
}

/** Resolve all 10 party members in display order from the generated fixture. */
export function buildPartyMembers(): PartyMemberEntry[] {
  const startIdx = ITEM_MEAS.partyPanel.portraitStartSpriteIndex;
  return fixture.party.map((member) => {
    const playerNum = Number(member.characterId.slice(2));
    return {
      characterId: member.characterId,
      playerNum,
      roleId: member.roleId,
      firstNameTextId: `names.DatPlayerFirstNameDataAsset.${playerNum}`,
      level: member.level,
      hp: member.hp,
      maxHp: member.maxHp,
      sp: member.sp,
      maxSp: member.maxSp,
      portraitIndex: startIdx + (playerNum - 1),
    };
  });
}

/** Return indices into the party array that can be targeted by a camp item (non-NAVI). */
export function getValidTargetPartyIndices(party: readonly PartyMemberEntry[]): number[] {
  const indices: number[] = [];
  for (let i = 0; i < party.length; i += 1) {
    if (party[i].roleId !== 'ROLE_NAVI') {
      indices.push(i);
    }
  }
  return indices;
}
