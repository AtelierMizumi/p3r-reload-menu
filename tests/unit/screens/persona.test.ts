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
      list: { pillWidth?: number; pillCornerRadius?: number; confettiShards?: readonly unknown[] };
    };
    expect(pMeas.wedges.listTopWhiteWedge[5]).toBeLessThan(280);
    expect(pMeas.list.pillCornerRadius).toBeGreaterThan(0);
    expect((pMeas.list.confettiShards ?? []).length).toBeGreaterThan(0);
    clock.dispose();
  });
});
