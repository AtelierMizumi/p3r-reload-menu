import { describe, expect, it } from 'vitest';
import {
  getKeyHelpTextureUrls,
  glyphPlatformForDevice,
  setKeyHelpGlyphPlatform,
} from '../../src/screens/shared/keyhelp';

describe('KeyHelp glyph platform (BUG-INPUT-03)', () => {
  it('maps kbm to the Win64 glyph sheet and gamepad to the XSX sheet', () => {
    expect(glyphPlatformForDevice('kbm')).toBe('Win64');
    expect(glyphPlatformForDevice('gamepad')).toBe('XSX');
  });

  it('preloads both glyph sheets so a device switch never shows a missing texture', () => {
    const urls = getKeyHelpTextureUrls();
    expect(urls.some((u) => u.includes('/_Win64/'))).toBe(true);
    expect(urls.some((u) => u.includes('/_XSX/'))).toBe(true);
    setKeyHelpGlyphPlatform('Win64');
    setKeyHelpGlyphPlatform('XSX');
  });
});
