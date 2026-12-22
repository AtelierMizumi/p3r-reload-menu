import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import { cssFontFamily } from '../../render/fontCss';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import {
  assets,
  fixture,
  fonts,
  measurements,
  meta,
  params,
  plg,
  sprites,
  text,
} from '../../generated';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import {
  createCharaBlitMaterial,
  setCharaBlitShadow,
  setCharaBlitShadowSurfaceMask,
  type CharaDropShadowConfig,
} from '../../render/charaBlit';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  guardPooledDispose,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { buildTextRun, glyphRunCanvasHeight, renderGlyphRunToTexture } from '../../render/text';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { CAMP_COMMON } from '../shared/campCommon';
import { charaShadowOffset, FRAMES_PER_NATIVE_FRAME } from '../shared/charaShadow';
import { evaluateAnimFrames } from '../shared/easing';
import { createGuidePrompt } from '../shared/guidePrompt';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
  registerKeyHelpHitRegion,
} from '../shared/keyhelp';
import { drawPartyRow, partyRowDropFrames, partyRowDropY, partyRowPolygons } from '../shared/partyPanel';

export type EquipSlotKey = 'weapon' | 'armor' | 'footwear' | 'accessory' | 'outfit';

export interface EquipCandidateItem {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: number;
  readonly equipped: boolean;
  readonly attack?: number;
  readonly accuracy?: number;
  readonly defense?: number;
  readonly evasion?: number;
  readonly effectText: string;
  readonly helpText: string;
}

export interface DetailCompareSnapshot {
  readonly characterId: string;
  readonly slot: EquipSlotKey;
  readonly equippedItemId: string | null;
  readonly candidateItemId: string | null;
  readonly attackDelta: number;
  readonly accuracyDelta: number;
  readonly defenseDelta: number;
  readonly evasionDelta: number;
}

export interface EquipScreenModule extends ScreenModule {
  getPartyIndex(): number;
  getSlotIndex(): number;
  getItemIndex(): number;
  getSelectedCharacterId(): string;
  getEquippedItemId(characterId: string, slot: EquipSlotKey): string | null;
  getCandidateItems(): readonly EquipCandidateItem[];
  getDetailCompareSnapshot(): DetailCompareSnapshot;
}

interface EquipLayoutMeasurement {
  readonly constants: {
    readonly hexRadix: number;
    readonly decimalRadix: number;
    readonly statPadWidth: number;
    readonly flipAngleDeg: number;
    readonly byteMax: number;
    readonly slotCount: number;
    readonly digitAdvance: number;
    readonly qtyDigitAdvance: number;
    readonly equipItemRowDigitAdvance: number;
    readonly bumperOutlinePx: number;
    readonly bumperCharWidth: number;
    readonly bumperHeight: number;
    readonly statLeadingZeroThreshold: number;
    readonly statTenThreshold: number;
    readonly effectLineMaxChars: number;
    readonly textCanvasPad: number;
    readonly textLineHeightRatio: number;
    readonly charaUniStartFrame: number;
    readonly charaUniDurationFrames: number;
    readonly protagonistPlayerId: number;
    readonly confirmFlashAlpha: number;
    readonly slotStaggerInterval: number;
    readonly slotStaggerBaseDelay: number;
    readonly slotStaggerSlideDist: number;
    readonly slotCancelFlashFrames: number;
  };
  readonly colors: Record<string, RgbaTuple>;
  readonly polygons: Record<string, readonly number[]>;
  readonly equipWatermark: { readonly x: number; readonly y: number; readonly scale: number };
  readonly chara: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly clipTopX: number;
    readonly clipBotX: number;
    readonly clipFeather: number;
    readonly entryAnim: string;
    readonly loopAnim: string;
    readonly uniAnim: string;
    readonly entryAnimFrames: number;
    readonly dropShadow?: CharaDropShadowConfig;
    readonly shards?: ReadonlyArray<{
      readonly points: readonly number[];
      readonly tint: 'red' | 'blue';
    }>;
  };
  readonly partyList: {
    readonly rowX: number;
    readonly rowY0: number;
    readonly rowPitch: number;
    readonly barRightTopX: number;
    readonly barRightBotX: number;
    readonly nameCentreX: number;
    readonly dropLeadFrames: number;
    readonly returnDelayFrames: number;
    readonly redCursorLeftX: number;
    readonly redCursorDx: number;
    readonly redCursorDy: number;
    readonly redCursorDelayFrames: number;
    readonly crosshairX: number;
    readonly crosshairY: number;
    readonly crosshairScale: number;
    readonly slotSummary: {
      readonly pillX: number;
      readonly pillY0: number;
      readonly pillPitch: number;
      readonly pillScaleX: number;
      readonly pillScaleY: number;
      readonly labelScaleX: number;
      readonly labelScaleY: number;
      readonly iconX: number;
      readonly iconYOffset: number;
      readonly iconScale: number;
      readonly itemNameX: number;
      readonly itemNameYOffset: number;
      readonly slideLeadFrames: number;
    };
  };
  readonly slotSweep: { readonly delayFrames: number; readonly returnLeadFrames: number; readonly from: number; readonly to: number };
  readonly slotSelect: {
    readonly roleBoxPolygon: readonly number[];
    readonly bannerX: number;
    readonly bannerY: number;
    readonly bannerSize: number;
    readonly redCursorDelayFrames: number;
    readonly bumperStretchX: number;
    readonly chevronLeftX: number;
    readonly chevronRightX: number;
    readonly chevronY: number;
    readonly chevronScale: number;
    readonly bumperLeftX: number;
    readonly bumperRightX: number;
    readonly bumperY: number;
    readonly bumperFontSize: number;
    readonly charaNameCenterX: number;
    readonly charaNameY: number;
    readonly crosshairX: number;
    readonly crosshairY: number;
    readonly crosshairScale: number;
    readonly rowX: number;
    readonly rowY0: number;
    readonly rowPitch: number;
    readonly rowHeight: number;
    readonly pillX: number;
    readonly pillYOffset: number;
    readonly pillScaleX: number;
    readonly pillScaleY: number;
    readonly labelOffsetX: number;
    readonly labelOffsetY: number;
    readonly labelScaleX: number;
    readonly labelScaleY: number;
    readonly iconX: number;
    readonly iconYOffset: number;
    readonly iconScale: number;
    readonly itemNameX: number;
    readonly itemNameYOffset: number;
    readonly itemNameFontSize: number;
    readonly statLabelScale: number;
    readonly statDigitScale: number;
    readonly statDotScale: number;
    readonly statDigitAdvance: number;
    readonly statAttackLabelX: number;
    readonly statAttackDotX: number;
    readonly statAttackValX: number;
    readonly statAccuracyLabelX: number;
    readonly statAccuracyDotX: number;
    readonly statAccuracyValX: number;
    readonly statDefenseLabelX: number;
    readonly statDefenseDotX: number;
    readonly statDefenseValX: number;
    readonly statEvasionLabelX: number;
    readonly statEvasionDotX: number;
    readonly statEvasionValX: number;
    readonly statYOffset: number;
    readonly statLabelYOffset: number;
    readonly statDotYOffset: number;
    readonly effect: {
      readonly pillX: number;
      readonly pillY: number;
      readonly pillScaleX: number;
      readonly pillScaleY: number;
      readonly labelX: number;
      readonly labelY: number;
      readonly labelScale: number;
      readonly textX: number;
      readonly textY: number;
      readonly textFontSize: number;
      readonly infoPillX: number;
      readonly infoPillY: number;
      readonly infoPillScale: number;
      readonly descX: number;
      readonly descY: number;
      readonly descFontSize: number;
      readonly descMaxWidth: number;
      readonly descLineHeight: number;
    };
  };
  readonly itemList: {
    readonly equippedHeaderY: number;
    readonly equippedHeaderScale: number;
    readonly equippedCol1HeaderX: number;
    readonly equippedCol2HeaderX: number;
    readonly equippedBarY: number;
    readonly equippedNameX: number;
    readonly equippedNameY: number;
    readonly equippedIconX: number;
    readonly equippedIconY: number;
    readonly equippedStatY: number;
    readonly equippedStat1X: number;
    readonly equippedStat2X: number;
    readonly crosshairX: number;
    readonly crosshairY: number;
    readonly crosshairScale: number;
    readonly rowY0: number;
    readonly rowPitch: number;
    readonly rowHeight: number;
    readonly iconX: number;
    readonly iconYOffset: number;
    readonly iconScale: number;
    readonly badgeEX: number;
    readonly badgeEYOffset: number;
    readonly badgeEScale: number;
    readonly nameX: number;
    readonly nameYOffset: number;
    readonly nameFontSize: number;
    readonly arrowScale: number;
    readonly arrowYOffset: number;
    readonly statDigitScale: number;
    readonly dotScale: number;
    readonly arrow1X: number;
    readonly stat1X: number;
    readonly arrow2X: number;
    readonly stat2X: number;
    readonly statYOffset: number;
    readonly qtyPillX: number;
    readonly qtyPillYOffset: number;
    readonly qtyPillScaleX: number;
    readonly qtyPillScaleY: number;
    readonly qtyCrossX: number;
    readonly qtyValX: number;
    readonly qtyYOffset: number;
    readonly qtyScale: number;
  };
  readonly detailCompare: {
    readonly panelX: number;
    readonly panelY: number;
    readonly panelWidth: number;
    readonly panelHeight: number;
    readonly titleX: number;
    readonly titleY: number;
    readonly titleFontSize: number;
    readonly leftColX: number;
    readonly rightColX: number;
    readonly headerY: number;
    readonly statY0: number;
    readonly statPitch: number;
    readonly deltaX: number;
    readonly descY: number;
    readonly bodyFontSize: number;
  };
  readonly guide: {
    readonly y: number;
    readonly scale: number;
    readonly promptX: number;
    readonly promptSlotX: number;
    readonly promptListX: number;
    readonly promptCompareX: number;
    readonly labelX: number;
    readonly labelY: number;
    readonly labelScale: number;
    readonly lineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly keyhelpY: number;
    readonly keyhelpRightMargin: number;
    readonly shadowOffsetX: number;
    readonly shadowOffsetY: number;
  };
  readonly sprites: {
    readonly partyRows: Record<string, { readonly unselected: number; readonly blue: number; readonly selected: number; readonly banner: number }>;
    readonly roleBadges: Record<string, number>;
    readonly slotSummaryPills: Record<string, number>;
    readonly slotSelectPills: Record<string, number>;
    readonly equipCategoryIcons: Record<string, number>;
    readonly statLabels: Record<string, number>;
    readonly crosshair: number;
    readonly chevronFill: number;
    readonly chevronOutline: number;
    readonly compareArrowDown: number;
    readonly statDot: number;
    readonly equippedE: number;
    readonly effectPill: number;
    readonly effectLabel: number;
    readonly infoPill: number;
    readonly qtyPill: number;
    readonly qtyCross: number;
    readonly qtyDigitZero: number;
    readonly italicDigitZero: number;
    readonly guideLabel: number;
    readonly guideLine: number;
    readonly promptPartyList: number;
    readonly promptSlotSelect: number;
    readonly promptItemList: number;
    readonly keyhelpCompare: number;
  };
}

interface RootKeyHelpLayout {
  readonly backdrop: {
    readonly campInStartFrame: number;
  };
  readonly colors: {
    readonly white: RgbaTuple;
  };
  readonly keyhelp: {
    readonly y: number;
    readonly buttonScale: number;
    readonly labelScale: number;
    readonly gapButtonToLabel: number;
    readonly gapBetweenEntries: number;
    readonly rightMargin: number;
    readonly confirmSpriteIndex: number;
    readonly backSpriteIndex: number;
    readonly buttonBIndex: number;
    readonly buttonAIndex: number;
    readonly buttonYIndex: number;
  };
}

interface ItemRecord {
  readonly ItemDef?: string;
  readonly Attack?: number;
  readonly Accuracy?: number;
  readonly Defence?: number;
  readonly Evasion?: number;
  readonly SkillID?: number;
  readonly EquipID?: number;
}

interface PartyFixtureMember {
  readonly characterId: string;
  readonly roleId: string;
  readonly attack?: number;
  readonly defense?: number;
  readonly equipment?: {
    readonly weaponId?: string;
    readonly armorId?: string;
    readonly footwearId?: string;
    readonly accessoryId?: string;
    readonly outfitId?: string;
  };
}

interface WeaponFixtureEntry {
  readonly itemId: string;
  readonly quantity: number;
  readonly equipped: boolean;
}

const EQUIP_MEAS = measurements['equip-layout'] as EquipLayoutMeasurement;
const ROOT_MEAS = measurements['root-layout'] as RootKeyHelpLayout;
const C = EQUIP_MEAS.constants;
const HALF = 1 / 2;
const CHAR_CODE_ZERO = '0'.charCodeAt(0);
const CHAR_CODE_NINE = '9'.charCodeAt(0);
const HERO_MASK_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskEquip.png';
const SLOT_KEYS: readonly EquipSlotKey[] = ['weapon', 'armor', 'footwear', 'accessory', 'outfit'];
const EMPTY_ITEM_DISPLAY = '---';

const srgbTmpColor = new THREE.Color();

const FONT_ID_SKIP = 'Font_FOT-SkipPro-E';

const SWEEP_VERT = /* glsl */ `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SWEEP_FRAG = /* glsl */ `
struct Edge { vec3 normal; float constant; };
uniform vec3 uColor;
uniform Edge uEdge;
varying vec2 vPos;
void main() {
  float side = dot(uEdge.normal.xy, vPos) + uEdge.constant;
  gl_FragColor = vec4(uColor, clamp(side + 0.5, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

function setBasicColor(mat: THREE.MeshBasicMaterial, rgba: RgbaTuple): void {
  mat.color.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  mat.opacity = rgba[3];
}

function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  srgbTmpColor.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [srgbTmpColor.r, srgbTmpColor.g, srgbTmpColor.b, rgba[3]];
}

function createPolygonGeometry(verts: readonly number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertCount = Math.floor(verts.length / 2);
  const positions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i += 1) {
    const src = i * 2;
    const dst = i * 3;
    positions[dst] = verts[src] ?? 0;
    positions[dst + 1] = verts[src + 1] ?? 0;
    positions[dst + 2] = 0;
  }
  const indices: number[] = [];
  for (let i = 1; i + 1 < vertCount; i += 1) {
    indices.push(0, i, i + 1);
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  return geom;
}

function createRectGeometry(x: number, y: number, w: number, h: number): THREE.BufferGeometry {
  return createPolygonGeometry([x, y, x + w, y, x + w, y + h, x, y + h]);
}

function resolveProtagonistFirstName(): string {
  const firstNames = text.names.DatPlayerFirstNameDataAsset as Array<{
    mPlayerID?: number;
    mName?: { LocalizedString?: string };
  }>;
  const match = firstNames?.find((entry) => entry.mPlayerID === C.protagonistPlayerId);
  return match?.mName?.LocalizedString ?? '';
}

function resolveCharacterName(characterId: string): string {
  const numericId = Number(characterId.slice(2));
  const firstNames = text.names.DatPlayerFirstNameDataAsset as Array<{
    mPlayerID?: number;
    mName?: { LocalizedString?: string };
  }>;
  const match = firstNames.find((entry) => entry.mPlayerID === numericId);
  return match?.mName?.LocalizedString ?? characterId;
}

function toHexKey(index: number): string {
  return `Item_${index.toString(C.hexRadix).toUpperCase().padStart(C.statPadWidth, '0')}`;
}

function cleanBmdText(raw: string | undefined, protagonistName: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r/g, '')
    .replace(/\n+$/g, '')
    .replace(/For \./g, `For ${protagonistName}.`)
    .trim();
}

function resolveAddEffectText(skillId: number | undefined): string {
  if (!skillId || skillId <= 0) return '';
  const key = `ItemAddEffectMSG_${String(skillId).padStart(C.statPadWidth, '0')}`;
  const raw = text.bmd.BMD_ItemAddEffectHelp?.[key];
  return raw ? raw.replace(/\r/g, '').trim() : '';
}

interface ResolvedItemData {
  readonly itemId: string;
  readonly slot: EquipSlotKey;
  readonly name: string;
  readonly attack: number;
  readonly accuracy: number;
  readonly defense: number;
  readonly evasion: number;
  readonly equipId: number;
  readonly effectText: string;
  readonly helpText: string;
}

function buildItemLookup(protagonistName: string): Map<string, ResolvedItemData> {
  const map = new Map<string, ResolvedItemData>();
  const specs: Array<{
    slot: EquipSlotKey;
    data: ItemRecord[];
    names: string[];
    help: Record<string, string>;
  }> = [
    {
      slot: 'weapon',
      data: text.tables.DatItemWeaponDataAsset as ItemRecord[],
      names: text.names.DatItemWeaponNameDataAsset as string[],
      help: text.bmd.BMD_ItemWeaponHelp ?? {},
    },
    {
      slot: 'armor',
      data: text.tables.DatItemArmorDataAsset as ItemRecord[],
      names: text.names.DatItemArmorNameDataAsset as string[],
      help: text.bmd.BMD_ItemArmorHelp ?? {},
    },
    {
      slot: 'footwear',
      data: text.tables.DatItemShoesDataAsset as ItemRecord[],
      names: text.names.DatItemShoesNameDataAsset as string[],
      help: text.bmd.BMD_ItemShoesHelp ?? {},
    },
    {
      slot: 'accessory',
      data: text.tables.DatItemAccsDataAsset as ItemRecord[],
      names: text.names.DatItemAccsNameDataAsset as string[],
      help: text.bmd.BMD_ItemAccsHelp ?? {},
    },
    {
      slot: 'outfit',
      data: text.tables.DatItemCostumeDataAsset as ItemRecord[],
      names: text.names.DatItemCostumeNameDataAsset as string[],
      help: text.bmd.BMD_ItemCostumeHelp ?? {},
    },
  ];

  for (const spec of specs) {
    for (let i = 0; i < spec.data.length; i += 1) {
      const rec = spec.data[i];
      const defId = rec?.ItemDef;
      if (!defId || defId.endsWith('_BLANK')) continue;
      const name = spec.names[i] ?? defId;
      const helpKey = toHexKey(i);
      const helpText = cleanBmdText(spec.help[helpKey], protagonistName);
      map.set(defId, {
        itemId: defId,
        slot: spec.slot,
        name,
        attack: Number(rec.Attack ?? 0),
        accuracy: Number(rec.Accuracy ?? 0),
        defense: Number(rec.Defence ?? 0),
        evasion: Number(rec.Evasion ?? 0),
        equipId: Number(rec.EquipID ?? 0),
        effectText: resolveAddEffectText(rec.SkillID),
        helpText,
      });
    }
  }
  return map;
}

function getSlotFixtureId(member: PartyFixtureMember, slot: EquipSlotKey): string | null {
  const eq = member.equipment;
  if (!eq) return null;
  switch (slot) {
    case 'weapon':
      return eq.weaponId ?? null;
    case 'armor':
      return eq.armorId ?? null;
    case 'footwear':
      return eq.footwearId ?? null;
    case 'accessory':
      return eq.accessoryId ?? null;
    case 'outfit':
      return eq.outfitId ?? null;
  }
}

function wrapTextLines(str: string, maxChars: number): string[] {
  const paragraphs = str.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxChars) {
        current = `${current} ${w}`;
      } else {
        lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Flat colour drawn only on the positive side of `edge`, given in logical pixels. */
function createSweepMaterial(rgba: RgbaTuple, edge: THREE.Plane): THREE.ShaderMaterial {
  const [r, g, b] = srgbToLinearTuple(rgba);
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Vector3(r, g, b) }, uEdge: { value: edge } },
    vertexShader: SWEEP_VERT,
    fragmentShader: SWEEP_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Create the Camp Equip screen module (`equip.partyList`, `equip.slotSelect`, `equip.itemList`, `equip.detailCompare`). */
export function createEquipScreen(): EquipScreenModule {
  const equipParams = params.DT_CampParamEquip.NewRow as Record<string, unknown>;
  const campFrames = sprites.SPR_UI_Camp.frames['0'];
  const itemIconFrames = sprites.SPR_UI_ItemIcon_00_XSX?.frames['0'] ?? [];
  const keyhelpLabelFrames = sprites.SPR_UI_Keyhelp_Camp.frames['0'];
  const keyhelpButtonFrames = sprites.SPR_UI_Keyhelp_Camp_Button_XSX.frames['0'];
  const partyMembers = fixture.party as readonly PartyFixtureMember[];
  const protagonistName = resolveProtagonistFirstName();
  const itemLookup = buildItemLookup(protagonistName);
  const weaponInventory = ((fixture.items as { weapons?: readonly WeaponFixtureEntry[] })?.weapons ?? []);
  const fontFamily = fonts.faces['FOT-SkipPro-E']?.family ?? 'FOT-SkipPro-E';
  const bumperFontFamily = fonts.faces['Amrys-Medium']?.family ?? fontFamily;

  const equippedByChar = new Map<string, Record<EquipSlotKey, string | null>>();

  function initEquippedState(): void {
    equippedByChar.clear();
    for (const member of partyMembers) {
      equippedByChar.set(member.characterId, {
        weapon: getSlotFixtureId(member, 'weapon'),
        armor: getSlotFixtureId(member, 'armor'),
        footwear: getSlotFixtureId(member, 'footwear'),
        accessory: getSlotFixtureId(member, 'accessory'),
        outfit: getSlotFixtureId(member, 'outfit'),
      });
    }
  }
  initEquippedState();

  let appRef: P3RApp | null = null;
  let partyIndex = 0;
  let slotIndex = 0;
  let itemIndex = 0;
  let equipEnterFrame = 0;
  let subStateEnterFrame = 0;
  let equipConfirmFrame = -1;
  let slotCancelFrame = -1;
  let enteredSlotFromItemList = false;
  let localSubState: SubStateId = 'equip.partyList';

  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;
  let charaReadyPromise: Promise<void> | null = null;
  let currentHeroAnim = '';
  let uiTexturesPromise: Promise<void> | null = null;
  let unsubFsmTransition: (() => void) | null = null;
  const uiTextures = new Map<string, THREE.Texture>();
  const textTextureCache = new Map<string, { tex: THREE.CanvasTexture; w: number; h: number }>();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const bgPolyScene = create2DScene('equip-bg-poly');
  const EQUIP_WHITE_MASK_TARGET = 'equip-white-shadow-mask';
  const whiteShadowMaskScene = create2DScene('equip-white-shadow-mask');
  const watermarkScene = create2DScene('equip-watermark');
  const charaScene = create2DScene('equip-chara3d');
  const panelScene = create2DScene('equip-panels');
  const rowScene = create2DScene('equip-rows');
  const portraitScene = create2DScene('equip-portraits');
  const sprScene = create2DScene('equip-sprites');
  const textScene = create2DScene('equip-text');
  const overlayScene = create2DScene('equip-overlay');

  const LINEAR_SUMMARY_LABEL = srgbToLinearTuple(EQUIP_MEAS.colors.summaryLabel);
  const LINEAR_WHITE = srgbToLinearTuple(EQUIP_MEAS.colors.white);
  const LINEAR_BLACK = srgbToLinearTuple(EQUIP_MEAS.colors.black);
  const LINEAR_PILL_NAVY = srgbToLinearTuple(EQUIP_MEAS.colors.pillNavy);
  const LINEAR_CYAN = srgbToLinearTuple(EQUIP_MEAS.colors.unselectedCyan);
  const LINEAR_RED = srgbToLinearTuple(EQUIP_MEAS.colors.statDownRed);
  const LINEAR_GREEN = srgbToLinearTuple(EQUIP_MEAS.colors.statUpGreen);
  const LINEAR_EFFECT_CYAN = srgbToLinearTuple(EQUIP_MEAS.colors.effectCyan);
  const LINEAR_DIM_ZERO = srgbToLinearTuple(EQUIP_MEAS.colors.dimZero);
  const LINEAR_DIM_ZERO_BLACK = srgbToLinearTuple(EQUIP_MEAS.colors.dimZeroBlack);

  const whiteMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(whiteMat, EQUIP_MEAS.colors.white);
  const navyMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(navyMat, EQUIP_MEAS.colors.navyPanel);
  const blackMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(blackMat, EQUIP_MEAS.colors.black);
  const redMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(redMat, EQUIP_MEAS.colors.selectedRed);
  const cornerShadowMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(cornerShadowMat, EQUIP_MEAS.colors.cornerShadowGrey);
  const compareBgMat = createBasicMaterial2D({ opacity: EQUIP_MEAS.colors.compareOverlay[3] });
  setBasicColor(compareBgMat, EQUIP_MEAS.colors.compareOverlay);
  const shardRedMat = createBasicMaterial2D({ opacity: EQUIP_MEAS.colors.shardRed[3] });
  setBasicColor(shardRedMat, EQUIP_MEAS.colors.shardRed);
  const shardBlueMat = createBasicMaterial2D({ opacity: EQUIP_MEAS.colors.shardBlue[3] });
  setBasicColor(shardBlueMat, EQUIP_MEAS.colors.shardBlue);
  const confirmFlashMat = createBasicMaterial2D({ opacity: C.confirmFlashAlpha });
  setBasicColor(confirmFlashMat, EQUIP_MEAS.colors.white);

  // The party list opens on a navy plate; the white one sweeps across it from the upper right.
  const partyAoItaMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.partyListSiroIta), navyMat);
  const sweepPlane = new THREE.Plane(new THREE.Vector3(1, -1, 0), 0);
  const sweepMat = createSweepMaterial(EQUIP_MEAS.colors.white, sweepPlane);
  const partySiroItaMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.partyListSiroIta), sweepMat);
  const slotAoItaMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.slotAoIta), navyMat);
  const slotSiroItaMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.slotSiroIta), whiteMat);
  const flapShadowMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.topRightFlapShadow), cornerShadowMat);
  const flapMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.topRightFlap), whiteMat);
  bgPolyScene.add(slotAoItaMesh, slotSiroItaMesh, partyAoItaMesh, partySiroItaMesh, flapShadowMesh, flapMesh);
  const partySiroShadowMaskMesh = createMesh2D(partySiroItaMesh.geometry, whiteMat);
  const slotSiroShadowMaskMesh = createMesh2D(slotSiroItaMesh.geometry, whiteMat);
  const flapShadowMaskMesh = createMesh2D(flapMesh.geometry, whiteMat);
  whiteShadowMaskScene.add(partySiroShadowMaskMesh, slotSiroShadowMaskMesh, flapShadowMaskMesh);

  const equipPlgShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === 'Equip');
  const watermarkMat = createPlgMaterial(EQUIP_MEAS.colors.watermarkBlack[3]);
  setBasicColor(watermarkMat, EQUIP_MEAS.colors.watermarkBlack);
  const watermarkMesh = equipPlgShape
    ? createMesh2D(
        buildPlgMesh(equipPlgShape),
        watermarkMat,
        EQUIP_MEAS.equipWatermark.x,
        EQUIP_MEAS.equipWatermark.y,
        0,
      )
    : null;
  if (watermarkMesh) {
    watermarkMesh.scale.set(EQUIP_MEAS.equipWatermark.scale, EQUIP_MEAS.equipWatermark.scale, 1);
    watermarkScene.add(watermarkMesh);
  }

  const charaQuadGeom = createFullscreenQuadGeometry();
  const charaBlitMat = createCharaBlitMaterial({
    clipTopX: EQUIP_MEAS.chara.clipTopX,
    clipBotX: EQUIP_MEAS.chara.clipBotX,
    clipFeather: EQUIP_MEAS.chara.clipFeather,
    dropShadow: EQUIP_MEAS.chara.dropShadow ?? null,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, EQUIP_MEAS.chara.offsetX, EQUIP_MEAS.chara.offsetY, 0);
  charaScene.add(charaBlitMesh);

  const slotTopBannerMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.slotTopBanner), whiteMat);
  const slotSelectedRedMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.slotSelectedRedBorder), redMat);
  const slotSelectedBarMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.slotSelectedBar), whiteMat);
  const itemEquippedBarMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.itemEquippedBar), blackMat);
  const itemSelectedRedMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.itemSelectedRedBorder), redMat);
  const itemSelectedBarMesh = createMesh2D(createPolygonGeometry(EQUIP_MEAS.polygons.itemSelectedBar), whiteMat);
  const equipConfirmFlashMesh = createMesh2D(
    createPolygonGeometry(EQUIP_MEAS.polygons.equipConfirmTriangle),
    confirmFlashMat,
  );
  equipConfirmFlashMesh.visible = false;
  const comparePanelMesh = createMesh2D(
    createRectGeometry(
      EQUIP_MEAS.detailCompare.panelX,
      EQUIP_MEAS.detailCompare.panelY,
      EQUIP_MEAS.detailCompare.panelWidth,
      EQUIP_MEAS.detailCompare.panelHeight,
    ),
    compareBgMat,
  );
  panelScene.add(
    slotTopBannerMesh,
    slotSelectedRedMesh,
    slotSelectedBarMesh,
    itemEquippedBarMesh,
    itemSelectedRedMesh,
    itemSelectedBarMesh,
    equipConfirmFlashMesh,
    comparePanelMesh,
  );

  const portraitBatch = createSpriteBatch();
  const guidePrompt = createGuidePrompt();
  const sprBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  let lastSteadyUiKey = '';
  const releaseShardRedMat = guardPooledDispose(shardRedMat);
  const releaseShardBlueMat = guardPooledDispose(shardBlueMat);
  const equipShardEntries = (EQUIP_MEAS.chara.shards ?? []).map((shard) => {
    const geom = createPolygonGeometry(shard.points);
    const releaseGeom = guardPooledDispose(geom);
    const mat = shard.tint === 'red' ? shardRedMat : shardBlueMat;
    const mesh = createMesh2D(geom, mat);
    return { mesh, releaseGeom };
  });

  function clearSceneChildren(scene: THREE.Scene, disposeGeoAndMat: boolean): void {
    while (scene.children.length > 0) {
      const child = scene.children[0];
      scene.remove(child);
      if (disposeGeoAndMat) {
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              for (const m of obj.material) m.dispose();
            } else {
              obj.material?.dispose();
            }
          }
        });
      }
    }
  }

  function resolveUiTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...(sprites.SPR_UI_ItemIcon_00_XSX?.textures ?? []),
      ...sprites.SPR_UI_Camp_PartyPanel.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    const maskUrl = assets[HERO_MASK_KEY];
    if (maskUrl) urls.add(maskUrl);
    uiTexturesPromise = Promise.all(
      [...urls].map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false, { colorSpace: THREE.SRGBColorSpace });
          uiTextures.set(url, tex);
          if (maskUrl && url === maskUrl) {
            charaBlitMat.uniforms.uHeroMaskTex.value = tex;
            charaBlitMat.uniforms.uHasMask.value = 1;
          }
        }
      }),
    ).then(() => undefined);
    return uiTexturesPromise;
  }

  function resolveHeroAnimForFrame(frame: number): { anim: string; startFrame: number } {
    const elapsedEquip = Math.max(0, frame - equipEnterFrame);
    if (elapsedEquip < EQUIP_MEAS.chara.entryAnimFrames) {
      return { anim: EQUIP_MEAS.chara.entryAnim, startFrame: equipEnterFrame };
    }
    if (
      elapsedEquip >= C.charaUniStartFrame &&
      elapsedEquip < C.charaUniStartFrame + C.charaUniDurationFrames
    ) {
      return { anim: EQUIP_MEAS.chara.uniAnim, startFrame: equipEnterFrame + C.charaUniStartFrame };
    }
    return { anim: EQUIP_MEAS.chara.loopAnim, startFrame: equipEnterFrame + EQUIP_MEAS.chara.entryAnimFrames };
  }

  function ensureCharaStageReady(): Promise<void> {
    if (charaReadyPromise) return charaReadyPromise;
    if (!appRef) return Promise.resolve();
    const stage = createCharaStage(appRef.renderer, 'equip');
    charaStage = stage;
    charaReadyPromise = stage
      .setCharacter('PC0051')
      .then(() => stage.play(EQUIP_MEAS.chara.uniAnim, equipEnterFrame + C.charaUniStartFrame))
      .then(() => stage.play(EQUIP_MEAS.chara.entryAnim, equipEnterFrame))
      .then(() => stage.play(EQUIP_MEAS.chara.loopAnim, equipEnterFrame + EQUIP_MEAS.chara.entryAnimFrames))
      .then(() => {
        currentHeroAnim = EQUIP_MEAS.chara.loopAnim;
      });
    return charaReadyPromise;
  }

  function ensurePipeline(): void {
    if (!appRef?.renderer) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Equip',
        waterLightPrefix: 'UIM_UI_Camp_Equip_WaterLight',
        hologramRowKey: 'Equip',
      });
    }
    if (!compositor) {
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        { id: 'equip-bg-poly', target: null, blendMode: 'normal', scene: bgPolyScene, camera: cam },
        {
          id: 'equip-white-shadow-mask',
          target: EQUIP_WHITE_MASK_TARGET,
          clear: true,
          blendMode: 'normal',
          scene: whiteShadowMaskScene,
          camera: cam,
          render: () => {
            partySiroShadowMaskMesh.visible = partyAoItaMesh.visible;
            slotSiroShadowMaskMesh.visible = slotSiroItaMesh.visible;
            flapShadowMaskMesh.visible = flapMesh.visible;
          },
        },
        { id: 'equip-watermark', target: null, blendMode: 'normal', scene: watermarkScene, camera: cam },
        {
          id: 'equip-chara3d',
          target: null,
          blendMode: 'normal',
          render: (ctx) => {
            if (!charaStage) return;
            charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
            charaStage.setBackdropOffsetPx(charaBlitMesh.position.x, charaBlitMesh.position.y);
            setCharaBlitShadowSurfaceMask(charaBlitMat, ctx.getTargetTexture(EQUIP_WHITE_MASK_TARGET));
            charaBlitMat.uniforms.uCharaTex.value = charaStage.render(ctx.frame);
          },
          scene: charaScene,
          camera: cam,
        },
        { id: 'equip-panels', target: null, blendMode: 'normal', scene: panelScene, camera: cam },
        { id: 'equip-rows', target: null, blendMode: 'normal', scene: rowScene, camera: cam },
        { id: 'equip-portraits', target: null, blendMode: 'normal', scene: portraitScene, camera: cam },
        { id: 'equip-sprites', target: null, blendMode: 'normal', scene: sprScene, camera: cam },
        { id: 'equip-text', target: null, blendMode: 'normal', scene: textScene, camera: cam },
        { id: 'equip-overlay', target: null, blendMode: 'normal', scene: overlayScene, camera: cam },
      ];
      // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
      layers.push(...backdrop.buildHologramLayers(cam));
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function getActiveSubState(): SubStateId {
    return appRef ? appRef.fsm.state().subStateId : localSubState;
  }

  function getSelectedMember(): PartyFixtureMember {
    return partyMembers[partyIndex] ?? partyMembers[0];
  }

  function getActiveSlot(): EquipSlotKey {
    return SLOT_KEYS[slotIndex] ?? 'weapon';
  }

  function getEquippedId(characterId: string, slot: EquipSlotKey): string | null {
    return equippedByChar.get(characterId)?.[slot] ?? null;
  }

  function getCandidateItemsInternal(): EquipCandidateItem[] {
    const member = getSelectedMember();
    const slot = getActiveSlot();
    const eqId = getEquippedId(member.characterId, slot);

    if (slot === 'weapon' && member.characterId === 'PC0001' && weaponInventory.length > 0) {
      return weaponInventory.map((entry) => {
        const info = itemLookup.get(entry.itemId);
        return {
          itemId: entry.itemId,
          name: info?.name ?? entry.itemId,
          quantity: entry.quantity,
          equipped: entry.itemId === eqId,
          attack: info?.attack ?? 0,
          accuracy: info?.accuracy ?? 0,
          effectText: info?.effectText ?? '',
          helpText: info?.helpText ?? '',
        };
      });
    }

    if (eqId) {
      const info = itemLookup.get(eqId);
      return [
        {
          itemId: eqId,
          name: info?.name ?? eqId,
          quantity: 1,
          equipped: true,
          attack: info?.attack,
          accuracy: info?.accuracy,
          defense: info?.defense,
          evasion: info?.evasion,
          effectText: info?.effectText ?? '',
          helpText: info?.helpText ?? '',
        },
      ];
    }

    return [];
  }

  function getOrCreateTextTexture(
    str: string,
    fontSize: number,
    color: RgbaTuple,
    options: { family?: string; outline?: boolean; italic?: boolean; align?: CanvasTextAlign } = {},
  ): { tex: THREE.CanvasTexture; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    const fam = options.family ?? fontFamily;
    const outline = options.outline ?? false;
    const italic = options.italic ?? false;
    const key = `${str}|${fam}|${fontSize}|${color.join(',')}|${outline ? 1 : 0}|${italic ? 1 : 0}`;
    const existing = textTextureCache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const fontDecl = `${italic ? 'italic bold ' : ''}${fontSize}px ${cssFontFamily(fam)}`;
    ctx.font = fontDecl;
    const metrics = ctx.measureText(str);
    const pad = C.textCanvasPad;
    const w = Math.max(1, Math.ceil(metrics.width) + pad * 2);
    const h = Math.max(1, Math.ceil(fontSize * C.textLineHeightRatio) + pad);

    canvas.width = w;
    canvas.height = h;
    ctx.font = fontDecl;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    if (outline) {
      ctx.lineWidth = C.bumperOutlinePx;
      ctx.strokeStyle = rgbTupleToStyle(EQUIP_MEAS.colors.black);
      ctx.lineJoin = 'round';
      ctx.strokeText(str, pad, pad / 2);
    }
    ctx.fillStyle = rgbTupleToStyle(color);
    ctx.fillText(str, pad, pad / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    const entry = { tex, w, h };
    textTextureCache.set(key, entry);
    return entry;
  }

  function addTextMesh(
    targetScene: THREE.Scene,
    str: string,
    x: number,
    y: number,
    fontSize: number,
    color: RgbaTuple,
    options: { family?: string; outline?: boolean; italic?: boolean; centerX?: boolean; stretchX?: number } = {},
  ): void {
    const entry = getOrCreateTextTexture(str, fontSize, color, options);
    if (!entry) return;
    const drawX = options.centerX ? x - entry.w * HALF : x - C.textCanvasPad;
    const geom = createRectGeometry(0, 0, entry.w * (options.stretchX ?? 1), entry.h);
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mat = createBasicMaterial2D({ map: entry.tex, opacity: color[3] });
    targetScene.add(createMesh2D(geom, mat, drawX, y - C.textCanvasPad * HALF, 0));
  }

  function drawItalicStatNumber(
    batch: SpriteBatch,
    value: number,
    x: number,
    y: number,
    scale: number,
    advance: number,
    padThree: boolean,
    color: RgbaTuple,
    dimZeroColor: RgbaTuple,
  ): void {
    const clamped = Math.max(0, Math.floor(value));
    const digitsStr = padThree ? String(clamped).padStart(C.statPadWidth, '0') : String(clamped);
    const hasLeadingZero = padThree && clamped < C.statLeadingZeroThreshold;
    const hasSecondZero = padThree && clamped < C.statTenThreshold;

    for (let i = 0; i < digitsStr.length; i += 1) {
      const code = digitsStr.charCodeAt(i);
      if (code < CHAR_CODE_ZERO || code > CHAR_CODE_NINE) continue;
      const spr = campFrames[EQUIP_MEAS.sprites.italicDigitZero + (code - CHAR_CODE_ZERO)];
      if (!spr) continue;
      const isDim = (i === 0 && hasLeadingZero) || (i === 1 && hasSecondZero);
      drawSprite(batch, spr, {
        x: x + i * advance,
        y,
        scaleX: scale,
        scaleY: scale,
        color: isDim ? dimZeroColor : color,
      });
    }
  }

  function drawQtyNumber(batch: SpriteBatch, qty: number, x: number, y: number, scale: number): void {
    const s = String(Math.max(0, Math.floor(qty)));
    for (let i = 0; i < s.length; i += 1) {
      const code = s.charCodeAt(i);
      if (code < CHAR_CODE_ZERO || code > CHAR_CODE_NINE) continue;
      const spr = campFrames[EQUIP_MEAS.sprites.qtyDigitZero + (code - CHAR_CODE_ZERO)];
      if (!spr) continue;
      drawSprite(batch, spr, {
        x: x + i * C.qtyDigitAdvance,
        y,
        scaleX: scale,
        scaleY: scale,
        color: LINEAR_WHITE,
      });
    }
  }

  function drawGuideAndKeyHelp(batch: SpriteBatch, sub: SubStateId): void {
    const g = EQUIP_MEAS.guide;
    const promptIndex =
      sub === 'equip.partyList'
        ? EQUIP_MEAS.sprites.promptPartyList
        : sub === 'equip.slotSelect'
          ? EQUIP_MEAS.sprites.promptSlotSelect
          : EQUIP_MEAS.sprites.promptItemList;
    const promptX =
      sub === 'equip.partyList'
        ? g.promptX
        : sub === 'equip.slotSelect'
          ? g.promptSlotX
          : sub === 'equip.itemList'
            ? g.promptListX
            : g.promptCompareX;

    const guideShadow = {
      color: EQUIP_MEAS.colors.guideShadow,
      offsetX: g.shadowOffsetX,
      offsetY: g.shadowOffsetY,
    };
    overlayScene.add(guidePrompt.build(promptIndex, promptX, g.y, resolveUiTexture));

    clearKeyHelpHitRegions();
    const baseEntries = [
      { button: 'B' as const, label: 'confirm' as const },
      { button: 'A' as const, label: 'back' as const },
    ];
    drawKeyHelpBar(batch, baseEntries, { y: g.keyhelpY, rightX: meta.logicalWidth - g.keyhelpRightMargin });

    if (sub === 'equip.itemList') {
      const m = ROOT_MEAS.keyhelp;
      const btnB = getPlatformButtonSprite('B') ?? keyhelpButtonFrames[m.buttonBIndex];
      const lblConfirm = keyhelpLabelFrames[m.confirmSpriteIndex];
      const btnA = getPlatformButtonSprite('A') ?? keyhelpButtonFrames[m.buttonAIndex];
      const lblBack = keyhelpLabelFrames[m.backSpriteIndex];
      const btnY = getPlatformButtonSprite('Y') ?? keyhelpButtonFrames[m.buttonYIndex];
      const lblCompare = keyhelpLabelFrames[EQUIP_MEAS.sprites.keyhelpCompare];

      if (btnB && lblConfirm && btnA && lblBack && btnY && lblCompare) {
        const rightRowW =
          btnB.width * m.buttonScale +
          m.gapButtonToLabel +
          lblConfirm.width * m.labelScale +
          m.gapBetweenEntries +
          btnA.width * m.buttonScale +
          m.gapButtonToLabel +
          lblBack.width * m.labelScale;
        const rightEdge = meta.logicalWidth - g.keyhelpRightMargin - rightRowW - m.gapBetweenEntries;
        const compW = btnY.width * m.buttonScale + m.gapButtonToLabel + lblCompare.width * m.labelScale;
        const startX = rightEdge - compW;
        const btnH = btnY.height * m.buttonScale;
        const lblH = lblCompare.height * m.labelScale;
        const yOffsetBtn = (lblH - btnH) * HALF;

        registerKeyHelpHitRegion(startX, g.keyhelpY, compW, Math.max(btnH, lblH), 'detail');
        drawSpriteWithShadow(
          batch,
          btnY,
          {
            x: startX,
            y: g.keyhelpY + yOffsetBtn,
            scaleX: m.buttonScale,
            scaleY: m.buttonScale,
            color: LINEAR_WHITE,
          },
          guideShadow,
        );
        drawSpriteWithShadow(
          batch,
          lblCompare,
          {
            x: startX + btnY.width * m.buttonScale + m.gapButtonToLabel,
            y: g.keyhelpY,
            scaleX: m.labelScale,
            scaleY: m.labelScale,
            color: LINEAR_WHITE,
          },
          guideShadow,
        );
      }
    }
  }

  function drawEffectAndInfo(item: ResolvedItemData | undefined): void {
    const ef = EQUIP_MEAS.slotSelect.effect;
    const pillSpr = campFrames[EQUIP_MEAS.sprites.effectPill];
    const lblSpr = campFrames[EQUIP_MEAS.sprites.effectLabel];
    const infoSpr = campFrames[EQUIP_MEAS.sprites.infoPill];

    if (pillSpr) {
      drawSprite(sprBatch, pillSpr, {
        x: ef.pillX,
        y: ef.pillY,
        scaleX: ef.pillScaleX,
        scaleY: ef.pillScaleY,
        color: LINEAR_EFFECT_CYAN,
      });
    }
    if (lblSpr) {
      drawSprite(sprBatch, lblSpr, {
        x: ef.labelX,
        y: ef.labelY,
        scaleX: ef.labelScale,
        scaleY: ef.labelScale,
        color: LINEAR_BLACK,
      });
    }
    if (infoSpr) {
      drawSprite(sprBatch, infoSpr, {
        x: ef.infoPillX,
        y: ef.infoPillY,
        scaleX: ef.infoPillScale,
        scaleY: ef.infoPillScale,
        color: LINEAR_WHITE,
      });
    }

    if (item?.effectText) {
      addRunMesh(item.effectText, CAMP_COMMON.textStyles.body, EQUIP_MEAS.colors.unselectedCyan, ef.textX, ef.textY);
    }
    if (item?.helpText) {
      const lines = wrapTextLines(item.helpText, C.effectLineMaxChars);
      for (let i = 0; i < lines.length; i += 1) {
        addRunMesh(
          lines[i],
          CAMP_COMMON.textStyles.body,
          EQUIP_MEAS.colors.unselectedCyan,
          ef.descX,
          ef.descY + i * ef.descLineHeight,
        );
      }
    }
  }

  function drawTopCharacterBanner(member: PartyFixtureMember): void {
    const sl = EQUIP_MEAS.slotSelect;
    if (member.roleId in CAMP_COMMON.partyRow.roleSprites) addRowPolygon(sl.roleBoxPolygon, blackMat);
    drawPartyRow(portraitBatch, sprBatch, member, { x: sl.bannerX, y: sl.bannerY, selected: true }, false, sl.bannerSize);
    const fill = campFrames[EQUIP_MEAS.sprites.chevronFill];
    const outline = campFrames[EQUIP_MEAS.sprites.chevronOutline];
    for (const [x, angleDeg] of [[sl.chevronLeftX, 0], [sl.chevronRightX, C.flipAngleDeg]] as const) {
      const at = { x, y: sl.chevronY, scaleX: sl.chevronScale, scaleY: sl.chevronScale, originX: HALF, originY: HALF, angleDeg };
      if (fill) drawSprite(sprBatch, fill, { ...at, color: LINEAR_RED });
      if (outline) drawSprite(sprBatch, outline, { ...at, color: LINEAR_WHITE });
    }
    for (const [label, x] of [['L', sl.bumperLeftX], ['R', sl.bumperRightX]] as const) {
      addTextMesh(textScene, label, x, sl.bumperY, sl.bumperFontSize, EQUIP_MEAS.colors.white, {
        family: bumperFontFamily,
        outline: true,
        italic: true,
        stretchX: sl.bumperStretchX,
      });
    }
    addRunMesh(
      resolveCharacterName(member.characterId),
      CAMP_COMMON.textStyles.list,
      EQUIP_MEAS.colors.black,
      sl.charaNameCenterX,
      sl.charaNameY,
      true,
    );
  }

  function addRowPolygon(points: readonly number[], mat: THREE.Material): void {
    rowScene.add(createMesh2D(createPolygonGeometry(points), mat));
  }

  /** Text in the game's own font metrics, unlike addTextMesh which leaves spacing to the browser. */
  function addRunMesh(
    str: string,
    style: (typeof CAMP_COMMON.textStyles)['body'],
    color: RgbaTuple,
    x: number,
    y: number,
    centred = false,
  ): void {
    if (typeof document === 'undefined') return;
    const key = `run|${str}|${style.fontSize}|${color.join(',')}`;
    let entry = textTextureCache.get(key);
    if (!entry) {
      const run = buildTextRun(str, FONT_ID_SKIP, style);
      const tex = renderGlyphRunToTexture(run, { color, flipY: false });
      tex.colorSpace = THREE.SRGBColorSpace;
      entry = { tex, w: Math.ceil(run.width), h: glyphRunCanvasHeight(run) };
      textTextureCache.set(key, entry);
    }
    const geom = createRectGeometry(0, 0, entry.w, entry.h);
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    const mat = createBasicMaterial2D({ map: entry.tex, opacity: 1 });
    textScene.add(createMesh2D(geom, mat, centred ? x - entry.w * HALF : x, y, 0));
  }

  function clearRows(): void {
    for (const child of [...rowScene.children]) {
      rowScene.remove(child);
      if (child instanceof THREE.Mesh) child.geometry.dispose();
    }
    portraitBatch.clear();
  }

  /** White plate of the party list, cut to where its diagonal edge has got to on the way in. */
  function sweepWhitePlate(elapsed: number): void {
    const t = evaluateAnimFrames(
      String(equipParams.EquipInSiroItaAnimType),
      elapsed - EQUIP_MEAS.slotSweep.delayFrames,
      Number(equipParams.EquipInSiroItaWait) * FRAMES_PER_NATIVE_FRAME,
      Number(equipParams.EquipInSiroItaFrame) * FRAMES_PER_NATIVE_FRAME,
    );
    const { from, to } = EQUIP_MEAS.slotSweep;
    sweepPlane.constant = -(from + (to - from) * t);
    partySiroItaMesh.visible = t > 0;
  }

  function renderPartyList(elapsed: number): void {
    const pl = EQUIP_MEAS.partyList;
    const selectedMember = getSelectedMember();

    partyAoItaMesh.visible = true;
    slotAoItaMesh.visible = false;
    slotSiroItaMesh.visible = false;
    slotTopBannerMesh.visible = false;
    slotSelectedBarMesh.visible = false;
    slotSelectedRedMesh.visible = false;
    itemEquippedBarMesh.visible = false;
    itemSelectedBarMesh.visible = false;
    itemSelectedRedMesh.visible = false;
    equipConfirmFlashMesh.visible = false;
    comparePanelMesh.visible = false;

    const inDist = Number(equipParams.EquipInPartyPanelDist);
    const dropElapsed = elapsed - Number(equipParams.EquipInPartyPanelWait) * FRAMES_PER_NATIVE_FRAME + pl.dropLeadFrames;
    const row = CAMP_COMMON.partyRow;
    const barRight = [pl.barRightTopX - pl.rowX, pl.barRightBotX - pl.rowX] as const;
    for (let i = 0; i < partyMembers.length; i += 1) {
      const m = partyMembers[i];
      const selected = i === partyIndex;
      const dropY = partyRowDropY(dropElapsed, i, partyMembers.length, inDist);
      if (dropY === null) continue;
      const placement = { x: pl.rowX, y: pl.rowY0 + i * pl.rowPitch + dropY, selected, barRight };
      const polys = partyRowPolygons(m.roleId, placement);
      if (selected && elapsed >= pl.redCursorDelayFrames) {
        const top = placement.y + pl.redCursorDy;
        addRowPolygon(
          [
            pl.redCursorLeftX, top,
            pl.barRightTopX + pl.redCursorDx, top,
            pl.barRightBotX + pl.redCursorDx, top + row.height,
            pl.redCursorLeftX, top + row.height,
          ],
          redMat,
        );
      }
      if (polys.roleBox) addRowPolygon(polys.roleBox, blackMat);
      addRowPolygon(polys.bar, selected ? whiteMat : blackMat);
      drawPartyRow(portraitBatch, sprBatch, m, placement, false);
      addRunMesh(
        resolveCharacterName(m.characterId),
        CAMP_COMMON.textStyles.list,
        selected ? EQUIP_MEAS.colors.black : EQUIP_MEAS.colors.white,
        pl.nameCentreX,
        placement.y + row.nameY,
        true,
      );
    }

    const ss = pl.slotSummary;
    const slide = evaluateAnimFrames(
      String(equipParams.EquipInCharaEquipSlideAnimType),
      elapsed + ss.slideLeadFrames,
      Number(equipParams.EquipInCharaEquipSlideWait) * FRAMES_PER_NATIVE_FRAME,
      Number(equipParams.EquipInCharaEquipSlideFrame) * FRAMES_PER_NATIVE_FRAME,
    );
    if (slide <= 0) return;
    const slideY = (1 - slide) * Number(equipParams.EquipInCharaEquipDist);
    const pillSpr = campFrames[EQUIP_MEAS.sprites.slotSummaryPills.pill];
    for (let s = 0; s < SLOT_KEYS.length; s += 1) {
      const slotKey = SLOT_KEYS[s];
      const py = ss.pillY0 + s * ss.pillPitch + slideY;
      if (pillSpr) {
        drawSprite(sprBatch, pillSpr, {
          x: ss.pillX, y: py, scaleX: ss.pillScaleX, scaleY: ss.pillScaleY, color: LINEAR_PILL_NAVY,
        });
      }
      const lblIdx = EQUIP_MEAS.sprites.slotSummaryPills[slotKey];
      const lblSpr = lblIdx !== undefined ? campFrames[lblIdx] : undefined;
      if (lblSpr) {
        drawSprite(sprBatch, lblSpr, {
          x: ss.pillX, y: py, scaleX: ss.labelScaleX, scaleY: ss.labelScaleY, color: LINEAR_SUMMARY_LABEL,
        });
      }
      const iconIdx = EQUIP_MEAS.sprites.equipCategoryIcons[slotKey];
      const iconSpr = iconIdx !== undefined ? itemIconFrames[iconIdx] : undefined;
      if (iconSpr) {
        drawSprite(sprBatch, iconSpr, {
          x: ss.iconX, y: py + ss.iconYOffset, scaleX: ss.iconScale, scaleY: ss.iconScale, color: LINEAR_WHITE,
        });
      }
      const eqId = getEquippedId(selectedMember.characterId, slotKey);
      const itemName = eqId ? (itemLookup.get(eqId)?.name ?? eqId) : EMPTY_ITEM_DISPLAY;
      addRunMesh(itemName, CAMP_COMMON.textStyles.body, EQUIP_MEAS.colors.black, ss.itemNameX, py + ss.itemNameYOffset);
    }
  }

  function renderSlotSelect(elapsedSub: number, frame: number): void {
    const sl = EQUIP_MEAS.slotSelect;
    const member = getSelectedMember();

    const selectedRowDelay = enteredSlotFromItemList
      ? C.slotStaggerBaseDelay + (C.slotCount - 1 - slotIndex) * C.slotStaggerInterval
      : 0;
    const inCancelFlash =
      slotCancelFrame >= 0 &&
      frame >= slotCancelFrame &&
      frame < slotCancelFrame + C.slotCancelFlashFrames;
    const showSelectedBar = elapsedSub >= selectedRowDelay && !inCancelFlash;

    partySiroItaMesh.visible = false;
    partyAoItaMesh.visible = false;
    slotAoItaMesh.visible = true;
    slotSiroItaMesh.visible = true;
    slotTopBannerMesh.visible = true;
    slotSelectedBarMesh.visible = showSelectedBar;
    slotSelectedRedMesh.visible = showSelectedBar && elapsedSub >= sl.redCursorDelayFrames;
    itemEquippedBarMesh.visible = false;
    itemSelectedBarMesh.visible = false;
    itemSelectedRedMesh.visible = false;
    equipConfirmFlashMesh.visible = false;
    comparePanelMesh.visible = false;

    slotSelectedBarMesh.position.set(0, slotIndex * sl.rowPitch, 0);
    slotSelectedRedMesh.position.set(0, slotIndex * sl.rowPitch, 0);

    drawTopCharacterBanner(member);

    const pillSpr = campFrames[EQUIP_MEAS.sprites.slotSelectPills.pill];
    const dotSpr = campFrames[EQUIP_MEAS.sprites.statDot];
    const atkSpr = campFrames[EQUIP_MEAS.sprites.statLabels.attack];
    const accSpr = campFrames[EQUIP_MEAS.sprites.statLabels.accuracy];
    const defSpr = campFrames[EQUIP_MEAS.sprites.statLabels.defense];
    const evaSpr = campFrames[EQUIP_MEAS.sprites.statLabels.evasion];

    const weapId = getEquippedId(member.characterId, 'weapon');
    const armId = getEquippedId(member.characterId, 'armor');
    const shoeId = getEquippedId(member.characterId, 'footwear');
    const weapData = weapId ? itemLookup.get(weapId) : undefined;
    const armData = armId ? itemLookup.get(armId) : undefined;
    const shoeData = shoeId ? itemLookup.get(shoeId) : undefined;

    for (let s = 0; s < SLOT_KEYS.length; s += 1) {
      const rowDelay = enteredSlotFromItemList
        ? C.slotStaggerBaseDelay + (C.slotCount - 1 - s) * C.slotStaggerInterval
        : 0;
      if (elapsedSub < rowDelay) continue;
      const slotKey = SLOT_KEYS[s];
      const isSelected = s === slotIndex && !inCancelFlash;
      const ry = sl.rowY0 + s * sl.rowPitch;
      if (isSelected && pillSpr) {
        drawSprite(sprBatch, pillSpr, {
          x: sl.pillX,
          y: ry + sl.pillYOffset,
          scaleX: sl.pillScaleX,
          scaleY: sl.pillScaleY,
          color: LINEAR_PILL_NAVY,
        });
      }
      const lblIdx = EQUIP_MEAS.sprites.slotSelectPills[slotKey];
      const lblSpr = lblIdx !== undefined ? campFrames[lblIdx] : undefined;
      if (lblSpr) {
        drawSprite(sprBatch, lblSpr, {
          x: sl.labelOffsetX,
          y: ry + sl.labelOffsetY,
          scaleX: sl.labelScaleX,
          scaleY: sl.labelScaleY,
          color: isSelected ? LINEAR_WHITE : LINEAR_SUMMARY_LABEL,
        });
      }

      const catIconIdx = EQUIP_MEAS.sprites.equipCategoryIcons[slotKey];
      const catIconSpr = catIconIdx !== undefined ? itemIconFrames[catIconIdx] : undefined;
      if (catIconSpr) {
        drawSprite(portraitBatch, catIconSpr, {
          x: sl.iconX,
          y: ry + sl.iconYOffset,
          scaleX: sl.iconScale,
          scaleY: sl.iconScale,
          color: LINEAR_WHITE,
        });
      }

      const eqId = getEquippedId(member.characterId, slotKey);
      const itemName = eqId ? (itemLookup.get(eqId)?.name ?? eqId) : EMPTY_ITEM_DISPLAY;
      addRunMesh(
        itemName,
        CAMP_COMMON.textStyles.list,
        isSelected ? EQUIP_MEAS.colors.black : EQUIP_MEAS.colors.unselectedCyan,
        sl.itemNameX,
        ry + sl.itemNameYOffset,
      );

      const statTint = isSelected ? LINEAR_BLACK : LINEAR_CYAN;
      const zeroTint = isSelected ? LINEAR_DIM_ZERO_BLACK : LINEAR_DIM_ZERO;

      if (slotKey === 'weapon' && weapData) {
        if (atkSpr) {
          drawSprite(sprBatch, atkSpr, { x: sl.statAttackLabelX, y: ry + sl.statYOffset + sl.statLabelYOffset, scaleX: sl.statLabelScale, scaleY: sl.statLabelScale, color: statTint });
        }
        if (dotSpr) {
          drawSprite(sprBatch, dotSpr, { x: sl.statAttackDotX, y: ry + sl.statYOffset + sl.statDotYOffset, scaleX: sl.statDotScale, scaleY: sl.statDotScale, color: statTint });
        }
        drawItalicStatNumber(sprBatch, weapData.attack, sl.statAttackValX, ry + sl.statYOffset, sl.statDigitScale, sl.statDigitAdvance, false, statTint, zeroTint);

        if (accSpr) {
          drawSprite(sprBatch, accSpr, { x: sl.statAccuracyLabelX, y: ry + sl.statYOffset + sl.statLabelYOffset, scaleX: sl.statLabelScale, scaleY: sl.statLabelScale, color: statTint });
        }
        if (dotSpr) {
          drawSprite(sprBatch, dotSpr, { x: sl.statAccuracyDotX, y: ry + sl.statYOffset + sl.statDotYOffset, scaleX: sl.statDotScale, scaleY: sl.statDotScale, color: statTint });
        }
        drawItalicStatNumber(sprBatch, weapData.accuracy, sl.statAccuracyValX, ry + sl.statYOffset, sl.statDigitScale, sl.statDigitAdvance, true, statTint, zeroTint);
      } else if (slotKey === 'armor' && armData) {
        if (defSpr) {
          drawSprite(sprBatch, defSpr, { x: sl.statDefenseLabelX, y: ry + sl.statYOffset + sl.statLabelYOffset, scaleX: sl.statLabelScale, scaleY: sl.statLabelScale, color: statTint });
        }
        if (dotSpr) {
          drawSprite(sprBatch, dotSpr, { x: sl.statDefenseDotX, y: ry + sl.statYOffset + sl.statDotYOffset, scaleX: sl.statDotScale, scaleY: sl.statDotScale, color: statTint });
        }
        drawItalicStatNumber(sprBatch, armData.defense, sl.statDefenseValX, ry + sl.statYOffset, sl.statDigitScale, sl.statDigitAdvance, false, statTint, zeroTint);
      } else if (slotKey === 'footwear' && shoeData) {
        if (evaSpr) {
          drawSprite(sprBatch, evaSpr, { x: sl.statEvasionLabelX, y: ry + sl.statYOffset + sl.statLabelYOffset, scaleX: sl.statLabelScale, scaleY: sl.statLabelScale, color: statTint });
        }
        if (dotSpr) {
          drawSprite(sprBatch, dotSpr, { x: sl.statEvasionDotX, y: ry + sl.statYOffset + sl.statDotYOffset, scaleX: sl.statDotScale, scaleY: sl.statDotScale, color: statTint });
        }
        drawItalicStatNumber(sprBatch, shoeData.evasion, sl.statEvasionValX, ry + sl.statYOffset, sl.statDigitScale, sl.statDigitAdvance, true, statTint, zeroTint);
      }
    }

    const activeEqId = getEquippedId(member.characterId, getActiveSlot());
    drawEffectAndInfo(activeEqId ? itemLookup.get(activeEqId) : undefined);
  }

  function renderItemList(showCompare: boolean, frame: number): void {
    const il = EQUIP_MEAS.itemList;
    const member = getSelectedMember();
    const slot = getActiveSlot();
    const candidates = getCandidateItemsInternal();
    const activeEqId = getEquippedId(member.characterId, slot);
    const activeEqData = activeEqId ? itemLookup.get(activeEqId) : undefined;

    partySiroItaMesh.visible = false;
    partyAoItaMesh.visible = false;
    slotAoItaMesh.visible = true;
    slotSiroItaMesh.visible = true;
    slotTopBannerMesh.visible = true;
    slotSelectedBarMesh.visible = false;
    slotSelectedRedMesh.visible = false;
    itemEquippedBarMesh.visible = !showCompare;
    itemSelectedBarMesh.visible = !showCompare && candidates.length > 0;
    itemSelectedRedMesh.visible = !showCompare && candidates.length > 0;
    const confirmInFrames = Number(equipParams.EquipListEquipChangeInFrame);
    const confirmOutFrames = Number(equipParams.EquipListEquipChangeOutFrame);
    const confirmElapsed = equipConfirmFrame >= 0 ? frame - equipConfirmFrame : -1;
    const confirmTotal = confirmInFrames + confirmOutFrames;
    if (!showCompare && confirmElapsed >= 0 && confirmElapsed < confirmTotal) {
      const alphaFactor =
        confirmElapsed < confirmInFrames
          ? (confirmElapsed + 1) / Math.max(1, confirmInFrames)
          : 1 - (confirmElapsed - confirmInFrames) / Math.max(1, confirmOutFrames);
      confirmFlashMat.opacity = C.confirmFlashAlpha * Math.max(0, Math.min(1, alphaFactor));
      equipConfirmFlashMesh.visible = true;
    } else {
      equipConfirmFlashMesh.visible = false;
    }
    comparePanelMesh.visible = showCompare;

    itemSelectedBarMesh.position.set(0, itemIndex * il.rowPitch, 0);
    itemSelectedRedMesh.position.set(0, itemIndex * il.rowPitch, 0);

    drawTopCharacterBanner(member);

    if (!showCompare) {
      if (slot === 'weapon') {
        const h1 = campFrames[EQUIP_MEAS.sprites.statLabels.attackOutline];
        const h2 = campFrames[EQUIP_MEAS.sprites.statLabels.accuracyOutline];
        if (h1) drawSprite(sprBatch, h1, { x: il.equippedCol1HeaderX, y: il.equippedHeaderY, scaleX: il.equippedHeaderScale, scaleY: il.equippedHeaderScale, color: LINEAR_WHITE });
        if (h2) drawSprite(sprBatch, h2, { x: il.equippedCol2HeaderX, y: il.equippedHeaderY, scaleX: il.equippedHeaderScale, scaleY: il.equippedHeaderScale, color: LINEAR_WHITE });
      } else if (slot === 'armor') {
        const h1 = campFrames[EQUIP_MEAS.sprites.statLabels.defenseOutline];
        if (h1) drawSprite(sprBatch, h1, { x: il.equippedCol1HeaderX, y: il.equippedHeaderY, scaleX: il.equippedHeaderScale, scaleY: il.equippedHeaderScale, color: LINEAR_WHITE });
      } else if (slot === 'footwear') {
        const h1 = campFrames[EQUIP_MEAS.sprites.statLabels.evasionOutline];
        if (h1) drawSprite(sprBatch, h1, { x: il.equippedCol1HeaderX, y: il.equippedHeaderY, scaleX: il.equippedHeaderScale, scaleY: il.equippedHeaderScale, color: LINEAR_WHITE });
      }

      addRunMesh(
        activeEqData?.name ?? EMPTY_ITEM_DISPLAY,
        CAMP_COMMON.textStyles.list,
        EQUIP_MEAS.colors.white,
        il.equippedNameX,
        il.equippedNameY,
      );

      if (activeEqData && slot === 'weapon') {
        drawItalicStatNumber(sprBatch, activeEqData.attack, il.equippedStat1X, il.equippedStatY, il.statDigitScale, C.equipItemRowDigitAdvance, false, LINEAR_WHITE, LINEAR_DIM_ZERO);
        drawItalicStatNumber(sprBatch, activeEqData.accuracy, il.equippedStat2X, il.equippedStatY, il.statDigitScale, C.equipItemRowDigitAdvance, true, LINEAR_WHITE, LINEAR_DIM_ZERO);
      } else if (activeEqData && slot === 'armor') {
        drawItalicStatNumber(sprBatch, activeEqData.defense, il.equippedStat1X, il.equippedStatY, il.statDigitScale, C.equipItemRowDigitAdvance, false, LINEAR_WHITE, LINEAR_DIM_ZERO);
      } else if (activeEqData && slot === 'footwear') {
        drawItalicStatNumber(sprBatch, activeEqData.evasion, il.equippedStat1X, il.equippedStatY, il.statDigitScale, C.equipItemRowDigitAdvance, true, LINEAR_WHITE, LINEAR_DIM_ZERO);
      }

      const eSpr = campFrames[EQUIP_MEAS.sprites.equippedE];
      const catIconIdx = EQUIP_MEAS.sprites.equipCategoryIcons[slot];
      const catIconSpr = catIconIdx !== undefined ? itemIconFrames[catIconIdx] : undefined;
      if (catIconSpr && activeEqId) {
        drawSprite(portraitBatch, catIconSpr, {
          x: il.equippedIconX, y: il.equippedIconY, scaleX: il.iconScale, scaleY: il.iconScale, color: LINEAR_WHITE,
        });
      }
      const arrowSpr = campFrames[EQUIP_MEAS.sprites.compareArrowDown];
      const dotSpr = campFrames[EQUIP_MEAS.sprites.statDot];
      const qtyPillSpr = campFrames[EQUIP_MEAS.sprites.qtyPill];
      const qtyCrossSpr = campFrames[EQUIP_MEAS.sprites.qtyCross];

      for (let i = 0; i < candidates.length; i += 1) {
        const cand = candidates[i];
        const isSelected = i === itemIndex;
        const ry = il.rowY0 + i * il.rowPitch;
        const rowTint = isSelected ? LINEAR_BLACK : LINEAR_CYAN;
        const zeroTint = isSelected ? LINEAR_DIM_ZERO_BLACK : LINEAR_DIM_ZERO;

        if (catIconSpr) {
          drawSprite(portraitBatch, catIconSpr, {
            x: il.iconX,
            y: ry + il.iconYOffset,
            scaleX: il.iconScale,
            scaleY: il.iconScale,
            color: LINEAR_WHITE,
          });
        }

        if (cand.equipped && eSpr) {
          drawSprite(sprBatch, eSpr, {
            x: il.badgeEX,
            y: ry + il.badgeEYOffset,
            scaleX: il.badgeEScale,
            scaleY: il.badgeEScale,
            color: LINEAR_WHITE,
          });
        }

        addRunMesh(
          cand.name,
          CAMP_COMMON.textStyles.list,
          isSelected ? EQUIP_MEAS.colors.black : EQUIP_MEAS.colors.unselectedCyan,
          il.nameX,
          ry + il.nameYOffset,
        );

        if (slot === 'weapon') {
          const val1 = cand.attack ?? 0;
          const eq1 = activeEqData?.attack ?? 0;
          const val2 = cand.accuracy ?? 0;
          const eq2 = activeEqData?.accuracy ?? 0;

          drawCompareIndicator(arrowSpr, dotSpr, il.arrow1X, ry + il.arrowYOffset, val1 - eq1, il.arrowScale, il.dotScale, LINEAR_DIM_ZERO_BLACK);
          drawItalicStatNumber(sprBatch, val1, il.stat1X, ry + il.statYOffset, il.statDigitScale, C.equipItemRowDigitAdvance, false, rowTint, zeroTint);

          drawCompareIndicator(arrowSpr, dotSpr, il.arrow2X, ry + il.arrowYOffset, val2 - eq2, il.arrowScale, il.dotScale, LINEAR_DIM_ZERO_BLACK);
          drawItalicStatNumber(sprBatch, val2, il.stat2X, ry + il.statYOffset, il.statDigitScale, C.equipItemRowDigitAdvance, true, rowTint, zeroTint);
        }

        if (qtyPillSpr) {
          drawSprite(portraitBatch, qtyPillSpr, {
            x: il.qtyPillX,
            y: ry + il.qtyPillYOffset,
            scaleX: il.qtyPillScaleX,
            scaleY: il.qtyPillScaleY,
            color: LINEAR_BLACK,
          });
        }
        if (qtyCrossSpr) {
          drawSprite(sprBatch, qtyCrossSpr, {
            x: il.qtyCrossX,
            y: ry + il.qtyYOffset,
            scaleX: il.qtyScale,
            scaleY: il.qtyScale,
            color: LINEAR_WHITE,
          });
        }
        drawQtyNumber(sprBatch, cand.quantity, il.qtyValX, ry + il.qtyYOffset, il.qtyScale);
      }

      const highlighted = candidates[itemIndex];
      drawEffectAndInfo(highlighted ? itemLookup.get(highlighted.itemId) : activeEqData);
    }

    if (showCompare) {
      const dc = EQUIP_MEAS.detailCompare;
      const snap = getDetailCompareSnapshot();
      const candData = snap.candidateItemId ? itemLookup.get(snap.candidateItemId) : undefined;
      addTextMesh(textScene, `${resolveCharacterName(member.characterId)} - Compare`, dc.titleX, dc.titleY, dc.titleFontSize, EQUIP_MEAS.colors.white);
      addTextMesh(textScene, `Equipped: ${activeEqData?.name ?? EMPTY_ITEM_DISPLAY}`, dc.leftColX, dc.headerY, dc.bodyFontSize, EQUIP_MEAS.colors.unselectedCyan);
      addTextMesh(textScene, `Candidate: ${candData?.name ?? EMPTY_ITEM_DISPLAY}`, dc.rightColX, dc.headerY, dc.bodyFontSize, EQUIP_MEAS.colors.white);
      const atkDeltaStr = `${snap.attackDelta >= 0 ? '+' : ''}${snap.attackDelta}`;
      const accDeltaStr = `${snap.accuracyDelta >= 0 ? '+' : ''}${snap.accuracyDelta}`;
      const defDeltaStr = `${snap.defenseDelta >= 0 ? '+' : ''}${snap.defenseDelta}`;
      const evaDeltaStr = `${snap.evasionDelta >= 0 ? '+' : ''}${snap.evasionDelta}`;
      addTextMesh(textScene, `Attack: ${activeEqData?.attack ?? 0} -> ${candData?.attack ?? 0} (${atkDeltaStr})`, dc.leftColX, dc.statY0, dc.bodyFontSize, EQUIP_MEAS.colors.white);
      addTextMesh(textScene, `Accuracy: ${activeEqData?.accuracy ?? 0} -> ${candData?.accuracy ?? 0} (${accDeltaStr})`, dc.leftColX, dc.statY0 + dc.statPitch, dc.bodyFontSize, EQUIP_MEAS.colors.white);
      addTextMesh(textScene, `Defense: ${activeEqData?.defense ?? 0} -> ${candData?.defense ?? 0} (${defDeltaStr})`, dc.leftColX, dc.statY0 + dc.statPitch * 2, dc.bodyFontSize, EQUIP_MEAS.colors.white);
      addTextMesh(textScene, `Evasion: ${activeEqData?.evasion ?? 0} -> ${candData?.evasion ?? 0} (${evaDeltaStr})`, dc.leftColX, dc.statY0 + dc.statPitch * 3, dc.bodyFontSize, EQUIP_MEAS.colors.white);
      if (candData?.helpText) {
        addTextMesh(textScene, candData.helpText, dc.leftColX, dc.descY, dc.bodyFontSize, EQUIP_MEAS.colors.effectCyan);
      }
    }
  }

  function drawCompareIndicator(
    arrowSpr: SpriteDef | undefined,
    dotSpr: SpriteDef | undefined,
    x: number,
    y: number,
    delta: number,
    arrowScale: number,
    dotScale: number,
    neutralTint: RgbaTuple,
  ): void {
    const spr = delta === 0 ? dotSpr : arrowSpr;
    if (!spr) return;
    const scale = delta === 0 ? dotScale : arrowScale;
    drawSprite(sprBatch, spr, {
      x,
      y,
      scaleX: scale,
      scaleY: scale,
      originX: HALF,
      originY: HALF,
      angleDeg: delta > 0 ? C.flipAngleDeg : 0,
      color: delta === 0 ? neutralTint : delta > 0 ? LINEAR_GREEN : LINEAR_RED,
    });
  }

  function setContext(app: P3RApp): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    appRef = app;
    if (typeof app.fsm?.onTransition === 'function') {
      unsubFsmTransition = app.fsm.onTransition(({ from, to }) => {
        if (from.screenId === 'equip' && to.screenId === 'equip' && from.subStateId !== to.subStateId) {
          enter(from, to.enteredAt);
        }
      });
    }
    ensurePipeline();
  }

  async function preload(_subStateId: SubStateId): Promise<void> {
    ensurePipeline();
    await Promise.all([
      loadBootFonts(),
      backdrop?.preload() ?? Promise.resolve(),
      ensureUiTextures(),
      ensureCharaStageReady(),
    ]);
    if (charaStage && appRef) {
      const target = resolveHeroAnimForFrame(appRef.clock.frame);
      if (currentHeroAnim !== target.anim) {
        currentHeroAnim = target.anim;
        await charaStage.play(target.anim, target.startFrame);
      }
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const sub = getActiveSubState();
    const pl = EQUIP_MEAS.partyList;
    const sl = EQUIP_MEAS.slotSelect;
    const il = EQUIP_MEAS.itemList;

    if (sub === 'equip.partyList') {
      for (let i = 0; i < partyMembers.length; i += 1) {
        const ry = pl.rowY0 + i * pl.rowPitch;
        hitRegions.addRect(`equip-party-${i}`, 0, ry, pl.barRightTopX, CAMP_COMMON.partyRow.height, {
          onHover: () => {
            if (partyIndex !== i) {
              partyIndex = i;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            partyIndex = i;
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (sub === 'equip.slotSelect' || sub === 'equip.itemList') {
      const leftSpan = sl.bumperLeftX - sl.chevronLeftX;
      const rightSpan = sl.chevronRightX - sl.bumperRightX;
      hitRegions.addRect('equip-tab-prev', sl.chevronLeftX - leftSpan, sl.bumperY, leftSpan * 2, sl.bumperFontSize, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'prevTab', frame);
          return true;
        },
      });
      hitRegions.addRect('equip-tab-next', sl.bumperRightX, sl.bumperY, rightSpan * 2, sl.bumperFontSize, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'nextTab', frame);
          return true;
        },
      });

      if (sub === 'equip.slotSelect') {
        for (let s = 0; s < SLOT_KEYS.length; s += 1) {
          const ry = sl.rowY0 + s * sl.rowPitch;
          hitRegions.addRect(`equip-slot-${s}`, sl.rowX, ry, sl.chevronRightX, sl.rowHeight, {
            onHover: () => {
              if (slotIndex !== s) {
                slotIndex = s;
                notifyHoverSelectionChange(appRef, frame);
              }
              return true;
            },
            onClick: () => {
              slotIndex = s;
              triggerScreenAction(appRef, onAction, 'confirm', frame);
              return true;
            },
          });
        }
        return;
      }

      const candidates = getCandidateItemsInternal();
      for (let i = 0; i < candidates.length; i += 1) {
        const ry = il.rowY0 + i * il.rowPitch;
        hitRegions.addRect(`equip-item-${i}`, sl.rowX, ry, sl.chevronRightX, il.rowHeight, {
          onHover: () => {
            if (itemIndex !== i) {
              itemIndex = i;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            itemIndex = i;
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (sub === 'equip.detailCompare') {
      hitRegions.addRect('equip-compare-close', 0, 0, meta.logicalWidth, meta.logicalHeight, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'cancel', frame);
          return true;
        },
      });
    }
  }

  function reset(): void {
    hitRegions.clear();
    partyIndex = 0;
    slotIndex = 0;
    itemIndex = 0;
    equipEnterFrame = 0;
    subStateEnterFrame = 0;
    equipConfirmFrame = -1;
    slotCancelFrame = -1;
    enteredSlotFromItemList = false;
    localSubState = 'equip.partyList';
    initEquippedState();
  }

  function onAction(action: Action, frame: number): void {
    const sub = getActiveSubState();
    if (sub === 'equip.partyList') {
      if (action === 'down') {
        partyIndex = (partyIndex + 1) % partyMembers.length;
      } else if (action === 'up') {
        partyIndex = (partyIndex - 1 + partyMembers.length) % partyMembers.length;
      } else if (!appRef && action === 'confirm') {
        localSubState = 'equip.slotSelect';
        slotIndex = 0;
      }
      return;
    }

    if (sub === 'equip.slotSelect') {
      if (action === 'down') {
        slotIndex = (slotIndex + 1) % C.slotCount;
      } else if (action === 'up') {
        slotIndex = (slotIndex - 1 + C.slotCount) % C.slotCount;
      } else if (action === 'nextTab') {
        partyIndex = (partyIndex + 1) % partyMembers.length;
      } else if (action === 'prevTab') {
        partyIndex = (partyIndex - 1 + partyMembers.length) % partyMembers.length;
      } else if (action === 'cancel') {
        slotCancelFrame = frame;
        if (!appRef) {
          localSubState = 'equip.partyList';
        }
      } else if (!appRef && action === 'confirm') {
        localSubState = 'equip.itemList';
        itemIndex = 0;
      }
      return;
    }

    if (sub === 'equip.itemList') {
      if (!appRef && action === 'detail') {
        localSubState = 'equip.detailCompare';
        return;
      }
      if (!appRef && action === 'cancel') {
        localSubState = 'equip.slotSelect';
        return;
      }
      const candidates = getCandidateItemsInternal();
      if (candidates.length === 0) return;
      if (action === 'down') {
        itemIndex = (itemIndex + 1) % candidates.length;
      } else if (action === 'up') {
        itemIndex = (itemIndex - 1 + candidates.length) % candidates.length;
      } else if (action === 'confirm') {
        const chosen = candidates[itemIndex];
        const member = getSelectedMember();
        const slot = getActiveSlot();
        const record = equippedByChar.get(member.characterId);
        if (chosen && record) {
          record[slot] = chosen.itemId;
          equipConfirmFrame = frame;
        }
      }
      return;
    }

    if (!appRef && (action === 'cancel' || action === 'detail')) {
      localSubState = 'equip.itemList';
    }
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    return hitRegions.handlePointer(ev, frame);
  }

  function enter(from: MenuState, frame: number): void {
    if (from.screenId !== 'equip') {
      equipEnterFrame = frame;
    }
    subStateEnterFrame = frame;
    slotCancelFrame = -1;
    equipConfirmFrame = -1;
    const targetSub = appRef ? appRef.fsm.state().subStateId : localSubState;
    enteredSlotFromItemList = from.subStateId === 'equip.itemList' && targetSub === 'equip.slotSelect';
    if (from.subStateId === 'equip.partyList' && targetSub === 'equip.slotSelect') {
      slotIndex = 0;
    } else if (from.subStateId === 'equip.slotSelect' && targetSub === 'equip.itemList') {
      itemIndex = 0;
    }
    localSubState = targetSub;
  }

  function exit(_to: MenuState, _frame: number): void {
    // State preserved until reset().
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const sub = getActiveSubState();
    const elapsedSub = Math.max(0, frame - subStateEnterFrame);

    backdrop.update(frame, ROOT_MEAS.backdrop.campInStartFrame);

    if (charaStage) {
      const target = resolveHeroAnimForFrame(frame);
      if (currentHeroAnim !== target.anim) {
        currentHeroAnim = target.anim;
        void charaStage.play(target.anim, target.startFrame);
      }
    }

    // Coming back from the slots plays the same entry, only the rows start later and the white plate at once.
    const isReturn = subStateEnterFrame !== equipEnterFrame;
    const elapsedList = isReturn ? elapsedSub - EQUIP_MEAS.partyList.returnDelayFrames : elapsedSub;
    if (sub === 'equip.partyList') {
      sweepWhitePlate(isReturn ? elapsedSub + EQUIP_MEAS.slotSweep.returnLeadFrames : elapsedSub);
    }
    const shadow = charaShadowOffset(equipParams, 'EquipIn', frame - equipEnterFrame);
    setCharaBlitShadow(
      charaBlitMat,
      shadow && EQUIP_MEAS.chara.dropShadow
        ? { ...EQUIP_MEAS.chara.dropShadow, offsetX: shadow.x, offsetY: shadow.y }
        : null,
    );
    const settleFrames = Math.max(
      EQUIP_MEAS.partyList.redCursorDelayFrames,
      Number(equipParams.EquipInPartyPanelWait) * FRAMES_PER_NATIVE_FRAME + partyRowDropFrames(partyMembers.length),
    );
    const isSettled = sub === 'equip.partyList' ? elapsedList > settleFrames : elapsedSub > settleFrames;
    const eqSnapshot = Array.from(equippedByChar.entries())
      .map(([cid, rec]) => `${cid}:${rec.weapon},${rec.armor},${rec.footwear},${rec.accessory},${rec.outfit}`)
      .join(';');
    const uiKey = `${sub}|${partyIndex}|${slotIndex}|${itemIndex}|${getKeyHelpGlyphPlatform()}|${eqSnapshot}`;
    if (!isSettled || uiKey !== lastSteadyUiKey) {
      lastSteadyUiKey = isSettled ? uiKey : '';
      sprBatch.clear();
      overlayBatch.clear();
      clearSceneChildren(textScene, true);
      clearRows();

      if (sub === 'equip.partyList') {
        renderPartyList(elapsedList);
      } else if (sub === 'equip.slotSelect') {
        renderSlotSelect(elapsedSub, frame);
      } else if (sub === 'equip.itemList') {
        renderItemList(false, frame);
      } else {
        renderItemList(true, frame);
      }

      clearSceneChildren(portraitScene, true);
      portraitScene.add(portraitBatch.buildMeshes(resolveUiTexture));
      clearSceneChildren(sprScene, true);
      sprScene.add(sprBatch.buildMeshes(resolveUiTexture));
      clearSceneChildren(overlayScene, true);
      if (sub === 'equip.slotSelect' || sub === 'equip.itemList') {
        for (const entry of equipShardEntries) {
          overlayScene.add(entry.mesh);
        }
      }
      drawGuideAndKeyHelp(overlayBatch, sub);
      overlayScene.add(overlayBatch.buildMeshes(resolveUiTexture));
    }

    compositor.render(frame);
  }

  function getDetailCompareSnapshot(): DetailCompareSnapshot {
    const member = getSelectedMember();
    const slot = getActiveSlot();
    const eqId = getEquippedId(member.characterId, slot);
    const candidates = getCandidateItemsInternal();
    const cand = candidates[itemIndex] ?? candidates[0];
    const eqData = eqId ? itemLookup.get(eqId) : undefined;
    const candData = cand ? itemLookup.get(cand.itemId) : undefined;
    return {
      characterId: member.characterId,
      slot,
      equippedItemId: eqId,
      candidateItemId: cand?.itemId ?? null,
      attackDelta: (candData?.attack ?? 0) - (eqData?.attack ?? 0),
      accuracyDelta: (candData?.accuracy ?? 0) - (eqData?.accuracy ?? 0),
      defenseDelta: (candData?.defense ?? 0) - (eqData?.defense ?? 0),
      evasionDelta: (candData?.evasion ?? 0) - (eqData?.evasion ?? 0),
    };
  }

  function dispose(): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    clearSceneChildren(sprScene, true);
    clearSceneChildren(overlayScene, true);
    clearSceneChildren(textScene, true);
    sprBatch.dispose?.();
    overlayBatch.dispose?.();
    for (const entry of equipShardEntries) {
      entry.releaseGeom();
    }
    releaseShardRedMat();
    releaseShardBlueMat();
    for (const entry of textTextureCache.values()) {
      entry.tex.dispose();
    }
    textTextureCache.clear();
    for (const tex of uiTextures.values()) {
      tex.dispose();
    }
    uiTextures.clear();
    charaQuadGeom.dispose();
    charaBlitMat.dispose();
    sweepMat.dispose();
    guidePrompt.dispose();
    clearRows();
    portraitBatch.dispose?.();
    clearSceneChildren(portraitScene, true);
    whiteMat.dispose();
    navyMat.dispose();
    blackMat.dispose();
    redMat.dispose();
    cornerShadowMat.dispose();
    compareBgMat.dispose();
    shardRedMat.dispose();
    shardBlueMat.dispose();
    confirmFlashMat.dispose();
    watermarkMat.dispose();
    backdrop?.dispose();
    charaStage?.dispose();
    compositor?.dispose();
  }

  return {
    id: 'equip',
    subStates: ['equip.partyList', 'equip.slotSelect', 'equip.itemList', 'equip.detailCompare'],
    setContext,
    preload,
    reset,
    onAction,
    onPointer,
    enter,
    exit,
    render,
    getPartyIndex: () => partyIndex,
    getSlotIndex: () => slotIndex,
    getItemIndex: () => itemIndex,
    getSelectedCharacterId: () => getSelectedMember().characterId,
    getEquippedItemId: getEquippedId,
    getCandidateItems: getCandidateItemsInternal,
    getDetailCompareSnapshot,
    dispose,
  } as EquipScreenModule & { dispose(): void };
}
