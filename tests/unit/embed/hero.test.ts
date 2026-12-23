import { describe, expect, it } from 'vitest';
import {
  EMBED_SCENE_SPECS,
  buildHeroLayerStack,
  embedSuitekiFrameIndex,
  getStartAnimFrames,
  isAllowedEmbedOrigin,
  isHeroEmbedMode,
  isSoftwareGlRenderer,
  mapAtelierSceneToP3RScreen,
  resolveEmbedSceneSpec,
  resolveViewWindow,
  sanitizeFraming,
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

    // Pp2001 is held on the social link screen only: the list pose for contact, the detail pose for post.
    expect(resolveEmbedSceneSpec('contact').tarotPose).toBe('list');
    expect(post.tarotPose).toBe('detail');
    expect(main.tarotPose).toBeNull();
    expect(resolveEmbedSceneSpec('music').tarotPose).toBeNull();

    const lounge = resolveEmbedSceneSpec('lounge');
    expect(lounge.renderMode).toBe('itemSilhouette');

    const archive = resolveEmbedSceneSpec('archive');
    expect(archive.screenId).toBe('calendar');
    expect(archive.showCharacter).toBe(false);
    expect(archive.startAnim).toBeNull();
  });

  it('computes authentic start animation frame durations from generated PC0051 metadata', () => {
    expect(getStartAnimFrames('A_PC0051_UIA0001_BASE_CampTopStart')).toBe(200);
    expect(getStartAnimFrames('A_PC0051_UIA0011_BASE_CampQUEST')).toBe(40);
    expect(getStartAnimFrames('A_PC0051_UIA0015_BASE_CommuListStart')).toBe(30);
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

  it('sanitizes host framing: finite numbers only, offsets and scale clamped', () => {
    expect(sanitizeFraming({ x: 0.2, y: -0.1, scale: 1.2 })).toEqual({ x: 0.2, y: -0.1, scale: 1.2 });
    expect(sanitizeFraming({ x: 9, y: -9, scale: 99 })).toEqual({ x: 1, y: -1, scale: 2 });
    expect(sanitizeFraming({ x: 0, y: 0, scale: 0.01 })).toEqual({ x: 0, y: 0, scale: 0.5 });
    expect(sanitizeFraming({ x: Number.NaN, y: 0, scale: 1 })).toBeNull();
    expect(sanitizeFraming({ x: '1', y: 0, scale: 1 })).toBeNull();
    expect(sanitizeFraming(null)).toBeNull();
    expect(sanitizeFraming({ x: 0.1, y: 0.1 })).toBeNull();
  });

  it('turns framing into a camera view window that zooms about the frame centre', () => {
    expect(resolveViewWindow({ x: 0, y: 0, scale: 1 })).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    // zoom 2 shows half the frame; a +0.25 shift moves content right, so the window slides left
    expect(resolveViewWindow({ x: 0.25, y: -0.5, scale: 2 })).toEqual({
      x: 0.25 - 0.125,
      y: 0.25 + 0.25,
      width: 0.5,
      height: 0.5,
    });
  });
  it('throttles only true software rasterisers, never hardware Mesa drivers on Linux', () => {
    expect(isSoftwareGlRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareGlRenderer('llvmpipe (LLVM 19.1.7, 256 bits)')).toBe(true);
    expect(isSoftwareGlRenderer('ANGLE (Mesa, llvmpipe (LLVM 19.1.7, 256 bits), OpenGL ES 3.2)')).toBe(true);
    expect(isSoftwareGlRenderer('softpipe')).toBe(true);
    expect(isSoftwareGlRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)')).toBe(true);

    expect(isSoftwareGlRenderer('ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2)')).toBe(false);
    expect(isSoftwareGlRenderer('ANGLE (AMD, AMD Radeon 780M (radeonsi, gfx1103, LLVM 19.1.7, DRM 3.59), OpenGL ES 3.2)')).toBe(false);
    expect(isSoftwareGlRenderer('Mesa Intel(R) UHD Graphics 620 (KBL GT2)')).toBe(false);
    expect(isSoftwareGlRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060, OpenGL 4.5)')).toBe(false);
    expect(isSoftwareGlRenderer('')).toBe(false);
  });

  it('computes Suiteki splash sprite indices across the 34-frame window', () => {
    expect(embedSuitekiFrameIndex(-1)).toBeNull();
    expect(embedSuitekiFrameIndex(0)).toBe(140);
    expect(embedSuitekiFrameIndex(33)).toBe(149);
    expect(embedSuitekiFrameIndex(34)).toBeNull();
  });

  it('places over-character layers (Suiteki) above character in the hero stack', () => {
    const fake = (id: string) => ({ id }) as any;
    const fakeBackdrop = { buildHologramLayers: () => [fake('holo')] } as any;
    const stack = buildHeroLayerStack(
      [fake('base')],
      [fake('under')],
      [fake('chara')],
      fakeBackdrop,
      {} as any,
      [fake('embed-hero-suiteki')],
    );
    expect(stack.map((l) => l.id)).toEqual(['base', 'under', 'holo', 'chara', 'embed-hero-suiteki']);
  });
});
