import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import type { AudioEngine, AudioSettings } from '../../../src/audio/engine';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { measurements, menuGraph, meta, sprites } from '../../../src/generated';
import { getCampCharaAdjustForScreen } from '../../../src/render/chara3d';
import { cssFontFamily } from '../../../src/render/fontCss';
import { createSystemScreen } from '../../../src/screens/system';
import {
  SYSTEM_TOP_ITEMS,
  buildConfigCategories,
  buildConfigDetailEntries,
  buildDictionaryEntries,
  buildRewindSlots,
  buildSaveLoadSlots,
  buildTutorialTabs,
  computeSystemTopItemRects,
  formatPlayTime,
  getReturnToTitleText,
} from '../../../src/screens/system/data';
import { resolveDirectFontFamily } from '../../../src/screens/system/helpers';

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

  it('builds rewind and save/load slots aligned to January 2010 (1/2010) with formatted playtime and player names', () => {
    const rewind = buildRewindSlots();
    expect(rewind.length).toBe(5);
    expect(rewind.every((r) => r.month === 1)).toBe(true);
    expect(rewind[0].day).toBe(7);
    expect(rewind[4].day).toBe(9);
    expect(rewind[0].locationName).toBe('Classroom 2-F');
    expect(rewind[0].playerName).toBe('Makoto Yuki');
    expect(formatPlayTime(109020)).toBe('030:17');

    const saveSlots = buildSaveLoadSlots();
    expect(saveSlots.length).toBe(16);
    expect(saveSlots.some((s) => !s.empty)).toBe(true);
  });

  it('resolves Camp Sans font without serif fallbacks across system sources and layout', () => {
    expect(resolveDirectFontFamily('Font_FOT-SkipPro-E')).toBe('FOT-SkipPro-E');
    expect(cssFontFamily(resolveDirectFontFamily('Font_FOT-SkipPro-E'))).toBe(
      '"FOT-SkipPro-E", sans-serif',
    );
    const repoRoot = resolve(__dirname, '../../..');
    for (const rel of [
      'src/screens/system/index.ts',
      'src/screens/system/data.ts',
      'src/screens/system/helpers.ts',
      'data/measurements/system-layout.json',
    ]) {
      const content = readFileSync(resolve(repoRoot, rel), 'utf8');
      expect(content).not.toMatch(/(?<![-\w])serif\b|Georgia|Times New Roman|FOT-ModeMinA/i);
    }
  });

  it('separates all 7 system.top menu items vertically without overlap across every selection state', () => {
    for (let sel = 0; sel < SYSTEM_TOP_ITEMS.length; sel++) {
      const rects = computeSystemTopItemRects(sel);
      expect(rects).toHaveLength(7);
      for (let i = 1; i < rects.length; i++) {
        const prev = rects[i - 1];
        const curr = rects[i];
        expect(curr.cy).toBeGreaterThan(prev.cy);
        expect(
          prev.cy + prev.spriteHeight * 0.5,
          `sel=${sel}: ${prev.key} overlaps ${curr.key}`,
        ).toBeLessThan(curr.cy - curr.spriteHeight * 0.5);
        expect(
          prev.cy + prev.hitHeight * 0.5,
          `sel=${sel}: hit ${prev.key} overlaps ${curr.key}`,
        ).toBeLessThan(curr.cy - curr.hitHeight * 0.5);
      }
    }
  });

  it('places Guide label cleanly clear of prompt sprites and keeps rewind colon/difficulty non-overlapping', () => {
    const sys = measurements['system-layout'] as {
      sprites: Record<string, number>;
      tutorial: { guide: { guideLabelX: number; guideLabelY: number; promptOffsetY: number; keyhelpRightX: number } };
      dictionary: { guide: { guideLabelX: number; guideLabelY: number; promptOffsetY: number; keyhelpRightX: number } };
      config: { guide: { guideLabelX: number; guideLabelY: number; promptOffsetY: number; keyhelpRightX: number } };
      saveLoadRewind: {
        slots: {
          startY: number;
          pitchY: number;
          selectedYOffset: number;
          selectedHeight: number;
          playTimeDigitOffsetX: number;
          playTimeDigitScale: number;
          playTimeDigitAdvance: number;
          playTimeColonAdvance: number;
          difficultyOffsetX: number;
          difficultyOffsetY: number;
          difficultyScale: number;
        };
        guide: { guideLabelX: number; guideLabelY: number; promptOffsetY: number; keyhelpRightX: number };
      };
    };
    const campFrames = sprites.SPR_UI_Camp.frames['0'];
    const slFrames = sprites.SPR_UI_SaveLoad_00.frames['0'];
    const guideSpr = campFrames[sys.sprites.guideLabelFg];

    const guideChecks = [
      { name: 'tutorial', g: sys.tutorial.guide, p: campFrames[sys.sprites.tutorialPromptFg] },
      { name: 'dictionary', g: sys.dictionary.guide, p: campFrames[sys.sprites.dictionaryPromptFg] },
      { name: 'config', g: sys.config.guide, p: campFrames[sys.sprites.configPromptFg] },
      { name: 'rewind', g: sys.saveLoadRewind.guide, p: slFrames[sys.sprites.saveLoadRewindPromptFg] },
    ];
    for (const chk of guideChecks) {
      const promptTop = chk.g.guideLabelY + chk.g.promptOffsetY;
      const promptBottom = promptTop + chk.p.height;
      const guideTop = chk.g.guideLabelY;
      expect(promptBottom, `${chk.name} prompt overlaps Guide vertically`).toBeLessThanOrEqual(guideTop);
      void guideSpr;
    }

    const sl = sys.saveLoadRewind.slots;
    const colonSpr = slFrames[sys.sprites.saveLoadColon];
    const diffSpr = slFrames[sys.sprites.saveLoadDifficultyBase + 2];
    expect(sl.playTimeColonAdvance).toBeGreaterThanOrEqual(20);
    expect(sl.playTimeDigitAdvance).toBeGreaterThanOrEqual(22);
    const playTimeRight =
      sl.playTimeDigitOffsetX +
      sl.playTimeDigitAdvance * 4 +
      sl.playTimeColonAdvance +
      colonSpr.width * sl.playTimeDigitScale;
    expect(sl.difficultyOffsetX).toBeGreaterThan(playTimeRight);
    const row0SelectedBottom = sl.startY + sl.selectedYOffset + sl.difficultyOffsetY + diffSpr.height * sl.difficultyScale;
    const row1Top = sl.startY + sl.pitchY;
    expect(row0SelectedBottom).toBeLessThan(row1Top);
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

  it('opens and closes reading detail modals on system.tutorial and system.dictionary', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);

    fsm.setState('system.tutorial', 7500);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 7500 }, 7500);
    expect(screen.getDebugState().tutorialDetailOpen).toBe(false);
    expect(screen.onAction?.('confirm', 7510)).toBe(true);
    expect(screen.getDebugState().tutorialDetailOpen).toBe(true);
    expect(screen.getDebugState().activeTutorialTitle.length).toBeGreaterThan(0);
    expect(screen.getDebugState().activeTutorialBody.length).toBeGreaterThan(0);
    expect(screen.onAction?.('cancel', 7520)).toBe(true);
    expect(screen.getDebugState().tutorialDetailOpen).toBe(false);
    expect(fsm.state().subStateId).toBe('system.tutorial');

    fsm.setState('system.dictionary', 8120);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 8120 }, 8120);
    expect(screen.getDebugState().dictionaryDetailOpen).toBe(false);
    expect(screen.onAction?.('confirm', 8130)).toBe(true);
    expect(screen.getDebugState().dictionaryDetailOpen).toBe(true);
    expect(screen.getDebugState().activeDictionaryTitle).toBe('Old Document 01');
    expect(screen.getDebugState().activeDictionaryBody).toContain('power supply');
    expect(screen.onAction?.('cancel', 8140)).toBe(true);
    expect(screen.getDebugState().dictionaryDetailOpen).toBe(false);
    expect(fsm.state().subStateId).toBe('system.dictionary');
  });

  it('transitions from system.top into loadData/saveData, confirms rewind, and updates saved slot data', () => {
    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    attachFsm(screen, fsm);

    fsm.setState('system.top', 7100);
    screen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 7100 }, 7100);

    // Select LOAD DATA (index 3) and confirm -> system.loadData
    screen.onAction?.('down', 7101);
    screen.onAction?.('down', 7102);
    screen.onAction?.('down', 7103);
    expect(screen.getDebugState().topIndex).toBe(3);
    expect(screen.onAction?.('confirm', 7104)).toBe(true);
    expect(fsm.state().subStateId).toBe('system.loadData');
    expect(screen.getDebugState().currentSubState).toBe('system.loadData');

    // Return to system.top, select SAVE DATA (index 4), confirm -> system.saveData
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('system.top');
    screen.onAction?.('down', 7110);
    expect(screen.getDebugState().topIndex).toBe(4);
    expect(screen.onAction?.('confirm', 7111)).toBe(true);
    expect(fsm.state().subStateId).toBe('system.saveData');
    expect(screen.getDebugState().currentSubState).toBe('system.saveData');

    // Navigate down to empty slot 6 (index 5) and save Yes -> populates slot 6 with January date & location
    for (let i = 0; i < 5; i++) {
      screen.onAction?.('down', 7115 + i);
    }
    expect(screen.getDebugState().saveLoadCursor).toBe(5);
    expect(screen.getDebugState().selectedSaveSlot?.empty).toBe(true);
    expect(screen.onAction?.('confirm', 7125)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(true);
    expect(screen.onAction?.('left', 7126)).toBe(true);
    expect(screen.getDebugState().confirmChoice).toBe(true);
    expect(screen.onAction?.('confirm', 7127)).toBe(true);
    expect(screen.getDebugState().saveLoadConfirmOpen).toBe(false);
    expect(screen.getDebugState().selectedSaveSlot?.empty).toBe(false);
    expect(screen.getDebugState().selectedSaveSlot?.month).toBe(1);
    expect(screen.getDebugState().selectedSaveSlot?.locationName.length).toBeGreaterThan(0);

    // Rewind confirmation modal (rewindConfirmOpen)
    fsm.setState('system.rewind', 8450);
    expect(screen.onAction?.('confirm', 8455)).toBe(true);
    expect(screen.getDebugState().rewindConfirmOpen).toBe(true);
    expect(screen.onAction?.('left', 8456)).toBe(true);
    expect(screen.getDebugState().confirmChoice).toBe(true);
    expect(screen.onAction?.('confirm', 8457)).toBe(true);
    expect(screen.getDebugState().rewindConfirmOpen).toBe(false);
  });

  it('wires System -> Config -> Sound Settings (CFG_24) to AudioEngine getSettings & updateSettings', () => {
    let audioState: AudioSettings = {
      masterVolume: 0.8,
      bgmVolume: 0.6,
      seVolume: 0.85,
      seMuted: false,
      bgmMuted: false,
      unfocusedDucking: 0.25,
      bgmTrackId: 'bgm_045',
    };
    const testAudio: AudioEngine = {
      play: () => undefined,
      startBgm: () => undefined,
      prepare: () => undefined,
        unlock: () => undefined,
      scheduledEvents: () => [],
      getSettings: () => ({ ...audioState }),
      updateSettings: (patch) => {
        audioState = { ...audioState, ...patch };
        return { ...audioState };
      },
      getBgmTracks: () => [
        { id: 'bgm_017', title: "It's Going Down Now" },
        { id: 'bgm_037', title: 'Color Your Night' },
        { id: 'bgm_045', title: 'Changing Seasons -Reload-' },
        { id: 'bgm_060', title: "When The Moon's Reaching Out Stars -Reload-" },
      ],
      setBgmTrack: (trackId) => {
        audioState = { ...audioState, bgmTrackId: trackId };
      },
      setMuted: (muted) => {
        audioState = { ...audioState, bgmMuted: muted };
      },
      isMuted: () => audioState.bgmMuted,
      setFocusState: () => undefined,
      subscribeSettings: () => () => undefined,
      dispose: () => undefined,
    };

    const screen = createSystemScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    screen.setContext?.({ fsm, audio: testAudio } as unknown as P3RApp);

    fsm.setState('system.config', 7900);
    screen.enter({ screenId: 'system', subStateId: 'system.top', enteredAt: 7063, frame: 7900 }, 7900);
    // Select Sound Settings (category index 1 = CFG_24)
    screen.onAction?.('down', 7905);
    expect(screen.getDebugState().configCategoryIndex).toBe(1);
    expect(screen.onAction?.('confirm', 7910)).toBe(false);
    fsm.dispatch('confirm');
    expect(fsm.state().subStateId).toBe('system.configDetail');

    // Row 0: Master Volume (default 80%)
    expect(screen.getDebugState().configDetailSelectedValue).toBe('80%');
    expect(screen.onAction?.('right', 7912)).toBe(true);
    expect(audioState.masterVolume).toBeCloseTo(0.85, 5);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('85%');

    // Row 1: BGM Volume (default 60%)
    screen.onAction?.('down', 7914);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('60%');
    expect(screen.onAction?.('left', 7915)).toBe(true);
    expect(audioState.bgmVolume).toBeCloseTo(0.55, 5);

    // Row 2: SE Volume (default 85%)
    screen.onAction?.('down', 7916);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('85%');
    expect(screen.onAction?.('right', 7917)).toBe(true);
    expect(audioState.seVolume).toBeCloseTo(0.9, 5);

    // Row 3: BGM Mute (default OFF -> ON)
    screen.onAction?.('down', 7918);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('OFF');
    expect(screen.onAction?.('right', 7919)).toBe(true);
    expect(audioState.bgmMuted).toBe(true);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('ON');

    // Row 4: Unfocused Ducking (default 25%)
    screen.onAction?.('down', 7920);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('25%');
    expect(screen.onAction?.('right', 7921)).toBe(true);
    expect(audioState.unfocusedDucking).toBeCloseTo(0.3, 5);

    // Row 5: Background Music (default Changing Seasons -Reload- -> When The Moon's Reaching Out Stars -Reload-)
    screen.onAction?.('down', 7922);
    expect(screen.getDebugState().configDetailSelectedValue).toBe('Changing Seasons -Reload-');
    expect(screen.onAction?.('right', 7923)).toBe(true);
    expect(audioState.bgmTrackId).toBe('bgm_060');
    expect(screen.getDebugState().configDetailSelectedValue).toBe("When The Moon's Reaching Out Stars -Reload-");
    expect(screen.onAction?.('left', 7924)).toBe(true);
    expect(screen.onAction?.('left', 7925)).toBe(true);
    expect(audioState.bgmTrackId).toBe('bgm_037');
    expect(screen.getDebugState().configDetailSelectedValue).toBe('Color Your Night');
  });

  it('uses distinct lookAdjust.campChara.Config row for system.config / system.configDetail', () => {
    const sysRow = getCampCharaAdjustForScreen('system');
    const cfgRow = getCampCharaAdjustForScreen('system', 'Config');
    expect(cfgRow).not.toEqual(sysRow);

    const src = readFileSync(resolve(__dirname, '../../../src/screens/system/index.ts'), 'utf8');
    expect(src).toContain("currentSubState === 'system.config' || currentSubState === 'system.configDetail' ? 'Config' : null");
  });
});
