import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine, type MenuState, type SubStateId } from '../../../src/engine/fsm';
import { fixture } from '../../../src/generated/fixture';
import { layout } from '../../../src/generated/layout';
import { materials } from '../../../src/generated/materials';
import { measurements } from '../../../src/generated/measurements';
import { menuGraph } from '../../../src/generated/menuGraph';
import { meta } from '../../../src/generated/meta';
import { params } from '../../../src/generated/params';
import { plg } from '../../../src/generated/plg';
import { sprites } from '../../../src/generated/sprites';
import { createPersonaScreen } from '../../../src/screens/persona';
import { createInitialStock, resolveSkillInfo } from '../../../src/screens/persona/data';
import type { P3RApp } from '../../../src/app';

function makeState(subStateId: SubStateId, frame: number): MenuState {
  return {
    screenId: 'persona',
    subStateId,
    enteredAt: frame,
    frame,
  };
}

describe('Camp Persona Screen Module (persona.list, persona.status, statusBackgroundOff, releaseConfirm)', () => {
  it('registers all 4 persona sub-states and exposes calibrated measurements', () => {
    const screen = createPersonaScreen();
    expect(screen.id).toBe('persona');
    expect(screen.subStates).toEqual([
      'persona.list',
      'persona.status',
      'persona.statusBackgroundOff',
      'persona.releaseConfirm',
    ]);
    expect(measurements['persona-layout']).toBeDefined();
    expect(params.DT_CampParamPersona).toBeDefined();
    expect(params.DT_CampHologramTable.Persona).toBeDefined();
    expect(params.DT_CampHologramTable.PersonaStatus).toBeDefined();
    expect(layout.DT_UILayout_PersonaList).toBeDefined();
    expect(layout.DT_UILayout_PersonaStatus).toBeDefined();
    expect(materials.MI_UI_Camp_PersonaStatus_BG).toBeDefined();
    expect(sprites.SPR_UI_Camp.frames['0'].length).toBeGreaterThan(755);
    expect(sprites.SPR_UI_Camp_Theurgia.frames['0'].length).toBeGreaterThan(65);
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Persona')).toBe(true);
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'PersonaStatus Square')).toBe(true);
  });

  it('persona.list: initializes 12 stock Personas with Seiryu equipped, supports wrap-around cursor and confirm equip', () => {
    const screen = createPersonaScreen();
    screen.enter(makeState('persona.list', 1377), 1377);

    expect(screen.getStockCount()).toBe(fixture.personas.length);
    expect(screen.getSelectedIndex()).toBe(0);
    expect(screen.getEquippedPersonaId()).toBe('PS0119');
    expect(screen.getCurrentPersonaId()).toBe('PS0119');

    screen.onAction('up', 1400);
    expect(screen.getSelectedIndex()).toBe(fixture.personas.length - 1);
    expect(screen.getCurrentPersonaId()).toBe('PS0085');

    screen.onAction('down', 1410);
    expect(screen.getSelectedIndex()).toBe(0);
    screen.onAction('down', 1420);
    screen.onAction('down', 1430);
    expect(screen.getSelectedIndex()).toBe(2);
    expect(screen.getCurrentPersonaId()).toBe('PS0102');

    screen.onAction('confirm', 1440);
    expect(screen.getEquippedPersonaId()).toBe('PS0102');
  });

  it('counts its opening from the moment the menu switches to it, given the screen being left', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const screen = createPersonaScreen();
    screen.setContext?.({ fsm } as unknown as P3RApp);
    const left = fsm.state();
    expect(left.screenId).toBe('root');
    fsm.dispatch('open.persona');
    screen.enter(left, 1377);
    expect(screen.getOpenFrame()).toBe(1377);
    clock.dispose();
  });

  it('persona.status: views current Persona details, cycles with nextTab/prevTab, equips with confirm, and exits with cancel', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    expect(fsm.dispatch('open.persona')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.list');

    const screen = createPersonaScreen();
    screen.enter(makeState('persona.list', 1377), 1377);

    screen.onAction('down', 1500);
    screen.onAction('down', 1510);
    screen.onAction('down', 1520);
    expect(screen.getCurrentPersonaId()).toBe('PS0152');

    expect(fsm.dispatch('detail')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.status');
    screen.enter(makeState('persona.status', 1612), 1612);
    expect(screen.getCurrentPersonaId()).toBe('PS0152');

    screen.onAction('nextTab', 1675);
    expect(screen.getCurrentPersonaId()).toBe('PS0094');

    screen.onAction('confirm', 1733);
    expect(screen.getEquippedPersonaId()).toBe('PS0094');

    screen.onAction('nextTab', 1785);
    expect(screen.getCurrentPersonaId()).toBe('PS0199');
    screen.onAction('confirm', 1820);
    expect(screen.getEquippedPersonaId()).toBe('PS0199');

    screen.onAction('prevTab', 1840);
    expect(screen.getCurrentPersonaId()).toBe('PS0094');

    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.list');
    screen.enter(makeState('persona.list', 1884), 1884);
    expect(screen.getCurrentPersonaId()).toBe('PS0094');
    clock.dispose();
  });

  it('UNVERIFIED-VISUAL persona.statusBackgroundOff: bgToggle hides and restores background', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    fsm.dispatch('open.persona');
    fsm.dispatch('detail');
    expect(fsm.state().subStateId).toBe('persona.status');

    const screen = createPersonaScreen();
    screen.enter(makeState('persona.list', 1377), 1377);
    screen.onAction('down', 1400);
    screen.onAction('down', 1410);
    screen.onAction('down', 1420);
    screen.enter(makeState('persona.status', 1612), 1612);

    expect(screen.isBackgroundVisible()).toBe(true);

    expect(fsm.dispatch('bgToggle')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.statusBackgroundOff');
    screen.enter(makeState('persona.statusBackgroundOff', 1650), 1650);
    expect(screen.isBackgroundVisible()).toBe(false);

    expect(fsm.dispatch('bgToggle')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.status');
    screen.enter(makeState('persona.status', 1660), 1660);
    expect(screen.isBackgroundVisible()).toBe(true);

    expect(fsm.dispatch('bgToggle')).toBe(true);
    screen.enter(makeState('persona.statusBackgroundOff', 1665), 1665);
    expect(screen.isBackgroundVisible()).toBe(false);
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.list');
    screen.enter(makeState('persona.list', 1670), 1670);
    expect(screen.isBackgroundVisible()).toBe(true);
    clock.dispose();
  });

  it('UNVERIFIED-VISUAL persona.releaseConfirm: defaults to Cancel, toggles choice, deletes unequipped Persona, blocks equipped Persona', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    fsm.dispatch('open.persona');

    const screen = createPersonaScreen();
    screen.enter(makeState('persona.list', 1377), 1377);

    expect(screen.getCurrentPersonaId()).toBe('PS0119');
    expect(screen.onAction('option', 1500)).toBe(true);
    expect(screen.isReleaseBlockedNoticeVisible()).toBe(true);

    screen.onAction('up', 1520);
    expect(screen.getCurrentPersonaId()).toBe('PS0085');
    expect(screen.onAction('option', 1530)).toBe(false);
    expect(fsm.dispatch('option')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.releaseConfirm');
    screen.enter(makeState('persona.releaseConfirm', 1531), 1531);

    expect(screen.getConfirmChoice()).toBe(1);

    screen.onAction('left', 1540);
    expect(screen.getConfirmChoice()).toBe(0);
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.list');
    screen.enter(makeState('persona.list', 1550), 1550);
    expect(screen.getStockCount()).toBe(fixture.personas.length);

    expect(fsm.dispatch('option')).toBe(true);
    screen.enter(makeState('persona.releaseConfirm', 1560), 1560);
    expect(screen.getConfirmChoice()).toBe(1);
    screen.onAction('up', 1565);
    expect(screen.getConfirmChoice()).toBe(0);
    screen.onAction('confirm', 1570);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('persona.list');
    screen.enter(makeState('persona.list', 1571), 1571);
    expect(screen.getStockCount()).toBe(fixture.personas.length - 1);

    const pMeas = measurements['persona-layout'] as {
      wedges: { listTopWhiteWedge: readonly number[] };
      list: { pillCornerRadius?: number; rowStartY: number; rowStepY: number; modelDelayFrames: number };
    };
    // Footage f1500: the white wedge reaches y 316 at the left edge, rows are 62 px apart, the persona follows the list.
    expect(pMeas.wedges.listTopWhiteWedge[5]).toBe(316);
    expect(pMeas.list.rowStepY).toBe(62);
    expect(pMeas.list.modelDelayFrames).toBeGreaterThan(0);
    expect(pMeas.list.pillCornerRadius).toBeGreaterThan(0);
    clock.dispose();
  });

  it('BUG-UX-05: keeps the arcana word clear of the equipped card, populates fallback growth skills, and plays cue.cancel + timed banner on blocked release', () => {
    // 1. Header on persona.status. Footage f1677, f1700, f1850: the grey arcana word runs behind the black persona name,
    // and when the persona is equipped the word is squeezed so that it stays clear of the card's centre.
    const pMeas = measurements['persona-layout'] as unknown as {
      status: {
        arcanaCentreX: number;
        arcanaScale: number;
        arcanaScaleEquipped: number;
        arcanaInk: readonly (readonly [number, number])[];
        card: readonly [number, number];
        personaName: readonly [number, number];
      };
      releaseBlockedBanner: {
        width: number;
        height: number;
        durationFrames: number;
      };
    };
    const st = pMeas.status;
    for (const [inkLeft, inkRight] of st.arcanaInk.filter(([a, b]) => b > a)) {
      const width = inkRight - inkLeft;
      const right = st.arcanaCentreX + (width * st.arcanaScale) / 2;
      expect(right - width * st.arcanaScaleEquipped).toBeGreaterThan(st.card[0]);
      // Footage f1677 puts the word's centre at -500: its widest ink ends about 102 px into the name.
      expect(right).toBeLessThan(st.personaName[0] + 103);
    }

    // 2. Fallback growth skills for Lv 42 Seiryu (empty in fixture) while preserving non-empty fixture skills
    const init = createInitialStock();
    const seiryu = init.personas.find((p) => p.personaId === 'PS0119')!;
    expect(seiryu.level).toBe(42);
    expect(seiryu.skills).toEqual(['SKL_0024', 'SKL_0161', 'SKL_0195', 'SKL_0215', 'SKL_0177']);
    expect(seiryu.skills.map((sid) => resolveSkillInfo(sid).name)).toEqual([
      'Mabufula',
      'Mediarama',
      'Matarunda',
      'Tetrakarn',
      'Amrita Drop',
    ]);
    expect(seiryu.nextSkill).toEqual({ level: 43, skillId: 'SKL_0022' });
    expect(resolveSkillInfo(seiryu.nextSkill!.skillId).name).toBe('Bufudyne');

    // Non-empty fixture skills remain 100% preserved
    const baphometFixture = fixture.personas.find((p) => p.personaId === 'PS0152')!;
    const baphomet = init.personas.find((p) => p.personaId === 'PS0152')!;
    expect(baphomet.skills).toEqual(baphometFixture.skills);
    expect(baphomet.nextSkill).toEqual({ level: 36, skillId: 'SKL_0851' });

    // 3. Visual + Audio feedback when pressing Release (option) on equipped Persona
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    fsm.dispatch('open.persona');

    const playedCues: Array<{ cueId: string; frame?: number }> = [];
    const screen = createPersonaScreen();
    screen.setContext?.({
      fsm,
      clock,
      audio: {
        play: (cueId: string, frame?: number) => {
          playedCues.push({ cueId, frame });
        },
      },
    } as unknown as P3RApp);
    screen.enter(makeState('persona.list', 1377), 1377);

    expect(screen.getCurrentPersonaSkills()).toEqual([
      'SKL_0024',
      'SKL_0161',
      'SKL_0195',
      'SKL_0215',
      'SKL_0177',
    ]);
    expect(screen.isReleaseBlockedNoticeVisible()).toBe(false);

    expect(screen.onAction('option', 1500)).toBe(true);
    expect(playedCues).toEqual([{ cueId: 'cue.cancel', frame: 1500 }]);
    expect(screen.isReleaseBlockedNoticeVisible()).toBe(true);
    expect(pMeas.releaseBlockedBanner.durationFrames).toBeGreaterThan(30);
    expect(screen.isReleaseBlockedNoticeVisible(1500 + pMeas.releaseBlockedBanner.durationFrames - 1)).toBe(true);
    expect(screen.isReleaseBlockedNoticeVisible(1500 + pMeas.releaseBlockedBanner.durationFrames)).toBe(false);

    clock.dispose();
  });
});
