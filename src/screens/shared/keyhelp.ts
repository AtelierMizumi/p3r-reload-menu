import * as THREE from 'three';
import { measurements, meta, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import type { Action, GamepadBrand, InputDevice, PointerInput } from '../../engine/input';
import { pointInRect } from '../../engine/hitTest';

export type KeyHelpButtonId = 'B' | 'A' | 'X' | 'Y' | 'DPAD';
export type KeyHelpLabelId = 'confirm' | 'close' | 'back' | 'party' | 'stats' | 'checkJobs' | 'socialStats' | 'background' | 'viewSkillsAffinity' | 'personality' | 'info' | 'sortByNo' | 'sortByStatus';

export type PlatformButtonRole =
  | KeyHelpButtonId
  | 'LB'
  | 'RB'
  | 'LT'
  | 'RT'
  | 'LB_LARGE'
  | 'RB_LARGE'
  | 'LT_LARGE'
  | 'RT_LARGE'
  | 'PLUS'
  | 'BG';

export interface KeyHelpEntry {
  readonly button: KeyHelpButtonId | 'RT';
  readonly label: KeyHelpLabelId;
  readonly action?: Action;
  /** Shown but not available on this page. */
  readonly dimmed?: boolean;
}

interface XsxIndices {
  readonly lbIndex: number;
  readonly ltIndex: number;
  readonly dpadIndex: number;
  readonly xIndex: number;
  readonly yIndex: number;
  readonly aIndex: number;
  readonly bIndex: number;
  readonly rbIndex: number;
  readonly rtIndex: number;
  readonly viewIndex: number;
  readonly menuIndex: number;
  readonly lbMidIndex: number;
  readonly rbMidIndex: number;
  readonly lbLargeIndex: number;
  readonly rbLargeIndex: number;
  readonly lbWideIndex: number;
  readonly rbWideIndex: number;
  readonly yLargeIndex: number;
  readonly plusIndex: number;
}

interface Win64Indices {
  readonly confirmIndex: number;
  readonly cancelIndex: number;
  readonly detailIndex: number;
  readonly optionIndex: number;
  readonly bgToggleIndex: number;
  readonly prevTabIndex: number;
  readonly nextTabIndex: number;
  readonly prevTabLargeIndex: number;
  readonly nextTabLargeIndex: number;
  readonly prevSubTabIndex: number;
  readonly nextSubTabIndex: number;
  readonly prevSubTabLargeIndex: number;
  readonly nextSubTabLargeIndex: number;
  readonly spaceIndex: number;
  readonly tabIndex: number;
  readonly mouseLeftIndex: number;
  readonly mouseRightIndex: number;
}

export interface KeyHelpMetrics {
  readonly y: number;
  readonly buttonScale: number;
  readonly labelScale: number;
  readonly gapButtonToLabel: number;
  readonly gapBetweenEntries: number;
  readonly rightMargin: number;
  readonly confirmSpriteIndex: number;
  readonly closeSpriteIndex: number;
  readonly backSpriteIndex: number;
  readonly partySpriteIndex: number;
  readonly statsSpriteIndex: number;
  readonly checkJobsSpriteIndex: number;
  readonly socialStatsSpriteIndex: number;
  readonly backgroundSpriteIndex: number;
  readonly viewSkillsAffinitySpriteIndex: number;
  readonly personalitySpriteIndex: number;
  readonly infoSpriteIndex: number;
  readonly sortByNoSpriteIndex: number;
  readonly sortByStatusSpriteIndex: number;
  readonly dimmedAlpha: number;
  readonly buttonBIndex: number;
  readonly buttonAIndex: number;
  readonly buttonXIndex: number;
  readonly buttonYIndex: number;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
  readonly hitPadPx?: number;
  readonly xsx?: XsxIndices;
  readonly win64?: Win64Indices;
}

interface RootLayoutMeasurement {
  readonly keyhelp: KeyHelpMetrics;
  readonly colors: {
    readonly white: RgbaTuple;
    readonly helpShadow: RgbaTuple;
  };
}

interface KeyHelpHitBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly action: Action;
}

const srgbTmp = new THREE.Color();

function toLinearRgba(rgba: RgbaTuple): RgbaTuple {
  srgbTmp.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [srgbTmp.r, srgbTmp.g, srgbTmp.b, rgba[3]];
}

/** Draw a sprite with a hard drop shadow pass underneath it. */
export function drawSpriteWithShadow(
  batch: SpriteBatch,
  sprite: SpriteDef,
  opts: Parameters<typeof drawSprite>[2],
  shadow: { readonly color: RgbaTuple; readonly offsetX: number; readonly offsetY: number },
): void {
  const baseAlpha = opts.color ? opts.color[3] : 1;
  const shadowColor = toLinearRgba([
    shadow.color[0],
    shadow.color[1],
    shadow.color[2],
    shadow.color[3] * baseAlpha,
  ]);
  drawSprite(batch, sprite, {
    ...opts,
    x: opts.x + shadow.offsetX,
    y: opts.y + shadow.offsetY,
    color: shadowColor,
  });
  drawSprite(batch, sprite, opts);
}

function getKeyHelpLayout(): RootLayoutMeasurement {
  return measurements['root-layout'] as RootLayoutMeasurement;
}

export type GlyphPlatform = 'XSX' | 'PS4' | 'PS5' | 'Win64';

let glyphPlatform: GlyphPlatform = 'XSX';
const activeKeyHelpBoxes: KeyHelpHitBox[] = [];

/** Select the platform glyph sheet used by every KeyHelp bar drawn after this call. */
export function setKeyHelpGlyphPlatform(platform: GlyphPlatform): void {
  glyphPlatform = platform;
}

export function getKeyHelpGlyphPlatform(): GlyphPlatform {
  return glyphPlatform;
}

/** Keyboard/mouse input shows the Win64 glyph set; gamepad input shows XSX, PS4, or PS5 glyphs. */
export function glyphPlatformForDevice(device: InputDevice, brand: GamepadBrand = 'xsx'): GlyphPlatform {
  if (device === 'kbm') return 'Win64';
  if (brand === 'ps5') return 'PS5';
  if (brand === 'ps4') return 'PS4';
  return 'XSX';
}

/** Clear clickable KeyHelp hit boxes right before a screen rebuilds its KeyHelp bar. */
export function clearKeyHelpHitRegions(): void {
  activeKeyHelpBoxes.length = 0;
}

/** Register a clickable KeyHelp action bounding box in 1920x1080 logical space. */
export function registerKeyHelpHitRegion(
  x: number,
  y: number,
  w: number,
  h: number,
  action: Action,
): void {
  const pad = getKeyHelpLayout().keyhelp.hitPadPx ?? 4;
  activeKeyHelpBoxes.push({
    x: x - pad,
    y: y - pad,
    w: w + pad * 2,
    h: h + pad * 2,
    action,
  });
}

/** Handle a pointer event against active KeyHelp prompts; returns true when clicked. */
export function handleKeyHelpPointer(
  ev: PointerInput,
  dispatchAction: (action: Action) => void,
): boolean {
  for (let i = activeKeyHelpBoxes.length - 1; i >= 0; i -= 1) {
    const box = activeKeyHelpBoxes[i];
    if (box && pointInRect(ev.x, ev.y, box.x, box.y, box.w, box.h)) {
      if (ev.type === 'down') {
        dispatchAction(box.action);
      }
      return true;
    }
  }
  return false;
}

function inferActionForKeyHelpEntry(entry: KeyHelpEntry): Action {
  if (entry.action) return entry.action;
  if (entry.label === 'party') return 'option';
  switch (entry.button) {
    case 'RT':
      return 'sort';
    case 'B':
      return 'confirm';
    case 'A':
      return 'cancel';
    case 'Y':
      return 'detail';
    case 'X':
      return 'option';
    case 'DPAD':
      return 'bgToggle';
  }
}

/**
 * Resolve a button glyph sprite for either XSX controller or true Win64 PC keycaps
 * (`[Enter]`, `[Back]`, `[F]`, `[R]`, `[Q]`, `[E]`, `[Z]`, `[C]`, `[V]`).
 */
export function getPlatformButtonSprite(roleOrXsxIndex: PlatformButtonRole | number): SpriteDef | undefined {
  const m = getKeyHelpLayout().keyhelp;
  const xsxFrames = sprites.SPR_UI_Keyhelp_Camp_Button_XSX.frames['0'];
  const padFrames =
    glyphPlatform === 'PS5'
      ? sprites.SPR_UI_Keyhelp_Camp_Button_PS5.frames['0']
      : glyphPlatform === 'PS4'
        ? sprites.SPR_UI_Keyhelp_Camp_Button_PS4.frames['0']
        : xsxFrames;
  const winFrames = sprites.SPR_UI_Keyhelp_Camp_Button_Win64.frames['0'];
  const xsx = m.xsx;
  const win = m.win64;

  if (glyphPlatform === 'Win64' && win && xsx) {
    if (roleOrXsxIndex === 'B' || roleOrXsxIndex === m.buttonBIndex) {
      return winFrames[win.confirmIndex];
    }
    if (roleOrXsxIndex === 'A' || roleOrXsxIndex === m.buttonAIndex) {
      return winFrames[win.cancelIndex];
    }
    if (
      roleOrXsxIndex === 'Y' ||
      roleOrXsxIndex === m.buttonYIndex ||
      roleOrXsxIndex === xsx.yLargeIndex
    ) {
      return winFrames[win.detailIndex];
    }
    if (
      roleOrXsxIndex === 'X' ||
      roleOrXsxIndex === m.buttonXIndex ||
      roleOrXsxIndex === xsx.menuIndex ||
      roleOrXsxIndex === xsx.plusIndex ||
      roleOrXsxIndex === 'PLUS'
    ) {
      return winFrames[win.optionIndex];
    }
    if (
      roleOrXsxIndex === 'BG' ||
      roleOrXsxIndex === 'DPAD' ||
      roleOrXsxIndex === xsx.viewIndex ||
      roleOrXsxIndex === xsx.dpadIndex
    ) {
      return winFrames[win.bgToggleIndex];
    }
    if (roleOrXsxIndex === 'LB' || roleOrXsxIndex === xsx.lbIndex) {
      return winFrames[win.prevTabIndex];
    }
    if (roleOrXsxIndex === 'RB' || roleOrXsxIndex === xsx.rbIndex) {
      return winFrames[win.nextTabIndex];
    }
    if (
      roleOrXsxIndex === 'LB_LARGE' ||
      roleOrXsxIndex === xsx.lbMidIndex ||
      roleOrXsxIndex === xsx.lbLargeIndex ||
      roleOrXsxIndex === xsx.lbWideIndex
    ) {
      return winFrames[win.prevTabLargeIndex];
    }
    if (
      roleOrXsxIndex === 'RB_LARGE' ||
      roleOrXsxIndex === xsx.rbMidIndex ||
      roleOrXsxIndex === xsx.rbLargeIndex ||
      roleOrXsxIndex === xsx.rbWideIndex
    ) {
      return winFrames[win.nextTabLargeIndex];
    }
    if (roleOrXsxIndex === 'LT' || roleOrXsxIndex === xsx.ltIndex) {
      return winFrames[win.prevSubTabIndex];
    }
    if (roleOrXsxIndex === 'RT' || roleOrXsxIndex === xsx.rtIndex) {
      return winFrames[win.nextSubTabIndex];
    }
    if (roleOrXsxIndex === 'LT_LARGE') {
      return winFrames[win.prevSubTabLargeIndex];
    }
    if (roleOrXsxIndex === 'RT_LARGE') {
      return winFrames[win.nextSubTabLargeIndex];
    }
    if (typeof roleOrXsxIndex === 'number') {
      return winFrames[roleOrXsxIndex] ?? xsxFrames[roleOrXsxIndex];
    }
  }

  if (typeof roleOrXsxIndex === 'number') {
    return padFrames[roleOrXsxIndex] ?? xsxFrames[roleOrXsxIndex] ?? winFrames[roleOrXsxIndex];
  }

  const idxMap: Record<PlatformButtonRole, number> = {
    B: m.buttonBIndex,
    A: m.buttonAIndex,
    X: m.buttonXIndex,
    Y: m.buttonYIndex,
    LB: xsx?.lbIndex ?? 0,
    RB: xsx?.rbIndex ?? m.buttonBIndex + 1,
    LT: xsx?.ltIndex ?? 1,
    RT: xsx?.rtIndex ?? m.buttonBIndex + 2,
    LB_LARGE: xsx?.lbLargeIndex ?? 0,
    RB_LARGE: xsx?.rbLargeIndex ?? 0,
    LT_LARGE: xsx?.ltIndex ?? 1,
    RT_LARGE: xsx?.rtIndex ?? 1,
    PLUS: xsx?.plusIndex ?? m.buttonXIndex,
    BG: xsx?.viewIndex ?? m.buttonXIndex,
    DPAD: xsx?.dpadIndex ?? m.buttonXIndex,
  };
  const idx = idxMap[roleOrXsxIndex];
  return padFrames[idx] ?? xsxFrames[idx] ?? winFrames[idx];
}

/** Map a raw XSX button index used in custom KeyHelp rows to its logical Action. */
export function inferActionForXsxButtonIndex(xsxIdx: number): Action {
  const m = getKeyHelpLayout().keyhelp;
  const xsx = m.xsx;
  if (xsxIdx === m.buttonBIndex) return 'confirm';
  if (xsxIdx === m.buttonAIndex) return 'cancel';
  if (xsxIdx === m.buttonYIndex || xsxIdx === xsx?.yLargeIndex) return 'detail';
  if (xsxIdx === m.buttonXIndex || xsxIdx === xsx?.menuIndex || xsxIdx === xsx?.plusIndex) {
    return 'option';
  }
  if (xsxIdx === xsx?.viewIndex || xsxIdx === xsx?.dpadIndex) return 'bgToggle';
  if (xsxIdx === xsx?.lbIndex || xsxIdx === xsx?.lbLargeIndex || xsxIdx === xsx?.lbMidIndex) {
    return 'prevTab';
  }
  if (xsxIdx === xsx?.rbIndex || xsxIdx === xsx?.rbLargeIndex || xsxIdx === xsx?.rbMidIndex) {
    return 'nextTab';
  }
  if (xsxIdx === xsx?.ltIndex) return 'prevSubTab';
  if (xsxIdx === xsx?.rtIndex) return 'nextSubTab';
  return 'confirm';
}

function getButtonSprite(button: KeyHelpButtonId | 'RT', metrics: KeyHelpMetrics): SpriteDef {
  return (
    getPlatformButtonSprite(button) ??
    sprites.SPR_UI_Keyhelp_Camp_Button_XSX.frames['0'][metrics.buttonBIndex]
  );
}

function getLabelSprite(label: KeyHelpLabelId, metrics: KeyHelpMetrics): SpriteDef {
  const frames = sprites.SPR_UI_Keyhelp_Camp.frames['0'];
  const idxMap: Record<KeyHelpLabelId, number> = {
    confirm: metrics.confirmSpriteIndex,
    close: metrics.closeSpriteIndex,
    back: metrics.backSpriteIndex,
    party: metrics.partySpriteIndex,
    stats: metrics.statsSpriteIndex,
    checkJobs: metrics.checkJobsSpriteIndex,
    socialStats: metrics.socialStatsSpriteIndex,
    background: metrics.backgroundSpriteIndex,
    viewSkillsAffinity: metrics.viewSkillsAffinitySpriteIndex,
    personality: metrics.personalitySpriteIndex,
    info: metrics.infoSpriteIndex,
    sortByNo: metrics.sortByNoSpriteIndex,
    sortByStatus: metrics.sortByStatusSpriteIndex,
  };
  return frames[idxMap[label]];
}

/** Draw a right-aligned row of controller/PC button glyphs and KeyHelp labels into a SpriteBatch, registering clickable hit regions. */
export function drawKeyHelpBar(
  batch: SpriteBatch,
  entries: readonly KeyHelpEntry[],
  options: { rightX?: number; y?: number; alpha?: number; color?: RgbaTuple } = {},
): void {
  if (entries.length === 0) return;

  const layoutMeas = getKeyHelpLayout();
  const m = layoutMeas.keyhelp;
  const baseColor = options.color ?? layoutMeas.colors.white;
  const alpha = options.alpha ?? 1;
  const tint: RgbaTuple = [baseColor[0], baseColor[1], baseColor[2], baseColor[3] * alpha];

  const items = entries.map((e) => {
    const btn = getButtonSprite(e.button, m);
    const lbl = getLabelSprite(e.label, m);
    const btnW = btn.width * m.buttonScale;
    const lblW = lbl.width * m.labelScale;
    return {
      entry: e,
      btn,
      lbl,
      btnW,
      lblW,
      totalW: btnW + m.gapButtonToLabel + lblW,
    };
  });

  let totalRowWidth = 0;
  for (let i = 0; i < items.length; i++) {
    totalRowWidth += items[i].totalW;
    if (i > 0) totalRowWidth += m.gapBetweenEntries;
  }

  const rightX = options.rightX ?? meta.logicalWidth - m.rightMargin;
  const baseY = options.y ?? m.y;
  let cursorX = rightX - totalRowWidth;

  const shadowSpec = {
    color: layoutMeas.colors.helpShadow,
    offsetX: m.shadowOffsetX,
    offsetY: m.shadowOffsetY,
  };

  for (const item of items) {
    const color: RgbaTuple = item.entry.dimmed ? [tint[0], tint[1], tint[2], tint[3] * m.dimmedAlpha] : tint;
    const btnH = item.btn.height * m.buttonScale;
    const lblH = item.lbl.height * m.labelScale;
    const yOffsetBtn = (lblH - btnH) / 2;
    const boxH = Math.max(btnH, lblH);

    if (!item.entry.dimmed) registerKeyHelpHitRegion(cursorX, baseY, item.totalW, boxH, inferActionForKeyHelpEntry(item.entry));

    drawSpriteWithShadow(
      batch,
      item.btn,
      {
        x: cursorX,
        y: baseY + yOffsetBtn,
        scaleX: m.buttonScale,
        scaleY: m.buttonScale,
        color,
      },
      shadowSpec,
    );
    cursorX += item.btnW + m.gapButtonToLabel;

    drawSpriteWithShadow(
      batch,
      item.lbl,
      {
        x: cursorX,
        y: baseY,
        scaleX: m.labelScale,
        scaleY: m.labelScale,
        color,
      },
      shadowSpec,
    );
    cursorX += item.lblW + m.gapBetweenEntries;
  }
}

/** Return the texture URLs required by the shared KeyHelp sprite sheets. */
export function getKeyHelpTextureUrls(): string[] {
  return [
    ...sprites.SPR_UI_Keyhelp_Camp.textures,
    ...sprites.SPR_UI_Keyhelp_Camp_Button_XSX.textures,
    ...sprites.SPR_UI_Keyhelp_Camp_Button_PS4.textures,
    ...sprites.SPR_UI_Keyhelp_Camp_Button_PS5.textures,
    ...sprites.SPR_UI_Keyhelp_Camp_Button_Win64.textures,
  ];
}
