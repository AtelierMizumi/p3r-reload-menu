import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import {
  assets,
  characters,
  fixture,
  fonts,
  measurements,
  meta,
  params,
  plg,
  sprites,
} from '../../generated';
import { createCharaStage, type CharaStage, type CharacterId } from '../../render/chara3d';
import type { RgbaTuple } from '../../render/color';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { createMaterial, getMaterialTextureBindings } from '../../render/materials';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import {
  layoutText,
  renderGlyphRunToTexture,
  type GlyphPosition,
  type GlyphRun,
} from '../../render/text';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { evaluateAnimFrames } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
  handleKeyHelpPointer,
  registerKeyHelpHitRegion,
  type PlatformButtonRole,
} from '../shared/keyhelp';
import {
  applyPartyOrderSwap,
  buildInitialStatsParty,
  resolveCharacterTheurgies,
  resolvePersonaCaptureAnimType,
  resolvePersonaSnapshot,
  resolveSocialStatsSnapshot,
  type AffinityKind,
  type StatsMeasurementData,
  type StatsPartyMember,
  type StatsPartyOrderState,
  type StatsPersonaSnapshot,
  type StatsSocialSnapshot,
  type StatsSubState,
  type StatsTheurgyEntry,
} from './data';

export type {
  StatsPartyMember,
  StatsPartyOrderState,
  StatsPersonaSnapshot,
  StatsSocialSnapshot,
  StatsSubState,
  StatsTheurgyEntry,
};

export interface StatsScreenModule extends ScreenModule {
  getSelectedPartyIndex(): number;
  getSelectedCharacterId(): string;
  getPartyMembers(): readonly StatsPartyMember[];
  getSelectedTheurgyIndex(): number;
  getActiveTheurgies(): readonly StatsTheurgyEntry[];
  getPersonaDetailSnapshot(): StatsPersonaSnapshot;
  getSocialStatsSnapshot(): StatsSocialSnapshot;
  getPartyOrderState(): StatsPartyOrderState;
}

interface StatsLayoutMeasurement extends StatsMeasurementData {
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly attackTypeIconTint: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly hpCyan: RgbaTuple;
    readonly spYellow: RgbaTuple;
    readonly infoCyan: RgbaTuple;
    readonly statBlue: RgbaTuple;
    readonly statBarBg: RgbaTuple;
    readonly personaNavyBg: RgbaTuple;
    readonly personaSkillRowBg: RgbaTuple;
    readonly personaArcanaGrey: RgbaTuple;
    readonly personaBlueStrip: RgbaTuple;
    readonly personaNextBlue: RgbaTuple;
    readonly detailGreyOverlay: RgbaTuple;
    readonly detailDarkPanel: RgbaTuple;
    readonly topBannerGrey: RgbaTuple;
    readonly plgWatermarkGrey: RgbaTuple;
    readonly circleCenterWhite: RgbaTuple;
    readonly circleCenterBlue: RgbaTuple;
    readonly shardBlue: RgbaTuple;
    readonly shardMagenta: RgbaTuple;
    readonly socialOverlayBg: RgbaTuple;
    readonly socialCharmCircle: RgbaTuple;
    readonly socialCourageCircle: RgbaTuple;
    readonly socialAcademicsCircle: RgbaTuple;
    readonly socialRingTint: RgbaTuple;
    readonly theurgiaWatermarkGrey: RgbaTuple;
    readonly theurgiaPillNavy: RgbaTuple;
    readonly theurgiaBlueHighlight: RgbaTuple;
    readonly helpShadow: RgbaTuple;
    readonly guideNavy: RgbaTuple;
    readonly charaShadowTint: RgbaTuple;
    readonly partyThemeColors: Record<string, RgbaTuple>;
  };
  readonly partyList: {
    readonly startX: number;
    readonly startY: number;
    readonly rowPitchY: number;
    readonly rowHeight: number;
    readonly barRightTopX: number;
    readonly barRightBotX: number;
    readonly selectedBarRightTopX: number;
    readonly selectedBarRightBotX: number;
    readonly barExtendLeftX: number;
    readonly portraitOffsetX: number;
    readonly portraitOffsetY: number;
    readonly portraitScale: number;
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
    readonly unselectedSprites: Record<string, number>;
    readonly selectedSprites: Record<string, number>;
    readonly centerCircle: {
      readonly x: number;
      readonly y: number;
      readonly bgScale: number;
      readonly senterScale: number;
      readonly statsScale: number;
      readonly outsideScale: number;
    };
    readonly topBanner: {
      readonly polygon: readonly number[];
      readonly leftArrowX: number;
      readonly leftArrowY: number;
      readonly leftArrowScale: number;
      readonly leftArrowSpriteIndex: number;
      readonly leftArrowOutlineIndex?: number;
      readonly lLabelX: number;
      readonly lLabelY: number;
      readonly rLabelX: number;
      readonly rLabelY: number;
      readonly bumperFontSize: number;
      readonly titleText: string;
      readonly titleX: number;
      readonly titleY: number;
      readonly titleFontSize: number;
      readonly rightArrowX: number;
      readonly rightArrowY: number;
      readonly rightArrowScale: number;
    };
    readonly glassCutout: {
      readonly polygon: readonly number[];
      readonly texX: number;
      readonly texY: number;
      readonly texW: number;
      readonly texH: number;
      readonly tint?: RgbaTuple;
    };
    readonly foregroundHandBonePrefixes: readonly string[];
    readonly shards?: ReadonlyArray<{
      readonly points: readonly number[];
      readonly tint: 'blue' | 'magenta';
    }>;
    readonly rightBottomWedge: readonly number[];
    readonly guide: {
      readonly promptSpriteIndex: number;
      readonly orderPromptSpriteIndex: number;
      readonly promptX: number;
      readonly promptY: number;
      readonly promptScale: number;
      readonly labelSpriteIndex: number;
      readonly labelX: number;
      readonly labelY: number;
      readonly labelScale: number;
      readonly lineSpriteIndex: number;
      readonly lineX: number;
      readonly lineY: number;
      readonly lineScaleX: number;
      readonly lineScaleY: number;
      readonly keyhelpY: number;
      readonly keyhelpRightMargin: number;
      readonly shadowOffsetX: number;
      readonly shadowOffsetY: number;
    };
  };
  readonly characterDetail: Record<string, unknown>;
  readonly theurgy: Record<string, unknown>;
  readonly personaDetail: Record<string, unknown>;
  readonly socialStats: Record<string, unknown>;
  readonly partyOrder: {
    readonly titlePlgName: string;
    readonly titleX: number;
    readonly titleY: number;
    readonly titleScale: number;
    readonly titleAngleDeg: number;
    readonly panelX: number;
    readonly panelY: number;
    readonly panelW: number;
    readonly panelH: number;
    readonly slotHeaderX: number;
    readonly slotHeaderY: number;
    readonly slotRowStartY: number;
    readonly slotRowPitchY: number;
    readonly slotFontSize: number;
  };
}

const STATS_MEAS = measurements['stats-layout'] as unknown as StatsLayoutMeasurement;
const C = STATS_MEAS.constants;
const CHAR_CODE_ZERO = '0'.charCodeAt(0);
const CHAR_CODE_NINE = '9'.charCodeAt(0);
const FONT_ID_SKIP = 'Font_FOT-SkipPro-E';
const HERO_ANIM_START = 'A_PC0051_UIA0009_BASE_CampSTATUSStart';
const HERO_ANIM_LOOP = 'A_PC0051_UIA0010_BASE_CampSTATUSLoop';
const HERO_MASK_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskStatus.png';
const STATUS_TEX_PREFIX = 'textures/Xrd777/UI/Camp/Status/Textures/T_UI_Camp_Status_Character_';
const CIRCLE_SEGMENTS = C.maxPartyCount * C.maxPartyCount;
const STATS_BG_TARGET = 'RT_UI_Camp_StatsBg';

const SIMPLE_COPY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STATS_BG_COPY_FRAG = /* glsl */ `
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv);
  vec3 lin = pow(max(c.rgb, vec3(0.0)), vec3(2.2));
  gl_FragColor = vec4(lin, 1.0);
}
`;

const SIMPLE_COPY_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv);
  gl_FragColor = vec4(c.rgb, c.a * uAlpha);
  #include <colorspace_fragment>
}
`;

const TINTED_PORTRAIT_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform vec4 uTint;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv);
  gl_FragColor = vec4(c.rgb * uTint.rgb, c.a * uTint.a);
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
  const indices: number[] = [];
  for (let i = 1; i + 1 < vertCount; i += 1) {
    indices.push(0, i, i + 1);
  }
  geom.setIndex(indices);
  return geom;
}

function createRectGeometry(x: number, y: number, w: number, h: number): THREE.BufferGeometry {
  return createPolygonGeometry([x, y, x + w, y, x + w, y + h, x, y + h]);
}

function createCircleGeometry(cx: number, cy: number, radius: number, segments = CIRCLE_SEGMENTS): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array((segments + 1) * 3);
  positions[0] = cx;
  positions[1] = cy;
  positions[2] = 0;
  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const dst = (i + 1) * 3;
    positions[dst] = cx + Math.cos(theta) * radius;
    positions[dst + 1] = cy + Math.sin(theta) * radius;
    positions[dst + 2] = 0;
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const indices: number[] = [];
  for (let i = 1; i <= segments; i += 1) {
    const next = i === segments ? 1 : i + 1;
    indices.push(0, i, next);
  }
  geom.setIndex(indices);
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
  italicOffset = 0,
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
    const baseAdvance = ctx ? ctx.measureText(ch).width : fontSize * C.half;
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
    italicOffset,
    lineCount: 1,
    width: Math.max(1, cursorX + italicOffset),
    height: Math.max(1, fontSize),
    glyphs,
  };
}

function resolveStatusTextureKey(kind: 'Character' | 'Glass' | 'Shadow', characterId: string): string {
  const idx = STATS_MEAS.characterMap.statusTexIndex[characterId] ?? '0001';
  if (kind === 'Character') return `${STATUS_TEX_PREFIX}${idx}.png`;
  return `${STATUS_TEX_PREFIX}${kind}_${idx}.png`;
}

/** Create the Camp Stats screen module covering all 6 sub-states. */
export function createStatsScreen(): StatsScreenModule {
  const statusParams = params.DT_CampParamStatus.NewRow as Record<string, unknown>;
  const campFrames = sprites.SPR_UI_Camp.frames['0'];
  const theurgiaFrames = sprites.SPR_UI_Camp_Theurgia.frames['0'];
  const keyhelpLabelFrames = sprites.SPR_UI_Keyhelp_Camp.frames['0'] as unknown as SpriteDef[];

  let appRef: P3RApp | null = null;
  let unsubFsmTransition: (() => void) | null = null;
  let partyMembers: StatsPartyMember[] = buildInitialStatsParty();
  let selectedPartyIndex = 0;
  let selectedTheurgyIndex = 0;
  let personaShowBackground = true;
  let personaViewAffinities = false;
  let partyOrderCursor = 1;
  let partyOrderSwapSource: number | null = null;
  let activeBattleOrder: string[] = [
    ...fixture.unverifiedVisualDefaults['stats.partyOrder'].activeBattleOrder,
  ];

  let campOpenFrame = C.campInStartFrame;
  let screenEnterFrame = 0;
  let tabChangeFrame = 0;
  let subTabEnterFrame = 0;
  let confirmExitFrame: number | null = null;
  let cancelExitFrame: number | null = null;

  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let heroStage: CharaStage | null = null;
  let heroReadyPromise: Promise<void> | null = null;
  let currentHeroAnim = '';
  let personaStage: CharaStage | null = null;
  let loadedPersonaId = '';
  let loadedPersonaAnim = '';
  let uiTexturesPromise: Promise<void> | null = null;
  const uiTextures = new Map<string, THREE.Texture>();
  const textTextureCache = new Map<string, { tex: THREE.CanvasTexture; w: number; h: number }>();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const bgShaderScene = create2DScene('stats-bg-shader');
  const underPolyScene = create2DScene('stats-under-poly');
  const underPlgScene = create2DScene('stats-under-plg');
  const heroScene = create2DScene('stats-hero3d');
  const glassMaskScene = create2DScene('stats-glass-mask');
  const glassSprScene = create2DScene('stats-glass-spr');
  const heroHandFgScene = create2DScene('stats-hero-hand-fg');
  const portraitMaskScene = create2DScene('stats-portrait-mask');
  const portraitScene = create2DScene('stats-portrait');
  const midPolyScene = create2DScene('stats-mid-poly');
  const midPlgScene = create2DScene('stats-mid-plg');
  const mainSprScene = create2DScene('stats-main-spr');
  const rotSprScene = create2DScene('stats-rot-spr');
  const rotGroup = new THREE.Group();
  rotSprScene.add(rotGroup);
  const overlayPolyScene = create2DScene('stats-overlay-poly');
  const overlayPlgScene = create2DScene('stats-overlay-plg');
  const overlaySprScene = create2DScene('stats-overlay-spr');
  const textScene = create2DScene('stats-text');
  const guideScene = create2DScene('stats-guide');

  const theurgiaBgMat = createMaterial('MI_UI_Camp_Theurgia_BG', {
    depthTest: false,
    depthWrite: false,
  });
  theurgiaBgMat.uniforms.u_Resolution.value = new THREE.Vector2(meta.logicalWidth, meta.logicalHeight);

  const personaBgMat = createMaterial('MI_UI_Camp_PersonaStatus_BG', {
    depthTest: false,
    depthWrite: false,
  });
  personaBgMat.uniforms.u_Resolution.value = new THREE.Vector2(meta.logicalWidth, meta.logicalHeight);

  const bgQuadGeom = createTopDownQuad(meta.logicalWidth, meta.logicalHeight);
  const theurgiaBgMesh = createMesh2D(bgQuadGeom, theurgiaBgMat, 0, 0, 0);
  const personaBgMesh = createMesh2D(bgQuadGeom, personaBgMat, 0, 0, 0);
  bgShaderScene.add(theurgiaBgMesh);
  bgShaderScene.add(personaBgMesh);

  const heroQuadGeom = createFullscreenQuadGeometry();
  const heroBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uAlpha: { value: 1 },
    },
    vertexShader: SIMPLE_COPY_VERT,
    fragmentShader: SIMPLE_COPY_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const heroBlitMesh = createMesh2D(heroQuadGeom, heroBlitMat, C.charaOffsetX, C.charaOffsetY, 0);

  const heroHandFgBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uAlpha: { value: 1 },
    },
    vertexShader: SIMPLE_COPY_VERT,
    fragmentShader: SIMPLE_COPY_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const heroHandFgBlitMesh = createMesh2D(heroQuadGeom, heroHandFgBlitMat, C.charaOffsetX, C.charaOffsetY, 0);
  heroHandFgScene.add(heroHandFgBlitMesh);

  const statsBgCopyScene = create2DScene('stats-bg-copy-scene');
  const statsBgCopyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
    },
    vertexShader: SIMPLE_COPY_VERT,
    fragmentShader: STATS_BG_COPY_FRAG,
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  statsBgCopyScene.add(createMesh2D(createFullscreenQuadGeometry(), statsBgCopyMat, 0, 0, 0));

  const statsBgBlitScene = create2DScene('stats-bg-blit-scene');
  const statsBgBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uAlpha: { value: 1 },
    },
    vertexShader: SIMPLE_COPY_VERT,
    fragmentShader: SIMPLE_COPY_FRAG,
    blending: THREE.NoBlending,
    transparent: false,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  statsBgBlitScene.add(createMesh2D(createFullscreenQuadGeometry(), statsBgBlitMat, 0, 0, 0));

  const personaBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uTex: { value: null },
      uAlpha: { value: 1 },
    },
    vertexShader: SIMPLE_COPY_VERT,
    fragmentShader: SIMPLE_COPY_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pdMeas = STATS_MEAS.personaDetail as Record<string, unknown>;
  const personaBlitMesh = createMesh2D(
    heroQuadGeom,
    personaBlitMat,
    Number(pdMeas.personaStageOffsetX ?? 0),
    Number(pdMeas.personaStageOffsetY ?? 0),
    0,
  );

  const makeMat = (rgba: RgbaTuple): THREE.MeshBasicMaterial => {
    const m = createBasicMaterial2D({ opacity: rgba[3] });
    setBasicColor(m, rgba);
    return m;
  };

  const whiteMat = makeMat(STATS_MEAS.colors.white);
  const blackMat = makeMat(STATS_MEAS.colors.black);
  const redMat = makeMat(STATS_MEAS.colors.selectedRed);
  const topBannerMat = makeMat(STATS_MEAS.colors.topBannerGrey);
  const darkPanelMat = makeMat(STATS_MEAS.colors.detailDarkPanel);
  const greyOverlayMat = makeMat(STATS_MEAS.colors.detailGreyOverlay);
  const personaNavyMat = makeMat(STATS_MEAS.colors.personaNavyBg);
  const personaRowMat = makeMat(STATS_MEAS.colors.personaSkillRowBg);
  const personaBlueStripMat = makeMat(STATS_MEAS.colors.personaBlueStrip);
  const statBarBgMat = makeMat(STATS_MEAS.colors.statBarBg);
  const statBarFillMat = makeMat(STATS_MEAS.colors.statBlue);
  const socialBgMat = makeMat(STATS_MEAS.colors.socialOverlayBg);
  const charmCircleMat = makeMat(STATS_MEAS.colors.socialCharmCircle);
  const courageCircleMat = makeMat(STATS_MEAS.colors.socialCourageCircle);
  const academicsCircleMat = makeMat(STATS_MEAS.colors.socialAcademicsCircle);
  const orderPanelMat = makeMat(STATS_MEAS.colors.personaNavyBg);

  const LINEAR_HP_CYAN = srgbToLinearTuple(STATS_MEAS.colors.hpCyan);
  const LINEAR_SP_YELLOW = srgbToLinearTuple(STATS_MEAS.colors.spYellow);
  const LINEAR_INFO_CYAN = srgbToLinearTuple(STATS_MEAS.colors.infoCyan);
  const LINEAR_GUIDE_NAVY = srgbToLinearTuple(STATS_MEAS.colors.guideNavy);
  const LINEAR_HELP_SHADOW = srgbToLinearTuple(STATS_MEAS.colors.helpShadow);
  const LINEAR_ARCANA_GREY = srgbToLinearTuple(STATS_MEAS.colors.personaArcanaGrey);
  const LINEAR_NEXT_BLUE = srgbToLinearTuple(STATS_MEAS.colors.personaNextBlue);
  const LINEAR_CHARA_SHADOW = srgbToLinearTuple(STATS_MEAS.colors.charaShadowTint);
  const LINEAR_ATK_ICON_TINT = srgbToLinearTuple(STATS_MEAS.colors.attackTypeIconTint);

  const mainBatch = createSpriteBatch();
  const rotBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  const guideBatch = createSpriteBatch();

  let layerBgShader: LayerDef | null = null;
  let layerStatsUnderPolyScreen: LayerDef | null = null;
  let layerStatsUnderPlgScreen: LayerDef | null = null;
  let layerStatsBgCopy: LayerDef | null = null;
  let layerStatsUnderPolyRt: LayerDef | null = null;
  let layerStatsUnderPlgRt: LayerDef | null = null;
  let layerStatsBgBlit: LayerDef | null = null;
  let layerHero: LayerDef | null = null;
  let layerGlassMask: LayerDef | null = null;
  let layerGlassSpr: LayerDef | null = null;
  let layerHeroHandFg: LayerDef | null = null;
  let layerPortraitMask: LayerDef | null = null;
  let layerPortrait: LayerDef | null = null;
  let activeShowHero = false;
  let lastSteadyUiKey = '';
  let statusLogoRotatingMesh: THREE.Mesh | null = null;

  function clearSceneMeshes(scene: THREE.Object3D, disposeMaterials = false): void {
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
    parent: THREE.Object3D,
    cacheKey: string,
    buildRun: () => GlyphRun,
    color: RgbaTuple,
    x: number,
    y: number,
    alpha = 1,
    angleDeg = 0,
  ): void {
    const entry = getCachedTextTexture(cacheKey, buildRun, color);
    if (!entry) return;
    const geom = createTopDownQuad(entry.w, entry.h);
    const mat = createBasicMaterial2D({ map: entry.tex, opacity: alpha });
    const mesh = createMesh2D(geom, mat, x, y, 0);
    if (angleDeg !== 0) {
      mesh.rotation.z = THREE.MathUtils.degToRad(angleDeg);
    }
    parent.add(mesh);
  }

  function addPlgMesh(
    parent: THREE.Object3D,
    shapes: readonly (typeof plg.PLG_UI_Camp.shapes)[number][],
    shapeName: string,
    color: RgbaTuple,
    x: number,
    y: number,
    scale: number,
    angleDeg = 0,
    alpha = 1,
    useLast = false,
  ): void {
    let shape: (typeof plg.PLG_UI_Camp.shapes)[number] | undefined;
    if (useLast) {
      for (let i = shapes.length - 1; i >= 0; i -= 1) {
        if (shapes[i]?.name === shapeName) {
          shape = shapes[i];
          break;
        }
      }
    } else {
      shape = shapes.find((s) => s.name === shapeName);
    }
    if (!shape) return;
    const mat = createPlgMaterial(alpha);
    const lin = srgbToLinearTuple([color[0], color[1], color[2], color[3] * alpha]);
    setBasicColor(mat, lin);
    const mesh = createMesh2D(buildPlgMesh(shape), mat, x, y, 0);
    mesh.scale.set(scale, scale, 1);
    if (angleDeg !== 0) {
      mesh.rotation.z = THREE.MathUtils.degToRad(angleDeg);
    }
    if (shapeName === 'Status_STATUS') {
      statusLogoRotatingMesh = mesh;
    }
    parent.add(mesh);
  }

  function drawNavChevronPair(
    batch: SpriteBatch,
    frames: readonly SpriteDef[],
    fillIdx: number,
    outlineIdx: number,
    lx: number,
    ly: number,
    rx: number,
    ry: number,
    scale: number,
    fillColor: RgbaTuple,
    outlineColor: RgbaTuple,
  ): void {
    const fillSpr = frames[fillIdx];
    const outSpr = frames[outlineIdx];
    if (fillSpr) {
      drawSprite(batch, fillSpr, { x: lx, y: ly, scaleX: scale, scaleY: scale, originX: C.half, originY: C.half, color: fillColor });
      drawSprite(batch, fillSpr, { x: rx, y: ry, scaleX: scale, scaleY: scale, originX: C.half, originY: C.half, angleDeg: C.halfAngleDeg, color: fillColor });
    }
    if (outSpr) {
      drawSprite(batch, outSpr, { x: lx, y: ly, scaleX: scale, scaleY: scale, originX: C.half, originY: C.half, color: outlineColor });
      drawSprite(batch, outSpr, { x: rx, y: ry, scaleX: scale, scaleY: scale, originX: C.half, originY: C.half, angleDeg: C.halfAngleDeg, color: outlineColor });
    }
  }

  function collectMaterialBindingUrls(matId: string): string[] {
    const bindings = getMaterialTextureBindings(matId);
    const urls: string[] = [];
    for (const b of Object.values(bindings)) {
      if (b.url && !b.isRenderTarget) {
        urls.push(b.url);
      }
    }
    return urls;
  }

  function bindMaterialTextures(matId: string, shaderMat: THREE.ShaderMaterial): void {
    const bindings = getMaterialTextureBindings(matId);
    for (const b of Object.values(bindings)) {
      if (!b.url || b.isRenderTarget) continue;
      const tex = uiTextures.get(b.url);
      if (tex && b.uniformKey in shaderMat.uniforms) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        shaderMat.uniforms[b.uniformKey].value = tex;
        if (b.paramName.startsWith('CA_') && 'u_CurveAtlas' in shaderMat.uniforms) {
          shaderMat.uniforms.u_CurveAtlas.value = tex;
        }
      }
    }
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...sprites.SPR_UI_Camp_PartyPanel.textures,
      ...sprites.SPR_UI_Camp_Theurgia.textures,
      ...getKeyHelpTextureUrls(),
      ...collectMaterialBindingUrls('MI_UI_Camp_Theurgia_BG'),
      ...collectMaterialBindingUrls('MI_UI_Camp_PersonaStatus_BG'),
    ]);
    const maskUrl = assets[HERO_MASK_KEY];
    if (maskUrl) urls.add(maskUrl);
    for (const member of partyMembers) {
      for (const kind of ['Character', 'Glass', 'Shadow'] as const) {
        const u = assets[resolveStatusTextureKey(kind, member.characterId)];
        if (u) urls.add(u);
      }
    }
    uiTexturesPromise = Promise.all([
      loadBootFonts(),
      ...[...urls].map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false);
          uiTextures.set(url, tex);
        }
      }),
    ]).then(() => {
      bindMaterialTextures('MI_UI_Camp_Theurgia_BG', theurgiaBgMat);
      bindMaterialTextures('MI_UI_Camp_PersonaStatus_BG', personaBgMat);
    });
    return uiTexturesPromise;
  }

  function resolveHeroAnimForFrame(frame: number): { animId: string; startFrame: number } {
    const elapsed = Math.max(0, frame - screenEnterFrame);
    if (elapsed < C.charaStartAnimFrames) {
      return { animId: HERO_ANIM_START, startFrame: screenEnterFrame };
    }
    return { animId: HERO_ANIM_LOOP, startFrame: screenEnterFrame + C.charaStartAnimFrames };
  }

  function ensureHeroStageReady(): Promise<void> {
    if (heroReadyPromise) return heroReadyPromise;
    if (!appRef?.renderer) return Promise.resolve();
    const stage = createCharaStage(appRef.renderer, 'stats');
    heroStage = stage;
    const initial = resolveHeroAnimForFrame(appRef.clock.frame);
    currentHeroAnim = initial.animId;
    heroReadyPromise = stage
      .setCharacter('PC0051')
      .then(() => stage.play(HERO_ANIM_LOOP, initial.startFrame))
      .then(() => stage.play(initial.animId, initial.startFrame));
    return heroReadyPromise;
  }

  async function ensurePersonaStageForActive(): Promise<void> {
    if (!appRef?.renderer) return;
    if (!personaStage) {
      personaStage = createCharaStage(appRef.renderer, 'stats', { personaCaptureMode: 'status' });
    }
    const member = partyMembers[selectedPartyIndex];
    if (!member) return;
    const snap = resolvePersonaSnapshot(member, personaShowBackground, personaViewAffinities);
    if (!(snap.personaId in characters.personas)) return;

    if (loadedPersonaId !== snap.personaId) {
      loadedPersonaId = snap.personaId;
      loadedPersonaAnim = '';
      await personaStage.setCharacter(snap.personaId as CharacterId);
    }
    const animKind = resolvePersonaCaptureAnimType(snap.personaId);
    const animSuffix = animKind === 'magic' ? String(pdMeas.animMagic) : String(pdMeas.animPhysics);
    const pAnims = characters.personas[snap.personaId as keyof typeof characters.personas].anims;
    const animKey = Object.keys(pAnims).find((k) => k.endsWith(animSuffix)) ?? Object.keys(pAnims)[0];
    if (animKey && loadedPersonaAnim !== animKey) {
      loadedPersonaAnim = animKey;
      await personaStage.play(animKey, subTabEnterFrame);
    }
  }

  function ensurePipeline(): void {
    if (!appRef) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Status',
        waterLightPrefix: 'UIM_UI_Camp_Status_WaterLight',
        hologramRowKey: 'Status',
      });
    }
    if (!compositor) {
      layerBgShader = { id: 'stats-bg-shader', target: null, blendMode: 'normal', scene: bgShaderScene, camera: cam };
      layerStatsUnderPolyScreen = { id: 'stats-under-poly', target: null, blendMode: 'normal', scene: underPolyScene, camera: cam };
      layerStatsUnderPlgScreen = { id: 'stats-under-plg', target: null, blendMode: 'normal', scene: underPlgScene, camera: cam };
      layerStatsBgCopy = {
        id: 'stats-bg-copy',
        target: STATS_BG_TARGET,
        clear: true,
        blendMode: 'opaque',
        render: (ctx) => {
          statsBgCopyMat.uniforms.uTex.value = ctx.getTargetTexture(BACKDROP_FINAL_TARGET);
        },
        scene: statsBgCopyScene,
        camera: cam,
      };
      layerStatsUnderPolyRt = { id: 'stats-under-poly-rt', target: STATS_BG_TARGET, blendMode: 'normal', scene: underPolyScene, camera: cam };
      layerStatsUnderPlgRt = { id: 'stats-under-plg-rt', target: STATS_BG_TARGET, blendMode: 'normal', scene: underPlgScene, camera: cam };
      layerGlassMask = { id: 'stats-glass-mask', target: null, blendMode: 'mask', stencilRef: 1, scene: glassMaskScene, camera: cam };
      layerGlassSpr = { id: 'stats-glass-spr', target: null, blendMode: 'stencil', stencilRef: 1, scene: glassSprScene, camera: cam };
      layerHeroHandFg = {
        id: 'stats-hero-hand-fg',
        target: null,
        blendMode: 'normal',
        render: (ctx) => {
          if (!heroStage || !activeShowHero) return;
          heroHandFgBlitMat.uniforms.uTex.value = heroStage.renderForegroundBones(
            ctx.frame,
            STATS_MEAS.partyList.foregroundHandBonePrefixes,
          );
        },
        scene: heroHandFgScene,
        camera: cam,
      };
      layerStatsBgBlit = {
        id: 'stats-bg-blit',
        target: null,
        blendMode: 'opaque',
        render: (ctx) => {
          statsBgBlitMat.uniforms.uTex.value = ctx.getTargetTexture(STATS_BG_TARGET);
        },
        scene: statsBgBlitScene,
        camera: cam,
      };
      layerHero = {
        id: 'stats-hero3d',
        target: null,
        blendMode: 'normal',
        render: (ctx) => {
          if (!heroStage || !activeShowHero) return;
          heroStage.setBackdropTexture(ctx.getTargetTexture(STATS_BG_TARGET), true);
          heroStage.setBackdropOffsetPx(heroBlitMesh.position.x, heroBlitMesh.position.y);
          heroBlitMat.uniforms.uTex.value = heroStage.render(ctx.frame);
        },
        scene: heroScene,
        camera: cam,
      };
      layerPortraitMask = { id: 'stats-portrait-mask', target: null, blendMode: 'mask', stencilRef: 2, scene: portraitMaskScene, camera: cam };
      layerPortrait = { id: 'stats-portrait', target: null, blendMode: 'stencil', stencilRef: 2, scene: portraitScene, camera: cam };

      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        layerBgShader,
        layerStatsUnderPolyScreen,
        layerStatsUnderPlgScreen,
        layerStatsBgCopy,
        layerStatsUnderPolyRt,
        layerStatsUnderPlgRt,
        layerStatsBgBlit,
        layerHero,
        layerGlassMask,
        layerGlassSpr,
        layerHeroHandFg,
        { id: 'stats-mid-poly', target: null, blendMode: 'normal', scene: midPolyScene, camera: cam },
        { id: 'stats-mid-plg', target: null, blendMode: 'normal', scene: midPlgScene, camera: cam },
        layerPortraitMask,
        layerPortrait,
        { id: 'stats-main-spr', target: null, blendMode: 'normal', scene: mainSprScene, camera: cam },
        { id: 'stats-rot-spr', target: null, blendMode: 'normal', scene: rotSprScene, camera: cam },
        { id: 'stats-overlay-poly', target: null, blendMode: 'normal', scene: overlayPolyScene, camera: cam },
        { id: 'stats-overlay-plg', target: null, blendMode: 'normal', scene: overlayPlgScene, camera: cam },
        { id: 'stats-overlay-spr', target: null, blendMode: 'normal', scene: overlaySprScene, camera: cam },
        { id: 'stats-text', target: null, blendMode: 'normal', scene: textScene, camera: cam },
        { id: 'stats-guide', target: null, blendMode: 'normal', scene: guideScene, camera: cam },
      ];
      // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
      layers.push(...backdrop.buildHologramLayers(cam));
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function drawDigitString(
    batch: SpriteBatch,
    frames: readonly SpriteDef[],
    value: number,
    startSpriteIdx: number,
    x: number,
    y: number,
    scale: number,
    advance: number,
    color: RgbaTuple,
    commaIdx?: number,
    commaAdvance?: number,
    commaOffsetY = 0,
    slopeTan = 0,
  ): void {
    const str =
      commaIdx !== undefined
        ? Math.max(0, Math.floor(value)).toLocaleString('en-US')
        : String(Math.max(0, Math.floor(value)));
    let cx = x;
    for (const ch of str) {
      const cy = y + (cx - x) * slopeTan;
      if (ch === ',' && commaIdx !== undefined) {
        const cSpr = frames[commaIdx];
        if (cSpr) {
          drawSprite(batch, cSpr, { x: cx, y: cy + commaOffsetY, scaleX: scale, scaleY: scale, color });
        }
        cx += commaAdvance ?? advance;
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code >= CHAR_CODE_ZERO && code <= CHAR_CODE_NINE) {
        const spr = frames[startSpriteIdx + (code - CHAR_CODE_ZERO)];
        if (spr) {
          drawSprite(batch, spr, { x: cx, y: cy, scaleX: scale, scaleY: scale, color });
        }
      }
      cx += advance;
    }
  }

  function drawPlatformBadge(
    batch: SpriteBatch,
    role: PlatformButtonRole,
    x: number,
    y: number,
    scale: number,
    angleDeg = 0,
  ): void {
    const spr = getPlatformButtonSprite(role);
    if (!spr) return;
    drawSprite(batch, spr, {
      x,
      y,
      scaleX: scale,
      scaleY: scale,
      originX: C.half,
      originY: C.half,
      angleDeg,
      color: STATS_MEAS.colors.white,
    });
  }

  function drawPersonaDetailKeyHelp(gd: Record<string, number>): void {
    const entries: ReadonlyArray<{ role: PlatformButtonRole; labelIdx: number; action: Action }> = [
      { role: 'BG', labelIdx: gd.bgLabelIndex, action: 'bgToggle' },
      { role: 'Y', labelIdx: gd.skillsAffinityLabelIndex, action: 'detail' },
      { role: 'A', labelIdx: gd.backLabelIndex, action: 'cancel' },
    ];
    const shadowSpec = {
      color: STATS_MEAS.colors.helpShadow,
      offsetX: gd.shadowOffsetX,
      offsetY: gd.shadowOffsetY,
    };
    let cursorX = meta.logicalWidth - gd.keyhelpRightMargin;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const item = entries[i];
      const lbl = keyhelpLabelFrames[item.labelIdx];
      const btn = getPlatformButtonSprite(item.role);
      if (!lbl || !btn) continue;
      const lblW = lbl.width * gd.labelScale;
      const lblH = lbl.height * gd.labelScale;
      const btnW = btn.width * gd.buttonScale;
      const btnH = btn.height * gd.buttonScale;
      const totalW = btnW + gd.buttonLabelGap + lblW;
      const boxH = Math.max(btnH, lblH);
      const yOffsetBtn = (lblH - btnH) * C.half;
      const startX = cursorX - totalW;
      registerKeyHelpHitRegion(startX, gd.keyhelpY, totalW, boxH, item.action);
      drawSpriteWithShadow(
        guideBatch,
        btn,
        {
          x: startX,
          y: gd.keyhelpY + yOffsetBtn,
          scaleX: gd.buttonScale,
          scaleY: gd.buttonScale,
          color: STATS_MEAS.colors.white,
        },
        shadowSpec,
      );
      drawSpriteWithShadow(
        guideBatch,
        lbl,
        {
          x: startX + btnW + gd.buttonLabelGap,
          y: gd.keyhelpY,
          scaleX: gd.labelScale,
          scaleY: gd.labelScale,
          color: STATS_MEAS.colors.white,
        },
        shadowSpec,
      );
      cursorX = startX - gd.itemGap;
    }
  }

  function drawTopDots(
    batch: SpriteBatch,
    startX: number,
    startY: number,
    pitchX: number,
    pitchY: number,
    dotIdx: number,
    activeIdx: number,
    scale: number,
  ): void {
    for (let i = 0; i < partyMembers.length; i += 1) {
      const idx = i === selectedPartyIndex ? activeIdx : dotIdx;
      const spr = campFrames[idx];
      if (spr) {
        drawSprite(batch, spr, {
          x: startX + i * pitchX,
          y: startY + i * pitchY,
          scaleX: scale,
          scaleY: scale,
          originX: C.half,
          originY: C.half,
          color: STATS_MEAS.colors.white,
        });
      }
    }
  }

  function addPortraitQuad(
    tex: THREE.Texture | null,
    x: number,
    y: number,
    scale: number,
    tint: RgbaTuple,
  ): void {
    if (!tex || !tex.image) return;
    const w = tex.image.width * scale;
    const h = tex.image.height * scale;
    const geom = createTopDownQuad(w, h);
    const linearTint = srgbToLinearTuple(tint);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: tex },
        uTint: { value: new THREE.Vector4(linearTint[0], linearTint[1], linearTint[2], linearTint[3]) },
      },
      vertexShader: SIMPLE_COPY_VERT,
      fragmentShader: TINTED_PORTRAIT_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    portraitScene.add(createMesh2D(geom, mat, x, y, 0));
  }

  function renderPartyListOrOrder(frame: number, isOrderMode: boolean): void {
    const pl = STATS_MEAS.partyList;
    const elapsedEnter = Math.max(0, frame - screenEnterFrame);
    const inDist = Number(statusParams.StatListInDist ?? 0);

    // Center PLG circles behind PC0051
    const cc = pl.centerCircle;
    const rotDeg = ((elapsedEnter % Number(statusParams.StatListKoshoLogoRotFrame ?? C.fullAngleDeg)) /
      Math.max(1, Number(statusParams.StatListKoshoLogoRotFrame ?? C.fullAngleDeg))) *
      C.fullAngleDeg;
    addPlgMesh(underPlgScene, plg.PLG_UI_Camp.shapes, 'Status_SenterCircleBG', STATS_MEAS.colors.circleCenterWhite, cc.x, cc.y, cc.bgScale);
    addPlgMesh(underPlgScene, plg.PLG_UI_Camp.shapes, 'Status_STATUS', STATS_MEAS.colors.plgWatermarkGrey, cc.x, cc.y, cc.statsScale, rotDeg);
    addPlgMesh(underPlgScene, plg.PLG_UI_Camp.shapes, 'Status_OutsideCircle', STATS_MEAS.colors.circleCenterBlue, cc.x, cc.y, cc.outsideScale);

    // Top L/R banner
    const tb = pl.topBanner;
    const tbOutline = (tb as { readonly bumperOutlinePx?: number }).bumperOutlinePx ?? 2;
    underPolyScene.add(createMesh2D(createPolygonGeometry(tb.polygon), topBannerMat, 0, 0, 0));
    drawNavChevronPair(
      mainBatch,
      campFrames,
      tb.leftArrowSpriteIndex,
      tb.leftArrowOutlineIndex ?? tb.leftArrowSpriteIndex,
      tb.leftArrowX,
      tb.leftArrowY,
      tb.rightArrowX,
      tb.rightArrowY,
      tb.leftArrowScale,
      STATS_MEAS.colors.selectedRed,
      STATS_MEAS.colors.white,
    );
    for (const [dx, dy] of [
      [-tbOutline, 0],
      [tbOutline, 0],
      [0, -tbOutline],
      [0, tbOutline],
      [-tbOutline, -tbOutline],
      [tbOutline, -tbOutline],
      [-tbOutline, tbOutline],
      [tbOutline, tbOutline],
    ] as const) {
      addTextQuad(textScene, 'partyList:L:ol', () => buildDirectTextRun('L', FONT_ID_SKIP, tb.bumperFontSize), STATS_MEAS.colors.black, tb.lLabelX + dx, tb.lLabelY + dy, 1, C.detailRotationDeg);
      addTextQuad(textScene, 'partyList:R:ol', () => buildDirectTextRun('R', FONT_ID_SKIP, tb.bumperFontSize), STATS_MEAS.colors.black, tb.rLabelX + dx, tb.rLabelY + dy, 1, C.detailRotationDeg);
    }
    addTextQuad(textScene, 'partyList:L', () => buildDirectTextRun('L', FONT_ID_SKIP, tb.bumperFontSize), STATS_MEAS.colors.white, tb.lLabelX, tb.lLabelY, 1, C.detailRotationDeg);
    addTextQuad(textScene, 'partyList:R', () => buildDirectTextRun('R', FONT_ID_SKIP, tb.bumperFontSize), STATS_MEAS.colors.white, tb.rLabelX, tb.rLabelY, 1, C.detailRotationDeg);
    addTextQuad(textScene, 'partyList:title', () => buildDirectTextRun(tb.titleText, FONT_ID_SKIP, tb.titleFontSize), STATS_MEAS.colors.white, tb.titleX, tb.titleY, 1, C.detailRotationDeg);

    if (pl.shards) {
      for (const shard of pl.shards) {
        const sColor = shard.tint === 'magenta' ? STATS_MEAS.colors.shardMagenta : STATS_MEAS.colors.shardBlue;
        overlayPolyScene.add(createMesh2D(createPolygonGeometry(shard.points), makeMat(sColor), 0, 0, 0));
      }
    }

    // 3D PC0051 + Glass cutout
    if (heroStage) {
      const target = resolveHeroAnimForFrame(frame);
      if (currentHeroAnim !== target.animId) {
        currentHeroAnim = target.animId;
        void heroStage.play(target.animId, target.startFrame);
      }
      heroScene.add(heroBlitMesh);
    }
    const activeCharId = partyMembers[selectedPartyIndex]?.characterId ?? 'PC0001';
    const glassUrl = assets[resolveStatusTextureKey('Glass', activeCharId)];
    const glassTex = glassUrl ? resolveUiTexture(glassUrl) : null;
    const gc = pl.glassCutout;
    glassMaskScene.add(createMesh2D(createPolygonGeometry(gc.polygon), whiteMat, 0, 0, 0));
    if (glassTex) {
      const gGeom = createTopDownQuad(gc.texW, gc.texH);
      const tint = gc.tint ?? STATS_MEAS.colors.white;
      const gMat = createBasicMaterial2D({ map: glassTex, opacity: tint[3] });
      setBasicColor(gMat, tint);
      glassSprScene.add(createMesh2D(gGeom, gMat, gc.texX, gc.texY, 0));
    }

    // Party rows
    const tabAnimType = String(statusParams.StatListInTabAnimType ?? 'EOneAnimType::CurveUp2');
    const tabWait = Number(statusParams.StatListInTabWait ?? 0);
    const tabFrame = Number(statusParams.StatListInTabFrame ?? 1);
    const outFrameLen = Number(statusParams.StatDetailBgNumSlideOutFrame ?? 1);

    for (let i = 0; i < partyMembers.length; i += 1) {
      const m = partyMembers[i];
      const rowT = evaluateAnimFrames(tabAnimType, elapsedEnter, tabWait + i, tabFrame);
      if (rowT <= 0) continue;
      let exitOffset = 0;
      if (confirmExitFrame !== null && frame >= confirmExitFrame) {
        const outT = evaluateAnimFrames(tabAnimType, frame - confirmExitFrame, 0, outFrameLen);
        exitOffset = outT * inDist;
      }

      const rowX = pl.startX + (1 - rowT) * inDist + exitOffset;
      const rowY = pl.startY + i * pl.rowPitchY;
      const isSelected = isOrderMode ? i === partyOrderCursor : i === selectedPartyIndex;
      const isSwapSrc = isOrderMode && i === partyOrderSwapSource;
      const rightTop = isSelected ? pl.selectedBarRightTopX : pl.barRightTopX;
      const rightBot = isSelected ? pl.selectedBarRightBotX : pl.barRightBotX;

      if (isSelected || isSwapSrc) {
        const rx = rowX + pl.redCursorLeftX + pl.redCursorDx;
        const ry = rowY + pl.redCursorDy;
        const redGeom = createPolygonGeometry([
          rx, ry,
          rowX + rightTop + pl.redCursorDx, ry,
          rowX + rightBot + pl.redCursorDx, ry + pl.rowHeight,
          rx, ry + pl.rowHeight,
        ]);
        midPolyScene.add(createMesh2D(redGeom, redMat, 0, 0, 0));
      }

      const barMat = isSelected ? whiteMat : blackMat;
      const barGeom = createPolygonGeometry([
        rowX + pl.barExtendLeftX, rowY,
        rowX + rightTop, rowY,
        rowX + rightBot, rowY + pl.rowHeight,
        rowX + pl.barExtendLeftX, rowY + pl.rowHeight,
      ]);
      midPolyScene.add(createMesh2D(barGeom, barMat, 0, 0, 0));

      const badgeBoxGeom = createPolygonGeometry([
        rowX, rowY,
        rowX + pl.badgeBoxTopX, rowY,
        rowX + pl.badgeBoxBotX, rowY + pl.rowHeight,
        rowX, rowY + pl.rowHeight,
      ]);
      midPolyScene.add(createMesh2D(badgeBoxGeom, blackMat, 0, 0, 0));

      const sprMap = isSelected ? pl.selectedSprites : pl.unselectedSprites;
      const panelSpr = campFrames[sprMap[m.characterId] ?? pl.unselectedSprites[m.characterId]];
      if (panelSpr) {
        drawSprite(mainBatch, panelSpr, {
          x: rowX + pl.portraitOffsetX,
          y: rowY + pl.portraitOffsetY,
          scaleX: pl.portraitScale,
          scaleY: pl.portraitScale,
          color: STATS_MEAS.colors.white,
        });
      }

      const badgeIdx = pl.badgeSprites[m.roleId];
      const badgeSpr = badgeIdx !== undefined ? campFrames[badgeIdx] : undefined;
      if (badgeSpr) {
        drawSprite(mainBatch, badgeSpr, {
          x: rowX + pl.badgeX,
          y: rowY + pl.badgeY,
          scaleX: pl.badgeScale,
          scaleY: pl.badgeScale,
          angleDeg: pl.badgeAngleDeg,
          color: STATS_MEAS.colors.white,
        });
      }

      const nameCol = isSelected ? STATS_MEAS.colors.black : STATS_MEAS.colors.white;
      addTextQuad(
        textScene,
        `pl-name:${m.characterId}:${isSelected ? 's' : 'u'}`,
        () => buildDirectTextRun(m.firstName, FONT_ID_SKIP, pl.nameFontSize),
        nameCol,
        rowX + pl.nameX,
        rowY + pl.nameY,
        rowT,
      );

      const slashSpr = campFrames[pl.slashSpriteIndex];
      const themeCol = srgbToLinearTuple(STATS_MEAS.colors.partyThemeColors[m.characterId] ?? STATS_MEAS.colors.white);
      if (slashSpr) {
        drawSprite(mainBatch, slashSpr, {
          x: rowX + pl.slashX,
          y: rowY + pl.slashY,
          scaleX: pl.slashScale,
          scaleY: pl.slashScale,
          color: themeCol,
        });
      }

      const lvSpr = campFrames[pl.lvSpriteIndex];
      if (lvSpr) {
        drawSprite(mainBatch, lvSpr, { x: rowX + pl.lvX, y: rowY + pl.lvY, scaleX: pl.lvScale, scaleY: pl.lvScale, color: nameCol });
      }
      drawDigitString(mainBatch, campFrames, m.level, pl.lvDigitStartIndex, rowX + pl.lvDigitX, rowY + pl.lvDigitY, pl.lvDigitScale, pl.lvDigitAdvance, nameCol);

      const hpSpr = campFrames[pl.hpSpriteIndex];
      const lineSpr = campFrames[pl.underlineSpriteIndex];
      if (hpSpr) drawSprite(mainBatch, hpSpr, { x: rowX + pl.hpX, y: rowY + pl.hpY, scaleX: pl.hpScale, scaleY: pl.hpScale, color: LINEAR_HP_CYAN });
      if (lineSpr) drawSprite(mainBatch, lineSpr, { x: rowX + pl.hpLineX, y: rowY + pl.lineY, scaleX: pl.lineScaleX, scaleY: pl.lineScaleY, color: LINEAR_HP_CYAN });
      drawDigitString(mainBatch, campFrames, m.hp, pl.statDigitStartIndex, rowX + pl.hpDigitX, rowY + pl.statDigitY, pl.statDigitScale, pl.statDigitAdvance, LINEAR_HP_CYAN);

      const spSpr = campFrames[pl.spSpriteIndex];
      if (spSpr) drawSprite(mainBatch, spSpr, { x: rowX + pl.spX, y: rowY + pl.spY, scaleX: pl.spScale, scaleY: pl.spScale, color: LINEAR_SP_YELLOW });
      if (lineSpr) drawSprite(mainBatch, lineSpr, { x: rowX + pl.spLineX, y: rowY + pl.lineY, scaleX: pl.lineScaleX, scaleY: pl.lineScaleY, color: LINEAR_SP_YELLOW });
      drawDigitString(mainBatch, campFrames, m.sp, pl.statDigitStartIndex, rowX + pl.spDigitX, rowY + pl.statDigitY, pl.statDigitScale, pl.statDigitAdvance, LINEAR_SP_YELLOW);
    }

    if (isOrderMode) {
      const po = STATS_MEAS.partyOrder;
      addPlgMesh(overlayPlgScene, plg.PLG_UI_Camp.shapes, po.titlePlgName, STATS_MEAS.colors.white, po.titleX, po.titleY, po.titleScale, po.titleAngleDeg);
      overlayPolyScene.add(createMesh2D(createRectGeometry(po.panelX, po.panelY, po.panelW, po.panelH), orderPanelMat, 0, 0, 0));
      addTextQuad(textScene, 'partyOrder:header', () => buildDirectTextRun('Battle Party Order', FONT_ID_SKIP, po.slotFontSize), STATS_MEAS.colors.infoCyan, po.slotHeaderX, po.slotHeaderY);
      activeBattleOrder.forEach((cid, slotIdx) => {
        const mem = partyMembers.find((p) => p.characterId === cid);
        const label = `${slotIdx + 1}. ${mem?.fullName ?? cid}${mem?.roleId === 'ROLE_LEADER' ? ' (Leader)' : ''}`;
        addTextQuad(textScene, `partyOrder:slot:${slotIdx}:${cid}`, () => buildDirectTextRun(label, FONT_ID_SKIP, po.slotFontSize), STATS_MEAS.colors.white, po.slotHeaderX, po.slotRowStartY + slotIdx * po.slotRowPitchY);
      });
    }

    // Bottom-right white wedge + Guide & KeyHelp
    overlayPolyScene.add(createMesh2D(createPolygonGeometry(pl.rightBottomWedge), whiteMat, 0, 0, 0));
    const gd = pl.guide;
    const guideShadow = {
      color: STATS_MEAS.colors.helpShadow,
      offsetX: gd.shadowOffsetX,
      offsetY: gd.shadowOffsetY,
    };
    const pSpr = campFrames[isOrderMode ? gd.orderPromptSpriteIndex : gd.promptSpriteIndex];
    if (pSpr) {
      drawSpriteWithShadow(guideBatch, pSpr, { x: gd.promptX, y: gd.promptY, scaleX: gd.promptScale, scaleY: gd.promptScale, color: STATS_MEAS.colors.white }, guideShadow);
    }
    const gLbl = campFrames[gd.labelSpriteIndex];
    if (gLbl) drawSpriteWithShadow(guideBatch, gLbl, { x: gd.labelX, y: gd.labelY, scaleX: gd.labelScale, scaleY: gd.labelScale, color: STATS_MEAS.colors.white }, guideShadow);
    const gLine = campFrames[gd.lineSpriteIndex];
    if (gLine) drawSpriteWithShadow(guideBatch, gLine, { x: gd.lineX, y: gd.lineY, scaleX: gd.lineScaleX, scaleY: gd.lineScaleY, color: STATS_MEAS.colors.white }, guideShadow);

    drawKeyHelpBar(
      guideBatch,
      isOrderMode
        ? [{ button: 'B', label: 'confirm' }, { button: 'A', label: 'back' }]
        : [{ button: 'Y', label: 'party' }, { button: 'B', label: 'stats' }, { button: 'A', label: 'back' }],
      {
        y: gd.keyhelpY,
        rightX: meta.logicalWidth - gd.keyhelpRightMargin,
        color: STATS_MEAS.colors.white,
      },
    );
  }

  function renderCharacterDetail(frame: number, overlaySocialStats: boolean): void {
    const cd = STATS_MEAS.characterDetail as Record<string, unknown>;
    const member = partyMembers[selectedPartyIndex] ?? partyMembers[0];
    const elapsedSub = Math.max(0, frame - Math.max(subTabEnterFrame, tabChangeFrame));
    const maskDelay = Number(statusParams.Edit_MaskB_InAnimation_SlideIn_Delay ?? 0);
    const panelFrames = Number(statusParams.StatDetailPanelSlideFrame ?? 1);
    const panelT = evaluateAnimFrames(String(statusParams.StatDetailPanelSlideAnimType ?? 'EOneAnimType::CurveUp2'), elapsedSub, 0, panelFrames);
    const portraitRevealed = elapsedSub >= maskDelay + Number(statusParams.Edit_MaskB_InAnimation_SlideIn_Frame ?? 1);

    // Background STATS ring
    addPlgMesh(
      underPlgScene,
      plg.PLG_UI_Camp.shapes,
      'Status_STATUS',
      STATS_MEAS.colors.plgWatermarkGrey,
      Number(cd.bgStatsRingX),
      Number(cd.bgStatsRingY),
      Number(cd.bgStatsRingScale),
    );

    // Right dark panel + character portrait (or transition grey overlay)
    const darkPoly = cd.darkRightBackdropPolygon as number[];
    underPolyScene.add(createMesh2D(createPolygonGeometry(darkPoly), darkPanelMat, 0, 0, 0));

    const portraitPoly = cd.portraitRightPolygon as number[];
    if (portraitRevealed) {
      portraitMaskScene.add(createMesh2D(createPolygonGeometry(portraitPoly), whiteMat, 0, 0, 0));
      const shadowUrl = assets[resolveStatusTextureKey('Shadow', member.characterId)];
      const charUrl = assets[resolveStatusTextureKey('Character', member.characterId)];
      addPortraitQuad(
        shadowUrl ? resolveUiTexture(shadowUrl) : null,
        Number(cd.portraitX) + Number(cd.shadowOffsetX),
        Number(cd.portraitY) + Number(cd.shadowOffsetY),
        Number(cd.portraitScale),
        STATS_MEAS.colors.partyThemeColors[member.characterId] ?? STATS_MEAS.colors.charaShadowTint,
      );
      addPortraitQuad(
        charUrl ? resolveUiTexture(charUrl) : null,
        Number(cd.portraitX),
        Number(cd.portraitY),
        Number(cd.portraitScale) * C.half,
        STATS_MEAS.colors.white,
      );
    } else {
      midPolyScene.add(createMesh2D(createPolygonGeometry(portraitPoly), greyOverlayMat, 0, 0, 0));
    }

    // Left slanted white card + red top line (Status_<n> PLG carries the black bars)
    underPolyScene.add(createMesh2D(createPolygonGeometry(cd.leftWhiteCardPolygon as number[]), whiteMat, 0, 0, 0));
    underPolyScene.add(createMesh2D(createPolygonGeometry(cd.redTopLinePolygon as number[]), redMat, 0, 0, 0));

    // Rotated group around (cardOriginX, cardOriginY)
    rotGroup.position.set(Number(cd.cardOriginX), Number(cd.cardOriginY), 0);
    rotGroup.rotation.z = THREE.MathUtils.degToRad(C.detailRotationDeg);

    // Big SEES number PLG
    addPlgMesh(
      midPlgScene,
      plg.PLG_UI_Camp.shapes,
      `Status_${member.seesNumber}`,
      STATS_MEAS.colors.black,
      Number(cd.cardOriginX) + Number(cd.seesNumberX),
      Number(cd.cardOriginY) + Number(cd.seesNumberY),
      Number(cd.seesNumberScale),
      C.detailRotationDeg,
    );

    // Top nav (< L .......... R >)
    const tn = cd.topNav as Record<string, number>;
    drawNavChevronPair(
      mainBatch,
      campFrames,
      STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      STATS_MEAS.partyList.topBanner.leftArrowOutlineIndex ?? STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      tn.leftArrowX,
      tn.leftArrowY,
      tn.rightArrowX,
      tn.rightArrowY,
      tn.leftArrowScale,
      STATS_MEAS.colors.selectedRed,
      STATS_MEAS.colors.white,
    );
    drawPlatformBadge(mainBatch, 'LB', tn.lX, tn.lY, tn.bumperScale, C.detailRotationDeg);
    drawPlatformBadge(mainBatch, 'RB', tn.rX, tn.rY, tn.bumperScale, C.detailRotationDeg);
    drawTopDots(mainBatch, tn.dotsStartX, tn.dotsStartY, tn.dotsPitchX, tn.dotsPitchY, tn.dotSpriteIndex, tn.dotActiveSpriteIndex, tn.dotScale);

    // Sub-tabs (LT/[Z] THEURGY, PERSONA RT/[C], SOCIAL STATS BG/[V])
    const st = cd.subTabs as Record<string, unknown>;
    const pillSpr = campFrames[Number(st.pillSpriteIndex)];
    if (pillSpr) {
      drawSprite(mainBatch, pillSpr, { x: Number(st.theurgyPillX), y: Number(st.theurgyPillY), scaleX: Number(st.pillScaleX), scaleY: Number(st.pillScaleY), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.theurgiaPillNavy });
      drawSprite(mainBatch, pillSpr, { x: Number(st.personaPillX), y: Number(st.personaPillY), scaleX: Number(st.pillScaleX), scaleY: Number(st.pillScaleY), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.theurgiaPillNavy });
      drawSprite(mainBatch, pillSpr, { x: Number(st.socialPillX), y: Number(st.socialPillY), scaleX: Number(st.pillScaleX), scaleY: Number(st.pillScaleY), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.theurgiaPillNavy });
    }
    const thWord = campFrames[Number(st.theurgyWordSpriteIndex)];
    const peWord = campFrames[Number(st.personaWordSpriteIndex)];
    if (thWord) drawSprite(mainBatch, thWord, { x: Number(st.theurgyWordX), y: Number(st.theurgyWordY), scaleX: Number(st.wordScale), scaleY: Number(st.wordScale), color: STATS_MEAS.colors.white });
    if (peWord) drawSprite(mainBatch, peWord, { x: Number(st.personaWordX), y: Number(st.personaWordY), scaleX: Number(st.wordScale), scaleY: Number(st.wordScale), color: STATS_MEAS.colors.white });
    addTextQuad(
      textScene,
      'cd:social-tab',
      () => buildDirectTextRun(String(st.socialLabelText), FONT_ID_SKIP, Number(st.socialWordFontSize)),
      STATS_MEAS.colors.white,
      Number(st.socialWordX),
      Number(st.socialWordY),
      1,
      C.detailRotationDeg,
    );
    drawPlatformBadge(mainBatch, 'LT', Number(st.ltBadgeX), Number(st.ltBadgeY), Number(st.badgeScale), C.detailRotationDeg);
    drawPlatformBadge(mainBatch, 'RT', Number(st.rtBadgeX), Number(st.rtBadgeY), Number(st.badgeScale), C.detailRotationDeg);
    drawPlatformBadge(mainBatch, 'BG', Number(st.socialBadgeX), Number(st.socialBadgeY), Number(st.badgeScale), C.detailRotationDeg);

    // Character detail text & stats
    const infoAlpha = panelT;
    addTextQuad(textScene, `cd:fn:${member.characterId}`, () => buildDirectTextRun(member.firstName, FONT_ID_SKIP, Number(cd.nameFontSize)), STATS_MEAS.colors.white, Number(cd.nameX), Number(cd.nameY), infoAlpha);
    if (member.lastName && member.lastName !== member.firstName) {
      addTextQuad(textScene, `cd:ln:${member.characterId}`, () => buildDirectTextRun(member.lastName, FONT_ID_SKIP, Number(cd.nameFontSize)), STATS_MEAS.colors.white, Number(cd.nameX), Number(cd.nameY) + Number(cd.nameLinePitch), infoAlpha);
    }

    const slashSpr = campFrames[Number(cd.slashSpriteIndex)];
    if (slashSpr) {
      drawSprite(mainBatch, slashSpr, {
        x: Number(cd.slashX),
        y: Number(cd.slashY),
        scaleX: Number(cd.slashScale),
        scaleY: Number(cd.slashScale),
        color: srgbToLinearTuple(STATS_MEAS.colors.partyThemeColors[member.characterId] ?? STATS_MEAS.colors.white),
      });
    }
    const lvLbl = campFrames[Number(cd.lvLabelSpriteIndex)];
    if (lvLbl) drawSprite(mainBatch, lvLbl, { x: Number(cd.lvLabelX), y: Number(cd.lvLabelY), scaleX: Number(cd.lvLabelScale), scaleY: Number(cd.lvLabelScale), color: STATS_MEAS.colors.white });
    drawDigitString(mainBatch, campFrames, member.level, Number(cd.lvDigitStartIndex), Number(cd.lvDigitX), Number(cd.lvDigitY), Number(cd.lvDigitScale), Number(cd.lvDigitAdvance), STATS_MEAS.colors.white);

    // HP / SP (current + slash + max with clear horizontal breathing room) + NEXT EXP inside upper black bar
    const hpSlashSpr = campFrames[Number(cd.hpSlashSpriteIndex)];
    drawDigitString(mainBatch, campFrames, member.hp, Number(cd.hpDigitStartIndex), Number(cd.hpX), Number(cd.hpY), Number(cd.hpScale), Number(cd.hpDigitAdvance), STATS_MEAS.colors.white);
    if (hpSlashSpr) {
      drawSprite(mainBatch, hpSlashSpr, {
        x: Number(cd.hpX) + Number(cd.hpSlashOffsetX),
        y: Number(cd.hpY) + Number(cd.hpSlashOffsetY),
        scaleX: Number(cd.hpSlashScale),
        scaleY: Number(cd.hpSlashScale),
        color: STATS_MEAS.colors.white,
      });
    }
    drawDigitString(
      mainBatch,
      campFrames,
      member.maxHp,
      Number(cd.hpDigitStartIndex),
      Number(cd.hpX) + Number(cd.hpMaxOffsetX),
      Number(cd.hpY) + Number(cd.hpMaxOffsetY),
      Number(cd.hpMaxScale),
      Number(cd.hpMaxDigitAdvance),
      STATS_MEAS.colors.white,
    );
    const hpLbl = campFrames[Number(cd.hpLabelSpriteIndex)];
    const uLine = campFrames[Number(cd.underlineSpriteIndex)];
    if (hpLbl) drawSprite(mainBatch, hpLbl, { x: Number(cd.hpLabelX), y: Number(cd.hpLabelY), scaleX: Number(cd.hpLabelScale), scaleY: Number(cd.hpLabelScale), angleDeg: C.detailRotationDeg, color: LINEAR_HP_CYAN });
    if (uLine) drawSprite(mainBatch, uLine, { x: Number(cd.hpLabelX), y: Number(cd.hpLabelY) - Number(cd.underlineOffsetY), scaleX: Number(cd.underlineScaleX), scaleY: Number(cd.underlineScaleY), angleDeg: C.detailRotationDeg, color: LINEAR_HP_CYAN });

    drawDigitString(mainBatch, campFrames, member.sp, Number(cd.hpDigitStartIndex), Number(cd.spX), Number(cd.spY), Number(cd.hpScale), Number(cd.hpDigitAdvance), STATS_MEAS.colors.white);
    if (hpSlashSpr) {
      drawSprite(mainBatch, hpSlashSpr, {
        x: Number(cd.spX) + Number(cd.hpSlashOffsetX),
        y: Number(cd.spY) + Number(cd.hpSlashOffsetY),
        scaleX: Number(cd.hpSlashScale),
        scaleY: Number(cd.hpSlashScale),
        color: STATS_MEAS.colors.white,
      });
    }
    drawDigitString(
      mainBatch,
      campFrames,
      member.maxSp,
      Number(cd.hpDigitStartIndex),
      Number(cd.spX) + Number(cd.hpMaxOffsetX),
      Number(cd.spY) + Number(cd.hpMaxOffsetY),
      Number(cd.hpMaxScale),
      Number(cd.hpMaxDigitAdvance),
      STATS_MEAS.colors.white,
    );
    const spLbl = campFrames[Number(cd.spLabelSpriteIndex)];
    if (spLbl) drawSprite(mainBatch, spLbl, { x: Number(cd.spLabelX), y: Number(cd.spLabelY), scaleX: Number(cd.hpLabelScale), scaleY: Number(cd.hpLabelScale), angleDeg: C.detailRotationDeg, color: LINEAR_SP_YELLOW });
    if (uLine) drawSprite(mainBatch, uLine, { x: Number(cd.spLabelX), y: Number(cd.spLabelY) - Number(cd.underlineOffsetY), scaleX: Number(cd.underlineScaleX), scaleY: Number(cd.underlineScaleY), angleDeg: C.detailRotationDeg, color: LINEAR_SP_YELLOW });

    const nextExpLbl = campFrames[Number(cd.nextExpLabelSpriteIndex)];
    if (nextExpLbl) drawSprite(mainBatch, nextExpLbl, { x: Number(cd.nextExpLabelX), y: Number(cd.nextExpLabelY), scaleX: Number(cd.nextExpLabelScale), scaleY: Number(cd.nextExpLabelScale), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.white });
    drawDigitString(
      mainBatch,
      campFrames,
      member.nextExp,
      Number(cd.hpDigitStartIndex),
      Number(cd.nextExpValueX),
      Number(cd.nextExpValueY),
      Number(cd.nextExpValueScale),
      Number(cd.nextExpDigitAdvance),
      STATS_MEAS.colors.white,
      Number(cd.nextExpCommaIndex),
      Number(cd.nextExpCommaAdvance),
      Number(cd.nextExpCommaOffsetY ?? 0),
      -C.bannerSlopeTan,
    );

    if (cancelExitFrame !== null && frame >= cancelExitFrame) {
      const outT = evaluateAnimFrames(
        String(statusParams.StatDetailPanelSlideAnimType ?? 'EOneAnimType::CurveUp2'),
        frame - cancelExitFrame,
        0,
        Number(statusParams.StatDetailBgNumSlideOutFrame ?? 1),
      );
      if (outT > 0) {
        const wipeMat = makeMat([
          STATS_MEAS.colors.detailGreyOverlay[0],
          STATS_MEAS.colors.detailGreyOverlay[1],
          STATS_MEAS.colors.detailGreyOverlay[2],
          outT,
        ]);
        overlayPolyScene.add(createMesh2D(createRectGeometry(0, 0, meta.logicalWidth, meta.logicalHeight), wipeMat, 0, 0, 0));
      }
    }

    // Rotated Persona row + Attack Type + Attack/Defense (all dark-on-light against white card)
    const snap = resolvePersonaSnapshot(member, true, false);
    const arcIdx = Number(cd.arcanaSpriteStartIndex) + Math.max(0, snap.race - 1);
    const arcSpr = campFrames[arcIdx];
    if (arcSpr) drawSprite(rotBatch, arcSpr, { x: Number(cd.arcanaX), y: Number(cd.arcanaY), scaleX: Number(cd.arcanaScale), scaleY: Number(cd.arcanaScale), color: STATS_MEAS.colors.black });
    const pLvSpr = campFrames[Number(cd.personaLvSpriteIndex)];
    if (pLvSpr) drawSprite(rotBatch, pLvSpr, { x: Number(cd.personaLvX), y: Number(cd.personaLvY), scaleX: Number(cd.personaLvScale), scaleY: Number(cd.personaLvScale), color: STATS_MEAS.colors.black });
    drawDigitString(rotBatch, campFrames, snap.level, Number(cd.hpDigitStartIndex), Number(cd.personaLvDigitX), Number(cd.personaLvDigitY), Number(cd.personaLvDigitScale), Number(cd.nextExpDigitAdvance), STATS_MEAS.colors.black);
    addTextQuad(rotGroup, `cd:pname:${snap.personaId}`, () => buildDirectTextRun(snap.name, FONT_ID_SKIP, Number(cd.personaNameFontSize)), STATS_MEAS.colors.black, Number(cd.personaNameX), Number(cd.personaNameY), infoAlpha);

    const atkIcons = cd.attackTypeIconSprites as Record<string, number>;
    const atkIconIdx = atkIcons[member.attackTypeId];
    const atkIconSpr = atkIconIdx !== undefined ? campFrames[atkIconIdx] : campFrames[Number(cd.attackTypeDashSpriteIndex)];
    if (atkIconSpr) drawSprite(rotBatch, atkIconSpr, { x: Number(cd.attackTypeIconX), y: Number(cd.attackTypeIconY), scaleX: Number(cd.attackTypeIconScale), scaleY: Number(cd.attackTypeIconScale), color: LINEAR_ATK_ICON_TINT });
    const atkHdr = campFrames[Number(cd.attackTypeLabelSpriteIndex)];
    if (atkHdr) drawSprite(rotBatch, atkHdr, { x: Number(cd.attackTypeHeaderX), y: Number(cd.attackTypeHeaderY), scaleX: Number(cd.attackTypeHeaderScale), scaleY: Number(cd.attackTypeHeaderScale), color: STATS_MEAS.colors.black });
    const atkTextColor = (cd.attackTypeTextColor as RgbaTuple | undefined) ?? STATS_MEAS.colors.black;
    addTextQuad(rotGroup, `cd:atype:${member.characterId}`, () => buildDirectTextRun(member.attackTypeName, FONT_ID_SKIP, Number(cd.attackTypeTextFontSize)), atkTextColor, Number(cd.attackTypeTextX), Number(cd.attackTypeTextY), infoAlpha);

    const atkWord = campFrames[Number(cd.attackWordSpriteIndex)];
    const defWord = campFrames[Number(cd.defenseWordSpriteIndex)];
    const dotWord = campFrames[Number(cd.dotSpriteIndex)];
    if (atkWord) drawSprite(rotBatch, atkWord, { x: Number(cd.attackWordX), y: Number(cd.statRowY), scaleX: Number(cd.statWordScale), scaleY: Number(cd.statWordScale), color: STATS_MEAS.colors.black });
    if (dotWord) drawSprite(rotBatch, dotWord, { x: Number(cd.attackDotX), y: Number(cd.statRowY), scaleX: Number(cd.statWordScale), scaleY: Number(cd.statWordScale), color: STATS_MEAS.colors.black });
    if (member.attack > 0) {
      drawDigitString(rotBatch, campFrames, member.attack, Number(cd.statDigitStartIndex), Number(cd.attackValX), Number(cd.statRowY), Number(cd.statDigitScale), Number(cd.statDigitAdvance), STATS_MEAS.colors.black);
    } else {
      const dashSpr = campFrames[Number(cd.attackTypeDashSpriteIndex)];
      if (dashSpr) drawSprite(rotBatch, dashSpr, { x: Number(cd.attackValX), y: Number(cd.statRowY), scaleX: Number(cd.statWordScale), scaleY: Number(cd.statWordScale), color: STATS_MEAS.colors.black });
    }
    if (defWord) drawSprite(rotBatch, defWord, { x: Number(cd.defenseWordX), y: Number(cd.statRowY), scaleX: Number(cd.statWordScale), scaleY: Number(cd.statWordScale), color: STATS_MEAS.colors.black });
    if (dotWord) drawSprite(rotBatch, dotWord, { x: Number(cd.defenseDotX), y: Number(cd.statRowY), scaleX: Number(cd.statWordScale), scaleY: Number(cd.statWordScale), color: STATS_MEAS.colors.black });
    drawDigitString(rotBatch, campFrames, member.defense, Number(cd.statDigitStartIndex), Number(cd.defenseValX), Number(cd.statRowY), Number(cd.statDigitScale), Number(cd.statDigitAdvance), STATS_MEAS.colors.black);

    if (!overlaySocialStats) {
      const roleMap = cd.roleBadgeSprites as Record<string, number>;
      const roleSpr = campFrames[roleMap[member.roleId] ?? roleMap.ROLE_PARTY];
      if (roleSpr) {
        drawSprite(overlayBatch, roleSpr, {
          x: Number(cd.roleBadgeX),
          y: Number(cd.roleBadgeY),
          scaleX: Number(cd.roleBadgeScale),
          scaleY: Number(cd.roleBadgeScale),
          angleDeg: Number(cd.roleBadgeAngleDeg),
          color: STATS_MEAS.colors.white,
        });
      }

      const gd = cd.guide as Record<string, number>;
      drawKeyHelpBar(
        guideBatch,
        [
          { button: 'Y', label: 'stats', action: 'detail' },
          { button: 'A', label: 'back', action: 'cancel' },
        ],
        { y: gd.keyhelpY, rightX: meta.logicalWidth - gd.keyhelpRightMargin, color: STATS_MEAS.colors.white },
      );
    }
  }

  function renderTheurgy(frame: number): void {
    const th = STATS_MEAS.theurgy as Record<string, unknown>;
    const member = partyMembers[selectedPartyIndex] ?? partyMembers[0];
    const entries = resolveCharacterTheurgies(member.characterId);
    const active = entries[Math.min(selectedTheurgyIndex, Math.max(0, entries.length - 1))] ?? entries[0];

    theurgiaBgMesh.visible = false;
    personaBgMesh.visible = false;

    // Right dark panel & left portrait mask
    const rightDarkPoly = th.leftDarkPanelPolygon as number[];
    const maskPoly = (th.portraitMaskPolygon as number[] | undefined) ?? rightDarkPoly;
    underPolyScene.add(createMesh2D(createPolygonGeometry(rightDarkPoly), darkPanelMat, 0, 0, 0));
    portraitMaskScene.add(createMesh2D(createPolygonGeometry(maskPoly), whiteMat, 0, 0, 0));

    const shadowUrl = assets[resolveStatusTextureKey('Shadow', member.characterId)];
    const charUrl = assets[resolveStatusTextureKey('Character', member.characterId)];
    addPortraitQuad(
      shadowUrl ? resolveUiTexture(shadowUrl) : null,
      Number(th.portraitX) + Number(th.shadowOffsetX),
      Number(th.portraitY) + Number(th.shadowOffsetY),
      Number(th.portraitScale),
      STATS_MEAS.colors.partyThemeColors[member.characterId] ?? STATS_MEAS.colors.charaShadowTint,
    );
    addPortraitQuad(
      charUrl ? resolveUiTexture(charUrl) : null,
      Number(th.portraitX),
      Number(th.portraitY),
      Number(th.portraitScale) * C.half,
      STATS_MEAS.colors.white,
    );

    // Top nav + character full name
    const tn = th.topNav as Record<string, number>;
    drawNavChevronPair(
      mainBatch,
      campFrames,
      STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      STATS_MEAS.partyList.topBanner.leftArrowOutlineIndex ?? STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      tn.leftArrowX,
      tn.leftArrowY,
      tn.rightArrowX,
      tn.rightArrowY,
      tn.leftArrowScale,
      STATS_MEAS.colors.selectedRed,
      STATS_MEAS.colors.white,
    );
    const cdTopNav = (STATS_MEAS.characterDetail as Record<string, unknown>).topNav as Record<string, number>;
    drawPlatformBadge(mainBatch, 'LB', tn.lX, tn.lY, cdTopNav.bumperScale, C.detailRotationDeg);
    drawPlatformBadge(mainBatch, 'RB', tn.rX, tn.rY, cdTopNav.bumperScale, C.detailRotationDeg);
    addTextQuad(textScene, `th:full:${member.characterId}`, () => buildDirectTextRun(member.fullName, FONT_ID_SKIP, tn.nameFontSize), STATS_MEAS.colors.white, tn.nameX, tn.nameY, 1, C.detailRotationDeg);
    drawTopDots(mainBatch, tn.dotsStartX, tn.dotsStartY, tn.dotsPitchX, tn.dotsPitchY, cdTopNav.dotSpriteIndex, cdTopNav.dotActiveSpriteIndex, cdTopNav.dotScale);

    // Personality section (bottom left)
    const ps = th.personality as Record<string, unknown>;
    const persSpr = theurgiaFrames[Number(ps.headerSpriteIndex)];
    if (persSpr) drawSprite(overlayBatch, persSpr, { x: Number(ps.headerX), y: Number(ps.headerY), scaleX: Number(ps.headerScale), scaleY: Number(ps.headerScale), angleDeg: Number(ps.headerAngleDeg), color: STATS_MEAS.colors.black });
    addPlgMesh(overlayPlgScene, plg.PLG_UI_Camp_Theurgia.shapes, String(ps.sparkleShapeName), STATS_MEAS.colors.selectedRed, Number(ps.sparkle1X), Number(ps.sparkle1Y), Number(ps.sparkle1Scale));
    addPlgMesh(overlayPlgScene, plg.PLG_UI_Camp_Theurgia.shapes, String(ps.sparkleShapeName), STATS_MEAS.colors.selectedRed, Number(ps.sparkle2X), Number(ps.sparkle2Y), Number(ps.sparkle2Scale));
    if (active) {
      addTextQuad(
        textScene,
        `th:flavor:${member.characterId}`,
        () => wrapGlyphRun(buildDirectTextRun(active.flavorText, FONT_ID_SKIP, Number(ps.flavorFontSize)), Number(ps.flavorMaxWidth), Number(ps.flavorLineHeight)),
        STATS_MEAS.colors.white,
        Number(ps.flavorX),
        Number(ps.flavorY),
      );
      addTextQuad(
        textScene,
        `th:charskill:${member.characterId}`,
        () => buildDirectTextRun(active.characteristicName, FONT_ID_SKIP, Number(ps.charSkillFontSize)),
        STATS_MEAS.colors.white,
        Number(ps.charSkillX),
        Number(ps.charSkillY),
      );
    }

    // STATS ZR pill
    const sp = th.statsPill as Record<string, number>;
    const cdSub = (STATS_MEAS.characterDetail as Record<string, unknown>).subTabs as Record<string, number>;
    const pillSpr = campFrames[cdSub.pillSpriteIndex];
    if (pillSpr) drawSprite(mainBatch, pillSpr, { x: sp.pillX, y: sp.pillY, scaleX: cdSub.pillScaleX, scaleY: cdSub.pillScaleY, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.theurgiaPillNavy });
    const statsWord = theurgiaFrames[sp.wordSpriteIndex];
    if (statsWord) drawSprite(mainBatch, statsWord, { x: sp.wordX, y: sp.wordY, scaleX: sp.wordScale, scaleY: sp.wordScale, color: STATS_MEAS.colors.white });
    drawPlatformBadge(mainBatch, 'RT', sp.zrX, sp.zrY, sp.badgeScale, C.detailRotationDeg);

    // Right white card + THEURGY watermark + SEES number + Theurgy card
    const rc = th.rightCard as Record<string, unknown>;
    midPolyScene.add(createMesh2D(createPolygonGeometry(th.rightWhiteCardPolygon as number[]), whiteMat, 0, 0, 0));
    midPolyScene.add(createMesh2D(createPolygonGeometry(th.redTopLinePolygon as number[]), redMat, 0, 0, 0));
    midPolyScene.add(createMesh2D(createPolygonGeometry(rc.blackStripPolygon as number[]), blackMat, 0, 0, 0));
    addPlgMesh(midPlgScene, plg.PLG_UI_Camp_Theurgia.shapes, String(rc.watermarkShapeName), STATS_MEAS.colors.theurgiaWatermarkGrey, Number(rc.watermarkX), Number(rc.watermarkY), Number(rc.watermarkScale), C.detailRotationDeg);
    addPlgMesh(midPlgScene, plg.PLG_UI_Camp.shapes, `Status_${member.seesNumber}`, STATS_MEAS.colors.black, Number(rc.seesNumberX), Number(rc.seesNumberY), Number(rc.seesNumberScale), C.detailRotationDeg);

    if (active) {
      const cx = Number(rc.cardX);
      const cy = Number(rc.cardY);
      const cs = Number(rc.cardScale);
      const cardBorder = theurgiaFrames[Number(rc.cardBorderSpriteIndex)];
      const cbScale = cs * Number(rc.cardBorderScale ?? 1);
      if (cardBorder) drawSprite(overlayBatch, cardBorder, { x: cx, y: cy, scaleX: cbScale, scaleY: cbScale, originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });
      const cardBg = theurgiaFrames[Number(rc.cardBgSpriteIndex)];
      if (cardBg) drawSprite(overlayBatch, cardBg, { x: cx, y: cy, scaleX: cs, scaleY: cs, originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });
      const stripeIdx = STATS_MEAS.characterMap.theurgiaAttrStripes[String(active.attr)];
      const stripeSpr = stripeIdx !== undefined ? theurgiaFrames[stripeIdx] : undefined;
      if (stripeSpr) drawSprite(overlayBatch, stripeSpr, { x: cx, y: cy, scaleX: cs * 2, scaleY: cs * 2, originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });
      const silSpr = theurgiaFrames[active.silhouetteSpriteIndex];
      if (silSpr) drawSprite(overlayBatch, silSpr, { x: cx, y: cy, scaleX: cs, scaleY: cs, originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });
      const cardFrame = theurgiaFrames[Number(rc.cardFrameSpriteIndex)];
      if (cardFrame) drawSprite(overlayBatch, cardFrame, { x: cx, y: cy, scaleX: cs, scaleY: cs, originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });

      if (entries.length > 1) {
        const arrSpr = theurgiaFrames[Number(rc.leftArrowSpriteIndex)];
        if (arrSpr) {
          drawSprite(overlayBatch, arrSpr, { x: Number(rc.leftArrowX), y: Number(rc.leftArrowY), scaleX: Number(rc.arrowScale), scaleY: Number(rc.arrowScale), originX: C.half, originY: C.half, color: STATS_MEAS.colors.white });
          drawSprite(overlayBatch, arrSpr, { x: Number(rc.rightArrowX), y: Number(rc.rightArrowY), scaleX: Number(rc.arrowScale), scaleY: Number(rc.arrowScale), originX: C.half, originY: C.half, angleDeg: C.halfAngleDeg, color: STATS_MEAS.colors.white });
        }
      }

      addTextQuad(textScene, `th:skill:${active.skillId}`, () => buildDirectTextRun(active.name, FONT_ID_SKIP, Number(rc.skillNameFontSize)), STATS_MEAS.colors.black, Number(rc.skillNameX), Number(rc.skillNameY));
      const iPill = theurgiaFrames[Number(rc.infoPillSpriteIndex)];
      const iWord = theurgiaFrames[Number(rc.infoWordSpriteIndex)];
      if (iPill) drawSprite(overlayBatch, iPill, { x: Number(rc.infoX), y: Number(rc.infoY), scaleX: Number(rc.infoScale), scaleY: Number(rc.infoScale), originX: C.half, originY: C.half, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.black });
      if (iWord) drawSprite(overlayBatch, iWord, { x: Number(rc.infoX), y: Number(rc.infoY), scaleX: Number(rc.infoScale), scaleY: Number(rc.infoScale), originX: C.half, originY: C.half, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.white });
      addTextQuad(
        textScene,
        `th:desc:${active.skillId}`,
        () => wrapGlyphRun(buildDirectTextRun(active.description, FONT_ID_SKIP, Number(rc.descFontSize)), Number(rc.descMaxWidth), Number(rc.descLineHeight)),
        STATS_MEAS.colors.black,
        Number(rc.descX),
        Number(rc.descY),
      );
    }

    const gd = th.guide as Record<string, number>;
    const pSpr = theurgiaFrames[gd.promptSpriteIndex];
    if (pSpr) drawSprite(guideBatch, pSpr, { x: gd.promptX, y: gd.promptY, scaleX: gd.promptScale, scaleY: gd.promptScale, color: STATS_MEAS.colors.white });
    const gLbl = campFrames[gd.labelSpriteIndex];
    if (gLbl) drawSprite(guideBatch, gLbl, { x: gd.labelX, y: gd.labelY, scaleX: gd.labelScale, scaleY: gd.labelScale, color: STATS_MEAS.colors.white });
    const gLine = campFrames[gd.lineSpriteIndex];
    if (gLine) drawSprite(guideBatch, gLine, { x: gd.lineX, y: gd.lineY, scaleX: gd.lineScaleX, scaleY: gd.lineScaleY, color: STATS_MEAS.colors.white });
    drawKeyHelpBar(guideBatch, [{ button: 'A', label: 'back' }], { y: gd.keyhelpY, rightX: meta.logicalWidth - gd.keyhelpRightMargin, color: STATS_MEAS.colors.white });
  }

  function renderPersonaDetail(frame: number): void {
    const pd = pdMeas;
    const member = partyMembers[selectedPartyIndex] ?? partyMembers[0];
    const snap = resolvePersonaSnapshot(member, personaShowBackground, personaViewAffinities);

    theurgiaBgMesh.visible = false;
    personaBgMesh.visible = personaShowBackground;
    if (personaBgMat.uniforms.u_Time) {
      personaBgMat.uniforms.u_Time.value = (frame - screenEnterFrame) / meta.fps;
    }
    if (personaBgMat.uniforms.u_Alpha) {
      personaBgMat.uniforms.u_Alpha.value = 1;
    }
    if (personaBgMat.uniforms.u_RectScale) {
      personaBgMat.uniforms.u_RectScale.value = 1;
    }

    // 3D Persona on right
    if (personaStage && loadedPersonaId === snap.personaId) {
      personaBlitMat.uniforms.uTex.value = personaStage.render(frame);
      heroScene.add(personaBlitMesh);
    }

    // Top white banner + red top line + blue mid strip
    underPolyScene.add(createMesh2D(createPolygonGeometry(pd.topBannerPolygon as number[]), whiteMat, 0, 0, 0));
    underPolyScene.add(createMesh2D(createPolygonGeometry(pd.redTopLinePolygon as number[]), redMat, 0, 0, 0));
    underPolyScene.add(createMesh2D(createPolygonGeometry(pd.midBlueStripPolygon as number[]), personaBlueStripMat, 0, 0, 0));

    const hdr = pd.topHeader as Record<string, number>;
    addTextQuad(textScene, `pd:player:${member.characterId}`, () => buildDirectTextRun(member.fullName, FONT_ID_SKIP, hdr.playerNameFontSize), STATS_MEAS.colors.statBlue, hdr.playerNameX, hdr.playerNameY, 1, C.detailRotationDeg);
    drawNavChevronPair(
      mainBatch,
      campFrames,
      STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      STATS_MEAS.partyList.topBanner.leftArrowOutlineIndex ?? STATS_MEAS.partyList.topBanner.leftArrowSpriteIndex,
      hdr.leftArrowX,
      hdr.leftArrowY,
      hdr.rightArrowX,
      hdr.rightArrowY,
      hdr.leftArrowScale,
      STATS_MEAS.colors.selectedRed,
      STATS_MEAS.colors.white,
    );
    drawPlatformBadge(mainBatch, 'LB', hdr.lX, hdr.lY, hdr.bumperScale, C.detailRotationDeg);
    drawPlatformBadge(mainBatch, 'RB', hdr.rX, hdr.rY, hdr.bumperScale, C.detailRotationDeg);

    const arcCap = campFrames[hdr.arcanaCaptionSpriteIndex];
    if (arcCap) drawSprite(mainBatch, arcCap, { x: hdr.arcanaCaptionX, y: hdr.arcanaCaptionY, scaleX: hdr.arcanaCaptionScale, scaleY: hdr.arcanaCaptionScale, angleDeg: C.detailRotationDeg, color: LINEAR_ARCANA_GREY });
    const arcSpr = campFrames[hdr.arcanaSpriteStartIndex + Math.max(0, snap.race - 1)];
    if (arcSpr) drawSprite(mainBatch, arcSpr, { x: hdr.arcanaX, y: hdr.arcanaY, scaleX: hdr.arcanaScale, scaleY: hdr.arcanaScale, angleDeg: C.detailRotationDeg, color: LINEAR_ARCANA_GREY });

    addTextQuad(textScene, `pd:pname:${snap.personaId}`, () => buildDirectTextRun(snap.name, FONT_ID_SKIP, hdr.personaNameFontSize), STATS_MEAS.colors.black, hdr.personaNameX, hdr.personaNameY, 1, C.detailRotationDeg);

    const lvSpr = campFrames[hdr.lvSpriteIndex];
    if (lvSpr) drawSprite(mainBatch, lvSpr, { x: hdr.lvX, y: hdr.lvY, scaleX: hdr.lvScale, scaleY: hdr.lvScale, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.black });
    drawDigitString(mainBatch, campFrames, snap.level, hdr.digitStartIndex, hdr.lvDigitX, hdr.lvDigitY, hdr.lvDigitScale, hdr.lvDigitAdvance, STATS_MEAS.colors.black);

    const nextSpr = campFrames[hdr.nextSpriteIndex];
    const expSpr = campFrames[hdr.expSpriteIndex];
    if (nextSpr) drawSprite(mainBatch, nextSpr, { x: hdr.nextX, y: hdr.nextY, scaleX: hdr.nextExpLabelScale, scaleY: hdr.nextExpLabelScale, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.black });
    if (expSpr) drawSprite(mainBatch, expSpr, { x: hdr.expX, y: hdr.expY, scaleX: hdr.nextExpLabelScale, scaleY: hdr.nextExpLabelScale, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.black });
    drawDigitString(mainBatch, campFrames, snap.nextExp, hdr.digitStartIndex, hdr.nextExpValX, hdr.nextExpValY, hdr.nextExpValScale, hdr.nextExpDigitAdvance, STATS_MEAS.colors.black, hdr.nextExpCommaIndex, hdr.nextExpCommaAdvance, Number(hdr.nextExpCommaOffsetY ?? 0));

    // 9 Affinities
    const af = pd.affinities as Record<string, number>;
    const affSpriteMap: Record<AffinityKind, number> = {
      neutral: af.neutralSpriteIndex,
      weak: af.weakSpriteIndex,
      res: af.resSpriteIndex,
      repel: af.repelSpriteIndex,
      null: af.nullSpriteIndex,
      drain: af.resSpriteIndex,
    };
    for (let i = 0; i < snap.affinities.length; i += 1) {
      const ix = af.startX + i * af.pitchX;
      const iy = af.startY + i * af.pitchPitchY;
      const iconSpr = campFrames[af.iconSpriteStartIndex + i];
      if (iconSpr) {
        drawSprite(mainBatch, iconSpr, { x: ix, y: iy, scaleX: af.iconScale, scaleY: af.iconScale, color: STATS_MEAS.colors.white });
      }
      const badgeSpr = campFrames[affSpriteMap[snap.affinities[i]]];
      if (badgeSpr) {
        drawSprite(mainBatch, badgeSpr, { x: ix + af.badgeOffsetX, y: iy + af.badgeOffsetY, scaleX: af.badgeScale, scaleY: af.badgeScale, color: STATS_MEAS.colors.white });
      }
    }

    // Bottom-left skill panel (8 slots + Next Skill)
    const sk = pd.skillPanel as Record<string, number>;
    midPolyScene.add(createMesh2D(createRectGeometry(sk.boxX, sk.boxY, sk.boxW, sk.boxH), personaNavyMat, 0, 0, 0));
    const halfSlots = Math.floor(C.personaSkillSlots / 2);
    for (let s = 0; s < C.personaSkillSlots; s += 1) {
      const col = Math.floor(s / halfSlots);
      const row = s % halfSlots;
      const rx = col === 0 ? sk.col0X : sk.col1X;
      const ry = sk.rowStartY + row * sk.rowPitchY;
      midPolyScene.add(createMesh2D(createRectGeometry(rx, ry, sk.rowW, sk.rowH), personaRowMat, 0, 0, 0));
      const skill = snap.skills[s];
      if (skill) {
        const iconSpr = campFrames[af.iconSpriteStartIndex + (skill.attr < C.personaAffinityCount ? skill.attr : C.personaAffinityCount - 1)];
        if (iconSpr) drawSprite(overlayBatch, iconSpr, { x: rx + sk.iconOffsetX, y: ry + sk.iconOffsetY, scaleX: sk.iconScale, scaleY: sk.iconScale, color: STATS_MEAS.colors.white });
        addTextQuad(textScene, `pd:sk:${skill.skillId}`, () => buildDirectTextRun(skill.name, FONT_ID_SKIP, sk.nameFontSize), STATS_MEAS.colors.white, rx + sk.nameOffsetX, ry + sk.nameOffsetY);
      } else {
        const noneSpr = campFrames[sk.noneSpriteIndex];
        if (noneSpr) drawSprite(overlayBatch, noneSpr, { x: rx + sk.nameOffsetX, y: ry + sk.nameOffsetY, scaleX: sk.nextSkillLvScale, scaleY: sk.nextSkillLvScale, color: LINEAR_ARCANA_GREY });
      }
    }

    const nsLbl = campFrames[sk.nextSkillLabelSpriteIndex];
    if (nsLbl) drawSprite(overlayBatch, nsLbl, { x: sk.nextSkillLabelX, y: sk.nextSkillLabelY, scaleX: sk.nextSkillLabelScale, scaleY: sk.nextSkillLabelScale, angleDeg: C.detailRotationDeg, color: LINEAR_NEXT_BLUE });
    if (snap.nextSkill) {
      if (lvSpr) drawSprite(overlayBatch, lvSpr, { x: sk.nextSkillLvX, y: sk.nextSkillLvY, scaleX: sk.nextSkillLvScale, scaleY: sk.nextSkillLvScale, angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.white });
      drawDigitString(overlayBatch, campFrames, snap.nextSkill.level, hdr.digitStartIndex, sk.nextSkillLvX + sk.nextSkillLvScale * sk.nameFontSize * 2, sk.nextSkillLvY - C.maxSocialRank, sk.nextSkillLvScale, hdr.lvDigitAdvance * sk.nextSkillLvScale, STATS_MEAS.colors.white);
      const nsIcon = campFrames[af.iconSpriteStartIndex + (snap.nextSkill.attr < C.personaAffinityCount ? snap.nextSkill.attr : 0)];
      if (nsIcon) drawSprite(overlayBatch, nsIcon, { x: sk.nextSkillIconX, y: sk.nextSkillIconY, scaleX: sk.iconScale, scaleY: sk.iconScale, color: STATS_MEAS.colors.white });
      addTextQuad(textScene, `pd:ns:${snap.nextSkill.skillId}`, () => buildDirectTextRun(snap.nextSkill!.name, FONT_ID_SKIP, sk.nameFontSize), STATS_MEAS.colors.white, sk.nextSkillNameX, sk.nextSkillNameY);
      const qSpr = campFrames[sk.qMarkSpriteIndex];
      if (qSpr) {
        for (let q = 0; q < sk.qMarkCount; q += 1) {
          drawSprite(overlayBatch, qSpr, { x: sk.qMarkStartX + q * sk.qMarkAdvance, y: sk.qMarkY, scaleX: sk.qMarkScale, scaleY: sk.qMarkScale, color: LINEAR_NEXT_BLUE });
        }
      }
    }

    // Rotated St/Ma/En/Ag/Lu bars on bottom right
    const sb = pd.statsBox as Record<string, number>;
    rotGroup.position.set(sb.originX, sb.originY, 0);
    rotGroup.rotation.z = THREE.MathUtils.degToRad(C.detailRotationDeg);
    const statVals = [snap.stats.st, snap.stats.ma, snap.stats.en, snap.stats.ag, snap.stats.lu];
    for (let i = 0; i < statVals.length; i += 1) {
      const sy = i * sb.rowPitchY;
      const lblSpr = campFrames[sb.labelStartSpriteIndex + i];
      if (lblSpr) drawSprite(rotBatch, lblSpr, { x: sb.labelX, y: sy, scaleX: sb.labelScale, scaleY: sb.labelScale, color: STATS_MEAS.colors.white });
      drawDigitString(rotBatch, campFrames, statVals[i], hdr.digitStartIndex, sb.valX, sy, sb.valScale, sb.valAdvance, STATS_MEAS.colors.white);
      rotGroup.add(createMesh2D(createRectGeometry(sb.barX, sy + sb.barY, sb.barW, sb.barH), statBarBgMat, 0, 0, 0));
      const fillW = Math.min(1, statVals[i] / C.maxPersonaStat) * sb.barW;
      rotGroup.add(createMesh2D(createRectGeometry(sb.barX, sy + sb.barY, fillW, sb.barH), statBarFillMat, 0, 0, 0));
    }

    const gd = pd.guide as Record<string, number>;
    drawPersonaDetailKeyHelp(gd);
  }

  function renderSocialStats(frame: number): void {
    // Character detail remains visible on the top-left behind the Social Stats overlay
    renderCharacterDetail(frame, true);
    const ss = STATS_MEAS.socialStats as Record<string, unknown>;
    const snap = resolveSocialStatsSnapshot();

    overlayPolyScene.add(createMesh2D(createPolygonGeometry(ss.overlayPolygon as number[]), socialBgMat, 0, 0, 0));
    addPlgMesh(
      overlayPlgScene,
      plg.PLG_UI_Camp.shapes,
      String(ss.titlePlgName),
      STATS_MEAS.colors.white,
      Number(ss.titleX),
      Number(ss.titleY),
      Number(ss.titleScale),
      Number(ss.titleAngleDeg),
    );

    const drawBubble = (
      item: StatsSocialSnapshot['charm'],
      cfg: Record<string, unknown>,
      circleMat: THREE.MeshBasicMaterial,
      key: string,
    ): void => {
      const cx = Number(cfg.cx);
      const cy = Number(cfg.cy);
      const radius = Number(cfg.radius);
      overlayPolyScene.add(createMesh2D(createCircleGeometry(cx, cy, radius), circleMat, 0, 0, 0));
      addPlgMesh(overlayPlgScene, plg.PLG_UI_Camp.shapes, String(cfg.outerRingShape), STATS_MEAS.colors.socialRingTint, cx, cy, Number(cfg.outerRingScale));
      addPlgMesh(overlayPlgScene, plg.PLG_UI_Camp.shapes, `${String(ss.rankDigitPlgPrefix)}${item.rank}`, STATS_MEAS.colors.white, Number(cfg.digitX), Number(cfg.digitY), Number(cfg.digitScale), C.detailRotationDeg, 1, true);
      const nameSpr = campFrames[Number(cfg.nameSpriteIndex)];
      if (nameSpr) drawSprite(overlayBatch, nameSpr, { x: Number(cfg.nameX), y: Number(cfg.nameY), scaleX: Number(cfg.nameScale), scaleY: Number(cfg.nameScale), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.white });
      if (item.isMax) {
        const charmCfg = ss.charm as Record<string, unknown>;
        const maxSpr = campFrames[Number(charmCfg.maxSpriteIndex)];
        if (maxSpr) drawSprite(overlayBatch, maxSpr, { x: Number(cfg.maxX), y: Number(cfg.maxY), scaleX: Number(charmCfg.maxScale), scaleY: Number(charmCfg.maxScale), angleDeg: C.detailRotationDeg, color: STATS_MEAS.colors.white });
      }
      overlayPolyScene.add(createMesh2D(createRectGeometry(Number(cfg.pillX), Number(cfg.pillY), Number(cfg.pillW), Number(cfg.pillH)), blackMat, 0, 0, 0));
      const iconSpr = campFrames[Number(cfg.iconSpriteIndex)];
      if (iconSpr) drawSprite(overlayBatch, iconSpr, { x: Number(cfg.iconX), y: Number(cfg.iconY), scaleX: Number(cfg.iconScale), scaleY: Number(cfg.iconScale), color: STATS_MEAS.colors.white });
      addTextQuad(textScene, `ss:title:${key}:${item.rank}`, () => buildDirectTextRun(item.title, FONT_ID_SKIP, Number(cfg.rankTitleFontSize)), STATS_MEAS.colors.white, Number(cfg.rankTitleX), Number(cfg.rankTitleY));
    };

    drawBubble(snap.charm, ss.charm as Record<string, unknown>, charmCircleMat, 'charm');
    drawBubble(snap.courage, ss.courage as Record<string, unknown>, courageCircleMat, 'courage');
    drawBubble(snap.academics, ss.academics as Record<string, unknown>, academicsCircleMat, 'academics');

    const triSpr = campFrames[Number(ss.centerTriSpriteIndex)];
    const triGlowSpr = campFrames[Number(ss.centerTriSpriteIndex) + 1];
    for (const sp of [triSpr, triGlowSpr]) {
      if (sp) {
        drawSprite(overlayBatch, sp, {
          x: Number(ss.centerTriX),
          y: Number(ss.centerTriY),
          scaleX: Number(ss.centerTriScale),
          scaleY: Number(ss.centerTriScale),
          originX: C.half,
          originY: C.half,
          color: STATS_MEAS.colors.white,
        });
      }
    }

    const gd = ss.guide as Record<string, number>;
    drawKeyHelpBar(guideBatch, [{ button: 'A', label: 'back' }], { y: gd.keyhelpY, rightX: meta.logicalWidth - gd.keyhelpRightMargin, color: STATS_MEAS.colors.white });
  }

  function setContext(app: P3RApp): void {
    appRef = app;
    unsubFsmTransition?.();
    unsubFsmTransition = app.fsm.onTransition((ev) => {
      if (ev.from.screenId === 'stats' && ev.to.screenId === 'stats') {
        subTabEnterFrame = ev.to.frame;
        if (ev.to.subStateId === 'stats.personaDetail') {
          void ensurePersonaStageForActive();
        }
        if (ev.to.subStateId === 'stats.partyOrder') {
          partyOrderCursor = 0;
          partyOrderSwapSource = null;
        }
      }
    });
    ensurePipeline();
  }

  async function preload(subStateId: SubStateId): Promise<void> {
    ensurePipeline();
    const tasks: Promise<unknown>[] = [
      backdrop?.preload() ?? Promise.resolve(),
      ensureUiTextures(),
    ];
    if (subStateId === 'stats.partyList' || subStateId === 'stats.partyOrder') {
      tasks.push(ensureHeroStageReady());
    }
    if (subStateId === 'stats.personaDetail') {
      tasks.push(ensurePersonaStageForActive());
    }
    await Promise.all(tasks);
    if (heroStage && appRef && (subStateId === 'stats.partyList' || subStateId === 'stats.partyOrder')) {
      const target = resolveHeroAnimForFrame(appRef.clock.frame);
      currentHeroAnim = target.animId;
      await heroStage.play(target.animId, target.startFrame);
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const sub = (appRef?.fsm.state().subStateId ?? 'stats.partyList') as StatsSubState;
    const pl = STATS_MEAS.partyList;

    if (sub === 'stats.partyList' || sub === 'stats.partyOrder') {
      if (sub === 'stats.partyList') {
        const tb = pl.topBanner;
        hitRegions.addRect(
          'stats-banner-open',
          tb.leftArrowX,
          tb.rightArrowY,
          tb.rightArrowX - tb.leftArrowX + tb.bumperFontSize,
          tb.lLabelY - tb.rightArrowY + tb.bumperFontSize,
          {
            onClick: () => {
              triggerScreenAction(appRef, onAction, 'confirm', frame);
              return true;
            },
          },
        );
      }

      for (let i = 0; i < partyMembers.length; i += 1) {
        const ry = pl.startY + i * pl.rowPitchY;
        hitRegions.addRect(`stats-party-${i}`, pl.startX, ry, pl.selectedBarRightTopX, pl.rowHeight, {
          onHover: () => {
            if (sub === 'stats.partyList') {
              if (selectedPartyIndex !== i) {
                selectedPartyIndex = i;
                selectedTheurgyIndex = 0;
                tabChangeFrame = frame;
              }
            } else {
              partyOrderCursor = i;
            }
            return true;
          },
          onClick: () => {
            if (sub === 'stats.partyList') {
              selectedPartyIndex = i;
              selectedTheurgyIndex = 0;
              tabChangeFrame = frame;
            } else {
              partyOrderCursor = i;
            }
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    const cd = STATS_MEAS.characterDetail as Record<string, unknown>;
    const tn = cd.topNav as Record<string, number>;

    if (sub === 'stats.characterDetail') {
      hitRegions.addRect(
        'stats-detail-prev-member',
        tn.leftArrowX,
        tn.rightArrowY,
        tn.dotsStartX - tn.leftArrowX,
        tn.lY - tn.rightArrowY + tn.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'stats-detail-next-member',
        tn.rX,
        tn.rightArrowY,
        tn.rightArrowX - tn.rX + tn.bumperFontSize,
        tn.rY - tn.rightArrowY + tn.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'nextTab', frame);
            return true;
          },
        },
      );

      const st = cd.subTabs as Record<string, number>;
      hitRegions.addRect('stats-subtab-theurgy', st.theurgyPillX, st.theurgyPillY, st.hitW, st.hitH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'prevSubTab', frame);
          return true;
        },
      });
      hitRegions.addRect('stats-subtab-persona', st.personaPillX, st.personaPillY, st.hitW, st.hitH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'nextSubTab', frame);
          return true;
        },
      });
      hitRegions.addRect('stats-subtab-social', st.socialPillX, st.socialPillY, st.hitW, st.hitH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'right', frame);
          return true;
        },
      });
      return;
    }

    if (sub === 'stats.theurgy') {
      const th = STATS_MEAS.theurgy as Record<string, unknown>;
      const thTn = th.topNav as Record<string, number>;
      const sp = th.statsPill as Record<string, number>;
      const rc = th.rightCard as Record<string, number>;
      const box = tn.bumperFontSize;

      hitRegions.addRect(
        'stats-theurgy-prev-member',
        thTn.leftArrowX,
        thTn.rightArrowY,
        thTn.dotsStartX - thTn.leftArrowX,
        thTn.lY - thTn.rightArrowY + thTn.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'stats-theurgy-next-member',
        thTn.rX,
        thTn.rightArrowY,
        thTn.rightArrowX - thTn.rX + thTn.bumperFontSize,
        thTn.rY - thTn.rightArrowY + thTn.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'nextTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect('stats-theurgy-back-stats', sp.pillX, sp.pillY, sp.hitW, sp.hitH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'nextSubTab', frame);
          return true;
        },
      });
      hitRegions.addRect('stats-theurgy-prev', rc.leftArrowX - box * C.half, rc.leftArrowY - box * C.half, box, box, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'left', frame);
          return true;
        },
      });
      hitRegions.addRect('stats-theurgy-next', rc.rightArrowX - box * C.half, rc.rightArrowY - box * C.half, box, box, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'right', frame);
          return true;
        },
      });
      return;
    }

    if (sub === 'stats.personaDetail') {
      const hdr = pdMeas.topHeader as Record<string, number>;
      hitRegions.addRect(
        'stats-pdetail-prev-member',
        hdr.leftArrowX,
        hdr.lY - hdr.bumperFontSize * C.half,
        hdr.lX - hdr.leftArrowX + hdr.bumperFontSize,
        hdr.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'stats-pdetail-next-member',
        hdr.rX - hdr.bumperFontSize * C.half,
        hdr.rightArrowY,
        hdr.rightArrowX - hdr.rX + hdr.bumperFontSize,
        hdr.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, onAction, 'nextTab', frame);
            return true;
          },
        },
      );
    }
  }

  function reset(): void {
    hitRegions.clear();
    partyMembers = buildInitialStatsParty();
    selectedPartyIndex = 0;
    selectedTheurgyIndex = 0;
    personaShowBackground = true;
    personaViewAffinities = false;
    partyOrderCursor = 0;
    partyOrderSwapSource = null;
    activeBattleOrder = [...fixture.unverifiedVisualDefaults['stats.partyOrder'].activeBattleOrder];
    campOpenFrame = C.campInStartFrame;
    screenEnterFrame = 0;
    tabChangeFrame = 0;
    subTabEnterFrame = 0;
    confirmExitFrame = null;
    cancelExitFrame = null;
  }

  function stepPartyIndex(delta: number, frame: number): void {
    selectedPartyIndex = (selectedPartyIndex + delta + partyMembers.length) % partyMembers.length;
    selectedTheurgyIndex = 0;
    tabChangeFrame = frame;
  }

  function onAction(action: Action, frame: number): boolean | void {
    const sub = (appRef?.fsm.state().subStateId ?? 'stats.partyList') as StatsSubState;

    if (sub === 'stats.partyList') {
      if (action === 'down') {
        stepPartyIndex(1, frame);
        return true;
      }
      if (action === 'up') {
        stepPartyIndex(-1, frame);
        return true;
      }
      if (action === 'confirm' || action === 'option') {
        if (action === 'confirm') {
          confirmExitFrame = frame;
        }
        subTabEnterFrame = frame;
        return;
      }
      return;
    }

    if (sub === 'stats.partyOrder') {
      if (action === 'down') {
        partyOrderCursor = (partyOrderCursor + 1) % partyMembers.length;
        return true;
      }
      if (action === 'up') {
        partyOrderCursor = (partyOrderCursor - 1 + partyMembers.length) % partyMembers.length;
        return true;
      }
      if (action === 'confirm') {
        if (partyOrderSwapSource === null) {
          partyOrderSwapSource = partyOrderCursor;
          return true;
        }
        const swapped = applyPartyOrderSwap(partyMembers, activeBattleOrder, partyOrderSwapSource, partyOrderCursor);
        partyMembers = swapped.party;
        activeBattleOrder = swapped.activeBattleOrder;
        partyOrderSwapSource = null;
        return true;
      }
      if (action === 'cancel') {
        partyOrderSwapSource = null;
        return;
      }
      return;
    }

    if (sub === 'stats.characterDetail') {
      if (action === 'down' || action === 'nextTab') {
        stepPartyIndex(1, frame);
        return true;
      }
      if (action === 'up' || action === 'prevTab') {
        stepPartyIndex(-1, frame);
        return true;
      }
      if (action === 'prevSubTab') {
        subTabEnterFrame = frame;
        selectedTheurgyIndex = 0;
        appRef?.fsm.setState('stats.theurgy', frame);
        return true;
      }
      if (action === 'nextSubTab') {
        subTabEnterFrame = frame;
        appRef?.fsm.setState('stats.personaDetail', frame);
        void ensurePersonaStageForActive();
        return true;
      }
      if (action === 'detail') {
        subTabEnterFrame = frame;
        void ensurePersonaStageForActive();
        if (appRef?.fsm.dispatch('detail')) {
          return true;
        }
        appRef?.fsm.setState('stats.personaDetail', frame);
        return true;
      }
      if (action === 'right') {
        subTabEnterFrame = frame;
        if (appRef?.fsm.dispatch('right')) {
          return true;
        }
        appRef?.fsm.setState('stats.socialStats', frame);
        return true;
      }
      if (action === 'bgToggle') {
        subTabEnterFrame = frame;
        appRef?.fsm.setState('stats.socialStats', frame);
        return true;
      }
      if (action === 'cancel') {
        cancelExitFrame = frame;
        return;
      }
      return;
    }

    if (sub === 'stats.theurgy') {
      if (action === 'nextTab') {
        stepPartyIndex(1, frame);
        return true;
      }
      if (action === 'prevTab') {
        stepPartyIndex(-1, frame);
        return true;
      }
      if (action === 'down' || action === 'right') {
        const list = resolveCharacterTheurgies(partyMembers[selectedPartyIndex]?.characterId ?? 'PC0001');
        if (list.length > 0) {
          selectedTheurgyIndex = (selectedTheurgyIndex + 1) % list.length;
        }
        return true;
      }
      if (action === 'up' || action === 'left') {
        const list = resolveCharacterTheurgies(partyMembers[selectedPartyIndex]?.characterId ?? 'PC0001');
        if (list.length > 0) {
          selectedTheurgyIndex = (selectedTheurgyIndex - 1 + list.length) % list.length;
        }
        return true;
      }
      if (action === 'nextSubTab') {
        subTabEnterFrame = frame;
        appRef?.fsm.setState('stats.characterDetail', frame);
        return true;
      }
      if (action === 'bgToggle') {
        return true;
      }
      return;
    }

    if (sub === 'stats.personaDetail') {
      if (action === 'nextTab') {
        stepPartyIndex(1, frame);
        void ensurePersonaStageForActive();
        return true;
      }
      if (action === 'prevTab') {
        stepPartyIndex(-1, frame);
        void ensurePersonaStageForActive();
        return true;
      }
      if (action === 'prevSubTab') {
        subTabEnterFrame = frame;
        appRef?.fsm.setState('stats.characterDetail', frame);
        return true;
      }
      if (action === 'bgToggle') {
        personaShowBackground = !personaShowBackground;
        return true;
      }
      if (action === 'detail' || action === 'up' || action === 'down') {
        personaViewAffinities = !personaViewAffinities;
        return true;
      }
      return;
    }

    // stats.socialStats
    if (action === 'left') {
      subTabEnterFrame = frame;
      if (appRef?.fsm.dispatch('left')) {
        return true;
      }
      appRef?.fsm.setState('stats.characterDetail', frame);
      return true;
    }
    if (action === 'bgToggle') {
      subTabEnterFrame = frame;
      appRef?.fsm.setState('stats.characterDetail', frame);
      return true;
    }
    return;
  }

  function enter(from: MenuState, frame: number): void {
    confirmExitFrame = null;
    cancelExitFrame = null;
    if (from.screenId !== 'stats') {
      screenEnterFrame = frame;
      tabChangeFrame = frame;
      subTabEnterFrame = frame;
      campOpenFrame = from.enteredAt > 0 ? from.enteredAt : C.campInStartFrame;
    } else {
      subTabEnterFrame = frame;
      tabChangeFrame = frame;
    }
    if (appRef?.fsm.state().subStateId === 'stats.partyOrder') {
      partyOrderCursor = 0;
      partyOrderSwapSource = null;
    }
  }

  function exit(_to: MenuState, _frame: number): void {
    partyOrderSwapSource = null;
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    if (hitRegions.handlePointer(ev, frame)) {
      return true;
    }
    return handleKeyHelpPointer(ev, (act) => triggerScreenAction(appRef, onAction, act, frame));
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const sub = (appRef.fsm.state().subStateId ?? 'stats.partyList') as StatsSubState;
    backdrop.update(frame, campOpenFrame);

    const showHero = sub === 'stats.partyList' || sub === 'stats.partyOrder';
    const showGlass = showHero;
    const showPortrait = sub === 'stats.characterDetail' || sub === 'stats.theurgy' || sub === 'stats.socialStats';
    const showBgShader = sub === 'stats.theurgy' || sub === 'stats.personaDetail';
    activeShowHero = showHero;

    const settleFrames = Number(statusParams.StatListInTabFrame ?? 1) * 4 + partyMembers.length * 2;
    const isSettled =
      frame - screenEnterFrame > settleFrames &&
      frame - tabChangeFrame > settleFrames &&
      frame - subTabEnterFrame > settleFrames &&
      confirmExitFrame === null &&
      cancelExitFrame === null;
    const uiKey = `${sub}|${selectedPartyIndex}|${selectedTheurgyIndex}|${personaShowBackground ? 1 : 0}|${personaViewAffinities ? 1 : 0}|${partyOrderCursor}|${partyOrderSwapSource ?? -1}|${activeBattleOrder.join(',')}|${getKeyHelpGlyphPlatform()}`;
    if (isSettled && uiKey === lastSteadyUiKey) {
      if (showHero && statusLogoRotatingMesh) {
        const elapsedEnter = Math.max(0, frame - screenEnterFrame);
        const rotDeg =
          ((elapsedEnter % Number(statusParams.StatListKoshoLogoRotFrame ?? C.fullAngleDeg)) /
            Math.max(1, Number(statusParams.StatListKoshoLogoRotFrame ?? C.fullAngleDeg))) *
          C.fullAngleDeg;
        statusLogoRotatingMesh.rotation.z = THREE.MathUtils.degToRad(rotDeg);
      }
      if (showHero && heroStage) {
        const target = resolveHeroAnimForFrame(frame);
        if (currentHeroAnim !== target.animId) {
          currentHeroAnim = target.animId;
          void heroStage.play(target.animId, target.startFrame);
        }
      }
      compositor.render(frame);
      return;
    }
    lastSteadyUiKey = isSettled ? uiKey : '';
    statusLogoRotatingMesh = null;
    clearKeyHelpHitRegions();

    clearSceneMeshes(underPolyScene, false);
    clearSceneMeshes(underPlgScene, true);
    clearSceneMeshes(glassMaskScene, false);
    clearSceneMeshes(glassSprScene, true);
    clearSceneMeshes(portraitMaskScene, false);
    clearSceneMeshes(portraitScene, true);
    clearSceneMeshes(midPolyScene, false);
    clearSceneMeshes(midPlgScene, true);
    clearSceneMeshes(rotGroup, true);
    rotGroup.position.set(0, 0, 0);
    rotGroup.rotation.z = 0;
    clearSceneMeshes(overlayPolyScene, false);
    clearSceneMeshes(overlayPlgScene, true);
    clearSceneMeshes(textScene, true);
    heroScene.remove(heroBlitMesh);
    heroScene.remove(personaBlitMesh);

    mainBatch.clear();
    rotBatch.clear();
    overlayBatch.clear();
    guideBatch.clear();

    if (layerBgShader) layerBgShader.visible = showBgShader;
    if (layerStatsUnderPolyScreen) layerStatsUnderPolyScreen.visible = !showHero;
    if (layerStatsUnderPlgScreen) layerStatsUnderPlgScreen.visible = !showHero;
    if (layerStatsBgCopy) layerStatsBgCopy.visible = showHero;
    if (layerStatsUnderPolyRt) layerStatsUnderPolyRt.visible = showHero;
    if (layerStatsUnderPlgRt) layerStatsUnderPlgRt.visible = showHero;
    if (layerStatsBgBlit) layerStatsBgBlit.visible = showHero;
    if (layerHero) layerHero.visible = showHero || sub === 'stats.personaDetail';
    if (layerGlassMask) layerGlassMask.visible = showGlass;
    if (layerGlassSpr) layerGlassSpr.visible = showGlass;
    if (layerHeroHandFg) layerHeroHandFg.visible = showHero;
    if (layerPortraitMask) layerPortraitMask.visible = showPortrait;
    if (layerPortrait) layerPortrait.visible = showPortrait;

    if (sub === 'stats.partyList') {
      renderPartyListOrOrder(frame, false);
    } else if (sub === 'stats.partyOrder') {
      renderPartyListOrOrder(frame, true);
    } else if (sub === 'stats.characterDetail') {
      renderCharacterDetail(frame, false);
    } else if (sub === 'stats.theurgy') {
      renderTheurgy(frame);
    } else if (sub === 'stats.personaDetail') {
      renderPersonaDetail(frame);
    } else if (sub === 'stats.socialStats') {
      renderSocialStats(frame);
    }

    clearSceneMeshes(mainSprScene, true);
    mainSprScene.add(mainBatch.buildMeshes(resolveUiTexture));

    const rotMeshes = rotBatch.buildMeshes(resolveUiTexture);
    if (rotGroup.children.length > 0) {
      const existing = [...rotGroup.children];
      rotGroup.clear();
      rotGroup.add(rotMeshes, ...existing);
    } else {
      rotGroup.add(rotMeshes);
    }

    clearSceneMeshes(overlaySprScene, true);
    overlaySprScene.add(overlayBatch.buildMeshes(resolveUiTexture));

    clearSceneMeshes(guideScene, true);
    guideScene.add(guideBatch.buildMeshes(resolveUiTexture));

    compositor.render(frame);
  }

  function dispose(): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    clearSceneMeshes(underPolyScene, false);
    clearSceneMeshes(underPlgScene, true);
    clearSceneMeshes(glassMaskScene, false);
    clearSceneMeshes(glassSprScene, true);
    clearSceneMeshes(portraitMaskScene, false);
    clearSceneMeshes(portraitScene, true);
    clearSceneMeshes(midPolyScene, false);
    clearSceneMeshes(midPlgScene, true);
    clearSceneMeshes(rotGroup, true);
    clearSceneMeshes(overlayPolyScene, false);
    clearSceneMeshes(overlayPlgScene, true);
    clearSceneMeshes(mainSprScene, true);
    clearSceneMeshes(overlaySprScene, true);
    clearSceneMeshes(textScene, true);
    clearSceneMeshes(guideScene, true);
    mainBatch.clear();
    rotBatch.clear();
    overlayBatch.clear();
    guideBatch.clear();
    bgQuadGeom.dispose();
    heroQuadGeom.dispose();
    theurgiaBgMat.dispose();
    personaBgMat.dispose();
    heroBlitMat.dispose();
    heroHandFgBlitMat.dispose();
    personaBlitMat.dispose();
    whiteMat.dispose();
    blackMat.dispose();
    redMat.dispose();
    topBannerMat.dispose();
    darkPanelMat.dispose();
    greyOverlayMat.dispose();
    personaNavyMat.dispose();
    personaRowMat.dispose();
    personaBlueStripMat.dispose();
    statBarBgMat.dispose();
    statBarFillMat.dispose();
    socialBgMat.dispose();
    charmCircleMat.dispose();
    courageCircleMat.dispose();
    academicsCircleMat.dispose();
    orderPanelMat.dispose();
    for (const tex of uiTextures.values()) tex.dispose();
    uiTextures.clear();
    for (const entry of textTextureCache.values()) entry.tex.dispose();
    textTextureCache.clear();
    backdrop?.dispose();
    heroStage?.dispose();
    personaStage?.dispose();
    compositor?.dispose();
  }

  return {
    id: 'stats',
    subStates: [
      'stats.partyList',
      'stats.characterDetail',
      'stats.theurgy',
      'stats.personaDetail',
      'stats.socialStats',
      'stats.partyOrder',
    ],
    setContext,
    preload,
    reset,
    onAction,
    onPointer,
    enter,
    exit,
    render,
    getSelectedPartyIndex: () => selectedPartyIndex,
    getSelectedCharacterId: () => partyMembers[selectedPartyIndex]?.characterId ?? 'PC0001',
    getPartyMembers: () => partyMembers,
    getSelectedTheurgyIndex: () => selectedTheurgyIndex,
    getActiveTheurgies: () =>
      resolveCharacterTheurgies(partyMembers[selectedPartyIndex]?.characterId ?? 'PC0001'),
    getPersonaDetailSnapshot: () =>
      resolvePersonaSnapshot(
        partyMembers[selectedPartyIndex] ?? partyMembers[0],
        personaShowBackground,
        personaViewAffinities,
      ),
    getSocialStatsSnapshot: () => resolveSocialStatsSnapshot(),
    getPartyOrderState: () => ({
      cursorIndex: partyOrderCursor,
      swapSourceIndex: partyOrderSwapSource,
      activeBattleOrder: [...activeBattleOrder],
    }),
    dispose,
  } as StatsScreenModule & { dispose(): void };
}
