import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { menuGraph, meta } from '../../../src/generated';
import { createSystemScreen } from '../../../src/screens/system';
import {
  SYSTEM_TOP_ITEMS,
  buildConfigCategories,
  buildConfigDetailEntries,
  buildDictionaryEntries,
  buildRewindSlots,
  buildSaveLoadSlots,
  buildTutorialTabs,
  formatPlayTime,
  getReturnToTitleText,
} from '../../../src/screens/system/data';

describe('system screen data helpers', () => {
  it('defines all 7 system top menu items backed by DT_UILayout_CampSystem and SPR_UI_Camp', () => {
    expect(SYSTEM_TOP_ITEMS.map((i) => i.key)).toEqual([
      'TUTORIAL',
      'CONFIG',
      'DICTIONARY',
      'LOAD_DATA',
      'SAVE_DATA',
      'REWIND',
      'RETURN_TO_TITLE',
    ]);
    expect(SYSTEM_TOP_ITEMS[0].openAction).toBe('open.tutorial');
    expect(SYSTEM_TOP_ITEMS[6].openAction).toBe('open.returnToTitle');
  });

  it('builds tutorial tabs and entries sorted by SortID with BMD body text', () => {
    const tabs = buildTutorialTabs();
    expect(tabs.map((t) => t.categoryId)).toEqual([
      'TUT_CAT_BATTLE',
      'TUT_CAT_DUNGEON',
      'TUT_CAT_DAILY',
      'TUT_CAT_COMBINE',
      'TUT_CAT_SYSTEM',
    ]);
    expect(tabs[0].entries.length).toBeGreaterThan(0);
    expect(tabs[0].entries[0].title).toBe('Attacks and Skills');
    expect(tabs[4].entries[0].title).toBe('Checking Tutorials');
    expect(tabs[4].entries[0].body.length).toBeGreaterThan(0);
  });

  it('builds config categories and detail settings from DT_ConfigContents and DT_SystemTextName', () => {
    const categories = buildConfigCategories();
    expect(categories.map((c) => c.id)).toEqual(['CFG_23', 'CFG_24', 'CFG_25', 'CFG_26', 'CFG_27']);
    expect(categories[0].label).toBe('Game System Settings');
    expect(categories[0].description.length).toBeGreaterThan(0);

    const detail = buildConfigDetailEntries('CFG_23');
    expect(detail.length).toBe(7);
    expect(detail[0].id).toBe('CFG_06');
    expect(detail[0].options.length).toBeGreaterThan(1);
  });

  it('builds dictionary entries from fixture and DT_DictionaryTable', () => {
    const entries = buildDictionaryEntries();
    expect(entries.length).toBe(12);
    expect(entries[0].title).toBe('Old Document 01');
    expect(entries[0].body).toContain('power supply');
    expect(entries[7].title).toBe('Gekkoukan High School');
    expect(entries[11].title).toBe('Velvet Key');
  });

  it('builds rewind and save/load slots from fixture with formatted playtime and player names', () => {
    const rewind = buildRewindSlots();
    expect(rewind.length).toBe(5);
    expect(rewind[0].month).toBe(9);
    expect(rewind[0].day).toBe(7);
    expect(rewind[0].locationName).toBe('Classroom 2-F');
    expect(rewind[0].playerName).toBe('Makoto Yuki');
    expect(formatPlayTime(109020)).toBe('030:17');

    const saveSlots = buildSaveLoadSlots();
    expect(saveSlots.length).toBe(16);
    expect(saveSlots.some((s) => !s.empty)).toBe(true);
  });

  it('resolves returnToTitle confirmation strings from BMD_CampSystem', () => {
    const text = getReturnToTitleText();
    expect(text.prompt).toContain('title screen');
    expect(text.warning).toContain('lose all progress');
  });
});

function attachFsm(screen: ReturnType<typeof createSystemScreen>, fsm: ReturnType<typeof createMenuMachine>): void {
  screen.setContext?.({ fsm } as unknown as P3RApp);
}

describe('system screen FSM and all 9 sub-states', () => {
  it('supports system.top navigation and transitions into all 7 top-level destinations', () => {
    const screen = createSystemScreen();
    expect(screen.id).toBe('system');
    expect(screen.subStates).toEqual([
      'system.top',
      'system.tutorial',
      'system.config',
      'system.configDetail',
      'system.dictionary',
      'system.rewind',
      'system.loadData',
      'system.saveData',
      'system.returnToTitle',
    ]);

    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);
    fsm.setState('system.top', 7063);
    screen.enter(
      { screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 7063 },
      7063,
    );

    expect(screen.getDebugState().topIndex).toBe(0);
    expect(screen.onAction?.('down', 7803)).toBe(true);
    expect(screen.getDebugState().topIndex).toBe(1);
    expect(screen.onAction?.('up', 7810)).toBe(true);
    expect(screen.getDebugState().topIndex).toBe(0);

    // Return to root on cancel from system.top
    expect(screen.onAction?.('cancel', 8698)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('root.idle');
  });

  it('handles system.tutorial tabs, scrolling, and exit', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);
    fsm.setState('system.tutorial', 7459);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 7459 }, 7459);

    expect(screen.getDebugState().tutorialTabIndex).toBe(0);
    expect(screen.onAction?.('nextTab', 7684)).toBe(true);
    expect(screen.getDebugState().tutorialTabIndex).toBe(1);
    expect(screen.onAction?.('prevTab', 7690)).toBe(true);
    expect(screen.getDebugState().tutorialTabIndex).toBe(0);

    expect(screen.onAction?.('down', 7573)).toBe(true);
    expect(screen.getDebugState().tutorialCursor).toBe(1);

    expect(screen.onAction?.('cancel', 7771)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');
  });

  it('handles system.config and UNVERIFIED-VISUAL system.configDetail option adjustments', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);
    fsm.setState('system.config', 7848);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 7848 }, 7848);

    expect(screen.getDebugState().configCategoryIndex).toBe(0);
    expect(screen.onAction?.('down', 7860)).toBe(true);
    expect(screen.getDebugState().configCategoryIndex).toBe(1);
    expect(screen.onAction?.('up', 7870)).toBe(true);
    expect(screen.getDebugState().configCategoryIndex).toBe(0);

    // Confirm transitions to system.configDetail
    expect(screen.onAction?.('confirm', 7880)).toBe(false);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('system.configDetail');
    screen.enter({ screenId: 'system', subStateId: 'system.config', enteredAt: 7848, frame: 7880 }, 7880);

    const beforeVal = screen.getDebugState().configDetailSelectedValue;
    expect(screen.onAction?.('right', 7890)).toBe(true);
    expect(screen.getDebugState().configDetailSelectedValue).not.toBe(beforeVal);

    expect(screen.onAction?.('cancel', 7900)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.config');
  });

  it('configures BlueBoard coverage, HeroGaussMask strength, MP3 glow, and rounded Config pill in system-layout', async () => {
    const { measurements } = await import('../../../src/generated');
    const sys = measurements['system-layout'] as {
      config: {
        blueBoard: { x: number; angleDeg?: number };
        hero: { maskStrength?: number };
        mp3Glow?: { x: number; y: number; opacity: number };
        list: { cornerRadius?: number };
      };
    };
    expect(sys.config.blueBoard.x).toBeGreaterThan(500);
    expect(sys.config.hero.maskStrength).toBe(1);
    expect(sys.config.mp3Glow?.opacity).toBeGreaterThan(0);
    expect(sys.config.list.cornerRadius).toBeGreaterThan(0);
  });

  it('handles system.dictionary navigation and scrolling across 12 entries', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);
    fsm.setState('system.dictionary', 8117);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8117 }, 8117);

    expect(screen.getDebugState().dictionaryCursor).toBe(0);
    for (let i = 0; i < 10; i++) {
      expect(screen.onAction?.('down', 8203 + i)).toBe(true);
    }
    expect(screen.getDebugState().dictionaryCursor).toBe(10);
    expect(screen.getDebugState().dictionaryScroll).toBeGreaterThan(0);

    expect(screen.onAction?.('cancel', 8291)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');
  });

  it('handles system.rewind slot browsing and exit', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);
    fsm.setState('system.rewind', 8439);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8439 }, 8439);

    expect(screen.getDebugState().rewindCursor).toBe(0);
    expect(screen.onAction?.('down', 8512)).toBe(true);
    expect(screen.getDebugState().rewindCursor).toBe(1);
    expect(screen.onAction?.('up', 8587)).toBe(true);
    expect(screen.getDebugState().rewindCursor).toBe(0);

    expect(screen.onAction?.('cancel', 8620)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');
  });

  it('handles UNVERIFIED-VISUAL system.loadData, system.saveData, and system.returnToTitle cleanly in memory', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);

    // system.loadData
    fsm.setState('system.loadData', 8700);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8700 }, 8700);
    expect(screen.onAction?.('down', 8705)).toBe(true);
    expect(screen.getDebugState().saveLoadCursor).toBe(1);
    expect(screen.onAction?.('confirm', 8710)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(true);
    expect(screen.onAction?.('cancel', 8715)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(false);
    expect(screen.onAction?.('cancel', 8720)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');

    // system.saveData
    fsm.setState('system.saveData', 8730);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8730 }, 8730);
    expect(screen.onAction?.('down', 8735)).toBe(true);
    expect(screen.onAction?.('confirm', 8740)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(true);
    expect(screen.onAction?.('left', 8742)).toBe(true);
    expect(screen.getDebugState().confirmChoice).toBe(true);
    expect(screen.onAction?.('confirm', 8745)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(false);
    expect(screen.onAction?.('cancel', 8750)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');

    // system.returnToTitle
    fsm.setState('system.returnToTitle', 8760);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8760 }, 8760);
    expect(screen.getDebugState().confirmChoice).toBe(false);
    expect(screen.onAction?.('left', 8765)).toBe(true);
    expect(screen.getDebugState().confirmChoice).toBe(true);
    expect(screen.onAction?.('right', 8770)).toBe(true);
    expect(screen.getDebugState().confirmChoice).toBe(false);
    expect(screen.onAction?.('cancel', 8775)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');
  });
});
