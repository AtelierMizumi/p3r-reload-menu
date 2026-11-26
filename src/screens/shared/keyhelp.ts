import * as THREE from 'three';
import { measurements, meta, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import type { InputDevice } from '../../engine/input';

export type KeyHelpButtonId = 'B' | 'A' | 'X' | 'Y';
export type KeyHelpLabelId = 'confirm' | 'close' | 'back' | 'party' | 'stats';

export interface KeyHelpEntry {
  readonly button: KeyHelpButtonId;
  readonly label: KeyHelpLabelId;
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
  readonly buttonBIndex: number;
  readonly buttonAIndex: number;
  readonly buttonXIndex: number;
  readonly buttonYIndex: number;
  readonly shadowOffsetX: number;
  readonly shadowOffsetY: number;
}

interface RootLayoutMeasurement {
  readonly keyhelp: KeyHelpMetrics;
  readonly colors: {
    readonly white: RgbaTuple;
    readonly helpShadow: RgbaTuple;
  };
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

export type GlyphPlatform = 'XSX' | 'Win64';

let glyphPlatform: GlyphPlatform = 'XSX';

/** Select the platform glyph sheet used by every KeyHelp bar drawn after this call. */
export function setKeyHelpGlyphPlatform(platform: GlyphPlatform): void {
  glyphPlatform = platform;
}

/** Keyboard/mouse input shows the Win64 glyph set; gamepad input shows the XSX set. */
export function glyphPlatformForDevice(device: InputDevice): GlyphPlatform {
  return device === 'kbm' ? 'Win64' : 'XSX';
}

function getButtonSprite(button: KeyHelpButtonId, metrics: KeyHelpMetrics): SpriteDef {
  const sheet =
    glyphPlatform === 'Win64'
      ? sprites.SPR_UI_Keyhelp_Camp_Button_Win64
      : sprites.SPR_UI_Keyhelp_Camp_Button_XSX;
  const frames = sheet.frames['0'];
  const idxMap: Record<KeyHelpButtonId, number> = {
    B: metrics.buttonBIndex,
    A: metrics.buttonAIndex,
    X: metrics.buttonXIndex,
    Y: metrics.buttonYIndex,
  };
  return frames[idxMap[button]];
}

function getLabelSprite(label: KeyHelpLabelId, metrics: KeyHelpMetrics): SpriteDef {
  const frames = sprites.SPR_UI_Keyhelp_Camp.frames['0'];
  const idxMap: Record<KeyHelpLabelId, number> = {
    confirm: metrics.confirmSpriteIndex,
    close: metrics.closeSpriteIndex,
    back: metrics.backSpriteIndex,
    party: metrics.partySpriteIndex,
    stats: metrics.statsSpriteIndex,
  };
  return frames[idxMap[label]];
}

/** Draw a right-aligned row of controller button glyphs and KeyHelp labels into a SpriteBatch. */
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
    return { btn, lbl, btnW, lblW, totalW: btnW + m.gapButtonToLabel + lblW };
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
    const btnH = item.btn.height * m.buttonScale;
    const lblH = item.lbl.height * m.labelScale;
    const yOffsetBtn = (lblH - btnH) / 2;

    drawSpriteWithShadow(
      batch,
      item.btn,
      {
        x: cursorX,
        y: baseY + yOffsetBtn,
        scaleX: m.buttonScale,
        scaleY: m.buttonScale,
        color: tint,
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
        color: tint,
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
    ...sprites.SPR_UI_Keyhelp_Camp_Button_Win64.textures,
  ];
}
