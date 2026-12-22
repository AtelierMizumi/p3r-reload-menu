import * as THREE from 'three';
import { fonts, measurements } from '../../generated';
import type { PlgShapeDef } from '../../generated/plg';
import type { CharaDropShadowConfig } from '../../render/charaBlit';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import { createMesh2D, guardPooledDispose } from '../../render/compositor';
import { buildPlgMesh } from '../../render/plg';
import type { GlyphPosition, GlyphRun } from '../../render/text';
import { cssFontFamily } from '../../render/fontCss';

export interface SystemLayoutMeasurement {
  readonly constants: {
    readonly half: number;
    readonly quarter: number;
    readonly ten: number;
    readonly hundred: number;
    readonly secondsPerHour: number;
    readonly secondsPerMinute: number;
    readonly padWidth2: number;
    readonly padWidth3: number;
    readonly degToRad: number;
    readonly visibleTutorialRows: number;
    readonly visibleDictionaryRows: number;
    readonly visibleRewindSlots: number;
    readonly visibleSaveLoadSlots: number;
    readonly totalSaveSlots: number;
    readonly maxMoonPhase: number;
    readonly rewindYear: number;
    readonly rewindMonth: number;
    readonly saveIncrementSeconds: number;
    readonly soundStepUnit: number;
    readonly defaultMasterVolume: number;
    readonly defaultBgmVolume: number;
    readonly defaultSeVolume: number;
    readonly defaultUnfocusedDucking: number;
    readonly difficultyIndexMap: Record<string, number>;
    readonly weekdayIndexMap: Record<string, number>;
    readonly timeOfDayIndexMap: Record<string, number>;
  };
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly unselectedCyan: RgbaTuple;
    readonly listTextCyan: RgbaTuple;
    readonly backdropTint: RgbaTuple;
    readonly brightIceCyan: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly cursorPink: RgbaTuple;
    readonly rowStripePink: RgbaTuple;
    readonly helpShadow: RgbaTuple;
    readonly topBlueArc: RgbaTuple;
    readonly topNumGrey: RgbaTuple;
    readonly plgWatermarkGrey: RgbaTuple;
    readonly tutorialBoardBattle: RgbaTuple;
    readonly tutorialBoardDungeon: RgbaTuple;
    readonly tutorialBoardDaily: RgbaTuple;
    readonly tutorialBoardCombine: RgbaTuple;
    readonly tutorialBoardSystem: RgbaTuple;
    readonly tabPillDark: RgbaTuple;
    readonly tabChevronRed: RgbaTuple;
    readonly listBulletCyan: RgbaTuple;
    readonly scrollbarTrack: RgbaTuple;
    readonly scrollbarThumb: RgbaTuple;
    readonly configBoardNavy: RgbaTuple;
    readonly mp3GlowCyan: RgbaTuple;
    readonly shardDark: RgbaTuple;
    readonly shardMagenta: RgbaTuple;
    readonly dictionaryDarkBg: RgbaTuple;
    readonly dictionaryEdgeBand: RgbaTuple;
    readonly rewindSlotNavy: RgbaTuple;
    readonly rewindSlotTextBlue: RgbaTuple;
    readonly rewindSelectedDateBlue: RgbaTuple;
    readonly rewindSelectedLocBg: RgbaTuple;
    readonly rewindMoonGold: RgbaTuple;
    readonly rewindDifficultyGrey: RgbaTuple;
    readonly dialogBackdrop: RgbaTuple;
    readonly dialogCardBg: RgbaTuple;
    readonly dialogTitleCyan: RgbaTuple;
  };
  readonly sprites: {
    readonly commandLabelFg: number;
    readonly commandLabelBg: number;
    readonly commandLineFg: number;
    readonly commandLineBg: number;
    readonly guideLabelFg: number;
    readonly guideLabelBg: number;
    readonly guideLine: number;
    readonly tabBgPill: number;
    readonly tabActivePill: number;
    readonly tabChevron: number;
    readonly btnLB: number;
    readonly btnRB: number;
    readonly bulletDot: number;
    readonly tutorialPromptFg: number;
    readonly tutorialPromptBg: number;
    readonly dictionaryPromptFg: number;
    readonly dictionaryPromptBg: number;
    readonly configPromptFg: number;
    readonly configPromptBg: number;
    readonly configDetailPromptFg: number;
    readonly configDetailPromptBg: number;
    readonly infoBadge: number;
    readonly tutorialNone: number;
    readonly saveLoadCornerTriangle: number;
    readonly saveLoadColon: number;
    readonly saveLoadPlayTimeLabel: number;
    readonly saveLoadTimeDigitBase: number;
    readonly saveLoadLvDigitBase: number;
    readonly saveLoadLvLabel: number;
    readonly saveLoadWeekdayBase: number;
    readonly saveLoadWeekdayTriangle: number;
    readonly saveLoadMonthBase: number;
    readonly saveLoadDateDigitBase: number;
    readonly saveLoadMoonBase: number;
    readonly saveLoadTimeOfDayBase: number;
    readonly saveLoadLocationBar: number;
    readonly saveLoadDifficultyBase: number;
    readonly saveLoadClearData: number;
    readonly saveLoadNoneSlot: number;
    readonly saveLoadLoadPromptBg: number;
    readonly saveLoadLoadPromptFg: number;
    readonly saveLoadRewindPromptBg: number;
    readonly saveLoadRewindPromptFg: number;
    readonly saveLoadSavePromptBg: number;
    readonly saveLoadSavePromptFg: number;
    readonly saveLoadMoonDeco: number;
    readonly saveLoadSakuraDeco: number;
  };
  readonly systemTop: {
    readonly menuGroupOrigin: { readonly x: number; readonly y: number };
    readonly menuSelectedScale: number;
    readonly hitMaxHeight: number;
    readonly itemOffsetY: Record<string, number>;
    readonly blueArc: { readonly x: number; readonly y: number; readonly scale: number };
    readonly whiteArc: { readonly x: number; readonly y: number; readonly scale: number };
    readonly systemPlg: { readonly x: number; readonly y: number; readonly scale: number };
    readonly hero: {
      readonly animIn: string;
      readonly animLoop: string;
      readonly animInFrames: number;
      readonly offsetX: number;
      readonly offsetY: number;
      readonly clipTopX: number;
      readonly clipBotX: number;
      readonly clipFeather: number;
      readonly dropShadow?: CharaDropShadowConfig;
    };
    readonly topNum9: {
      readonly x: number;
      readonly y: number;
      readonly scale: number;
      readonly appearStartFrame: number;
      readonly appearEndFrame: number;
    };
    readonly commandHelp: {
      readonly commandX: number;
      readonly commandY: number;
      readonly commandScale: number;
      readonly lineX: number;
      readonly lineY: number;
      readonly lineScaleX: number;
      readonly lineScaleY: number;
      readonly helpOffsetX: number;
      readonly helpOffsetY: number;
      readonly helpScale: number;
    };
    readonly keyhelpY: number;
    readonly keyhelpRightX: number;
  };
  readonly tutorial: {
    readonly whiteTopWedgeVertices: readonly number[];
    readonly darkBoardVertices: readonly number[];
    readonly watermark: {
      readonly plgName: string;
      readonly x: number;
      readonly y: number;
      readonly scaleX: number;
      readonly scaleY: number;
      readonly angleDeg: number;
    };
    readonly tabs: {
      readonly bgX: number;
      readonly bgY: number;
      readonly bgScaleX: number;
      readonly bgScaleY: number;
      readonly chevronLeftX: number;
      readonly bumperLeftX: number;
      readonly bumperRightX: number;
      readonly chevronRightX: number;
      readonly chevronY: number;
      readonly bumperY: number;
      readonly chevronScale: number;
      readonly bumperScale: number;
      readonly firstCenterX: number;
      readonly pitchX: number;
      readonly y: number;
      readonly pillScaleX: number;
      readonly pillScaleY: number;
      readonly labelScale: number;
    };
    readonly list: {
      readonly startY: number;
      readonly rowPitchY: number;
      readonly pillLeftX: number;
      readonly pillRightX: number;
      readonly pillHeight: number;
      readonly pillSlant: number;
      readonly redStripeHeight: number;
      readonly bulletX: number;
      readonly bulletYOffset: number;
      readonly bulletScale: number;
      readonly textX: number;
      readonly textYOffset: number;
      readonly fontSize: number;
      readonly maxWidth: number;
      readonly scrollbarX: number;
      readonly scrollbarY: number;
      readonly scrollbarWidth: number;
      readonly scrollbarTrackHeight: number;
      readonly scrollbarThumbMinHeight: number;
    };
    readonly guide: {
      readonly promptOffsetY: number;
      readonly guideLabelX: number;
      readonly guideLabelY: number;
      readonly guideLineX: number;
      readonly guideLineY: number;
      readonly guideLineScaleX: number;
      readonly guideLineScaleY: number;
      readonly keyhelpRightX: number;
      readonly keyhelpY: number;
      readonly shadowOffsetX?: number;
      readonly shadowOffsetY?: number;
    };
  };
  readonly config: {
    readonly blueBoard: { readonly x: number; readonly y: number; readonly scale: number; readonly angleDeg?: number };
    readonly whiteBoard: { readonly x: number; readonly y: number; readonly scale: number };
    readonly configPlg: { readonly x: number; readonly y: number; readonly scale: number };
    readonly bgmPlg: { readonly x: number; readonly y: number; readonly scale: number };
    readonly hero: {
      readonly animIn: string;
      readonly animLoop: string;
      readonly animBgmIn: string;
      readonly animBgmLoop: string;
      readonly animInFrames: number;
      readonly animBgmInFrames: number;
      readonly offsetX: number;
      readonly offsetY: number;
      readonly clipTopX: number;
      readonly clipBotX: number;
      readonly clipFeather: number;
      readonly maskStrength?: number;
      readonly dropShadow?: CharaDropShadowConfig;
    };
    readonly mp3Glow?: {
      readonly x: number;
      readonly y: number;
      readonly radiusX: number;
      readonly radiusY: number;
      readonly opacity: number;
    };
    readonly shards?: ReadonlyArray<{
      readonly points: readonly number[];
      readonly tint: 'dark' | 'magenta' | 'cyan';
    }>;
    readonly info: {
      readonly badgeX: number;
      readonly badgeY: number;
      readonly badgeScale: number;
      readonly textX: number;
      readonly textY: number;
      readonly fontSize: number;
      readonly maxWidth: number;
    };
    readonly list: {
      readonly startY: number;
      readonly rowPitchY: number;
      readonly pillLeftX: number;
      readonly pillRightX: number;
      readonly pillHeight: number;
      readonly cornerRadius?: number;
      readonly redStripeHeight: number;
      readonly textX: number;
      readonly textYOffset: number;
      readonly fontSize: number;
      readonly valueX: number;
      readonly bgmValueX?: number;
      readonly bgmValueYOffset?: number;
      readonly bgmValueFontSize?: number;
      readonly bgmValueMaxWidth?: number;
      readonly sliderX: number;
      readonly sliderWidth: number;
      readonly sliderHeight: number;
      readonly sliderYOffset: number;
      readonly sliderValueX: number;
      readonly detailPillRightX: number;
      readonly maxWidth: number;
    };
    readonly guide: {
      readonly promptOffsetY?: number;
      readonly guideLabelX: number;
      readonly guideLabelY: number;
      readonly guideLineX: number;
      readonly guideLineY: number;
      readonly guideLineScaleX: number;
      readonly guideLineScaleY: number;
      readonly keyhelpRightX: number;
      readonly keyhelpY: number;
      readonly shadowOffsetX?: number;
      readonly shadowOffsetY?: number;
    };
  };
  readonly dictionary: {
    readonly darkBoardVertices: readonly number[];
    readonly rightEdgeBandVertices: readonly number[];
    readonly whiteTopWedgeVertices: readonly number[];
    readonly watermark: {
      readonly plgName: string;
      readonly x: number;
      readonly y: number;
      readonly scaleX: number;
      readonly scaleY: number;
    };
    readonly list: {
      readonly startY: number;
      readonly rowPitchY: number;
      readonly pillLeftX: number;
      readonly pillRightX: number;
      readonly pillHeight: number;
      readonly redStripeHeight: number;
      readonly bulletX: number;
      readonly bulletYOffset: number;
      readonly bulletScale: number;
      readonly textX: number;
      readonly textYOffset: number;
      readonly fontSize: number;
      readonly maxWidth: number;
      readonly scrollbarX: number;
      readonly scrollbarY: number;
      readonly scrollbarWidth: number;
      readonly scrollbarTrackHeight: number;
      readonly scrollbarThumbMinHeight: number;
    };
    readonly detailPanel: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly padding: number;
      readonly titleFontSize: number;
      readonly bodyFontSize: number;
      readonly lineHeight: number;
    };
    readonly guide: {
      readonly promptOffsetY?: number;
      readonly guideLabelX: number;
      readonly guideLabelY: number;
      readonly guideLineX: number;
      readonly guideLineY: number;
      readonly guideLineScaleX: number;
      readonly guideLineScaleY: number;
      readonly keyhelpRightX: number;
      readonly keyhelpY: number;
      readonly shadowOffsetX?: number;
      readonly shadowOffsetY?: number;
    };
  };
  readonly readingModal: {
    readonly cardX: number;
    readonly cardY: number;
    readonly cardW: number;
    readonly cardH: number;
    readonly padding: number;
    readonly stripeHeight: number;
    readonly dividerOffsetY: number;
    readonly dividerHeight: number;
    readonly bodyOffsetY: number;
    readonly titleFontSize: number;
    readonly bodyFontSize: number;
    readonly lineHeight: number;
  };
  readonly saveLoadRewind: {
    readonly topWhiteWedgeVertices: readonly number[];
    readonly watermark: {
      readonly x: number;
      readonly y: number;
      readonly scaleX: number;
      readonly scaleY: number;
      readonly angleDeg: number;
    };
    readonly slots: {
      readonly startX: number;
      readonly startY: number;
      readonly pitchY: number;
      readonly unselectedWidth: number;
      readonly unselectedHeight: number;
      readonly selectedLeftX: number;
      readonly selectedRightX: number;
      readonly selectedHeight: number;
      readonly selectedYOffset: number;
      readonly selectedBlueSplitTopX: number;
      readonly selectedBlueSplitBotX: number;
      readonly redStripeHeight: number;
      readonly cornerTriOffsetX: number;
      readonly cornerTriOffsetY: number;
      readonly cornerTriScale: number;
      readonly slotNumOffsetX: number;
      readonly slotNumOffsetY: number;
      readonly slotNumFontSize: number;
      readonly monthOffsetX: number;
      readonly monthOffsetY: number;
      readonly monthScale: number;
      readonly dayOffsetX: number;
      readonly dayOffsetY: number;
      readonly dayScale: number;
      readonly dayDigitAdvance: number;
      readonly weekdayTriOffsetX: number;
      readonly weekdayTriOffsetY: number;
      readonly weekdayTriScale: number;
      readonly weekdayLabelOffsetX: number;
      readonly weekdayLabelOffsetY: number;
      readonly weekdayLabelScale: number;
      readonly timeOfDayOffsetX: number;
      readonly timeOfDayOffsetY: number;
      readonly timeOfDayScale: number;
      readonly moonOffsetX: number;
      readonly moonOffsetY: number;
      readonly moonScale: number;
      readonly locationBarOffsetX: number;
      readonly locationBarOffsetY: number;
      readonly locationBarScaleX: number;
      readonly locationBarScaleY: number;
      readonly locationTextOffsetX: number;
      readonly locationTextOffsetY: number;
      readonly locationFontSize: number;
      readonly lvLabelOffsetX: number;
      readonly lvLabelOffsetY: number;
      readonly lvLabelScale: number;
      readonly lvDigitOffsetX: number;
      readonly lvDigitOffsetY: number;
      readonly lvDigitScale: number;
      readonly lvDigitAdvance: number;
      readonly playerNameOffsetX: number;
      readonly playerNameOffsetY: number;
      readonly playerNameFontSize: number;
      readonly playTimeLabelOffsetX: number;
      readonly playTimeLabelOffsetY: number;
      readonly playTimeLabelScale: number;
      readonly playTimeDigitOffsetX: number;
      readonly playTimeDigitOffsetY: number;
      readonly playTimeDigitScale: number;
      readonly playTimeDigitAdvance: number;
      readonly playTimeColonAdvance: number;
      readonly difficultyOffsetX: number;
      readonly difficultyOffsetY: number;
      readonly difficultyScale: number;
    };
    readonly guide: {
      readonly promptOffsetY: number;
      readonly guideLabelX: number;
      readonly guideLabelY: number;
      readonly guideLineX: number;
      readonly guideLineY: number;
      readonly guideLineScaleX: number;
      readonly guideLineScaleY: number;
      readonly keyhelpRightX: number;
      readonly keyhelpY: number;
      readonly shadowOffsetX?: number;
      readonly shadowOffsetY?: number;
    };
  };
  readonly returnToTitle: {
    readonly cardX: number;
    readonly cardY: number;
    readonly cardW: number;
    readonly cardH: number;
    readonly padding: number;
    readonly titleFontSize: number;
    readonly bodyFontSize: number;
    readonly lineHeight: number;
    readonly buttonY: number;
    readonly buttonYesX: number;
    readonly buttonNoX: number;
    readonly buttonW: number;
    readonly buttonH: number;
    readonly buttonFontSize: number;
  };
}

/** Return the typed system-layout measurement record from generated data. */
export function getSystemLayout(): SystemLayoutMeasurement {
  return measurements['system-layout'] as unknown as SystemLayoutMeasurement;
}

const POSITION_STRIDE = 3;
const COLOR_STRIDE = 4;
const UV_STRIDE = 2;

export interface RenderedTextEntry {
  readonly texture: THREE.CanvasTexture;
  readonly width: number;
  readonly height: number;
  readonly geom: THREE.BufferGeometry;
  readonly mat: THREE.MeshBasicMaterial;
  readonly releaseGeom: () => void;
  readonly releaseMat: () => void;
}

interface WrappedLine {
  readonly glyphs: readonly GlyphPosition[];
  readonly width: number;
}

function splitWordsFromGlyphs(glyphs: readonly GlyphPosition[]): Array<GlyphPosition[]> {
  const tokens: Array<GlyphPosition[]> = [];
  let current: GlyphPosition[] = [];
  for (const g of glyphs) {
    if (g.char === '\n' || g.char === ' ') {
      if (current.length > 0) {
        tokens.push(current);
        current = [];
      }
      tokens.push([g]);
      continue;
    }
    current.push(g);
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function wrapGlyphRun(run: GlyphRun, maxWidth: number): WrappedLine[] {
  if (maxWidth <= 0) {
    const linesByBreak: WrappedLine[] = [];
    let currentLine: GlyphPosition[] = [];
    let curW = 0;
    for (const g of run.glyphs) {
      if (g.char === '\n') {
        linesByBreak.push({ glyphs: currentLine, width: curW });
        currentLine = [];
        curW = 0;
        continue;
      }
      currentLine.push(g);
      curW += g.advance;
    }
    if (currentLine.length > 0 || linesByBreak.length === 0) {
      linesByBreak.push({ glyphs: currentLine, width: curW });
    }
    return linesByBreak;
  }

  const tokens = splitWordsFromGlyphs(run.glyphs);
  const lines: WrappedLine[] = [];
  let lineGlyphs: GlyphPosition[] = [];
  let lineWidth = 0;

  for (const token of tokens) {
    if (token.length === 1 && token[0].char === '\n') {
      lines.push({ glyphs: lineGlyphs, width: lineWidth });
      lineGlyphs = [];
      lineWidth = 0;
      continue;
    }
    const isSpace = token.length === 1 && token[0].char === ' ';
    if (isSpace && lineGlyphs.length === 0) {
      continue;
    }
    let tokenW = 0;
    for (const g of token) tokenW += g.advance;
    if (lineGlyphs.length > 0 && !isSpace && lineWidth + tokenW > maxWidth) {
      lines.push({ glyphs: lineGlyphs, width: lineWidth });
      lineGlyphs = [...token];
      lineWidth = tokenW;
    } else {
      lineGlyphs.push(...token);
      lineWidth += tokenW;
    }
  }
  if (lineGlyphs.length > 0 || lines.length === 0) {
    lines.push({ glyphs: lineGlyphs, width: lineWidth });
  }
  return lines;
}

function renderWrappedGlyphRun(
  run: GlyphRun,
  color: RgbaTuple,
  maxWidth: number,
  lineHeightOverride: number,
): RenderedTextEntry {
  const canvas = document.createElement('canvas');
  const lines = wrapGlyphRun(run, maxWidth);
  const lineHeight = lineHeightOverride > 0 ? lineHeightOverride : run.fontSize + run.rowOffset;
  let maxW = 1;
  for (const line of lines) {
    maxW = Math.max(maxW, line.width);
  }
  canvas.width = Math.max(1, Math.ceil(maxW + run.italicOffset + 2));
  canvas.height = Math.max(1, Math.ceil(lines.length * lineHeight + 4));

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${run.fontSize}px ${cssFontFamily(run.fontFamily)}`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = rgbTupleToStyle(color);
    ctx.globalAlpha = Math.min(1, Math.max(0, color[3]));

    const skew = run.fontSize > 0 ? -run.italicOffset / run.fontSize : 0;
    for (let li = 0; li < lines.length; li += 1) {
      let cursorX = 0;
      const y = li * lineHeight;
      for (const glyph of lines[li].glyphs) {
        ctx.save();
        ctx.translate(cursorX + glyph.leftAdjustment, y);
        if (skew !== 0) {
          ctx.transform(1, 0, skew, 1, 0, 0);
        }
        if (run.widthScale !== 1) {
          ctx.scale(run.widthScale, 1);
        }
        ctx.fillText(glyph.char, 0, 0);
        ctx.restore();
        cursorX += glyph.advance;
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const w = canvas.width;
  const h = canvas.height;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 0, w, 0, 0, 0, h, 0, w, h, 0]), POSITION_STRIDE));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), UV_STRIDE));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return {
    texture,
    width: w,
    height: h,
    geom,
    mat,
    releaseGeom: guardPooledDispose(geom),
    releaseMat: guardPooledDispose(mat),
  };
}

export interface SystemTextCache {
  draw(
    scene: THREE.Scene,
    opts: {
      fontId: string;
      textId: string;
      x: number;
      y: number;
      fontSize: number;
      color: RgbaTuple;
      widthScale?: number;
      italic?: boolean;
      maxWidth?: number;
      lineHeight?: number;
      alignCenter?: boolean;
      alpha?: number;
    },
  ): void;
  dispose(): void;
}

export function resolveDirectFontFamily(fontId: string): string {
  const faces = fonts.faces as Record<string, { readonly family?: string } | undefined>;
  const assetsMap = fonts.assets as Record<
    string,
    {
      readonly compositeFont?: {
        readonly DefaultTypeface?: {
          readonly Fonts?: Array<{
            readonly Font?: { readonly LocalFontFaceAsset?: { readonly ObjectName?: string } };
          }>;
        };
      };
    }
  >;
  const asset = assetsMap[fontId];
  const objName =
    asset?.compositeFont?.DefaultTypeface?.Fonts?.[0]?.Font?.LocalFontFaceAsset?.ObjectName ?? '';
  const match = /FontFace'([^']+)'/.exec(objName);
  const faceKey = match?.[1] ?? fontId.replace(/^Font_/, '').replace(/_Font$/, '');
  return (
    faces[faceKey]?.family ??
    faces[fontId]?.family ??
    faces['FOT-SkipPro-E']?.family ??
    faces['Font_FOT-SkipStd-E']?.family ??
    'sans-serif'
  );
}

function buildDirectGlyphRun(
  fontId: string,
  literalText: string,
  fontSize: number,
  widthScale: number,
  italic: boolean,
): GlyphRun {
  const fontFamily = resolveDirectFontFamily(fontId);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = `${fontSize}px ${cssFontFamily(fontFamily)}`;
  }
  const italicOffset = italic ? fonts.styles.ItalicOffset : 0;
  const lineHeight = fontSize;
  const glyphs: GlyphPosition[] = [];
  let cursorX = 0;
  let line = 0;
  let maxW = 0;

  for (const ch of literalText) {
    if (ch === '\r') continue;
    if (ch === '\n') {
      maxW = Math.max(maxW, cursorX);
      glyphs.push({
        char: ch,
        codePoint: ch.codePointAt(0) ?? 0,
        x: cursorX,
        y: line * lineHeight,
        line,
        baseAdvance: 0,
        leftAdjustment: 0,
        rightAdjustment: 0,
        advance: 0,
      });
      cursorX = 0;
      line += 1;
      continue;
    }
    const baseAdvance = ctx ? ctx.measureText(ch).width : fontSize * getSystemLayout().constants.half;
    const advance = baseAdvance * widthScale;
    glyphs.push({
      char: ch,
      codePoint: ch.codePointAt(0) ?? 0,
      x: cursorX,
      y: line * lineHeight,
      line,
      baseAdvance,
      leftAdjustment: 0,
      rightAdjustment: 0,
      advance,
    });
    cursorX += advance;
  }
  maxW = Math.max(maxW, cursorX);

  return {
    text: literalText,
    fontId,
    fontFamily,
    fontSize,
    scale: 1,
    widthScale,
    columnOffset: 0,
    rowOffset: 0,
    italicOffset,
    lineCount: line + 1,
    width: maxW,
    height: (line + 1) * lineHeight,
    glyphs,
  };
}

/** Cache CanvasTextures and draw top-down 2D text quads into a Three.js Scene. */
export function createSystemTextCache(): SystemTextCache {
  const entries = new Map<string, RenderedTextEntry>();

  function getOrCreate(
    fontId: string,
    textId: string,
    fontSize: number,
    color: RgbaTuple,
    widthScale: number,
    italic: boolean,
    maxWidth: number,
    lineHeight: number,
  ): RenderedTextEntry | null {
    if (typeof document === 'undefined') return null;
    const key = [
      fontId,
      textId,
      fontSize,
      widthScale,
      italic ? 1 : 0,
      maxWidth,
      lineHeight,
      color[0],
      color[1],
      color[2],
      color[3],
    ].join('|');
    const cached = entries.get(key);
    if (cached) return cached;

    const run = buildDirectGlyphRun(fontId, textId, fontSize, widthScale, italic);
    const rendered = renderWrappedGlyphRun(run, color, maxWidth, lineHeight);
    entries.set(key, rendered);
    return rendered;
  }

  function draw(
    scene: THREE.Scene,
    opts: {
      fontId: string;
      textId: string;
      x: number;
      y: number;
      fontSize: number;
      color: RgbaTuple;
      widthScale?: number;
      italic?: boolean;
      maxWidth?: number;
      lineHeight?: number;
      alignCenter?: boolean;
      alpha?: number;
    },
  ): void {
    const entry = getOrCreate(
      opts.fontId,
      opts.textId,
      opts.fontSize,
      opts.color,
      opts.widthScale ?? 1,
      opts.italic ?? false,
      opts.maxWidth ?? 0,
      opts.lineHeight ?? 0,
    );
    if (!entry) return;

    entry.mat.opacity = opts.alpha ?? 1;
    const half = getSystemLayout().constants.half;
    const drawX = opts.alignCenter ? opts.x - entry.width * half : opts.x;
    scene.add(createMesh2D(entry.geom, entry.mat, drawX, opts.y, 0));
  }

  function dispose(): void {
    for (const entry of entries.values()) {
      entry.releaseGeom();
      entry.releaseMat();
      entry.texture.dispose();
    }
    entries.clear();
  }

  return { draw, dispose };
}

/** Build a triangle-fan solid polygon BufferGeometry from flat [x0, y0, x1, y1, ...] points. */
export function createSolidPolygonGeometry(
  points: readonly number[],
  color: RgbaTuple,
): THREE.BufferGeometry {
  const count = Math.floor(points.length / 2);
  const positions = new Float32Array(count * POSITION_STRIDE);
  const colors = new Float32Array(count * COLOR_STRIDE);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const pBase = i * POSITION_STRIDE;
    positions[pBase] = points[i * 2];
    positions[pBase + 1] = points[i * 2 + 1];
    positions[pBase + 2] = 0;

    const cBase = i * COLOR_STRIDE;
    colors[cBase] = color[0];
    colors[cBase + 1] = color[1];
    colors[cBase + 2] = color[2];
    colors[cBase + 3] = color[3];
  }

  for (let i = 1; i + 1 < count; i++) {
    indices.push(0, i, i + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, POSITION_STRIDE));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, COLOR_STRIDE));
  geom.setIndex(indices);
  return geom;
}

/** Build a slanted quad (parallelogram) between x0..x1 at y=0..height with horizontal top-vs-bottom slant. */
export function createSlantedQuadGeometry(
  x0: number,
  x1: number,
  height: number,
  slant: number,
  color: RgbaTuple,
): THREE.BufferGeometry {
  return createSolidPolygonGeometry([x0, 0, x1, 0, x1 - slant, height, x0 - slant, height], color);
}

/**
 * Build a rectangle geometry with rounded right corners (`radius > 0`),
 * keeping the left edge square against the screen boundary and baking vertex colors.
 */
export function createRightRoundedRectGeometry(
  x0: number,
  x1: number,
  height: number,
  radius: number,
  color: RgbaTuple,
  topOnly = false,
): THREE.BufferGeometry {
  const width = Math.max(0, x1 - x0);
  const r = Math.max(0, Math.min(radius, width * getSystemLayout().constants.half, height * getSystemLayout().constants.half));
  if (r <= 0) {
    return createSolidPolygonGeometry([x0, 0, x1, 0, x1, height, x0, height], color);
  }
  const shape = new THREE.Shape();
  shape.moveTo(x0, 0);
  shape.lineTo(x1 - r, 0);
  shape.quadraticCurveTo(x1, 0, x1, r);
  if (topOnly) {
    shape.lineTo(x1, height);
  } else {
    shape.lineTo(x1, height - r);
    shape.quadraticCurveTo(x1, height, x1 - r, height);
  }
  shape.lineTo(x0, height);
  shape.closePath();

  const geom = new THREE.ShapeGeometry(shape, 4);
  const count = geom.getAttribute('position').count;
  const colors = new Float32Array(count * COLOR_STRIDE);
  for (let i = 0; i < count; i++) {
    const base = i * COLOR_STRIDE;
    colors[base] = color[0];
    colors[base + 1] = color[1];
    colors[base + 2] = color[2];
    colors[base + 3] = color[3];
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, COLOR_STRIDE));
  return geom;
}

/** Build an axis-aligned rectangle BufferGeometry with top-down UVs for shader quads or flat fills. */
export function createTopDownRectGeometry(
  width: number,
  height: number,
  color: RgbaTuple,
): THREE.BufferGeometry {
  const geom = createSolidPolygonGeometry([0, 0, width, 0, width, height, 0, height], color);
  geom.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), UV_STRIDE),
  );
  return geom;
}

/** Build a PLG BufferGeometry with optional flat RGBA vertex color override. */
export function createTintedPlgGeometry(
  def: PlgShapeDef,
  colorOverride?: RgbaTuple,
): THREE.BufferGeometry {
  const geom = buildPlgMesh(def);
  if (!colorOverride) return geom;
  const colAttr = geom.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < def.vertexCount; i++) {
    colAttr.setXYZW(
      i,
      colorOverride[0],
      colorOverride[1],
      colorOverride[2],
      colAttr.getW(i) * colorOverride[3],
    );
  }
  colAttr.needsUpdate = true;
  return geom;
}

/** Build a scaled & rotated cursor triangle BufferGeometry from DT_UITriangularCursor_CampSystem. */
export function createTransformedTriangleGeometry(
  tri: {
    readonly X0: number;
    readonly X1: number;
    readonly X2: number;
    readonly Y0: number;
    readonly Y1: number;
    readonly Y2: number;
  },
  scaleX: number,
  scaleY: number,
  angleDeg: number,
  color: RgbaTuple,
): THREE.BufferGeometry {
  const rad = angleDeg * getSystemLayout().constants.degToRad;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const pts = [
    [tri.X0 * scaleX, tri.Y0 * scaleY],
    [tri.X1 * scaleX, tri.Y1 * scaleY],
    [tri.X2 * scaleX, tri.Y2 * scaleY],
  ];
  const rotated: number[] = [];
  for (const [px, py] of pts) {
    rotated.push(px * c - py * s, px * s + py * c);
  }
  return createSolidPolygonGeometry(rotated, color);
}
