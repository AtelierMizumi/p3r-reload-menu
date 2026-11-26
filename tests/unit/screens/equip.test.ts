import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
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
} from '../../../src/generated';
import { createEquipScreen } from '../../../src/screens/equip';

describe('screen/equip (equip.partyList, equip.slotSelect, equip.itemList, equip.detailCompare)', () => {
  it('exposes all 4 equip subStates and verifies required generated assets exist', () => {
    const equip = createEquipScreen();
    expect(equip.id).toBe('equip');
    expect(equip.subStates).toEqual([
      'equip.partyList',
      'equip.slotSelect',
      'equip.itemList',
      'equip.detailCompare',
    ]);
    for (const sub of equip.subStates) {
      expect(sub in menuGraph.subStates).toBe(true);
    }

    expect(params.DT_CampParamEquip.NewRow).toBeDefined();
    expect(params.DT_CampParamCommon.NewRow).toBeDefined();
    expect(params.DT_CampHologramTable.Equip).toBeDefined();
    expect(layout.DT_UILayout_CampEquipTextCol).toBeDefined();
    expect(layout.DT_UILayout_CampOthers.EQUIP_LIST_HELP_CHARA).toBeDefined();
    expect(layout.DT_UILayout_PartyPanel.CHARACTER_NAME_COLLISION_EQUIP).toBeDefined();
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Equip')).toBe(true);
    expect(sprites.SPR_UI_Camp.frames['0'].length).toBeGreaterThan(1169);
    expect(sprites.SPR_UI_Camp_PartyPanel.frames['0'].length).toBeGreaterThan(0);
    expect(measurements['equip-layout']).toBeDefined();
    expect(text.tables.DatItemWeaponDataAsset).toBeDefined();
  });

  it('handles equip.partyList navigation with wrap-around and preserves selection on return from equip.slotSelect', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const equip = createEquipScreen();
    equip.setContext?.({ fsm, clock } as unknown as P3RApp);

    expect(fsm.dispatch('open.equip')).toBe(true);
    expect(fsm.state().subStateId).toBe('equip.partyList');
    expect(equip.getPartyIndex()).toBe(0);
    expect(equip.getSelectedCharacterId()).toBe('PC0001');

    // Wrap up twice from Makoto (0) -> Fuuka (9) -> Shinjiro (8) as in 4d6x1CIgLSc frames 8895, 8918
    equip.onAction?.('up', 8895);
    expect(equip.getPartyIndex()).toBe(9);
    expect(equip.getSelectedCharacterId()).toBe('PC0006');

    equip.onAction?.('up', 8918);
    expect(equip.getPartyIndex()).toBe(8);
    expect(equip.getSelectedCharacterId()).toBe('PC0010');

    // Enter equip.slotSelect on Shinjiro
    expect(fsm.dispatch('confirm')).toBe(true);
    equip.enter({ screenId: 'equip', subStateId: 'equip.partyList', enteredAt: 8799, frame: 8937 }, 8937);
    expect(fsm.state().subStateId).toBe('equip.slotSelect');
    expect(equip.getSlotIndex()).toBe(0);

    // Return to equip.partyList preserves Shinjiro selection
    expect(fsm.dispatch('cancel')).toBe(true);
    equip.enter({ screenId: 'equip', subStateId: 'equip.slotSelect', enteredAt: 8937, frame: 9132 }, 9132);
    expect(fsm.state().subStateId).toBe('equip.partyList');
    expect(equip.getPartyIndex()).toBe(8);
    expect(equip.getSelectedCharacterId()).toBe('PC0010');

    equip.reset?.();
    expect(equip.getPartyIndex()).toBe(0);
    expect(equip.getSelectedCharacterId()).toBe('PC0001');
    clock.dispose();
  });

  it('handles equip.slotSelect navigation, L/R party switching, and equip.itemList weapon equipping', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const equip = createEquipScreen();
    equip.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.dispatch('open.equip');
    equip.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 858 }, 858);

    // Enter slotSelect on Makoto
    expect(fsm.dispatch('confirm')).toBe(true);
    equip.enter({ screenId: 'equip', subStateId: 'equip.partyList', enteredAt: 858, frame: 943 }, 943);
    expect(fsm.state().subStateId).toBe('equip.slotSelect');
    expect(equip.getEquippedItemId('PC0001', 'weapon')).toBe('IT_WEA_SWORD_38_');

    // Navigate slots (5 slots: weapon, armor, footwear, accessory, outfit)
    equip.onAction?.('down', 950);
    expect(equip.getSlotIndex()).toBe(1);
    equip.onAction?.('up', 960);
    expect(equip.getSlotIndex()).toBe(0);

    // prevTab / nextTab switches party member in slotSelect
    equip.onAction?.('prevTab', 965);
    expect(equip.getSelectedCharacterId()).toBe('PC0006');
    equip.onAction?.('nextTab', 970);
    expect(equip.getSelectedCharacterId()).toBe('PC0001');

    // Enter equip.itemList on Makoto Weapon (frame 987)
    expect(fsm.dispatch('confirm')).toBe(true);
    equip.enter({ screenId: 'equip', subStateId: 'equip.slotSelect', enteredAt: 943, frame: 987 }, 987);
    expect(fsm.state().subStateId).toBe('equip.itemList');
    expect(equip.getItemIndex()).toBe(0);

    const items = equip.getCandidateItems();
    expect(items.map((it) => it.itemId)).toEqual([
      'IT_WEA_SWORD_38_',
      'IT_WEA_SWORD_35_',
      'IT_WEA_NEW_W_HER',
    ]);
    expect(items[0].equipped).toBe(true);

    // Down to Onimaru Kunitsuna (frame 1049) & confirm equip (frame 1073)
    equip.onAction?.('down', 1049);
    expect(equip.getItemIndex()).toBe(1);
    equip.onAction?.('confirm', 1073);
    expect(fsm.state().subStateId).toBe('equip.itemList');
    expect(equip.getEquippedItemId('PC0001', 'weapon')).toBe('IT_WEA_SWORD_35_');

    // Up back to Outenta Mitsuyo (frame 1110) & confirm re-equip (frame 1133)
    equip.onAction?.('up', 1110);
    expect(equip.getItemIndex()).toBe(0);
    equip.onAction?.('confirm', 1133);
    expect(equip.getEquippedItemId('PC0001', 'weapon')).toBe('IT_WEA_SWORD_38_');

    clock.dispose();
  });

  it('computes UNVERIFIED-VISUAL equip.detailCompare deltas matching fixture.unverifiedVisualDefaults', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const equip = createEquipScreen();
    equip.setContext?.({ fsm, clock } as unknown as P3RApp);

    fsm.dispatch('open.equip');
    equip.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 858 }, 858);
    fsm.dispatch('confirm'); // -> equip.slotSelect
    equip.enter({ screenId: 'equip', subStateId: 'equip.partyList', enteredAt: 858, frame: 943 }, 943);
    fsm.dispatch('confirm'); // -> equip.itemList
    equip.enter({ screenId: 'equip', subStateId: 'equip.slotSelect', enteredAt: 943, frame: 987 }, 987);
    equip.onAction?.('down', 1049); // Onimaru Kunitsuna
    expect(fsm.dispatch('detail')).toBe(true);
    equip.enter({ screenId: 'equip', subStateId: 'equip.itemList', enteredAt: 987, frame: 1060 }, 1060);
    expect(fsm.state().subStateId).toBe('equip.detailCompare');

    const defaults = fixture.unverifiedVisualDefaults['equip.detailCompare'];
    const snap = equip.getDetailCompareSnapshot();
    expect(snap.characterId).toBe(defaults.characterId);
    expect(snap.equippedItemId).toBe(defaults.equippedWeaponId);
    expect(snap.candidateItemId).toBe(defaults.candidateWeaponId);
    expect(snap.attackDelta).toBe(defaults.attackDelta);
    expect(snap.accuracyDelta).toBe(defaults.accuracyDelta);

    // Cancel or detail returns to equip.itemList
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('equip.itemList');

    clock.dispose();
  });

  it('configures bright cyan text, slimmed diagonal/banner, drop shadow, and shards for GT parity', async () => {
    const fs = await import('node:fs');
    const meas = JSON.parse(fs.readFileSync('data/measurements/equip-layout.json', 'utf8'));
    expect(meas.colors.unselectedCyan[1]).toBeGreaterThan(0.9);
    expect(meas.chara.dropShadow.enabled).toBe(true);
    expect(meas.chara.shards.length).toBeGreaterThan(0);
    expect(meas.polygons.slotSiroIta[4]).toBeLessThan(1100);
    expect(meas.polygons.slotTopBanner[5]).toBeLessThan(165);
  });
});
