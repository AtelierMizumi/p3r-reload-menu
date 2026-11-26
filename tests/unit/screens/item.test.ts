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
} from '../../../src/generated';
import {
  createItemScreen,
  ITEM_TAB_DEFS,
} from '../../../src/screens/item';

describe('screen/item (item.list, item.targetSelect, item.confirmDialog)', () => {
  it('exposes item subStates and verifies required generated assets exist', () => {
    const itemScreen = createItemScreen();
    expect(itemScreen.id).toBe('item');
    expect(itemScreen.subStates).toEqual([
      'item.list',
      'item.targetSelect',
      'item.confirmDialog',
    ]);
    expect('item.list' in menuGraph.subStates).toBe(true);
    expect('item.targetSelect' in menuGraph.subStates).toBe(true);
    expect('item.confirmDialog' in menuGraph.subStates).toBe(true);

    expect(params.DT_CampParamItem.NewRow).toBeDefined();
    expect(params.DT_CampParamCommon.NewRow).toBeDefined();
    expect(params.DT_CampHologramTable.Item).toBeDefined();
    expect(layout.DT_UILayout_CampItem).toBeDefined();
    expect(layout.DT_UILayout_CampItemTextCol).toBeDefined();
    expect(layout.DT_UILayout_PartyPanel).toBeDefined();
    expect(layout.DT_UILayout_DialogTextCol).toBeDefined();
    expect(sprites.SPR_UI_Camp).toBeDefined();
    expect(sprites.SPR_UI_Camp_PartyPanel).toBeDefined();
    expect(plg.PLG_UI_Camp.shapes.some((s) => s.name === 'Item')).toBe(true);
    expect(measurements['item-layout']).toBeDefined();
    expect(ITEM_TAB_DEFS).toHaveLength(5);
  });

  it('switches category tabs with prevTab/nextTab and scrolls list with wrap-around', () => {
    const itemScreen = createItemScreen();
    itemScreen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 588 }, 588);

    // Default tab is Consumable Items (index 1) matching footage frame 652
    expect(itemScreen.getActiveTabIndex()).toBe(1);
    expect(itemScreen.getSelectedIndex()).toBe(0);
    expect(itemScreen.getVisibleItems()[0]?.itemId).toBe(fixture.items.consumableItems[0].itemId);

    // prevTab moves to Order Obtained (index 0) matching footage frame 659 -> 705
    itemScreen.onAction?.('prevTab', 659);
    expect(itemScreen.getActiveTabIndex()).toBe(0);
    expect(itemScreen.getSelectedIndex()).toBe(0);
    expect(itemScreen.getScrollOffset()).toBe(0);
    expect(itemScreen.getVisibleItems()[0]?.itemId).toBe(fixture.items.orderObtained[0].itemId);

    // Wrap up from index 0 -> last item (16) and scroll offset adjusts to keep 8 rows visible
    itemScreen.onAction?.('up', 713);
    const totalOrder = fixture.items.orderObtained.length;
    expect(itemScreen.getSelectedIndex()).toBe(totalOrder - 1);
    expect(itemScreen.getScrollOffset()).toBe(totalOrder - 8);

    // Moving up clears NEW on previously visited item and steps upward
    itemScreen.onAction?.('up', 728);
    expect(itemScreen.getSelectedIndex()).toBe(totalOrder - 2);
    expect(itemScreen.isItemNew(totalOrder - 1)).toBe(false);

    // Wrap prevTab from 0 -> 4 (Event & Misc.), then nextTab back -> 0
    itemScreen.onAction?.('prevTab', 740);
    expect(itemScreen.getActiveTabIndex()).toBe(4);
    itemScreen.onAction?.('nextTab', 750);
    expect(itemScreen.getActiveTabIndex()).toBe(0);

    // Scroll down wraps from last back to 0
    itemScreen.onAction?.('up', 760);
    expect(itemScreen.getSelectedIndex()).toBe(totalOrder - 1);
    itemScreen.onAction?.('down', 770);
    expect(itemScreen.getSelectedIndex()).toBe(0);
    expect(itemScreen.getScrollOffset()).toBe(0);
  });

  it('handles item.targetSelect and item.confirmDialog transitions, yes/no, and cancel', () => {
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    const itemScreen = createItemScreen();
    itemScreen.setContext?.({ fsm, clock } as unknown as Parameters<NonNullable<typeof itemScreen.setContext>>[0]);

    // Move FSM into item.list
    fsm.setState('item.list', 588);
    itemScreen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 588 }, 588);

    // Consumable item (Life Stone at index 0) is usable -> enters item.targetSelect on confirm
    expect(itemScreen.isSelectedItemUsable()).toBe(true);
    itemScreen.onAction?.('confirm', 660);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('item.targetSelect');

    // Target cursor starts at valid non-NAVI member (Makoto, index 0) and navigates down/up
    const initialTarget = itemScreen.getTargetPartyIndex();
    expect(initialTarget).toBe(0);
    itemScreen.onAction?.('down', 670);
    expect(itemScreen.getTargetPartyIndex()).toBe(1);
    itemScreen.onAction?.('up', 680);
    expect(itemScreen.getTargetPartyIndex()).toBe(0);

    // Confirm on targetSelect -> item.confirmDialog
    itemScreen.onAction?.('confirm', 690);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('item.confirmDialog');

    // Default choice is Yes (0), right/down switches to No (1), cancel returns to targetSelect
    expect(itemScreen.getConfirmChoice()).toBe(0);
    itemScreen.onAction?.('right', 695);
    expect(itemScreen.getConfirmChoice()).toBe(1);
    itemScreen.onAction?.('cancel', 700);
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('item.targetSelect');

    // Re-enter confirmDialog and confirm Yes -> decrements item quantity and returns to item.list
    const qtyBefore = itemScreen.getVisibleItems()[0].quantity;
    itemScreen.onAction?.('confirm', 710);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('item.confirmDialog');
    expect(itemScreen.getConfirmChoice()).toBe(0);
    itemScreen.onAction?.('confirm', 720);
    expect(fsm.dispatch('confirm')).toBe(true);
    expect(fsm.state().subStateId).toBe('item.list');
    expect(itemScreen.getVisibleItems()[0].quantity).toBe(qtyBefore - 1);

    // Non-usable item (Order Obtained -> Hermit Tarot at index 4) does not open targetSelect
    itemScreen.onAction?.('prevTab', 730);
    for (let i = 0; i < 4; i += 1) {
      itemScreen.onAction?.('down', 731 + i);
    }
    expect(itemScreen.isSelectedItemUsable()).toBe(false);

    // Cancel from item.list -> root.idle
    expect(fsm.dispatch('cancel')).toBe(true);
    expect(fsm.state().subStateId).toBe('root.idle');

    // Reset restores initial state and original fixture quantity
    itemScreen.reset?.();
    expect(itemScreen.getActiveTabIndex()).toBe(1);
    expect(itemScreen.getVisibleItems()[0].quantity).toBe(qtyBefore);

    const itemMeas = measurements['item-layout'] as {
      hero: { silDark: readonly number[]; shards?: readonly unknown[] };
      partyPanel: { barRightTopX?: number; campPortraitSprites?: Record<string, number> };
      list: { qtyBoxCornerRadius?: number };
    };
    expect(itemMeas.hero.silDark[2]).toBeLessThan(0.3);
    expect((itemMeas.hero.shards ?? []).length).toBeGreaterThan(0);
    expect(itemMeas.partyPanel.barRightTopX).toBeGreaterThan(800);
    expect(itemMeas.partyPanel.campPortraitSprites?.PC0001).toBe(200);
    expect(itemMeas.list.qtyBoxCornerRadius).toBeGreaterThan(0);
    clock.dispose();
  });
});
