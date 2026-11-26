import { describe, expect, it } from 'vitest';
import { resolveFontFamily } from '../../../src/screens/persona/data';
import { cssFontFamily } from '../../../src/render/fontCss';

describe('persona font resolution (BUG-SHADE-03)', () => {
  it('resolves the primary face from fonts.faces, not the fonts root object', () => {
    expect(resolveFontFamily()).toBe('FOT-SkipPro-E');
  });

  it('wraps a named family in quotes with a generic fallback', () => {
    expect(cssFontFamily('FOT-SkipPro-E')).toBe('"FOT-SkipPro-E", sans-serif');
  });

  it('never quotes a generic family name', () => {
    expect(cssFontFamily('sans-serif')).toBe('sans-serif');
  });
});
