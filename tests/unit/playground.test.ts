import { beforeEach, describe, expect, it } from 'vitest';
import {
  enablePlayground,
  getPlaygroundState,
  resetPlayground,
  setPlaygroundCharacter,
  setPlaygroundPropsEnabled,
  setPlaygroundTheme,
  subscribePlaygroundState,
} from '../../src/playground/state';
import { getPlaygroundMeasurements, getPlaygroundTheme, isPlaygroundMode } from '../../src/playground/theme';

describe('playground mode & theme state', () => {
  beforeEach(() => {
    resetPlayground();
  });

  it('activates only when mode=playground and never when replay= is present', () => {
    expect(isPlaygroundMode('')).toBe(false);
    expect(isPlaygroundMode('?frame=138')).toBe(false);
    expect(isPlaygroundMode('?replay=4d6x1CIgLSc')).toBe(false);
    expect(isPlaygroundMode('?mode=playground&replay=4d6x1CIgLSc')).toBe(false);
    expect(isPlaygroundMode('?mode=playground')).toBe(true);
    expect(isPlaygroundMode('?mode=playground&foo=1')).toBe(true);
  });

  it('isolates default state to PC0051 Makoto Blue with zero theme override and zero props', () => {
    const s = getPlaygroundState();
    expect(s.active).toBe(false);
    expect(s.characterId).toBe('PC0051');
    expect(s.themeId).toBe('makotoBlue');
    expect(s.theme).toBeNull();
    expect(s.propsEnabled).toBe(false);
  });

  it('switches characters, themes, and accessory props cleanly and notifies subscribers', () => {
    const meas = getPlaygroundMeasurements();
    expect(meas.themes.kirijoCrimson.characterId).toBe('PC0005');
    expect(meas.themes.makotoBlue.characterId).toBe('PC0051');

    let seenCount = 0;
    const unsub = subscribePlaygroundState(() => {
      seenCount += 1;
    });

    enablePlayground('kirijoCrimson');
    expect(getPlaygroundState().active).toBe(true);
    expect(getPlaygroundState().characterId).toBe('PC0005');
    expect(getPlaygroundState().theme?.id).toBe('kirijoCrimson');
    expect(getPlaygroundState().propsEnabled).toBe(true);

    setPlaygroundPropsEnabled(false);
    expect(getPlaygroundState().propsEnabled).toBe(false);

    setPlaygroundTheme('makotoBlue');
    expect(getPlaygroundState().theme).toBeNull();

    setPlaygroundCharacter('PC0051');
    expect(getPlaygroundState().characterId).toBe('PC0051');
    expect(getPlaygroundState().propsEnabled).toBe(false);

    const crimson = getPlaygroundTheme('kirijoCrimson');
    expect(crimson.backdrop.monoTint[0]).toBeGreaterThan(crimson.backdrop.monoTint[2]);

    unsub();
    expect(seenCount).toBeGreaterThanOrEqual(4);
  });
});
