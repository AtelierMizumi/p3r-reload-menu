import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { fixture, menuGraph, plg, sprites } from '../../../src/generated';
import { cssFontFamily } from '../../../src/render/fontCss';
import { createSocialLinkScreen, type SocialLinkStateSnapshot } from '../../../src/screens/sociallink';
import {
  SL_MEAS,
  formatProfileDescription,
  resolveOutlineText,
  resolveSocialLinkEntries,
  resolveSocialLinkFontFamily,
} from '../../../src/screens/sociallink/data';

describe('socialLink data helpers', () => {
  it('resolves all 17 fixture social links with metadata, members, and tarot textures', () => {
    const entries = resolveSocialLinkEntries();
    expect(entries).toHaveLength(fixture.socialLinks.length);

    const fool = entries[0];
    expect(fool.socialLinkId).toBe('RC_FOOL___');
    expect(fool.communityName).toBe('SEES');
    expect(fool.rank).toBe(5);
    expect(fool.isMax).toBe(false);
    expect(fool.tarotTexKey).toContain('0000');
    expect(fool.bustupTexKey).toContain('0105');
    expect(fool.members.map((m) => m.name)).toEqual([
      'Mitsuru Kirijo',
      'Akihiko Sanada',
      'Shinjiro Aragaki',
      'Yukari Takeba',
      'Junpei Iori',
      'Fuuka Yamagishi',
      'Koromaru',
      'Ken Amada',
    ]);

    const hierophant = entries[3];
    expect(hierophant.socialLinkId).toBe('RC_HIEROPH');
    expect(hierophant.communityName).toBe('Old Couple');
    expect(hierophant.members.map((m) => m.name)).toEqual([
      'Bunkichi Kitamura',
      'Mitsuko Kitamura',
    ]);

    const moon = entries[15];
    expect(moon.socialLinkId).toBe('RC_MOON___');
    expect(moon.rank).toBe(10);
    expect(moon.isMax).toBe(true);
  });

  it('resolves BMD outline text by rank and substitutes protagonist name in profiles', () => {
    const foolOutline = resolveOutlineText(1, 5, false);
    expect(foolOutline).toContain('Yakushima');

    const moonOutline = resolveOutlineText(19, 10, false);
    expect(moonOutline).toContain('Gourmet King');

    const entries = resolveSocialLinkEntries();
    const death = entries.find((e) => e.socialLinkId === 'RC_DEATH__');
    expect(death).toBeDefined();
    const pharosProfile = formatProfileDescription(death!.members[0].rawDescription);
    expect(pharosProfile).toContain('Makoto Yuki');
    expect(pharosProfile).not.toContain('before ,');
  });
});

describe('createSocialLinkScreen', () => {
  function setupMachine(initialState: 'socialLink.list' | 'socialLink.detail' = 'socialLink.list') {
    const fsm = createMenuMachine(menuGraph, createClock('deterministic', 60));
    fsm.setState('root.idle', 5000);
    fsm.dispatch('open.socialLink');
    if (initialState === 'socialLink.detail') {
      fsm.dispatch('confirm');
    }
    const screen = createSocialLinkScreen();
    screen.enter(
      { screenId: 'root', subStateId: 'root.idle', enteredAt: 5000, frame: 5000 },
      5080,
    );
    if (initialState === 'socialLink.detail') {
      screen.onAction?.('confirm', 5190);
    }
    return { fsm, screen };
  }

  it('exposes socialLink screenId and both list/detail subStates', () => {
    const screen = createSocialLinkScreen();
    expect(screen.id).toBe('socialLink');
    expect(screen.subStates).toContain('socialLink.list');
    expect(screen.subStates).toContain('socialLink.detail');
  });

  it('navigates list rows with scroll window clamping and wrapping', () => {
    const { screen } = setupMachine('socialLink.list');
    let state: SocialLinkStateSnapshot = screen.getState();
    expect(state.selectedIndex).toBe(0);
    expect(state.scrollOffset).toBe(0);

    // Move down 6 times -> selectedIndex=6, 5-row window scrolls to offset=2
    for (let i = 0; i < 6; i += 1) {
      screen.onAction?.('down', 5100 + i * 10);
    }
    state = screen.getState();
    expect(state.selectedIndex).toBe(6);
    expect(state.scrollOffset).toBe(2);

    // Wrap backwards from 0 -> 16
    const { screen: screen2 } = setupMachine('socialLink.list');
    screen2.onAction?.('up', 5100);
    state = screen2.getState();
    expect(state.selectedIndex).toBe(fixture.socialLinks.length - 1);
    expect(state.scrollOffset).toBe(fixture.socialLinks.length - 5);
  });

  it('switches links with L/R and scrolls multi-member lists in socialLink.detail', () => {
    const { screen } = setupMachine('socialLink.detail');

    // Fool has 8 SEES members; scrolling down selects Akihiko Sanada (1), Shinjiro (2), etc.
    screen.onAction?.('down', 5210);
    expect(screen.getState().selectedMemberIndex).toBe(1);
    screen.onAction?.('up', 5220);
    expect(screen.getState().selectedMemberIndex).toBe(0);

    // nextTab advances Fool -> Magician and resets selectedMemberIndex
    screen.onAction?.('nextTab', 5400);
    let st = screen.getState();
    expect(st.selectedIndex).toBe(1);
    expect(st.selectedMemberIndex).toBe(0);

    // prevTab wraps from Fool (0) -> Sun (16)
    screen.onAction?.('prevTab', 5410);
    expect(screen.getState().selectedIndex).toBe(0);
    screen.onAction?.('prevTab', 5420);
    expect(screen.getState().selectedIndex).toBe(fixture.socialLinks.length - 1);
    screen.onAction?.('nextTab', 5430);
    expect(screen.getState().selectedIndex).toBe(0);
  });

  it('transitions cleanly between list, detail, and root via FSM edges', () => {
    const fsm = createMenuMachine(menuGraph, createClock('deterministic', 60));
    fsm.setState('root.idle', 5000);
    fsm.dispatch('open.socialLink');
    expect(fsm.state().subStateId).toBe('socialLink.list');

    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('socialLink.detail');

    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('socialLink.list');

    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('root.idle');
  });

  it('lets < L / R > straddle the title and the black band, constrains Mitsuru bio heading clear of portrait border, frames Makoto cleanly, and uses Camp Sans', () => {
    expect(resolveSocialLinkFontFamily()).toBe('FOT-SkipPro-E');
    expect(cssFontFamily(resolveSocialLinkFontFamily())).toBe('"FOT-SkipPro-E", sans-serif');
    const repoRoot = resolve(__dirname, '../../..');
    for (const rel of [
      'src/screens/sociallink/index.ts',
      'src/screens/sociallink/data.ts',
      'data/measurements/sociallink-layout.json',
    ]) {
      const content = readFileSync(resolve(repoRoot, rel), 'utf8');
      expect(content).not.toMatch(/(?<![-\w])serif\b|Georgia|Times New Roman|FOT-ModeMinA/i);
    }

    const d = SL_MEAS.detail;
    const commuShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === SL_MEAS.plg.commuTitle)!;
    let maxPlgY = -Infinity;
    for (let i = 0; i < commuShape.vertices.length; i += 3) {
      maxPlgY = Math.max(maxPlgY, commuShape.vertices[i + 1]);
    }
    const commuBottomY = d.commuPlgY + maxPlgY * d.commuPlgScale;
    const chevSpr = sprites.SPR_UI_Camp.frames['0'][SL_MEAS.sprites.chevronFilled];
    const chevTopY = d.chevronY - (chevSpr.height * d.chevronScale) * 0.5;
    const bandTopY = Math.min(...d.panelBlack.filter((_, i) => i % 2 === 1));
    // Footage: the title stands on the white panel; both controls overlap its feet and the black band.
    for (const [topY, bottomY] of [
      [chevTopY, d.chevronY * 2 - chevTopY],
      [d.bumperY - d.bumperHitSize * 0.5, d.bumperY + d.bumperHitSize * 0.5],
    ]) {
      expect(topY).toBeLessThan(commuBottomY);
      expect(bottomY).toBeGreaterThan(bandTopY);
    }

    // Footage: the bio heading is drawn at its native size. Its 660 px cell is mostly blank on the right, so only the
    // glyphs (not the cell) have to clear the portrait border.
    const mitsuruSpr = sprites.SPR_UI_Camp.frames['0'][837];
    const effectiveScale = Math.min(d.profileNameScale, d.profileNameMaxWidth / mitsuruSpr.width);
    const nameBottomY = d.profileNameY + mitsuruSpr.height * effectiveScale;
    expect(effectiveScale).toBe(1);
    expect(d.profileNameX + mitsuruSpr.width).toBeLessThan(1920);
    expect(nameBottomY).toBeLessThan(d.profileDescY);

    // Makoto uses the game's own Commu camera row: no hand-tuned screen or camera offsets.
    expect(Object.keys(d).filter((key) => key.startsWith('hero'))).toEqual([]);
  });
});
