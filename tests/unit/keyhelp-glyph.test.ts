import { describe, expect, it } from 'vitest';
import { createSpriteBatch } from '../../src/render/spr';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
  glyphPlatformForDevice,
  handleKeyHelpPointer,
  setKeyHelpGlyphPlatform,
} from '../../src/screens/shared/keyhelp';

describe('KeyHelp glyph platform & PC keycaps (BUG-INPUT-03 / BUG-UX-08)', () => {
  it('maps kbm to true Win64 keycap sprites and gamepad to XSX controller sprites', () => {
    expect(glyphPlatformForDevice('kbm')).toBe('Win64');
    expect(glyphPlatformForDevice('gamepad')).toBe('XSX');

    setKeyHelpGlyphPlatform('Win64');
    const winConfirm = getPlatformButtonSprite('B');
    const winCancel = getPlatformButtonSprite('A');
    const winDetail = getPlatformButtonSprite('Y');
    const winOption = getPlatformButtonSprite('X');
    const winLbLarge = getPlatformButtonSprite('LB_LARGE');
    const winRbLarge = getPlatformButtonSprite('RB_LARGE');
    const winDpadBg = getPlatformButtonSprite(2);
    expect(winConfirm?.texture).toContain('/_Win64/');
    expect(winConfirm?.width).toBe(46);
    expect(winCancel?.width).toBe(46);
    expect(winDetail?.width).toBe(46);
    expect(winOption?.width).toBe(46);
    expect(winDpadBg?.width).toBe(46);
    expect([winDpadBg?.u0, winDpadBg?.v0]).toEqual([
      getPlatformButtonSprite('BG')?.u0,
      getPlatformButtonSprite('BG')?.v0,
    ]);
    expect(winLbLarge?.width).toBe(170);
    expect(winRbLarge?.width).toBe(170);
    expect([winConfirm?.u0, winConfirm?.v0]).not.toEqual([winCancel?.u0, winCancel?.v0]);
    expect([winDetail?.u0, winDetail?.v0]).not.toEqual([winOption?.u0, winOption?.v0]);

    setKeyHelpGlyphPlatform('XSX');
    const xsxConfirm = getPlatformButtonSprite('B');
    expect(xsxConfirm?.texture).toContain('/_XSX/');

    expect(glyphPlatformForDevice('gamepad', 'ps4')).toBe('PS4');
    expect(glyphPlatformForDevice('gamepad', 'ps5')).toBe('PS5');
    setKeyHelpGlyphPlatform('PS4');
    expect(getPlatformButtonSprite('B')?.texture).toContain('/_PS4/');
    expect(getPlatformButtonSprite('LB_LARGE')?.texture).toContain('/_PS4/');
    setKeyHelpGlyphPlatform('PS5');
    expect(getPlatformButtonSprite('B')?.texture).toContain('/_PS5/');
    expect(getPlatformButtonSprite('A')?.texture).toContain('/_PS5/');
  });

  it('preloads all platform glyph sheets (Win64, XSX, PS4, PS5) and registers clickable hit regions for KeyHelp entries', () => {
    const urls = getKeyHelpTextureUrls();
    expect(urls.some((u) => u.includes('/_Win64/'))).toBe(true);
    expect(urls.some((u) => u.includes('/_XSX/'))).toBe(true);
    expect(urls.some((u) => u.includes('/_PS4/'))).toBe(true);
    expect(urls.some((u) => u.includes('/_PS5/'))).toBe(true);

    clearKeyHelpHitRegions();
    const batch = createSpriteBatch();
    drawKeyHelpBar(batch, [
      { button: 'Y', label: 'stats' },
      { button: 'B', label: 'confirm' },
      { button: 'A', label: 'back' },
    ], { rightX: 1862, y: 1010 });

    const triggered: string[] = [];
    // Rightmost entry is 'A' + 'back' -> cancel near x=1800, y=1025
    expect(handleKeyHelpPointer({ type: 'down', x: 1820, y: 1025 }, (a) => triggered.push(a))).toBe(true);
    expect(triggered).toEqual(['cancel']);
    batch.dispose?.();
  });
});
