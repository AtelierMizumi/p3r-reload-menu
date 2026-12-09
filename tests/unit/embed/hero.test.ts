import { describe, expect, it } from 'vitest';
import {
  EMBED_SCENE_SPECS,
  getStartAnimFrames,
  isAllowedEmbedOrigin,
  isHeroEmbedMode,
  mapAtelierSceneToP3RScreen,
  resolveEmbedSceneSpec,
  sanitizeObjectPosition,
} from '../../../src/embed/hero';

describe('embed hero mode v2', () => {
  it('detects ?embed=hero query parameter accurately', () => {
    expect(isHeroEmbedMode('?embed=hero')).toBe(true);
    expect(isHeroEmbedMode('?foo=1&embed=hero')).toBe(true);
    expect(isHeroEmbedMode('')).toBe(false);
    expect(isHeroEmbedMode('?mode=playground')).toBe(false);
  });

  it('maps Atelier scene IDs to canonical P3R ScreenIds (including socialLink camelCase)', () => {
    expect(mapAtelierSceneToP3RScreen('main')).toBe('root');
    expect(mapAtelierSceneToP3RScreen('projects')).toBe('skill');
    expect(mapAtelierSceneToP3RScreen('journal')).toBe('quest');
    expect(mapAtelierSceneToP3RScreen('post')).toBe('socialLink');
    expect(mapAtelierSceneToP3RScreen('portfolio')).toBe('stats');
    expect(mapAtelierSceneToP3RScreen('music')).toBe('system');
    expect(mapAtelierSceneToP3RScreen('about')).toBe('equip');
    expect(mapAtelierSceneToP3RScreen('archive')).toBe('calendar');
    expect(mapAtelierSceneToP3RScreen('contact')).toBe('socialLink');
    expect(mapAtelierSceneToP3RScreen('config')).toBe('system');
    expect(mapAtelierSceneToP3RScreen('lounge')).toBe('item');
    expect(mapAtelierSceneToP3RScreen('unknown')).toBe('root');
  });

  it('resolves distinct authentic PC0051 poses, backdrops, and renderModes across all 11 Atelier scenes', () => {
    expect(Object.keys(EMBED_SCENE_SPECS).sort()).toEqual([
      'about',
      'archive',
      'config',
      'contact',
      'journal',
      'lounge',
      'main',
      'music',
      'portfolio',
      'post',
      'projects',
    ]);

    const main = resolveEmbedSceneSpec('main');
    expect(main.screenKey).toBe('Top');
    expect(main.startAnim).toBe('A_PC0051_UIA0001_BASE_CampTopStart');
    expect(main.loopAnim).toBe('A_PC0051_UIA0002_BASE_CampTopLoop');
    expect(main.showWhiteWedge).toBe(true);
    expect(main.showCharacter).toBe(true);

    const post = resolveEmbedSceneSpec('post');
    expect(post.screenId).toBe('socialLink');
    expect(post.screenKey).toBe('Commu');
    expect(post.startAnim).toBe('A_PC0051_UIA0015_BASE_CommuListStart');
    expect(post.loopAnim).toBe('A_PC0051_UIA0016_BASE_CommuListLoop');

    const music = resolveEmbedSceneSpec('music');
    expect(music.screenId).toBe('system');
    expect(music.screenKey).toBe('Config');
    expect(music.lookAdjustKey).toBe('Config');
    expect(music.startAnim).toBe('A_PC0051_UIA0022_BASE_SYSTEMCONFIGBGM');
    expect(music.loopAnim).toBe('A_PC0051_UIA0023_BASE_SYSTEMCONFIGBGMLOOP');

    const lounge = resolveEmbedSceneSpec('lounge');
    expect(lounge.renderMode).toBe('itemSilhouette');

    const archive = resolveEmbedSceneSpec('archive');
    expect(archive.screenId).toBe('calendar');
    expect(archive.showCharacter).toBe(false);
    expect(archive.startAnim).toBeNull();
  });

  it('computes authentic start animation frame durations from generated PC0051 metadata', () => {
    expect(getStartAnimFrames('A_PC0051_UIA0001_BASE_CampTopStart')).toBe(100);
    expect(getStartAnimFrames('A_PC0051_UIA0011_BASE_CampQUEST')).toBe(20);
    expect(getStartAnimFrames('A_PC0051_UIA0015_BASE_CommuListStart')).toBe(15);
    expect(getStartAnimFrames(null)).toBe(0);
  });

  it('allows only Atelier production and local dev origins', () => {
    expect(isAllowedEmbedOrigin('https://minhthuan.dev')).toBe(true);
    expect(isAllowedEmbedOrigin('https://www.minhthuan.dev')).toBe(true);
    expect(isAllowedEmbedOrigin('http://localhost:4321')).toBe(true);
    expect(isAllowedEmbedOrigin('http://127.0.0.1:4321')).toBe(true);
    expect(isAllowedEmbedOrigin('https://evil.example')).toBe(false);
    expect(isAllowedEmbedOrigin('null')).toBe(false);
    expect(isAllowedEmbedOrigin('')).toBe(false);
  });

  it('sanitizes allowed CSS object-position values', () => {
    expect(sanitizeObjectPosition('center bottom')).toBe('center bottom');
    expect(sanitizeObjectPosition('left bottom')).toBe('left bottom');
    expect(sanitizeObjectPosition('url(javascript:alert(1))')).toBeNull();
  });
});
