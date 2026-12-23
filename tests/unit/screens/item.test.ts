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
      hero: {
        silDark: readonly number[];
        shards: readonly unknown[];
        silhouetteShader: { fall: readonly number[] };
      };
      list: { qtyPillWidth: number; qtyPillHeight: number; scrollbarListTotals: Record<string, number> };
    };
    const { partyRow } = measurements['camp-common'] as {
      partyRow: { barRightTopX: number; portraitSprites: Record<string, number> };
    };
    expect(itemMeas.hero.silDark[2]).toBeLessThan(0.3);
    // Footage: the silhouette darkens towards the bottom, and only the animated hologram layer has shards.
    for (const rate of itemMeas.hero.silhouetteShader.fall) expect(rate).toBeGreaterThan(0);
    expect(itemMeas.hero.shards).toHaveLength(0);
    expect(partyRow.barRightTopX).toBeGreaterThan(800);
    expect(partyRow.portraitSprites.PC0001).toBe(200);
    expect(itemMeas.list.qtyPillWidth).toBeGreaterThan(itemMeas.list.qtyPillHeight * 2);
    // Footage: the thumb is 8 rows of 23 (Order Obtained) and of 31 (Consumable Items).
    expect(itemMeas.list.scrollbarListTotals).toEqual({ orderObtained: 23, consumableItems: 31 });
    clock.dispose();
  });

  it('fixes BUG-UX-08: dims inactive item list cursor/pane during targetSelect and applies live HP/SP recovery capped at maxHp/maxSp', async () => {
    const THREE = await import('three');
    const fs = await import('node:fs');
    const meas = JSON.parse(fs.readFileSync('data/measurements/item-layout.json', 'utf8'));
    expect(meas.colors.inactiveCursorFill).toBeDefined();
    expect(meas.colors.inactivePaneDim).toBeDefined();

    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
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

    const itemScreen = createItemScreen() as ReturnType<typeof createItemScreen> & {
      getPartyMember(index: number): { hp: number; maxHp: number; sp: number; maxSp: number };
      setPartyMemberHpSp(index: number, patch: { hp?: number; sp?: number }): void;
      dispose(): void;
    };
    itemScreen.setContext?.({
      fsm,
      clock,
      renderer: fakeRenderer,
    } as unknown as Parameters<NonNullable<typeof itemScreen.setContext>>[0]);

    fsm.setState('item.list', 588);
    itemScreen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 588 }, 588);

    function hasBrightRedMesh(scene: import('three').Scene | undefined): boolean {
      if (!scene) return false;
      let found = false;
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.visible) {
          const mat = obj.material as import('three').MeshBasicMaterial;
          if (mat.color && mat.color.r > 0.6 && mat.color.g < 0.05 && mat.opacity > 0.8) {
            found = true;
          }
        }
      });
      return found;
    }

    // In item.list, right-hand item list has bright active red selection cursor
    itemScreen.render(650);
    expect(hasBrightRedMesh(renderedScenes.get('item-list-cursor'))).toBe(true);

    // Damage Makoto (index 0: maxHp 395, maxSp 235) and Yukari (index 1: maxHp 293, maxSp 261)
    itemScreen.setPartyMemberHpSp(0, { hp: 100, sp: 50 });
    itemScreen.setPartyMemberHpSp(1, { hp: 260, sp: 100 });

    // Select Medicine (index 1 in Consumable Items, +50 HP, quantity = 1) -> targetSelect
    itemScreen.onAction?.('down', 655);
    expect(itemScreen.getVisibleItems()[itemScreen.getSelectedIndex()]?.itemId).toBe('IT_COM_KIZUKUSUR');
    itemScreen.onAction?.('confirm', 660);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('item.targetSelect');

    // In item.targetSelect, right-hand item list cursor must NOT show bright active red cursor, while left party panel DOES
    itemScreen.render(700);
    expect(hasBrightRedMesh(renderedScenes.get('item-list-cursor'))).toBe(false);
    expect(hasBrightRedMesh(renderedScenes.get('item-party-bars'))).toBe(true);

    // Target Yukari (index 1: 260 + 50 -> capped at 293 maxHp) and confirm Yes -> Medicine removed at quantity 0!
    itemScreen.onAction?.('down', 705);
    expect(itemScreen.getTargetPartyIndex()).toBe(1);
    itemScreen.onAction?.('confirm', 710);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('item.confirmDialog');
    itemScreen.onAction?.('confirm', 715);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('item.list');
    expect(itemScreen.getPartyMember(1).hp).toBe(293);
    expect(itemScreen.getPartyMember(0).hp).toBe(100);
    expect(itemScreen.getVisibleItems().some((it) => it.itemId === 'IT_COM_KIZUKUSUR')).toBe(false);

    // Switch to Order Obtained (tab 0) -> Leafy Soul Spinach (index 0, +30 SP to ALL allies)
    itemScreen.onAction?.('prevTab', 720);
    expect(itemScreen.getVisibleItems()[0]?.itemId).toBe('IT_COM_VEGET_03D');
    itemScreen.onAction?.('confirm', 725);
    fsm.dispatch('confirm');
    itemScreen.onAction?.('confirm', 730);
    fsm.dispatch('confirm');
    itemScreen.onAction?.('confirm', 735);
    fsm.dispatch('confirm');
    expect(itemScreen.getPartyMember(0).sp).toBe(80);
    expect(itemScreen.getPartyMember(1).sp).toBe(130);

    // Reset restores initial party HP/SP as well as inventory
    itemScreen.reset?.();
    expect(itemScreen.getPartyMember(0).hp).toBe(395);
    expect(itemScreen.getPartyMember(0).sp).toBe(235);

    itemScreen.dispose();
    clock.dispose();
  });
});
