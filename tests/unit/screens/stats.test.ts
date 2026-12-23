import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import {
  characters,
  fixture,
  layout,
  materials,
  measurements,
  menuGraph,
  meta,
  params,
  plg,
  sprites,
} from '../../../src/generated';
import { createStatsScreen } from '../../../src/screens/stats';
import { buildInitialStatsParty, resolvePersonaSnapshot } from '../../../src/screens/stats/data';

describe('screen/stats (partyList, characterDetail, theurgy, personaDetail, socialStats, partyOrder)', () => {
  it('exposes all 6 stats subStates and verifies required generated assets exist', () => {
    const stats = createStatsScreen();
    expect(stats.id).toBe('stats');
    expect(stats.subStates).toEqual([
      'stats.partyList',
      'stats.characterDetail',
      'stats.theurgy',
      'stats.personaDetail',
      'stats.socialStats',
      'stats.partyOrder',
    ]);
    for (const sub of stats.subStates) {
      expect(sub in menuGraph.subStates).toBe(true);
    }

    expect(params.DT_CampParamStatus.NewRow).toBeDefined();
    expect(params.DT_CampParamCommon.NewRow).toBeDefined();
    expect(params.DT_CampHologramTable.Status).toBeDefined();
    expect(layout.DT_UILayout_CampStatusTextCol).toBeDefined();
    expect(layout.DT_UILayout_PartyPanel).toBeDefined();
    expect(layout.DT_UILayout_PersonaStatus).toBeDefined();
    expect(sprites.SPR_UI_Camp.frames['0'].length).toBeGreaterThan(780);
    expect(sprites.SPR_UI_Camp_PartyPanel.frames['0'].length).toBeGreaterThan(0);
    expect(sprites.SPR_UI_Camp_Theurgia.frames['0'].length).toBeGreaterThan(0);
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Status_STATUS')).toBe(true);
    expect(plg.PLG_UI_Camp_Theurgia.shapes.some((s) => s.name === 'THEURGIA')).toBe(true);
    expect(materials.MI_UI_Camp_Theurgia_BG).toBeDefined();
    expect(materials.MI_UI_Camp_PersonaStatus_BG).toBeDefined();
    expect(measurements['stats-layout']).toBeDefined();

    expect(characters.personas.PS0005).toBeDefined();
    expect(characters.personas.PS0007).toBeDefined();
    expect(characters.personas.PS0011).toBeDefined();
    expect(characters.personas.PS0013).toBeDefined();
  });

  it('handles stats.partyList wrap-around navigation and enters stats.characterDetail', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    expect(fsm.dispatch('open.stats')).toBe(true);
    stats.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 2049 }, 2049);
    expect(fsm.state().subStateId).toBe('stats.partyList');
    expect(stats.getPartyMembers().length).toBe(10);
    expect(stats.getSelectedPartyIndex()).toBe(0);
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    // Wrap up to Fuuka (9) and back down to Makoto (0)
    stats.onAction?.('up', 2100);
    expect(stats.getSelectedPartyIndex()).toBe(9);
    expect(stats.getSelectedCharacterId()).toBe('PC0006');

    stats.onAction?.('down', 2127);
    expect(stats.getSelectedPartyIndex()).toBe(0);
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    // Navigate to Akihiko (3) and confirm into characterDetail
    stats.onAction?.('down', 2140);
    stats.onAction?.('down', 2150);
    stats.onAction?.('down', 2160);
    expect(stats.getSelectedCharacterId()).toBe('PC0004');

    expect(fsm.dispatch('confirm')).toBe(true);
    stats.enter({ screenId: 'stats', subStateId: 'stats.partyList', enteredAt: 2049, frame: 2441 }, 2441);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');
    expect(stats.getSelectedCharacterId()).toBe('PC0004');

    stats.reset?.();
    expect(stats.getSelectedPartyIndex()).toBe(0);
    clock.dispose();
  });

  it('handles stats.characterDetail L/R cycling and ZL/ZR/SocialStats sub-state routing', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.dispatch('open.stats');
    stats.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 2049 }, 2049);
    fsm.dispatch('confirm');
    stats.enter({ screenId: 'stats', subStateId: 'stats.partyList', enteredAt: 2049, frame: 2441 }, 2441);

    // Makoto initial detail
    const makoto = stats.getPartyMembers()[stats.getSelectedPartyIndex()];
    expect(makoto.firstName).toBe('Makoto');
    expect(makoto.lastName).toBe('Yuki');
    expect(makoto.seesNumber).toBe(3);
    expect(makoto.attackTypeName).toBe('Slash');

    // up / down cycles party members while staying on stats.characterDetail
    expect(stats.onAction?.('down', 2500)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');
    expect(stats.getSelectedCharacterId()).toBe('PC0002');
    expect(stats.getPartyMembers()[stats.getSelectedPartyIndex()].attackTypeName).toBe('Pierce');

    expect(stats.onAction?.('up', 2510)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    expect(stats.onAction?.('up', 2520)).toBe(true);
    expect(stats.getSelectedCharacterId()).toBe('PC0006');
    expect(stats.onAction?.('down', 2530)).toBe(true);
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    // nextTab / prevTab must consume action (return true) so menuGraph does not jump to stats.theurgy
    expect(stats.onAction?.('nextTab', 2552)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');
    expect(stats.getSelectedCharacterId()).toBe('PC0002');

    expect(stats.onAction?.('prevTab', 2580)).toBe(true);
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    // prevSubTab -> stats.theurgy
    expect(stats.onAction?.('prevSubTab', 3259)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.theurgy');

    // nextSubTab -> back to stats.characterDetail
    expect(stats.onAction?.('nextSubTab', 3567)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    // nextSubTab -> stats.personaDetail
    expect(stats.onAction?.('nextSubTab', 3623)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.personaDetail');

    // prevSubTab -> back to stats.characterDetail
    expect(stats.onAction?.('prevSubTab', 3808)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    // menuGraph detail -> stats.personaDetail, cancel -> stats.characterDetail
    expect(stats.onAction?.('detail', 3820)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.personaDetail');
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    // menuGraph right -> stats.socialStats, left -> stats.characterDetail
    expect(stats.onAction?.('right', 3850)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.socialStats');
    expect(stats.onAction?.('left', 3860)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    // bgToggle -> stats.socialStats
    expect(stats.onAction?.('bgToggle', 3977)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.socialStats');

    clock.dispose();
  });

  it('supports clickable mouse hitRegions for THEURGY, PERSONA, and SOCIAL STATS badges and calibrated characterDetail layout', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.dispatch('open.stats');
    stats.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 2049 }, 2049);
    fsm.dispatch('confirm');
    stats.enter({ screenId: 'stats', subStateId: 'stats.partyList', enteredAt: 2049, frame: 2441 }, 2441);

    const cdMeas = (measurements['stats-layout'] as Record<string, unknown>).characterDetail as {
      info: {
        pool: readonly number[];
        poolAdvance: number;
        poolMax: readonly number[];
        poolMaxAdvance: number;
        poolMaxScale: number;
        spShift: number;
        next: readonly number[];
        nextDigits: readonly number[];
        nextScale: number;
      };
      barTails: readonly (readonly number[])[];
      subTabs: {
        theurgyPillX: number;
        theurgyPillY: number;
        personaPillX: number;
        personaPillY: number;
        socialPillX: number;
        socialPillY: number;
        hitW: number;
        hitH: number;
      };
    };

    // Click THEURGY pill -> stats.theurgy
    expect(
      stats.onPointer?.(
        {
          type: 'down',
          x: cdMeas.subTabs.theurgyPillX + cdMeas.subTabs.hitW * 0.5,
          y: cdMeas.subTabs.theurgyPillY + cdMeas.subTabs.hitH * 0.5,
        },
        2600,
      ),
    ).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.theurgy');

    // Return to characterDetail, click PERSONA pill -> stats.personaDetail
    fsm.setState('stats.characterDetail', 2610);
    expect(
      stats.onPointer?.(
        {
          type: 'down',
          x: cdMeas.subTabs.personaPillX + cdMeas.subTabs.hitW * 0.5,
          y: cdMeas.subTabs.personaPillY + cdMeas.subTabs.hitH * 0.5,
        },
        2620,
      ),
    ).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.personaDetail');

    // Return to characterDetail, click SOCIAL STATS pill -> stats.socialStats
    fsm.setState('stats.characterDetail', 2630);
    expect(
      stats.onPointer?.(
        {
          type: 'down',
          x: cdMeas.subTabs.socialPillX + cdMeas.subTabs.hitW * 0.5,
          y: cdMeas.subTabs.socialPillY + cdMeas.subTabs.hitH * 0.5,
        },
        2640,
      ),
    ).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.socialStats');

    // Footage f2500: HP and SP share one row without touching, and NEXT EXP sits inside the upper black bar.
    const info = cdMeas.info;
    const digit = sprites.SPR_UI_Camp.frames['0'][620];
    expect(info.poolMax[0]).toBeGreaterThan(info.pool[0] + info.poolAdvance * 3);
    const maxEnd = info.poolMax[0] + info.poolMaxAdvance * 2 + digit.width * info.poolMaxScale;
    expect(info.pool[0] + info.spShift).toBeGreaterThan(maxEnd);
    const upperBarBottom = cdMeas.barTails[0][5];
    expect(info.next[1] + sprites.SPR_UI_Camp.frames['0'][632].height).toBeLessThan(upperBarBottom);
    expect(info.nextDigits[1] + sprites.SPR_UI_Camp.frames['0'][680].height * info.nextScale).toBeLessThan(upperBarBottom);

    clock.dispose();
  });

  it('resolves stats.theurgy skills, flavor text, and characteristics', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.setState('stats.theurgy', 3259);
    stats.enter({ screenId: 'stats', subStateId: 'stats.characterDetail', enteredAt: 2441, frame: 3259 }, 3259);

    // Footage f3260, f3340, f3400: Makoto has Cadenza, Jack Brothers and King and I
    const makotoTheurgies = stats.getActiveTheurgies();
    expect(makotoTheurgies.map((t) => t.name)).toEqual(['Cadenza', 'Jack Brothers', 'King and I']);
    expect(makotoTheurgies[0].characteristicName).toBe('Weakness Boost');
    expect(makotoTheurgies[0].flavorText).toContain('summoning a Persona');

    expect(stats.onAction?.('down', 3340)).toBe(true);
    expect(stats.getSelectedTheurgyIndex()).toBe(1);

    // nextTab cycles to Yukari (Cyclone Arrow + Healing Apex) and consumes action
    expect(stats.onAction?.('nextTab', 3417)).toBe(true);
    expect(stats.getSelectedCharacterId()).toBe('PC0002');
    expect(stats.getSelectedTheurgyIndex()).toBe(0);
    const yukariTheurgies = stats.getActiveTheurgies();
    expect(yukariTheurgies[0].name).toBe('Cyclone Arrow');
    expect(yukariTheurgies[0].characteristicName).toBe('Healing Apex');

    // prevTab consumes action instead of leaving stats.theurgy
    expect(stats.onAction?.('prevTab', 3440)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.theurgy');
    expect(stats.getSelectedCharacterId()).toBe('PC0001');

    clock.dispose();
  });

  it('resolves stats.personaDetail for Polydeuces, Penthesilea, Palladion, and Nemesis', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.setState('stats.characterDetail', 3567);
    // Move to Akihiko (index 3)
    stats.onAction?.('nextTab', 3570);
    stats.onAction?.('nextTab', 3571);
    stats.onAction?.('nextTab', 3572);
    expect(stats.getSelectedCharacterId()).toBe('PC0004');

    expect(stats.onAction?.('nextSubTab', 3623)).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.personaDetail');

    const polydeuces = stats.getPersonaDetailSnapshot();
    expect(polydeuces.personaId).toBe('PS0005');
    expect(polydeuces.name).toBe('Polydeuces');
    expect(polydeuces.arcanaName).toBe('Emperor');
    expect(polydeuces.level).toBe(38);
    expect(polydeuces.nextExp).toBe(1250);
    expect(polydeuces.stats).toEqual({ st: 28, ma: 28, en: 26, ag: 26, lu: 17 });
    expect(polydeuces.affinities[4]).toBe('weak'); // Ice weak
    expect(polydeuces.affinities[5]).toBe('res');  // Elec res
    expect(polydeuces.nextSkill?.name).toBe('Gigantic Fist');
    expect(polydeuces.showBackground).toBe(true);

    // Toggle background & view mode
    stats.onAction?.('bgToggle', 3650);
    expect(stats.getPersonaDetailSnapshot().showBackground).toBe(false);
    stats.onAction?.('detail', 3660);
    expect(stats.getPersonaDetailSnapshot().viewAffinities).toBe(true);

    // Cycle through Penthesilea (PS0007), Palladion (PS0011), Nemesis (PS0013)
    expect(stats.onAction?.('nextTab', 3690)).toBe(true);
    expect(stats.getPersonaDetailSnapshot().personaId).toBe('PS0007');
    expect(stats.getPersonaDetailSnapshot().name).toBe('Penthesilea');

    expect(stats.onAction?.('nextTab', 3728)).toBe(true);
    expect(stats.getPersonaDetailSnapshot().personaId).toBe('PS0011');
    expect(stats.getPersonaDetailSnapshot().name).toBe('Palladion');

    expect(stats.onAction?.('nextTab', 3779)).toBe(true);
    expect(stats.getPersonaDetailSnapshot().personaId).toBe('PS0013');
    expect(stats.getPersonaDetailSnapshot().name).toBe('Nemesis');
    expect(stats.getPersonaDetailSnapshot().affinities[7]).toBe('res');  // Light res
    expect(stats.getPersonaDetailSnapshot().affinities[8]).toBe('weak'); // Dark weak

    clock.dispose();
  });

  it('resolves stats.socialStats ranks & titles and handles UNVERIFIED-VISUAL stats.partyOrder', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);

    // Social Stats
    fsm.setState('stats.socialStats', 3977);
    stats.enter({ screenId: 'stats', subStateId: 'stats.characterDetail', enteredAt: 3808, frame: 3977 }, 3977);
    const social = stats.getSocialStatsSnapshot();
    expect(social.academics).toEqual({ label: 'Academics', rank: 5, maxRank: 6, title: 'Intelligent', isMax: false });
    expect(social.charm).toEqual({ label: 'Charm', rank: 6, maxRank: 6, title: 'Charismatic', isMax: true });
    expect(social.courage).toEqual({ label: 'Courage', rank: 5, maxRank: 6, title: 'Fearless', isMax: false });
    expect(fsm.dispatch('left')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.characterDetail');

    // UNVERIFIED-VISUAL stats.partyOrder
    fsm.setState('stats.partyList', 4220);
    stats.enter({ screenId: 'stats', subStateId: 'stats.characterDetail', enteredAt: 4145, frame: 4220 }, 4220);
    expect(fsm.dispatch('option')).toBe(true);
    stats.enter({ screenId: 'stats', subStateId: 'stats.partyList', enteredAt: 4220, frame: 4230 }, 4230);
    expect(fsm.state().subStateId).toBe('stats.partyOrder');

    const defaults = fixture.unverifiedVisualDefaults['stats.partyOrder'];
    expect(stats.getPartyOrderState().activeBattleOrder).toEqual(defaults.activeBattleOrder);

    // Move cursor to Yukari (index 1), confirm to pick source, move to Akihiko (index 3), confirm to swap
    stats.onAction?.('down', 4235);
    expect(stats.getPartyOrderState().cursorIndex).toBe(1);
    expect(stats.onAction?.('confirm', 4240)).toBe(true);
    expect(stats.getPartyOrderState().swapSourceIndex).toBe(1);

    stats.onAction?.('down', 4245);
    stats.onAction?.('down', 4250);
    expect(stats.getPartyOrderState().cursorIndex).toBe(3);
    stats.onAction?.('confirm', 4255);
    expect(stats.getPartyOrderState().activeBattleOrder).toContain('PC0002');
    expect(stats.getPartyOrderState().activeBattleOrder).not.toContain('PC0004');

    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('stats.partyList');

    const statsMeas = measurements['stats-layout'] as {
      partyList: {
        foregroundHandBonePrefixes: readonly string[];
        centerCircle: { x: number; y: number; whiteRadii: readonly number[] };
        glassCutout: { polygon: readonly number[] };
      };
    };
    expect(statsMeas.partyList.foregroundHandBonePrefixes).toContain('Jnt_L_Hand');
    // Footage f2110: the disc is centred near the top edge of the screen, right of the list.
    expect(statsMeas.partyList.centerCircle.y).toBeLessThan(200);
    expect(statsMeas.partyList.centerCircle.x - statsMeas.partyList.centerCircle.whiteRadii[0]!).toBeGreaterThan(700);
    expect(statsMeas.partyList.glassCutout.polygon.length).toBe(8);

    clock.dispose();
  });

  it('shows the persona equipped on the Persona screen for the protagonist only', () => {
    const [makoto, yukari] = buildInitialStatsParty();
    const stock = {
      personaId: 'PS0120', personaNum: 1, name: '', raceId: 1, level: 25, baseLevel: 1, conception: 0, nextExp: 7170,
      stats: [15, 20, 16, 14, 17], skills: [], nextSkill: null, affinities: [], arcanaWordUrl: null,
    };
    const snap = resolvePersonaSnapshot(makoto, true, false, stock);
    expect([snap.personaId, snap.level, snap.stats.ma]).toEqual(['PS0120', 25, 20]);
    expect(resolvePersonaSnapshot(yukari, true, false).personaId).not.toBe('PS0120');
  });

  it('accepts a pointer on every sub-page', () => {
    // Regression: the theurgy page read a character page measurement that no longer existed and threw while drawing.
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const stats = createStatsScreen();
    stats.setContext?.({ fsm, clock } as unknown as P3RApp);
    for (const sub of ['partyList', 'partyOrder', 'characterDetail', 'theurgy', 'personaDetail', 'socialStats'] as const) {
      fsm.setState(`stats.${sub}`, 100);
      expect(() => stats.onPointer?.({ type: 'move', x: 0, y: 0 }, 100), sub).not.toThrow();
    }
    clock.dispose();
  });
});
