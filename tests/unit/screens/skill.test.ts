import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import {
  fixture,
  layout,
  measurements,
  menuGraph,
  meta,
  params,
  plg,
  sprites,
  text,
  uim,
} from '../../../src/generated';
import { createSkillScreen, getSkillPartyMembers, resolveSkillInfo } from '../../../src/screens/skill';

describe('screen/skill (skill.partySelect & UNVERIFIED-VISUAL skill.targetSelect)', () => {
  it('exposes skill.partySelect and skill.targetSelect subStates and verifies required generated assets', () => {
    const skill = createSkillScreen();
    expect(skill.id).toBe('skill');
    expect(skill.subStates).toEqual(['skill.partySelect', 'skill.targetSelect']);
    expect('skill.partySelect' in menuGraph.subStates).toBe(true);
    expect('skill.targetSelect' in menuGraph.subStates).toBe(true);

    expect(params.DT_CampParamSkill.NewRow).toBeDefined();
    expect(params.DT_CampParamCommon.NewRow).toBeDefined();
    expect(params.DT_CampHologramTable.Skill).toBeDefined();
    expect(layout.DT_UILayout_CampSkill).toBeDefined();
    expect(layout.DT_UILayout_CampSkill2).toBeDefined();
    expect(layout.DT_UILayout_CampHelpOthers).toBeDefined();
    expect(layout.DT_UILayout_PartyPanel).toBeDefined();
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Skill')).toBe(true);
    expect(uim.UIM_UI_Camp_Skill_Gun_Loop).toBeDefined();
    expect(uim.UIM_UI_Camp_Skill_WaterLight_a_00).toBeDefined();
    expect(measurements['skill-layout']).toBeDefined();
    expect(sprites.SPR_UI_Camp.frames['0'][178]).toBeDefined();
    expect(sprites.SPR_UI_Camp.frames['0'][560]).toBeDefined();
    expect(sprites.SPR_UI_Camp.frames['0'][562]).toBeDefined();
  });

  it('resolves Makoto party skills (Mediarama 16 SP, Media 7 SP) and party list excluding NAVI', () => {
    const members = getSkillPartyMembers();
    expect(members.length).toBe(9);
    expect(members[0].characterId).toBe('PC0001');
    expect(members[0].skills).toEqual(['SKL_0161', 'SKL_0160']);

    const mediarama = resolveSkillInfo('SKL_0161');
    expect(mediarama.name).toBe('Mediarama');
    expect(mediarama.spCost).toBe(16);
    expect(mediarama.isHealing).toBe(true);
    expect(mediarama.isPartyWide).toBe(true);
    expect(mediarama.description).toContain('Moderately restores');

    const media = resolveSkillInfo('SKL_0160');
    expect(media.name).toBe('Media');
    expect(media.spCost).toBe(7);
    expect(media.isHealing).toBe(true);
    expect(media.isPartyWide).toBe(true);
    expect(text.names.DatPlayerFirstNameDataAsset.length).toBeGreaterThan(1);
    expect(fixture.party.length).toBe(10);
  });

  it('navigates party list with wrap-around, toggles party/skill focus, and exits to root.idle', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const skill = createSkillScreen();

    fsm.setState('skill.partySelect', 253);
    skill.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 138, frame: 253 }, 253);

    expect(skill.getFocusMode()).toBe('party');
    expect(skill.getSelectedPartyIndex()).toBe(0);
    expect(skill.getSelectedSkillIndex()).toBe(0);

    // Wrap up from Makoto (0) -> Shinjiro (8)
    skill.onAction?.('up', 270);
    expect(skill.getSelectedPartyIndex()).toBe(8);

    // Wrap down from Shinjiro (8) -> Makoto (0)
    skill.onAction?.('down', 280);
    expect(skill.getSelectedPartyIndex()).toBe(0);

    // Confirm on party -> enters skill list focus (consumes action so FSM stays in skill.partySelect)
    const consumedConfirm = skill.onAction?.('confirm', 370);
    expect(consumedConfirm).toBe(true);
    expect(skill.getFocusMode()).toBe('skill');
    expect(fsm.state().subStateId).toBe('skill.partySelect');

    // Skill list navigation with wrap-around (Mediarama <-> Media)
    skill.onAction?.('down', 380);
    expect(skill.getSelectedSkillIndex()).toBe(1);
    skill.onAction?.('down', 390);
    expect(skill.getSelectedSkillIndex()).toBe(0);
    skill.onAction?.('up', 400);
    expect(skill.getSelectedSkillIndex()).toBe(1);
    skill.onAction?.('up', 410);
    expect(skill.getSelectedSkillIndex()).toBe(0);

    // Cancel in skill focus -> returns to party focus (consumes action)
    const consumedCancel = skill.onAction?.('cancel', 443);
    expect(consumedCancel).toBe(true);
    expect(skill.getFocusMode()).toBe('party');

    // Cancel in party focus -> does not consume so FSM transitions to root.idle
    const rootCancelConsumed = skill.onAction?.('cancel', 501);
    expect(rootCancelConsumed).toBeFalsy();
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('root.idle');

    clock.dispose();
  });

  it('handles UNVERIFIED-VISUAL skill.targetSelect healing, SP deduction, and cancel/confirm round-trip', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const skill = createSkillScreen();

    fsm.setState('skill.partySelect', 253);
    skill.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 138, frame: 253 }, 253);

    // Move to skill focus
    skill.onAction?.('confirm', 300);
    expect(skill.getFocusMode()).toBe('skill');

    // Confirm on usable healing skill -> does not consume so FSM transitions to skill.targetSelect
    const toTargetConsumed = skill.onAction?.('confirm', 310);
    expect(toTargetConsumed).toBeFalsy();
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('skill.targetSelect');
    expect(skill.getFocusMode()).toBe('target');

    // Target cursor navigation wraps
    expect(skill.getSelectedTargetIndex()).toBe(0);
    skill.onAction?.('up', 320);
    expect(skill.getSelectedTargetIndex()).toBe(8);
    skill.onAction?.('down', 330);
    expect(skill.getSelectedTargetIndex()).toBe(0);

    // Cancel in targetSelect returns to skill.partySelect (skill focus) without spending SP
    const initialSp = skill.getPartyMemberState(0).sp;
    const cancelTargetConsumed = skill.onAction?.('cancel', 340);
    expect(cancelTargetConsumed).toBeFalsy();
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('skill.partySelect');
    expect(skill.getFocusMode()).toBe('skill');
    expect(skill.getPartyMemberState(0).sp).toBe(initialSp);

    // Enter targetSelect again and confirm to deduct SP
    skill.onAction?.('confirm', 350);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('skill.targetSelect');
    skill.onAction?.('confirm', 360);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('skill.partySelect');
    expect(skill.getFocusMode()).toBe('skill');
    expect(skill.getPartyMemberState(0).sp).toBe(initialSp - 16);

    clock.dispose();
  });
});
