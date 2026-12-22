import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { isReducedMotion } from '../../engine/motion';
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
  uim,
} from '../../generated';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import type { RgbaTuple } from '../../render/color';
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
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import {
  layoutText,
  renderGlyphRunToTexture,
  type GlyphPosition,
  type GlyphRun,
} from '../../render/text';
import { createUimPlayer } from '../../render/uim';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { evaluateAnimFrames, evaluateEasing } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
} from '../shared/keyhelp';

export type SkillFocusMode = 'party' | 'skill' | 'target';

export interface SkillPartyMemberState {
  readonly characterId: string;
  readonly name: string;
  readonly roleId: string;
  readonly inBattleParty: boolean;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly sp: number;
  readonly maxSp: number;
  readonly skills: readonly string[];
}

export interface ResolvedSkillInfo {
  readonly skillId: string;
  readonly index: number;
  readonly name: string;
  readonly description: string;
  readonly spCost: number;
  readonly attr: number;
  readonly isHealing: boolean;
  readonly isPartyWide: boolean;
  readonly healAmount: number;
  readonly healPercent: number;
  readonly canUseInCamp: boolean;
}

export interface SkillScreenModule extends ScreenModule {
  getFocusMode(): SkillFocusMode;
  getSelectedPartyIndex(): number;
  getSelectedSkillIndex(): number;
  getSelectedTargetIndex(): number;
  getPartyMemberState(index: number): SkillPartyMemberState;
  setPartyMemberState(
    index: number,
    patch: Partial<Pick<SkillPartyMemberState, 'hp' | 'sp' | 'skills'>>,
  ): void;
}

interface SkillLayoutMeasurement {
  readonly constants: {
    readonly healAttr: number;
    readonly spCostType: number;
    readonly campUseBit: number;
    readonly partyWideTargetType: number;
    readonly percentHpType: number;
    readonly legacyPercentHpType: number;
    readonly percentBase: number;
  };
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly plgGrey: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly skillUnselectedCyan: RgbaTuple;
    readonly skillUnusableGrey: RgbaTuple;
    readonly infoCyan: RgbaTuple;
    readonly hpCyan: RgbaTuple;
    readonly spYellow: RgbaTuple;
    readonly costDigitYellow: RgbaTuple;
    readonly costWedgeYellow: RgbaTuple;
    readonly silhouetteGrey: RgbaTuple;
    readonly helpShadow: RgbaTuple;
    readonly guideBacking: RgbaTuple;
    readonly guideNavy: RgbaTuple;
    readonly charaShadowNavy: RgbaTuple;
    readonly charaHighlightTint: RgbaTuple;
    readonly partyThemeColors: Record<string, RgbaTuple>;
  };
  readonly wedges: {
    readonly leftWhiteWedge: readonly number[];
    readonly bottomWhiteWedge: readonly number[];
    readonly rightWhiteWedge: readonly number[];
  };
  readonly titlePlg: {
    readonly shapeName: string;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly angleDeg: number;
  };
  readonly backdrop: {
    readonly campInStartFrame: number;
    readonly charaStartAnimFrames: number;
    readonly heroOffsetX: number;
    readonly heroOffsetY: number;
    readonly heroClipTopX: number;
    readonly heroClipBotX: number;
    readonly heroClipFeather: number;
  };
  readonly partyPanel: {
    readonly startX: number;
    readonly startY: number;
    readonly rowPitchY: number;
    readonly rowHeight: number;
    readonly barRightTopX: number;
    readonly barRightBotX: number;
    readonly barExtendLeftX: number;
    readonly portraitOffsetX: number;
    readonly portraitOffsetY: number;
    readonly portraitScale: number;
    readonly unselectedSprites: Record<string, number>;
    readonly selectedSprites: Record<string, number>;
    readonly targetSprites: Record<string, number>;
    readonly badgeSprites: Record<string, number>;
    readonly badgeX: number;
    readonly badgeY: number;
    readonly badgeScale: number;
    readonly badgeAngleDeg: number;
    readonly badgeBoxTopX: number;
    readonly badgeBoxBotX: number;
    readonly redCursorDx: number;
    readonly redCursorDy: number;
    readonly redCursorLeftX: number;
    readonly nameX: number;
    readonly nameY: number;
    readonly nameFontSize: number;
    readonly slashSpriteIndex: number;
    readonly slashX: number;
    readonly slashY: number;
    readonly slashScale: number;
    readonly lvSpriteIndex: number;
    readonly lvX: number;
    readonly lvY: number;
    readonly lvScale: number;
    readonly lvDigitStartIndex: number;
    readonly lvDigitX: number;
    readonly lvDigitY: number;
    readonly lvDigitScale: number;
    readonly lvDigitAdvance: number;
    readonly hpSpriteIndex: number;
    readonly hpX: number;
    readonly hpY: number;
    readonly hpScale: number;
    readonly spSpriteIndex: number;
    readonly spX: number;
    readonly spY: number;
    readonly spScale: number;
    readonly underlineSpriteIndex: number;
    readonly hpLineX: number;
    readonly spLineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly statDigitStartIndex: number;
    readonly hpDigitX: number;
    readonly spDigitX: number;
    readonly statDigitY: number;
    readonly statDigitScale: number;
    readonly statDigitAdvance: number;
  };
  readonly skillList: {
    readonly startX: number;
    readonly startY: number;
    readonly rowPitchX: number;
    readonly rowPitchY: number;
    readonly iconOffsetX: number;
    readonly iconOffsetY: number;
    readonly iconScale: number;
    readonly attrIconSprites: Record<string, number>;
    readonly nameOffsetX: number;
    readonly nameOffsetY: number;
    readonly nameFontSize: number;
    readonly highlightLeftTopX: number;
    readonly highlightLeftBotX: number;
    readonly highlightRightX: number;
    readonly highlightTopDy: number;
    readonly highlightHeight: number;
    readonly redBorderTopDy: number;
    readonly redBorderHeight: number;
    readonly costHeaderSpriteIndex: number;
    readonly costHeaderX: number;
    readonly costHeaderY: number;
    readonly costHeaderScale: number;
    readonly costPillX: number;
    readonly costPillY: number;
    readonly costPillWidth: number;
    readonly costPillHeight: number;
    readonly costPillSlant: number;
    readonly costWedgeSpriteIndex: number;
    readonly costWedgeOffsetX: number;
    readonly costWedgeOffsetY: number;
    readonly costWedgeScaleX: number;
    readonly costWedgeScaleY: number;
    readonly costSpSpriteIndex: number;
    readonly costSpOffsetX: number;
    readonly costSpOffsetY: number;
    readonly costSpScale: number;
    readonly costDigitStartIndex: number;
    readonly costDigitRightX: number;
    readonly costDigitOffsetY: number;
    readonly costDigitScale: number;
    readonly costDigitAdvance: number;
    readonly noneSpriteIndex: number;
    readonly noneX: number;
    readonly noneY: number;
    readonly noneScale: number;
  };
  readonly skillInfo: {
    readonly infoSpriteIndex: number;
    readonly infoX: number;
    readonly infoY: number;
    readonly infoScale: number;
    readonly descX: number;
    readonly descY: number;
    readonly descFontSize: number;
    readonly descMaxWidth: number;
    readonly descLineHeight: number;
  };
  readonly guide: {
    readonly labelSpriteIndex: number;
    readonly labelX: number;
    readonly labelY: number;
    readonly labelScale: number;
    readonly lineSpriteIndex: number;
    readonly lineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly promptX: number;
    readonly promptY: number;
    readonly promptScale: number;
    readonly partyPromptSpriteIndex: number;
    readonly skillPromptSpriteIndex: number;
    readonly targetPromptSpriteIndex: number;
    readonly shadowOffsetX: number;
    readonly shadowOffsetY: number;
    readonly backingPolygon: readonly number[];
  };
  readonly timing: {
    readonly enterMaskFrames: number;
    readonly focusFadeFrames: number;
  };
  readonly evokerCrosshair: {
    readonly bones: readonly string[];
    readonly fallbackAnchorX: number;
    readonly fallbackAnchorY: number;
    readonly unitRadius: number;
    readonly spinStepDeg: number;
    readonly spinDurationFrames: number;
    readonly opacity: number;
    readonly color: RgbaTuple;
  };
}

export interface CrosshairSpinState {
  readonly fromRad: number;
  readonly targetRad: number;
  readonly startFrame: number;
}

export function createCrosshairSpinState(): CrosshairSpinState {
  return { fromRad: 0, targetRad: 0, startFrame: 0 };
}

export function evalCrosshairAngleRad(
  spin: CrosshairSpinState,
  frame: number,
  durationFrames: number,
  _stepDeg: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion || durationFrames <= 0) return spin.targetRad;
  const t = Math.min(1, Math.max(0, (frame - spin.startFrame) / durationFrames));
  if (t >= 1) return spin.targetRad;
  const eased = evaluateEasing('EaseInOut', t);
  return spin.fromRad + (spin.targetRad - spin.fromRad) * eased;
}

export function advanceCrosshairSpin(
  spin: CrosshairSpinState,
  frame: number,
  durationFrames: number,
  stepDeg: number,
  reducedMotion: boolean,
): CrosshairSpinState {
  const currentRad = evalCrosshairAngleRad(spin, frame, durationFrames, stepDeg, reducedMotion);
  const nextTarget = spin.targetRad + THREE.MathUtils.degToRad(stepDeg);
  return {
    fromRad: reducedMotion ? nextTarget : currentRad,
    targetRad: nextTarget,
    startFrame: frame,
  };
}

const SKILL_MEAS = measurements['skill-layout'] as SkillLayoutMeasurement;
const SC = SKILL_MEAS.constants;
const CHAR_CODE_ZERO = '0'.charCodeAt(0);
const CHAR_CODE_NINE = '9'.charCodeAt(0);
const HALF = 1 / 2;
const FONT_ID_SKIP = 'Font_FOT-SkipPro-E';
const HERO_MASK_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskSkill.png';
const HERO_ANIM_START = 'A_PC0051_UIA0003_BASE_CampSkillStart';
const HERO_ANIM_LOOP = 'A_PC0051_UIA0004_BASE_CampSkillLoop';
const ROLE_NAVI = 'ROLE_NAVI';

const CHARA_SILHOUETTE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CHARA_SILHOUETTE_FRAG = /* glsl */ `
uniform sampler2D uCharaTex;
uniform sampler2D uSurfaceMaskTex;
uniform vec2 uViewportSize;
uniform vec4 uTint;
varying vec2 vUv;
void main() {
  vec4 chara = texture2D(uCharaTex, vUv);
  vec4 maskSample = texture2D(uSurfaceMaskTex, gl_FragCoord.xy / uViewportSize);
  float surfaceMask = maskSample.r * maskSample.a;
  gl_FragColor = vec4(uTint.rgb, chara.a * uTint.a * surfaceMask);
  #include <colorspace_fragment>
}
`;

const CHARA_SKILL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CHARA_SKILL_FRAG = /* glsl */ `
uniform sampler2D uCharaTex;
uniform sampler2D uHeroMaskTex;
uniform float uHasMask;
uniform float uClipTopX;
uniform float uClipBotX;
uniform float uClipFeather;
uniform vec3 uShadowNavy;
uniform vec3 uHighlightTint;
varying vec2 vUv;
void main() {
  vec4 chara = texture2D(uCharaTex, vUv);
  vec3 straightRgb = chara.a > 0.0001 ? clamp(chara.rgb / chara.a, 0.0, 1.0) : vec3(0.0);
  gl_FragColor = vec4(straightRgb, chara.a);
  #include <colorspace_fragment>
}
`;

const srgbTmpColor = new THREE.Color();

function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  srgbTmpColor.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [srgbTmpColor.r, srgbTmpColor.g, srgbTmpColor.b, rgba[3]];
}

function setBasicColor(mat: THREE.MeshBasicMaterial, rgba: RgbaTuple): void {
  mat.color.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  mat.opacity = rgba[3];
}

function resolvePlayerFirstName(characterId: string): string {
  const playerId = Number(characterId.slice(2));
  const entries = text.names.DatPlayerFirstNameDataAsset as Array<{
    mPlayerID?: number;
    mName?: { LocalizedString?: string; SourceString?: string };
  }>;
  const hit =
    entries.find((e) => e.mPlayerID === playerId) ??
    (Number.isInteger(playerId) && playerId >= 0 && playerId < entries.length
      ? entries[playerId]
      : undefined);
  return hit?.mName?.LocalizedString ?? hit?.mName?.SourceString ?? characterId;
}

/** Return the non-NAVI party members shown in the Camp Skill screen. */
export function getSkillPartyMembers(): SkillPartyMemberState[] {
  return fixture.party
    .filter((member) => member.roleId !== ROLE_NAVI)
    .map((member) => ({
      characterId: member.characterId,
      name: resolvePlayerFirstName(member.characterId),
      roleId: member.roleId,
      inBattleParty: member.inBattleParty,
      level: member.level,
      hp: member.hp,
      maxHp: member.maxHp,
      sp: member.sp,
      maxSp: member.maxSp,
      skills: 'skills' in member && Array.isArray(member.skills) ? [...member.skills] : [],
    }));
}

/** Resolve a skill ID like `SKL_0161` against extracted skill tables and BMD_SkillHelp. */
export function resolveSkillInfo(skillId: string): ResolvedSkillInfo {
  const index = Number(skillId.replace(/^SKL_/, ''));
  const skillDataTable = text.tables.DatSkillDataAsset as Array<{ attr?: number }>;
  const normalTable = text.tables.DatSkillNormalDataAsset as Array<{
    cost?: number;
    costtype?: number;
    hpn?: number;
    hptype?: number;
    targetarea?: number;
    targettype?: number;
    use?: number;
  }>;
  const nameEntries = text.names.DatSkillNameDataAsset as Array<
    { LocalizedString?: string; SourceString?: string } | string
  >;

  const nameEntry = nameEntries[index];
  const name =
    typeof nameEntry === 'string'
      ? nameEntry
      : nameEntry?.LocalizedString ?? nameEntry?.SourceString ?? skillId;

  const dataRow = skillDataTable[index] ?? {};
  const normalRow = normalTable[index] ?? {};
  const helpKey = `MSG_${String(index).padStart(4, '0')}_0_0`;
  const helpRaw = text.bmd.BMD_SkillHelp?.[helpKey] ?? '';
  const description = helpRaw.trim();

  const attr = Number(dataRow.attr ?? 0);
  const spCost = normalRow.costtype === SC.spCostType ? Number(normalRow.cost ?? 0) : 0;
  const hpVal = Number(normalRow.hpn ?? 0);
  const hpType = Number(normalRow.hptype ?? 0);
  const isHealing = attr === SC.healAttr && hpVal > 0;
  const isPartyWide = Number(normalRow.targettype ?? 0) === SC.partyWideTargetType;
  const canUseInCamp = isHealing && (Number(normalRow.use ?? 0) & SC.campUseBit) !== 0;
  const isPercentHeal = hpType === SC.percentHpType || hpType === SC.legacyPercentHpType;

  return {
    skillId,
    index,
    name,
    description,
    spCost,
    attr,
    isHealing,
    isPartyWide,
    healAmount: hpVal,
    healPercent: isPercentHeal ? hpVal : 0,
    canUseInCamp,
  };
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
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (vertCount === 3) {
    geom.setIndex([0, 1, 2]);
  } else {
    geom.setIndex([0, 1, 2, 0, 2, 3]);
  }
  return geom;
}

function createTopDownQuad(width: number, height: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0,
    width, 0, 0,
    0, height, 0,
    width, height, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,
    1, 0,
    0, 1,
    1, 1,
  ]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  return geom;
}

function wrapGlyphRun(run: GlyphRun, maxWidth: number, lineHeight: number): GlyphRun {
  const words: GlyphPosition[][] = [];
  let currentWord: GlyphPosition[] = [];
  for (const g of run.glyphs) {
    if (g.char === ' ') {
      if (currentWord.length > 0) {
        words.push(currentWord);
        currentWord = [];
      }
      words.push([g]);
    } else {
      currentWord.push(g);
    }
  }
  if (currentWord.length > 0) {
    words.push(currentWord);
  }

  const outGlyphs: GlyphPosition[] = [];
  let line = 0;
  let cursorX = 0;
  let maxLineW = 0;

  for (const word of words) {
    const isSpace = word.length === 1 && word[0].char === ' ';
    const wordWidth = word.reduce((acc, g) => acc + g.advance, 0);
    if (isSpace && cursorX === 0) continue;
    if (!isSpace && cursorX > 0 && cursorX + wordWidth > maxWidth) {
      maxLineW = Math.max(maxLineW, cursorX);
      line += 1;
      cursorX = 0;
    }
    for (const g of word) {
      outGlyphs.push({
        ...g,
        x: cursorX + g.leftAdjustment,
        y: line * lineHeight,
        line,
      });
      cursorX += g.advance;
    }
  }
  maxLineW = Math.max(maxLineW, cursorX);

  return {
    ...run,
    lineCount: line + 1,
    width: Math.max(1, maxLineW + run.italicOffset),
    height: Math.max(run.fontSize, line * lineHeight + run.fontSize),
    glyphs: outGlyphs,
  };
}

function buildDirectTextRun(
  label: string,
  fontId: string,
  fontSize: number,
): GlyphRun {
  const faceKey = fontId.replace(/^Font_/, '').replace(/_Font$/, '');
  const faces = fonts.faces as Record<string, { family: string }>;
  const family = faces[faceKey]?.family ?? faceKey;
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  if (ctx) {
    ctx.font = `${fontSize}px "${family}"`;
  }

  const glyphs: GlyphPosition[] = [];
  let cursorX = 0;
  for (const ch of label) {
    const baseAdvance = ctx ? ctx.measureText(ch).width : fontSize * HALF;
    glyphs.push({
      char: ch,
      codePoint: ch.codePointAt(0) ?? 0,
      x: cursorX,
      y: 0,
      line: 0,
      baseAdvance,
      leftAdjustment: 0,
      rightAdjustment: 0,
      advance: baseAdvance,
    });
    cursorX += baseAdvance;
  }

  return {
    text: label,
    fontId,
    fontFamily: family,
    fontSize,
    scale: 1,
    widthScale: 1,
    columnOffset: 0,
    rowOffset: 0,
    italicOffset: 0,
    lineCount: 1,
    width: Math.max(1, cursorX),
    height: Math.max(1, fontSize),
    glyphs,
  };
}

/** Create the Camp Skill screen module (`skill.partySelect` and UNVERIFIED-VISUAL `skill.targetSelect`). */
export function createSkillScreen(): SkillScreenModule {
  const skillParams = params.DT_CampParamSkill.NewRow as Record<string, unknown>;
  const campFrames = sprites.SPR_UI_Camp.frames['0'];

  let appRef: P3RApp | null = null;
  let unsubFsmTransition: (() => void) | null = null;
  let partyMembers: SkillPartyMemberState[] = getSkillPartyMembers();
  let focusMode: SkillFocusMode = 'party';
  let selectedPartyIndex = 0;
  let selectedSkillIndex = 0;
  let selectedTargetIndex = 0;
  let campOpenFrame = SKILL_MEAS.backdrop.campInStartFrame;
  let screenEnterFrame = 0;
  let focusChangeFrame = 0;
  let crosshairSpin = createCrosshairSpinState();

  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;
  let charaReadyPromise: Promise<void> | null = null;
  let currentHeroAnim = '';
  let uiTexturesPromise: Promise<void> | null = null;
  const uiTextures = new Map<string, THREE.Texture>();
  const textTextureCache = new Map<string, { tex: THREE.CanvasTexture; w: number; h: number }>();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const SKILL_WHITE_MASK_TARGET = 'skill-white-shadow-mask';
  const wedgeScene = create2DScene('skill-wedges');
  const titlePlgScene = create2DScene('skill-title-plg');
  const silhouetteScene = create2DScene('skill-silhouette');
  const charaScene = create2DScene('skill-chara3d');
  const crosshairScene = create2DScene('skill-crosshair');
  const rightWedgeScene = create2DScene('skill-right-wedge');
  const polyUnderScene = create2DScene('skill-poly-under');
  const panelSprScene = create2DScene('skill-panel-spr');
  const listPolyScene = create2DScene('skill-list-poly');
  const listSprScene = create2DScene('skill-list-spr');
  const textOverlayScene = create2DScene('skill-text-overlay');
  const guideSprScene = create2DScene('skill-guide-spr');

  const whiteMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(whiteMat, SKILL_MEAS.colors.white);
  const blackMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(blackMat, SKILL_MEAS.colors.black);
  const redMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(redMat, SKILL_MEAS.colors.selectedRed);

  const leftWedgeGeom = createPolygonGeometry(SKILL_MEAS.wedges.leftWhiteWedge);
  const bottomWedgeGeom = createPolygonGeometry(SKILL_MEAS.wedges.bottomWhiteWedge);
  const rightWedgeGeom = createPolygonGeometry(SKILL_MEAS.wedges.rightWhiteWedge);
  const leftWedgeMesh = createMesh2D(leftWedgeGeom, whiteMat, 0, 0, 0);
  const bottomWedgeMesh = createMesh2D(bottomWedgeGeom, whiteMat, 0, 0, 0);
  const rightWedgeMesh = createMesh2D(rightWedgeGeom, whiteMat, 0, 0, 0);
  wedgeScene.add(leftWedgeMesh);
  wedgeScene.add(bottomWedgeMesh);
  rightWedgeScene.add(rightWedgeMesh);

  const skillPlgShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === SKILL_MEAS.titlePlg.shapeName);
  const plgMat = createPlgMaterial(1);
  setBasicColor(plgMat, SKILL_MEAS.colors.plgGrey);
  const plgMesh = skillPlgShape ? createMesh2D(buildPlgMesh(skillPlgShape), plgMat, 0, 0, 0) : null;
  if (plgMesh) {
    plgMesh.scale.set(SKILL_MEAS.titlePlg.scale, SKILL_MEAS.titlePlg.scale, 1);
    plgMesh.rotation.z = THREE.MathUtils.degToRad(SKILL_MEAS.titlePlg.angleDeg);
    plgMesh.position.set(SKILL_MEAS.titlePlg.x, SKILL_MEAS.titlePlg.y, 0);
    titlePlgScene.add(plgMesh);
  }

  const charaQuadGeom = createFullscreenQuadGeometry();
  const LINEAR_SILHOUETTE = srgbToLinearTuple(SKILL_MEAS.colors.silhouetteGrey);
  const silhouetteMat = new THREE.ShaderMaterial({
    uniforms: {
      uCharaTex: { value: null },
      uSurfaceMaskTex: { value: null },
      uViewportSize: { value: new THREE.Vector2(meta.logicalWidth, meta.logicalHeight) },
      uTint: {
        value: new THREE.Vector4(
          LINEAR_SILHOUETTE[0],
          LINEAR_SILHOUETTE[1],
          LINEAR_SILHOUETTE[2],
          LINEAR_SILHOUETTE[3],
        ),
      },
    },
    vertexShader: CHARA_SILHOUETTE_VERT,
    fragmentShader: CHARA_SILHOUETTE_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const silhouetteMesh = createMesh2D(charaQuadGeom, silhouetteMat, 0, 0, 0);
  silhouetteScene.add(silhouetteMesh);

  const LINEAR_CHARA_SHADOW = srgbToLinearTuple(SKILL_MEAS.colors.charaShadowNavy);
  const LINEAR_CHARA_HILIGHT = srgbToLinearTuple(SKILL_MEAS.colors.charaHighlightTint);
  const charaBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uCharaTex: { value: null },
      uHeroMaskTex: { value: null },
      uHasMask: { value: 0 },
      uClipTopX: { value: SKILL_MEAS.backdrop.heroClipTopX },
      uClipBotX: { value: SKILL_MEAS.backdrop.heroClipBotX },
      uClipFeather: { value: SKILL_MEAS.backdrop.heroClipFeather },
      uShadowNavy: {
        value: new THREE.Vector3(
          LINEAR_CHARA_SHADOW[0],
          LINEAR_CHARA_SHADOW[1],
          LINEAR_CHARA_SHADOW[2],
        ),
      },
      uHighlightTint: {
        value: new THREE.Vector3(
          LINEAR_CHARA_HILIGHT[0],
          LINEAR_CHARA_HILIGHT[1],
          LINEAR_CHARA_HILIGHT[2],
        ),
      },
    },
    vertexShader: CHARA_SKILL_VERT,
    fragmentShader: CHARA_SKILL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, 0, 0, 0);
  charaScene.add(charaBlitMesh);

  const gunLoopPlayer = createUimPlayer(uim.UIM_UI_Camp_Skill_Gun_Loop);
  const gunLoopGeom = gunLoopPlayer.geometryAt(0);
  const ec = SKILL_MEAS.evokerCrosshair;
  const crosshairMat = createBasicMaterial2D({ opacity: ec.opacity });
  setBasicColor(crosshairMat, ec.color);
  const crosshairGroup = new THREE.Group();
  const QUARTER_TURN_COUNT = 4;
  for (let k = 0; k < QUARTER_TURN_COUNT; k += 1) {
    const streak = createMesh2D(gunLoopGeom, crosshairMat, 0, 0, 0);
    streak.rotation.z = k * (Math.PI / 2);
    streak.frustumCulled = false;
    crosshairGroup.add(streak);
  }
  crosshairGroup.position.set(ec.fallbackAnchorX, ec.fallbackAnchorY, 0);
  crosshairScene.add(crosshairGroup);

  function triggerCrosshairSpin(frame: number): void {
    const reduced = appRef ? isReducedMotion(appRef.clock.mode) : false;
    crosshairSpin = advanceCrosshairSpin(
      crosshairSpin,
      frame,
      ec.spinDurationFrames,
      ec.spinStepDeg,
      reduced,
    );
  }

  const LINEAR_WHITE = srgbToLinearTuple(SKILL_MEAS.colors.white);
  const LINEAR_HP_CYAN = srgbToLinearTuple(SKILL_MEAS.colors.hpCyan);
  const LINEAR_SP_YELLOW = srgbToLinearTuple(SKILL_MEAS.colors.spYellow);
  const LINEAR_INFO_CYAN = srgbToLinearTuple(SKILL_MEAS.colors.infoCyan);
  const LINEAR_COST_DIGIT = srgbToLinearTuple(SKILL_MEAS.colors.costDigitYellow);
  const LINEAR_COST_WEDGE = srgbToLinearTuple(SKILL_MEAS.colors.costWedgeYellow);

  const guideBackingMat = createBasicMaterial2D({ opacity: SKILL_MEAS.colors.guideBacking[3] });
  setBasicColor(guideBackingMat, SKILL_MEAS.colors.guideBacking);
  const guideBackingGeom = createPolygonGeometry(SKILL_MEAS.guide.backingPolygon);
  const releaseGuideBackingMat = guardPooledDispose(guideBackingMat);
  const releaseGuideBackingGeom = guardPooledDispose(guideBackingGeom);
  const guideBackingMesh = createMesh2D(guideBackingGeom, guideBackingMat, 0, 0, 0);

  const panelBatch = createSpriteBatch();
  const listBatch = createSpriteBatch();
  const guideBatch = createSpriteBatch();
  let lastSteadyUiKey = '';

  function clearSceneMeshes(scene: THREE.Scene, disposeMaterials = true): void {
    while (scene.children.length > 0) {
      const child = scene.children[0];
      scene.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (disposeMaterials) {
            if (Array.isArray(obj.material)) {
              for (const m of obj.material) m.dispose();
            } else {
              obj.material?.dispose();
            }
          }
        }
      });
    }
  }

  function resolveUiTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function getCachedTextTexture(
    cacheKey: string,
    buildRun: () => GlyphRun,
    color: RgbaTuple,
  ): { tex: THREE.CanvasTexture; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    const hit = textTextureCache.get(cacheKey);
    if (hit) return hit;
    const run = buildRun();
    const tex = renderGlyphRunToTexture(run, { color, flipY: false });
    const entry = { tex, w: Math.ceil(run.width), h: Math.ceil(run.height) };
    textTextureCache.set(cacheKey, entry);
    return entry;
  }

  function addTextQuad(
    scene: THREE.Scene,
    cacheKey: string,
    buildRun: () => GlyphRun,
    color: RgbaTuple,
    x: number,
    y: number,
    alpha = 1,
  ): void {
    const entry = getCachedTextTexture(cacheKey, buildRun, color);
    if (!entry) return;
    const geom = createTopDownQuad(entry.w, entry.h);
    const mat = createBasicMaterial2D({ map: entry.tex, opacity: alpha });
    scene.add(createMesh2D(geom, mat, x, y, 0));
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    const maskUrl = assets[HERO_MASK_KEY];
    if (maskUrl) urls.add(maskUrl);
    uiTexturesPromise = Promise.all([
      loadBootFonts(),
      ...[...urls].map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false);
          uiTextures.set(url, tex);
          if (maskUrl && url === maskUrl) {
            charaBlitMat.uniforms.uHeroMaskTex.value = tex;
            charaBlitMat.uniforms.uHasMask.value = 1;
          }
        }
      }),
    ]).then(() => undefined);
    return uiTexturesPromise;
  }

  function ensureCharaStageReady(): Promise<void> {
    if (charaReadyPromise) return charaReadyPromise;
    if (!appRef) return Promise.resolve();
    const stage = createCharaStage(appRef.renderer, 'skill');
    charaStage = stage;
    charaReadyPromise = stage
      .setCharacter('PC0051')
      .then(() => stage.play(HERO_ANIM_LOOP, screenEnterFrame))
      .then(() => stage.play(HERO_ANIM_START, screenEnterFrame))
      .then(() => {
        currentHeroAnim = HERO_ANIM_START;
      });
    return charaReadyPromise;
  }

  function ensurePipeline(): void {
    if (!appRef) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Skill',
        waterLightPrefix: 'UIM_UI_Camp_Skill_WaterLight',
        hologramRowKey: 'Skill',
      });
    }
    if (!compositor) {
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        { id: 'skill-wedges', target: null, blendMode: 'normal', scene: wedgeScene, camera: cam },
        {
          id: 'skill-white-shadow-mask',
          target: SKILL_WHITE_MASK_TARGET,
          clear: true,
          blendMode: 'normal',
          scene: wedgeScene,
          camera: cam,
        },
        { id: 'skill-title-plg', target: null, blendMode: 'normal', scene: titlePlgScene, camera: cam },
        {
          id: 'skill-silhouette',
          target: null,
          blendMode: 'normal',
          render: (ctx) => {
            if (!charaStage) return;
            charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
            charaStage.setBackdropOffsetPx(charaBlitMesh.position.x, charaBlitMesh.position.y);
            const charaTex = charaStage.render(ctx.frame);
            charaBlitMat.uniforms.uCharaTex.value = charaTex;
            silhouetteMat.uniforms.uCharaTex.value = charaTex;
            silhouetteMat.uniforms.uSurfaceMaskTex.value = ctx.getTargetTexture(SKILL_WHITE_MASK_TARGET);
          },
          scene: silhouetteScene,
          camera: cam,
        },
        { id: 'skill-chara3d', target: null, blendMode: 'normal', scene: charaScene, camera: cam },
        { id: 'skill-crosshair', target: null, blendMode: 'normal', scene: crosshairScene, camera: cam },
        { id: 'skill-right-wedge', target: null, blendMode: 'normal', scene: rightWedgeScene, camera: cam },
        { id: 'skill-poly-under', target: null, blendMode: 'normal', scene: polyUnderScene, camera: cam },
        { id: 'skill-panel-spr', target: null, blendMode: 'normal', scene: panelSprScene, camera: cam },
        { id: 'skill-list-poly', target: null, blendMode: 'normal', scene: listPolyScene, camera: cam },
        { id: 'skill-list-spr', target: null, blendMode: 'normal', scene: listSprScene, camera: cam },
        { id: 'skill-text-overlay', target: null, blendMode: 'normal', scene: textOverlayScene, camera: cam },
        { id: 'skill-guide-spr', target: null, blendMode: 'normal', scene: guideSprScene, camera: cam },
      ];
      // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
      layers.push(...backdrop.buildHologramLayers(cam));
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function drawDigitString(
    batch: SpriteBatch,
    value: number,
    startSpriteIdx: number,
    x: number,
    y: number,
    scale: number,
    advance: number,
    color: RgbaTuple,
  ): void {
    const str = String(Math.max(0, Math.floor(value)));
    let cx = x;
    for (const ch of str) {
      const code = ch.charCodeAt(0);
      if (code >= CHAR_CODE_ZERO && code <= CHAR_CODE_NINE) {
        const spr = campFrames[startSpriteIdx + (code - CHAR_CODE_ZERO)];
        if (spr) {
          drawSprite(batch, spr, { x: cx, y, scaleX: scale, scaleY: scale, color });
        }
      }
      cx += advance;
    }
  }

  function drawRightAlignedDigitString(
    batch: SpriteBatch,
    value: number,
    startSpriteIdx: number,
    rightX: number,
    y: number,
    scale: number,
    advance: number,
    color: RgbaTuple,
  ): void {
    const str = String(Math.max(0, Math.floor(value)));
    const startX = rightX - str.length * advance;
    drawDigitString(batch, value, startSpriteIdx, startX, y, scale, advance, color);
  }

  function applyHealingSkill(casterIdx: number, skillInfo: ResolvedSkillInfo): void {
    const caster = partyMembers[casterIdx];
    if (!caster || caster.sp < skillInfo.spCost) return;
    const nextSp = Math.max(0, caster.sp - skillInfo.spCost);
    partyMembers = partyMembers.map((member, idx) => {
      let nextHp = member.hp;
      if (skillInfo.isPartyWide || idx === selectedTargetIndex) {
        const delta =
          skillInfo.healPercent > 0
            ? Math.round((member.maxHp * skillInfo.healPercent) / SC.percentBase)
            : skillInfo.healAmount;
        nextHp = Math.min(member.maxHp, member.hp + delta);
      }
      return {
        ...member,
        hp: nextHp,
        sp: idx === casterIdx ? nextSp : member.sp,
      };
    });
  }

  function setPartyMemberState(
    index: number,
    patch: Partial<Pick<SkillPartyMemberState, 'hp' | 'sp' | 'skills'>>,
  ): void {
    const target = partyMembers[index];
    if (!target) return;
    partyMembers = partyMembers.map((m, idx) => {
      if (idx !== index) return m;
      return {
        ...m,
        hp:
          patch.hp !== undefined
            ? Math.max(0, Math.min(m.maxHp, Math.floor(patch.hp)))
            : m.hp,
        sp:
          patch.sp !== undefined
            ? Math.max(0, Math.min(m.maxSp, Math.floor(patch.sp)))
            : m.sp,
        skills: patch.skills !== undefined ? [...patch.skills] : m.skills,
      };
    });
    lastSteadyUiKey = '';
  }

  function getActiveMemberSkills(): ResolvedSkillInfo[] {
    const member = partyMembers[selectedPartyIndex];
    if (!member) return [];
    return member.skills.map(resolveSkillInfo);
  }

  function setContext(app: P3RApp): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    appRef = app;
    if (typeof app.fsm?.onTransition === 'function') {
      unsubFsmTransition = app.fsm.onTransition(({ from, to }) => {
        if (to.subStateId === 'skill.targetSelect') {
          focusMode = 'target';
          focusChangeFrame = to.enteredAt;
        } else if (
          from.subStateId === 'skill.targetSelect' &&
          to.subStateId === 'skill.partySelect' &&
          focusMode === 'target'
        ) {
          focusMode = 'skill';
          focusChangeFrame = to.enteredAt;
        }
      });
    }
    ensurePipeline();
  }

  async function preload(_subStateId: SubStateId): Promise<void> {
    ensurePipeline();
    await Promise.all([
      backdrop?.preload() ?? Promise.resolve(),
      ensureUiTextures(),
      ensureCharaStageReady(),
    ]);
    if (charaStage && appRef) {
      const reducedMotion = isReducedMotion(appRef.clock.mode);
      const elapsed = Math.max(0, appRef.clock.frame - screenEnterFrame);
      const targetAnim =
        !reducedMotion && elapsed < SKILL_MEAS.backdrop.charaStartAnimFrames
          ? HERO_ANIM_START
          : HERO_ANIM_LOOP;
      const animStart =
        targetAnim === HERO_ANIM_START
          ? screenEnterFrame
          : screenEnterFrame + SKILL_MEAS.backdrop.charaStartAnimFrames;
      currentHeroAnim = targetAnim;
      await charaStage.play(targetAnim, animStart);
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const pp = SKILL_MEAS.partyPanel;
    const sl = SKILL_MEAS.skillList;
    const partyW = pp.barRightTopX - pp.startX;

    for (let i = 0; i < partyMembers.length; i += 1) {
      const rowY = pp.startY + i * pp.rowPitchY;
      hitRegions.addRect(`skill-party-${i}`, pp.startX, rowY, partyW, pp.rowHeight, {
        onHover: () => {
          if (focusMode === 'party') {
            if (selectedPartyIndex !== i) {
              selectedPartyIndex = i;
              selectedSkillIndex = 0;
              focusChangeFrame = frame;
              triggerCrosshairSpin(frame);
              notifyHoverSelectionChange(appRef, frame);
            }
          } else if (focusMode === 'target') {
            if (selectedTargetIndex !== i) {
              selectedTargetIndex = i;
              focusChangeFrame = frame;
              triggerCrosshairSpin(frame);
              notifyHoverSelectionChange(appRef, frame);
            }
          }
          return true;
        },
        onClick: () => {
          if (focusMode === 'party') {
            selectedPartyIndex = i;
            selectedSkillIndex = 0;
            focusChangeFrame = frame;
            triggerCrosshairSpin(frame);
            triggerScreenAction(appRef, onAction, 'confirm', frame);
          } else if (focusMode === 'target') {
            selectedTargetIndex = i;
            focusChangeFrame = frame;
            triggerCrosshairSpin(frame);
            triggerScreenAction(appRef, onAction, 'confirm', frame);
          } else {
            selectedPartyIndex = i;
            selectedSkillIndex = 0;
            focusChangeFrame = frame;
            triggerCrosshairSpin(frame);
          }
          return true;
        },
      });
    }

    if (focusMode === 'skill') {
      const skills = getActiveMemberSkills();
      for (let i = 0; i < skills.length; i += 1) {
        const ry = sl.startY + i * sl.rowPitchY;
        hitRegions.addRect(
          `skill-row-${i}`,
          sl.highlightLeftBotX,
          ry + sl.highlightTopDy,
          sl.highlightRightX - sl.highlightLeftBotX,
          sl.highlightHeight,
          {
            onHover: () => {
              if (selectedSkillIndex !== i) {
                selectedSkillIndex = i;
                focusChangeFrame = frame;
                triggerCrosshairSpin(frame);
                notifyHoverSelectionChange(appRef, frame);
              }
              return true;
            },
            onClick: () => {
              selectedSkillIndex = i;
              focusChangeFrame = frame;
              triggerCrosshairSpin(frame);
              triggerScreenAction(appRef, onAction, 'confirm', frame);
              return true;
            },
          },
        );
      }
    }
  }

  function reset(): void {
    hitRegions.clear();
    partyMembers = getSkillPartyMembers();
    focusMode = 'party';
    selectedPartyIndex = 0;
    selectedSkillIndex = 0;
    selectedTargetIndex = 0;
    campOpenFrame = SKILL_MEAS.backdrop.campInStartFrame;
    screenEnterFrame = 0;
    focusChangeFrame = 0;
    crosshairSpin = createCrosshairSpinState();
  }

  function onAction(action: Action, frame: number): boolean | void {
    if (focusMode === 'party') {
      if (action === 'down') {
        selectedPartyIndex = (selectedPartyIndex + 1) % partyMembers.length;
        selectedSkillIndex = 0;
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return;
      }
      if (action === 'up') {
        selectedPartyIndex = (selectedPartyIndex - 1 + partyMembers.length) % partyMembers.length;
        selectedSkillIndex = 0;
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return;
      }
      if (action === 'confirm') {
        focusMode = 'skill';
        selectedSkillIndex = 0;
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return true;
      }
      return;
    }

    if (focusMode === 'skill') {
      const skills = getActiveMemberSkills();
      if (action === 'down' && skills.length > 0) {
        selectedSkillIndex = (selectedSkillIndex + 1) % skills.length;
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return;
      }
      if (action === 'up' && skills.length > 0) {
        selectedSkillIndex = (selectedSkillIndex - 1 + skills.length) % skills.length;
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return;
      }
      if (action === 'cancel') {
        focusMode = 'party';
        focusChangeFrame = frame;
        triggerCrosshairSpin(frame);
        return true;
      }
      if (action === 'confirm') {
        const chosen = skills[selectedSkillIndex];
        const caster = partyMembers[selectedPartyIndex];
        if (chosen && caster && chosen.canUseInCamp && caster.sp >= chosen.spCost) {
          focusMode = 'target';
          selectedTargetIndex = selectedPartyIndex;
          focusChangeFrame = frame;
          triggerCrosshairSpin(frame);
          return;
        }
        return true;
      }
      return;
    }

    // focusMode === 'target' (UNVERIFIED-VISUAL skill.targetSelect)
    if (action === 'down') {
      selectedTargetIndex = (selectedTargetIndex + 1) % partyMembers.length;
      focusChangeFrame = frame;
      triggerCrosshairSpin(frame);
      return;
    }
    if (action === 'up') {
      selectedTargetIndex = (selectedTargetIndex - 1 + partyMembers.length) % partyMembers.length;
      focusChangeFrame = frame;
      triggerCrosshairSpin(frame);
      return;
    }
    if (action === 'confirm') {
      const skills = getActiveMemberSkills();
      const chosen = skills[selectedSkillIndex];
      if (chosen && chosen.canUseInCamp) {
        applyHealingSkill(selectedPartyIndex, chosen);
        if (!appRef?.input) {
          appRef?.audio?.play('cue.confirm', frame);
        }
      }
      const updatedCaster = partyMembers[selectedPartyIndex];
      const nextSkills = getActiveMemberSkills();
      const firstUsableIdx = updatedCaster
        ? nextSkills.findIndex((s) => s.canUseInCamp && updatedCaster.sp >= s.spCost)
        : -1;
      if (firstUsableIdx >= 0) {
        focusMode = 'skill';
        if (!chosen || !updatedCaster || updatedCaster.sp < chosen.spCost) {
          selectedSkillIndex = firstUsableIdx;
        }
      } else {
        focusMode = 'party';
      }
      focusChangeFrame = frame;
      return;
    }
    if (action === 'cancel') {
      focusMode = 'skill';
      focusChangeFrame = frame;
      return;
    }
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    return hitRegions.handlePointer(ev, frame);
  }

  function enter(from: MenuState, frame: number): void {
    if (from.screenId !== 'skill') {
      partyMembers = getSkillPartyMembers();
      focusMode = 'party';
      selectedPartyIndex = 0;
      selectedSkillIndex = 0;
      selectedTargetIndex = 0;
      screenEnterFrame = frame;
      focusChangeFrame = frame;
      campOpenFrame = from.enteredAt > 0 ? from.enteredAt : SKILL_MEAS.backdrop.campInStartFrame;
    } else if (appRef?.fsm.state().subStateId === 'skill.targetSelect') {
      focusMode = 'target';
      focusChangeFrame = frame;
    }
  }

  function exit(to: MenuState, _frame: number): void {
    if (to.screenId !== 'skill') {
      focusMode = 'party';
    }
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const fsmSubState = appRef.fsm.state().subStateId;
    if (fsmSubState === 'skill.targetSelect' && focusMode !== 'target') {
      focusMode = 'target';
    }

    const reducedMotion = isReducedMotion(appRef.clock.mode);
    const elapsedEnter = Math.max(0, frame - screenEnterFrame);
    backdrop.update(frame, campOpenFrame, reducedMotion);

    // 1. SiroIta white wedges & PLG Skill title
    const siroT = reducedMotion
      ? 1
      : evaluateAnimFrames(
          String(skillParams.SkillSiroItaAnimType),
          elapsedEnter,
          Number(skillParams.SkillSiroItaWait),
          Number(skillParams.SkillSiroItaFrame),
        );
    const inDist = Number(skillParams.SkillInDist);
    const siroOffsetX = (1 - siroT) * inDist;
    leftWedgeMesh.position.set(siroOffsetX, 0, 0);
    bottomWedgeMesh.position.set(siroOffsetX, 0, 0);

    const titleT = reducedMotion
      ? 1
      : evaluateAnimFrames(
          String(skillParams.SkillTitleAnimType),
          elapsedEnter,
          Number(skillParams.SkillTitleWait),
          Number(skillParams.SkillTitleFrame),
        );
    if (plgMesh) {
      plgMesh.position.set(SKILL_MEAS.titlePlg.x + (1 - titleT) * inDist, SKILL_MEAS.titlePlg.y, 0);
    }

    // 2. 3D Protagonist PC0051 (CampSkillStart -> CampSkillLoop) + Shadow Silhouette
    if (charaStage) {
      const targetAnim =
        !reducedMotion && elapsedEnter < SKILL_MEAS.backdrop.charaStartAnimFrames
          ? HERO_ANIM_START
          : HERO_ANIM_LOOP;
      if (currentHeroAnim !== targetAnim) {
        currentHeroAnim = targetAnim;
        const animStart =
          targetAnim === HERO_ANIM_START
            ? screenEnterFrame
            : screenEnterFrame + SKILL_MEAS.backdrop.charaStartAnimFrames;
        void charaStage.play(targetAnim, animStart);
      }

      const silT = reducedMotion
        ? 1
        : evaluateAnimFrames(
            String(skillParams.SkillSilhouetteAnimType),
            elapsedEnter,
            Number(skillParams.SkillSilhouetteWait),
            Number(skillParams.SkillSilhouetteFrame),
          );
      const silOrig = skillParams.SkillSilhouetteOriginal as { X: number; Y: number };
      const silTarg = skillParams.SkillSilhouetteTarget as { X: number; Y: number };
      const silX = silOrig.X + (silTarg.X - silOrig.X) * silT;
      const silY = silOrig.Y + (silTarg.Y - silOrig.Y) * silT;
      silhouetteMesh.visible = silT > 0;
      silhouetteMesh.position.set(
        SKILL_MEAS.backdrop.heroOffsetX + silX,
        SKILL_MEAS.backdrop.heroOffsetY + silY,
        0,
      );

      charaBlitMesh.position.set(SKILL_MEAS.backdrop.heroOffsetX, SKILL_MEAS.backdrop.heroOffsetY, 0);
    }

    // Gun reflection loop timing + 4-streak Evoker crosshair projected onto Makoto's hand bone
    const gunFrame = reducedMotion ? 0 : elapsedEnter % Math.max(1, gunLoopPlayer.frameCount);
    gunLoopPlayer.updateGeometryAt(gunFrame, gunLoopGeom);
    const evokerAnchor = charaStage?.projectBoneToCanvas(ec.bones) ?? {
      x: ec.fallbackAnchorX,
      y: ec.fallbackAnchorY,
    };
    const gunScale = Number(skillParams.GunRefOffset) / ec.unitRadius;
    crosshairGroup.position.set(evokerAnchor.x, evokerAnchor.y, 0);
    crosshairGroup.scale.set(gunScale, gunScale, 1);
    crosshairGroup.rotation.z = evalCrosshairAngleRad(
      crosshairSpin,
      frame,
      ec.spinDurationFrames,
      ec.spinStepDeg,
      reducedMotion,
    );

    const settleFrames =
      Number(skillParams.SkillPartyWait ?? 0) +
      partyMembers.length * Number(skillParams.SkillPartyInterval ?? 1) +
      Number(skillParams.SkillPartyFrame ?? 1) +
      4;
    const isSettled = elapsedEnter > settleFrames && frame - focusChangeFrame > settleFrames;
    const hpSpKey = partyMembers.map((m) => `${m.hp}/${m.sp}:${m.skills.join('+')}`).join(',');
    const uiKey = `${focusMode}|${selectedPartyIndex}|${selectedSkillIndex}|${selectedTargetIndex}|${hpSpKey}|${getKeyHelpGlyphPlatform()}`;
    if (isSettled && uiKey === lastSteadyUiKey) {
      compositor.render(frame);
      return;
    }
    lastSteadyUiKey = isSettled ? uiKey : '';
    clearKeyHelpHitRegions();

    // 3. Party List (9 non-NAVI party members)
    clearSceneMeshes(polyUnderScene, false);
    clearSceneMeshes(listPolyScene, false);
    clearSceneMeshes(textOverlayScene, true);
    panelBatch.clear();
    listBatch.clear();
    guideBatch.clear();

    const pp = SKILL_MEAS.partyPanel;
    const partyAnimType = String(skillParams.SkillPartyAnimType);
    const partyWait = Number(skillParams.SkillPartyWait);
    const partyFrame = Number(skillParams.SkillPartyFrame);
    const partyInterval = Number(skillParams.SkillPartyInterval);
    const chosenSkills = getActiveMemberSkills();
    const activeSkill = chosenSkills[selectedSkillIndex];

    for (let i = 0; i < partyMembers.length; i++) {
      const member = partyMembers[i];
      const rowT = evaluateAnimFrames(partyAnimType, elapsedEnter, partyWait + i * partyInterval, partyFrame);
      if (rowT <= 0) continue;

      const rowX = pp.startX + (1 - rowT) * inDist;
      const rowY = pp.startY + i * pp.rowPitchY;
      const isCasterSelected = i === selectedPartyIndex;
      const isTargetSelected =
        focusMode === 'target' &&
        (activeSkill?.isPartyWide ? true : i === selectedTargetIndex);
      const isHighlighted = isCasterSelected || isTargetSelected;

      // Red cursor behind selected party row
      if (isCasterSelected && focusMode === 'party') {
        const rx = rowX + pp.redCursorLeftX + pp.redCursorDx;
        const ry = rowY + pp.redCursorDy;
        const rTop = rowX + pp.barRightTopX + pp.redCursorDx;
        const rBot = rowX + pp.barRightBotX + pp.redCursorDx;
        const redGeom = createPolygonGeometry([
          rx, ry,
          rTop, ry,
          rBot, ry + pp.rowHeight,
          rx, ry + pp.rowHeight,
        ]);
        polyUnderScene.add(createMesh2D(redGeom, redMat, 0, 0, 0));
      }

      // Extended solid bar (x=barExtendLeftX..barRightTopX/BotX)
      const extMat = isHighlighted ? whiteMat : blackMat;
      const extGeom = createPolygonGeometry([
        rowX + pp.barExtendLeftX, rowY,
        rowX + pp.barRightTopX, rowY,
        rowX + pp.barRightBotX, rowY + pp.rowHeight,
        rowX + pp.barExtendLeftX, rowY + pp.rowHeight,
      ]);
      polyUnderScene.add(createMesh2D(extGeom, extMat, 0, 0, 0));

      // Black slanted backing behind LEADER / PARTY badge
      const badgeBoxGeom = createPolygonGeometry([
        rowX, rowY,
        rowX + pp.badgeBoxTopX, rowY,
        rowX + pp.badgeBoxBotX, rowY + pp.rowHeight,
        rowX, rowY + pp.rowHeight,
      ]);
      polyUnderScene.add(createMesh2D(badgeBoxGeom, blackMat, 0, 0, 0));

      // Portrait + panel sprite
      const spriteMap =
        focusMode === 'target' && isTargetSelected
          ? pp.targetSprites
          : isHighlighted
            ? pp.selectedSprites
            : pp.unselectedSprites;
      const sprIdx = spriteMap[member.characterId] ?? pp.unselectedSprites[member.characterId];
      const panelSpr = campFrames[sprIdx];
      if (panelSpr) {
        drawSprite(panelBatch, panelSpr, {
          x: rowX + pp.portraitOffsetX,
          y: rowY + pp.portraitOffsetY,
          scaleX: pp.portraitScale,
          scaleY: pp.portraitScale,
          color: SKILL_MEAS.colors.white,
        });
      }

      // LEADER / PARTY badge
      const badgeIdx = pp.badgeSprites[member.roleId];
      const badgeSpr = badgeIdx !== undefined ? campFrames[badgeIdx] : undefined;
      if (badgeSpr) {
        drawSprite(panelBatch, badgeSpr, {
          x: rowX + pp.badgeX,
          y: rowY + pp.badgeY,
          scaleX: pp.badgeScale,
          scaleY: pp.badgeScale,
          angleDeg: pp.badgeAngleDeg,
          color: SKILL_MEAS.colors.white,
        });
      }

      // Character Name text (black on highlighted, white on unselected)
      const nameColor = isHighlighted ? SKILL_MEAS.colors.black : SKILL_MEAS.colors.white;
      addTextQuad(
        textOverlayScene,
        `party-name:${member.characterId}:${isHighlighted ? 'hi' : 'lo'}`,
        () => buildDirectTextRun(member.name, FONT_ID_SKIP, pp.nameFontSize),
        nameColor,
        rowX + pp.nameX,
        rowY + pp.nameY,
        rowT,
      );

      // Theme-colored diagonal '/' slash
      const slashSpr = campFrames[pp.slashSpriteIndex];
      const themeCol = srgbToLinearTuple(
        SKILL_MEAS.colors.partyThemeColors[member.characterId] ?? SKILL_MEAS.colors.white,
      );
      if (slashSpr) {
        drawSprite(panelBatch, slashSpr, {
          x: rowX + pp.slashX,
          y: rowY + pp.slashY,
          scaleX: pp.slashScale,
          scaleY: pp.slashScale,
          color: themeCol,
        });
      }

      // Lv label + digits
      const lvSpr = campFrames[pp.lvSpriteIndex];
      const lvCol = isHighlighted ? SKILL_MEAS.colors.black : SKILL_MEAS.colors.white;
      if (lvSpr) {
        drawSprite(panelBatch, lvSpr, {
          x: rowX + pp.lvX,
          y: rowY + pp.lvY,
          scaleX: pp.lvScale,
          scaleY: pp.lvScale,
          color: lvCol,
        });
      }
      drawDigitString(
        panelBatch,
        member.level,
        pp.lvDigitStartIndex,
        rowX + pp.lvDigitX,
        rowY + pp.lvDigitY,
        pp.lvDigitScale,
        pp.lvDigitAdvance,
        lvCol,
      );

      // HP label, underline, digits
      const hpSpr = campFrames[pp.hpSpriteIndex];
      const lineSpr = campFrames[pp.underlineSpriteIndex];
      if (hpSpr) {
        drawSprite(panelBatch, hpSpr, {
          x: rowX + pp.hpX,
          y: rowY + pp.hpY,
          scaleX: pp.hpScale,
          scaleY: pp.hpScale,
          color: LINEAR_HP_CYAN,
        });
      }
      if (lineSpr) {
        drawSprite(panelBatch, lineSpr, {
          x: rowX + pp.hpLineX,
          y: rowY + pp.lineY,
          scaleX: pp.lineScaleX,
          scaleY: pp.lineScaleY,
          color: LINEAR_HP_CYAN,
        });
      }
      drawDigitString(
        panelBatch,
        member.hp,
        pp.statDigitStartIndex,
        rowX + pp.hpDigitX,
        rowY + pp.statDigitY,
        pp.statDigitScale,
        pp.statDigitAdvance,
        LINEAR_HP_CYAN,
      );

      // SP label, underline, digits
      const spSpr = campFrames[pp.spSpriteIndex];
      if (spSpr) {
        drawSprite(panelBatch, spSpr, {
          x: rowX + pp.spX,
          y: rowY + pp.spY,
          scaleX: pp.spScale,
          scaleY: pp.spScale,
          color: LINEAR_SP_YELLOW,
        });
      }
      if (lineSpr) {
        drawSprite(panelBatch, lineSpr, {
          x: rowX + pp.spLineX,
          y: rowY + pp.lineY,
          scaleX: pp.lineScaleX,
          scaleY: pp.lineScaleY,
          color: LINEAR_SP_YELLOW,
        });
      }
      drawDigitString(
        panelBatch,
        member.sp,
        pp.statDigitStartIndex,
        rowX + pp.spDigitX,
        rowY + pp.statDigitY,
        pp.statDigitScale,
        pp.statDigitAdvance,
        LINEAR_SP_YELLOW,
      );
    }

    // 4. Skill List + COST column
    const sl = SKILL_MEAS.skillList;
    const listT = evaluateAnimFrames(
      String(skillParams.SkillListAnimType),
      elapsedEnter,
      Number(skillParams.SkillListWait),
      Number(skillParams.SkillListFrame),
    );
    const listDx = (1 - listT) * -inDist;

    if (chosenSkills.length === 0) {
      const noneSpr = campFrames[sl.noneSpriteIndex];
      if (noneSpr) {
        drawSprite(listBatch, noneSpr, {
          x: sl.noneX + listDx,
          y: sl.noneY,
          scaleX: sl.noneScale,
          scaleY: sl.noneScale,
          color: SKILL_MEAS.colors.black,
        });
      }
    } else {
      const costHeaderSpr = campFrames[sl.costHeaderSpriteIndex];
      if (costHeaderSpr) {
        drawSprite(listBatch, costHeaderSpr, {
          x: sl.costHeaderX + listDx,
          y: sl.costHeaderY,
          scaleX: sl.costHeaderScale,
          scaleY: sl.costHeaderScale,
          color: SKILL_MEAS.colors.black,
        });
      }

      const focusDt = Math.max(0, frame - focusChangeFrame);
      const focusFade =
        focusMode === 'party'
          ? 0
          : Math.min(1, (focusDt + 1) / Math.max(1, SKILL_MEAS.timing.focusFadeFrames));

      for (let i = 0; i < chosenSkills.length; i++) {
        const sk = chosenSkills[i];
        const rx = sl.startX + i * sl.rowPitchX + listDx;
        const ry = sl.startY + i * sl.rowPitchY;
        const isRowSelected = focusMode !== 'party' && i === selectedSkillIndex;

        if (isRowSelected && focusFade > 0) {
          const hTop = ry + sl.highlightTopDy;
          const hBot = hTop + sl.highlightHeight;
          const hlGeom = createPolygonGeometry([
            sl.highlightLeftTopX + listDx, hTop,
            sl.highlightRightX, hTop,
            sl.highlightRightX, hBot,
            sl.highlightLeftBotX + listDx, hBot,
          ]);
          listPolyScene.add(createMesh2D(hlGeom, whiteMat, 0, 0, 0));

          const rTop = ry + sl.redBorderTopDy;
          const rBot = rTop + sl.redBorderHeight;
          const rbGeom = createPolygonGeometry([
            sl.highlightLeftTopX + listDx, rTop,
            sl.highlightRightX, rTop,
            sl.highlightRightX, rBot,
            sl.highlightLeftBotX + listDx, rBot,
          ]);
          listPolyScene.add(createMesh2D(rbGeom, redMat, 0, 0, 0));
        }

        // Skill attribute icon
        const iconIdx = sl.attrIconSprites[String(sk.attr)] ?? sl.attrIconSprites['16'];
        const iconSpr = campFrames[iconIdx];
        if (iconSpr) {
          drawSprite(listBatch, iconSpr, {
            x: rx + sl.iconOffsetX,
            y: ry + sl.iconOffsetY,
            scaleX: sl.iconScale,
            scaleY: sl.iconScale,
            color: SKILL_MEAS.colors.white,
          });
        }

        // Skill name text
        const activeCaster = partyMembers[selectedPartyIndex];
        const isCastable = Boolean(sk.canUseInCamp && activeCaster && activeCaster.sp >= sk.spCost);
        const skColor = isRowSelected
          ? SKILL_MEAS.colors.black
          : isCastable
            ? SKILL_MEAS.colors.skillUnselectedCyan
            : SKILL_MEAS.colors.skillUnusableGrey;
        addTextQuad(
          textOverlayScene,
          `skill-name:${sk.skillId}:${isRowSelected ? 'sel' : isCastable ? 'unsel' : 'dim'}`,
          () => layoutText(FONT_ID_SKIP, `names.DatSkillNameDataAsset.${sk.index}`, { fontSize: sl.nameFontSize }),
          skColor,
          rx + sl.nameOffsetX,
          ry + sl.nameOffsetY,
        );

        // Cost black pill + yellow SP corner wedge + digits + SP label
        const px = rx + sl.costPillX;
        const py = ry + sl.costPillY;
        const pillGeom = createPolygonGeometry([
          px, py,
          px + sl.costPillWidth, py,
          px + sl.costPillWidth + sl.costPillSlant, py + sl.costPillHeight,
          px + sl.costPillSlant, py + sl.costPillHeight,
        ]);
        listPolyScene.add(createMesh2D(pillGeom, blackMat, 0, 0, 0));

        const wedgeSpr = campFrames[sl.costWedgeSpriteIndex];
        if (wedgeSpr) {
          drawSprite(listBatch, wedgeSpr, {
            x: px + sl.costWedgeOffsetX,
            y: py + sl.costWedgeOffsetY,
            scaleX: sl.costWedgeScaleX,
            scaleY: sl.costWedgeScaleY,
            color: LINEAR_COST_WEDGE,
          });
        }

        const spLabelSpr = campFrames[sl.costSpSpriteIndex];
        if (spLabelSpr) {
          drawSprite(listBatch, spLabelSpr, {
            x: px + sl.costSpOffsetX,
            y: py + sl.costSpOffsetY,
            scaleX: sl.costSpScale,
            scaleY: sl.costSpScale,
            color: SKILL_MEAS.colors.black,
          });
        }

        drawRightAlignedDigitString(
          listBatch,
          sk.spCost,
          sl.costDigitStartIndex,
          px + sl.costDigitRightX,
          py + sl.costDigitOffsetY,
          sl.costDigitScale,
          sl.costDigitAdvance,
          LINEAR_COST_DIGIT,
        );
      }

      // Skill Info description (visible when skill list or target is focused)
      if (focusMode !== 'party' && activeSkill) {
        const si = SKILL_MEAS.skillInfo;
        const infoSpr = campFrames[si.infoSpriteIndex];
        if (infoSpr) {
          drawSprite(listBatch, infoSpr, {
            x: si.infoX,
            y: si.infoY,
            scaleX: si.infoScale,
            scaleY: si.infoScale,
            color: LINEAR_INFO_CYAN,
          });
        }
        const helpKey = `bmd.BMD_SkillHelp.MSG_${String(activeSkill.index).padStart(4, '0')}_0_0`;
        addTextQuad(
          textOverlayScene,
          `skill-desc:${activeSkill.skillId}`,
          () => {
            const rawRun = layoutText(FONT_ID_SKIP, helpKey, { fontSize: si.descFontSize });
            return wrapGlyphRun(rawRun, si.descMaxWidth, si.descLineHeight);
          },
          SKILL_MEAS.colors.infoCyan,
          si.descX,
          si.descY,
        );
      }
    }

    // 5. Guide & KeyHelp
    const gd = SKILL_MEAS.guide;
    const guideShadow = {
      color: SKILL_MEAS.colors.helpShadow,
      offsetX: gd.shadowOffsetX,
      offsetY: gd.shadowOffsetY,
    };
    const promptIdx =
      focusMode === 'target'
        ? gd.targetPromptSpriteIndex
        : focusMode === 'skill'
          ? gd.skillPromptSpriteIndex
          : gd.partyPromptSpriteIndex;
    const promptSpr = campFrames[promptIdx];
    if (promptSpr) {
      drawSpriteWithShadow(
        guideBatch,
        promptSpr,
        {
          x: gd.promptX,
          y: gd.promptY,
          scaleX: gd.promptScale,
          scaleY: gd.promptScale,
          color: LINEAR_WHITE,
        },
        guideShadow,
      );
    }

    const guideLabelSpr = campFrames[gd.labelSpriteIndex];
    if (guideLabelSpr) {
      drawSpriteWithShadow(
        guideBatch,
        guideLabelSpr,
        {
          x: gd.labelX,
          y: gd.labelY,
          scaleX: gd.labelScale,
          scaleY: gd.labelScale,
          color: LINEAR_WHITE,
        },
        guideShadow,
      );
    }

    const guideLineSpr = campFrames[gd.lineSpriteIndex];
    if (guideLineSpr) {
      drawSpriteWithShadow(
        guideBatch,
        guideLineSpr,
        {
          x: gd.lineX,
          y: gd.lineY,
          scaleX: gd.lineScaleX,
          scaleY: gd.lineScaleY,
          color: LINEAR_WHITE,
        },
        guideShadow,
      );
    }

    drawKeyHelpBar(
      guideBatch,
      [
        { button: 'B', label: 'confirm' },
        { button: 'A', label: 'back' },
      ],
      { color: LINEAR_WHITE },
    );

    clearSceneMeshes(panelSprScene, true);
    panelSprScene.add(panelBatch.buildMeshes(resolveUiTexture));

    clearSceneMeshes(listSprScene, true);
    listSprScene.add(listBatch.buildMeshes(resolveUiTexture));

    clearSceneMeshes(guideSprScene, true);
    guideSprScene.add(guideBackingMesh);
    guideSprScene.add(guideBatch.buildMeshes(resolveUiTexture));

    compositor.render(frame);
  }

  function dispose(): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    clearSceneMeshes(polyUnderScene, false);
    clearSceneMeshes(listPolyScene, false);
    clearSceneMeshes(textOverlayScene, true);
    clearSceneMeshes(panelSprScene, true);
    clearSceneMeshes(listSprScene, true);
    clearSceneMeshes(guideSprScene, true);
    panelBatch.clear();
    listBatch.clear();
    guideBatch.clear();
    releaseGuideBackingGeom();
    releaseGuideBackingMat();
    guideBackingGeom.dispose();
    guideBackingMat.dispose();
    leftWedgeGeom.dispose();
    bottomWedgeGeom.dispose();
    rightWedgeGeom.dispose();
    charaQuadGeom.dispose();
    gunLoopGeom.dispose();
    crosshairMat.dispose();
    whiteMat.dispose();
    blackMat.dispose();
    redMat.dispose();
    plgMat.dispose();
    plgMesh?.geometry.dispose();
    silhouetteMat.dispose();
    charaBlitMat.dispose();
    for (const tex of uiTextures.values()) {
      tex.dispose();
    }
    uiTextures.clear();
    for (const entry of textTextureCache.values()) {
      entry.tex.dispose();
    }
    textTextureCache.clear();
    backdrop?.dispose();
    charaStage?.dispose();
    compositor?.dispose();
  }

  return {
    id: 'skill',
    subStates: ['skill.partySelect', 'skill.targetSelect'],
    setContext,
    preload,
    reset,
    onAction,
    onPointer,
    enter,
    exit,
    render,
    getFocusMode: () => focusMode,
    getSelectedPartyIndex: () => selectedPartyIndex,
    getSelectedSkillIndex: () => selectedSkillIndex,
    getSelectedTargetIndex: () => selectedTargetIndex,
    getPartyMemberState: (index: number) => partyMembers[index],
    setPartyMemberState,
    dispose,
  } as SkillScreenModule & { dispose(): void };
}
