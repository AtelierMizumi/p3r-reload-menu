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
import {
  advanceCrosshairSpin,
  createCrosshairSpinState,
  createSkillScreen,
  evalCrosshairAngleRad,
  getSkillPartyMembers,
  resolveSkillInfo,
} from '../../../src/screens/skill';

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

  it('fixes BUG-UX-07: single-target vs party-wide camp healing, pointer hit-regions, out-of-SP party fallback, and crisp white Guide/KeyHelp contrast', async () => {
    const THREE = await import('three');
    const fs = await import('node:fs');
    const meas = JSON.parse(fs.readFileSync('data/measurements/skill-layout.json', 'utf8'));

    // 1. Accurate Camp healing metadata for Dia / Diarama / Diarahan / Salvation / Recarm
    const dia = resolveSkillInfo('SKL_0155');
    expect(dia.canUseInCamp).toBe(true);
    expect(dia.isPartyWide).toBe(false);
    expect(dia.healAmount).toBe(50);
    expect(dia.healPercent).toBe(0);

    const diarahan = resolveSkillInfo('SKL_0157');
    expect(diarahan.canUseInCamp).toBe(true);
    expect(diarahan.isPartyWide).toBe(false);
    expect(diarahan.healPercent).toBe(100);

    const salvation = resolveSkillInfo('SKL_0163');
    expect(salvation.canUseInCamp).toBe(true);
    expect(salvation.isPartyWide).toBe(true);
    expect(salvation.healPercent).toBe(100);

    const recarm = resolveSkillInfo('SKL_0165');
    expect(recarm.canUseInCamp).toBe(false);

    // 2. End-to-end pointer + keyboard 3-step flow with live HP healing, SFX cue, and SP depletion fallback
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const playedCues: string[] = [];
    const renderedScenes = new Map<string, import('three').Scene>();
    let currentTarget: import('three').WebGLRenderTarget | null = null;
    const fakeRenderer = {
      setRenderTarget: (t: import('three').WebGLRenderTarget | null) => {
        currentTarget = t;
      },
      getRenderTarget: () => currentTarget,
      clear: () => {},
      render: (scene: import('three').Scene) => {
        if (scene.name) renderedScenes.set(scene.name, scene);
      },
      getSize: (v: import('three').Vector2) => v.set(meta.logicalWidth, meta.logicalHeight),
    };

    const skill = createSkillScreen() as ReturnType<typeof createSkillScreen> & {
      setPartyMemberState(
        index: number,
        patch: Partial<{ hp: number; sp: number; skills: readonly string[] }>,
      ): void;
      dispose(): void;
    };
    skill.setContext?.({
      fsm,
      clock,
      renderer: fakeRenderer,
      audio: {
        play: (cueId: string | number) => {
          playedCues.push(String(cueId));
        },
      },
    } as unknown as Parameters<NonNullable<typeof skill.setContext>>[0]);

    fsm.setState('skill.partySelect', 253);
    skill.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 138, frame: 253 }, 253);

    // Damage Makoto (0) and Yukari (1), give Makoto Dia (3 SP, single) + Mediarama (16 SP, party-wide) with 19 SP
    skill.setPartyMemberState(0, { hp: 100, sp: 19, skills: ['SKL_0155', 'SKL_0161'] });
    skill.setPartyMemberState(1, { hp: 120 });

    const pp = meas.partyPanel;
    const sl = meas.skillList;

    // Hover & click Makoto row -> focus moves to skill list
    expect(skill.onPointer?.({ type: 'move', x: pp.startX + 100, y: pp.startY + 20 }, 260)).toBe(true);
    expect(skill.onPointer?.({ type: 'down', x: pp.startX + 100, y: pp.startY + 20 }, 261)).toBe(true);
    expect(skill.getFocusMode()).toBe('skill');
    expect(fsm.state().subStateId).toBe('skill.partySelect');

    // Click Dia (row 0, single-target, 3 SP) -> focus moves to target & FSM transitions to skill.targetSelect
    expect(
      skill.onPointer?.(
        { type: 'down', x: sl.highlightLeftBotX + 80, y: sl.startY + 10 },
        270,
      ),
    ).toBe(true);
    expect(skill.getFocusMode()).toBe('target');
    expect(fsm.state().subStateId).toBe('skill.targetSelect');

    // Hover & click Yukari (row 1) as target -> heals ONLY Yukari (+50 HP: 120 -> 170), Makoto stays 100 HP, SP 19 -> 16, plays cue.confirm, stays in 'skill' focus because 16 SP >= 16 SP
    const yukariY = pp.startY + pp.rowPitchY + 20;
    expect(skill.onPointer?.({ type: 'move', x: pp.startX + 100, y: yukariY }, 275)).toBe(true);
    expect(skill.getSelectedTargetIndex()).toBe(1);
    expect(skill.onPointer?.({ type: 'down', x: pp.startX + 100, y: yukariY }, 276)).toBe(true);
    expect(skill.getPartyMemberState(1).hp).toBe(170);
    expect(skill.getPartyMemberState(0).hp).toBe(100);
    expect(skill.getPartyMemberState(0).sp).toBe(16);
    expect(playedCues).toContain('cue.confirm');
    expect(fsm.state().subStateId).toBe('skill.partySelect');
    expect(skill.getFocusMode()).toBe('skill');

    // Hover & click Mediarama (row 1, party-wide +150 HP, 16 SP) -> enters targetSelect -> confirm heals ALL party members capped at maxHp, SP 16 -> 0, drops back to 'party' focus because out of SP!
    const row1Y = sl.startY + sl.rowPitchY + 10;
    expect(skill.onPointer?.({ type: 'move', x: sl.highlightLeftBotX + 80, y: row1Y }, 280)).toBe(true);
    expect(skill.getSelectedSkillIndex()).toBe(1);
    expect(skill.onPointer?.({ type: 'down', x: sl.highlightLeftBotX + 80, y: row1Y }, 281)).toBe(true);
    expect(fsm.state().subStateId).toBe('skill.targetSelect');
    expect(skill.onPointer?.({ type: 'down', x: pp.startX + 100, y: pp.startY + 20 }, 285)).toBe(true);
    expect(skill.getPartyMemberState(0).hp).toBe(250);
    expect(skill.getPartyMemberState(1).hp).toBe(293); // capped at Yukari's maxHp (293)
    expect(skill.getPartyMemberState(0).sp).toBe(0);
    expect(fsm.state().subStateId).toBe('skill.partySelect');
    expect(skill.getFocusMode()).toBe('party');

    // 3. Guide prompt contrast check: white glyphs over the game's multiplied halo card
    skill.render(340);
    const guideScene = renderedScenes.get('skill-guide-spr');
    expect(guideScene).toBeDefined();
    let hasCrispWhitePrompt = false;
    const promptSpr = sprites.SPR_UI_Camp.frames['0'][meas.guide.partyPromptSpriteIndex];
    guideScene?.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const uv = obj.geometry.getAttribute('uv');
        const col = obj.geometry.getAttribute('color');
        const index = obj.geometry.getIndex();
        if (!uv || !col) return;
        const limit = index ? Math.min(index.count, obj.geometry.drawRange.count) : uv.count;
        for (let i = 0; i < limit; i += 1) {
          const vi = index ? index.getX(i) : i;
          if (Math.abs(uv.getX(vi) - promptSpr.u0) < 1e-5 && Math.abs(uv.getY(vi) - promptSpr.v0) < 1e-5) {
            if (col.getX(vi) > 0.9 && col.getY(vi) > 0.9 && col.getZ(vi) > 0.9) {
              hasCrispWhitePrompt = true;
            }
          }
        }
      }
    });
    expect(hasCrispWhitePrompt).toBe(true);
    let hasHaloCard = false;
    guideScene?.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material as import('three').Material;
      if (mat.blendSrc === THREE.ZeroFactor && mat.blendDst === THREE.SrcColorFactor) hasHaloCard = true;
    });
    expect(hasHaloCard).toBe(true);

    skill.dispose();
    clock.dispose();
  });

  it('rotates Evoker crosshair clockwise by +90 deg over 5 frames per selection change and snaps under reduced motion', () => {
    let spin = createCrosshairSpinState();
    expect(evalCrosshairAngleRad(spin, 0, 5, 90, false)).toBeCloseTo(0, 5);

    spin = advanceCrosshairSpin(spin, 10, 5, 90, false);
    expect(evalCrosshairAngleRad(spin, 10, 5, 90, false)).toBeCloseTo(0, 5);
    const mid = evalCrosshairAngleRad(spin, 12.5, 5, 90, false);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(Math.PI / 2);
    expect(evalCrosshairAngleRad(spin, 15, 5, 90, false)).toBeCloseTo(Math.PI / 2, 5);

    // Interrupt mid-spin -> continues smoothly toward +180 deg
    spin = advanceCrosshairSpin(spin, 20, 5, 90, false);
    spin = advanceCrosshairSpin(spin, 22, 5, 90, false);
    expect(evalCrosshairAngleRad(spin, 27, 5, 90, false)).toBeCloseTo((3 * Math.PI) / 2, 5);

    // Reduced motion snaps immediately
    spin = advanceCrosshairSpin(spin, 30, 5, 90, true);
    expect(evalCrosshairAngleRad(spin, 30, 5, 90, true)).toBeCloseTo(2 * Math.PI, 5);
  });
});
