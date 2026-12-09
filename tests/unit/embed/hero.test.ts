import { describe, expect, it } from 'vitest';
import {
  isAllowedEmbedOrigin,
  isHeroEmbedMode,
  mapAtelierSceneToP3RScreen,
} from '../../../src/embed/hero';

describe('embed hero mode', () => {
  it('detects ?embed=hero query parameter accurately', () => {
    expect(isHeroEmbedMode('?embed=hero')).toBe(true);
    expect(isHeroEmbedMode('?foo=1&embed=hero')).toBe(true);
    expect(isHeroEmbedMode('')).toBe(false);
    expect(isHeroEmbedMode('?mode=playground')).toBe(false);
  });

  it('maps Atelier scene IDs to canonical P3R screen IDs', () => {
    expect(mapAtelierSceneToP3RScreen('main')).toBe('root');
    expect(mapAtelierSceneToP3RScreen('projects')).toBe('skill');
    expect(mapAtelierSceneToP3RScreen('journal')).toBe('quest');
    expect(mapAtelierSceneToP3RScreen('portfolio')).toBe('stats');
    expect(mapAtelierSceneToP3RScreen('music')).toBe('item');
    expect(mapAtelierSceneToP3RScreen('about')).toBe('persona');
    expect(mapAtelierSceneToP3RScreen('archive')).toBe('calendar');
    expect(mapAtelierSceneToP3RScreen('contact')).toBe('sociallink');
    expect(mapAtelierSceneToP3RScreen('config')).toBe('system');
    expect(mapAtelierSceneToP3RScreen('lounge')).toBe('equip');
    expect(mapAtelierSceneToP3RScreen('unknown')).toBe('root');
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
});
