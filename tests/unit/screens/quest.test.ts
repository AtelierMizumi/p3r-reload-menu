import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { menuGraph, meta } from '../../../src/generated';
import { cssFontFamily } from '../../../src/render/fontCss';
import { createQuestScreen } from '../../../src/screens/quest';
import {
  buildMissingPersonEntries,
  buildRequestEntries,
  formatQuestDetailContent,
  getQuestLayout,
  parseMissingHelpSections,
  parseQuestHelpSections,
  resolveQuestFontFamily,
  sortQuestEntries,
} from '../../../src/screens/quest/data';

describe('quest screen data helpers', () => {
  it('builds fixture request entries backed by VelvetRoomQuestDataAsset and BMD_Quest', () => {
    const requests = buildRequestEntries();
    expect(requests.length).toBeGreaterThan(0);

    const req60 = requests.find((r) => r.questId === 'REQ_060');
    expect(req60).toBeDefined();
    expect(req60?.questNo).toBe(60);
    expect(req60?.statusId).toBe('QUEST_IN_PROGRESS');
    expect(req60?.taskText).toContain('Defeat a total of 800 Shadows.');
    expect(req60?.detailText.length).toBeGreaterThan(0);
    expect(req60?.rank).toBe(4);
  });

  it('builds fixture missing person entries backed by DisappearDataAsset and BMD_DisappearHelp', () => {
    const missing = buildMissingPersonEntries();
    expect(missing.length).toBeGreaterThan(0);

    const mis8 = missing.find((m) => m.questId === 'MIS_008');
    expect(mis8).toBeDefined();
    expect(mis8?.questNo).toBe(8);
    expect(mis8?.isNew).toBe(true);
    expect(mis8?.deadlineMonth).toBe(9);
    expect(mis8?.deadlineDay).toBe(4);
    expect(mis8?.lastSightedText.length).toBeGreaterThan(0);

    const mis3 = missing.find((m) => m.questId === 'MIS_003');
    expect(mis3?.isNew).toBe(false);
    expect(mis3?.ageText).toContain('24');
  });

  it('parses BMD_Quest and BMD_DisappearHelp sections cleanly', () => {
    const qSec = parseQuestHelpSections('Story text.\n\n\nDefeat 10 Shadows.\n');
    expect(qSec.detail).toBe('Story text.');
    expect(qSec.task).toBe('Defeat 10 Shadows.');

    const mSec = parseMissingHelpSections('24 years old\n\n\nFemale\n\n\nPart-time\n\n\nAt a pub.\n');
    expect(mSec.age).toBe('24 years old');
    expect(mSec.sex).toBe('Female');
    expect(mSec.job).toBe('Part-time');
    expect(mSec.lastSighted).toBe('At a pub.');
  });

  it('sorts entries by No. descending and by Status priority', () => {
    const requests = buildRequestEntries();
    const byNo = sortQuestEntries(requests, 'no');
    for (let i = 1; i < byNo.length; i++) {
      expect(byNo[i - 1].questNo).toBeGreaterThanOrEqual(byNo[i].questNo);
    }
    const byStatus = sortQuestEntries(requests, 'status');
    expect(byStatus.length).toBe(requests.length);
  });
});

describe('quest screen FSM and action handling', () => {
  it('supports quest.requests, quest.missingPersons, and UNVERIFIED-VISUAL quest.detail transitions', () => {
    const screen = createQuestScreen();
    expect(screen.id).toBe('quest');
    expect(screen.subStates).toEqual(['quest.requests', 'quest.missingPersons', 'quest.detail']);

    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    fsm.setState('quest.requests', 4359);
    screen.enter(
      { screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 4359 },
      4359,
    );

    expect(screen.getDebugState().activeTab).toBe('requests');
    expect(screen.getDebugState().cursorIndex).toBe(0);

    // Tab toggle: requests -> missingPersons via nextTab
    expect(screen.onAction?.('nextTab', 4513)).toBe(false);
    fsm.dispatch('nextTab');
    expect(fsm.state().subStateId).toBe('quest.missingPersons');
    screen.render(4600);
    expect(screen.getDebugState().activeTab).toBe('missingPersons');

    // Cursor movement on missingPersons + clearing isNew on visit
    expect(screen.onAction?.('down', 4607)).toBe(true);
    expect(screen.getDebugState().cursorIndex).toBe(1);
    expect(screen.onAction?.('up', 4710)).toBe(true);
    expect(screen.getDebugState().cursorIndex).toBe(0);

    // Sort toggle (ZR / sort action)
    const sortBefore = screen.getDebugState().sortMode;
    expect(screen.onAction?.('sort', 4720)).toBe(true);
    expect(screen.getDebugState().sortMode).not.toBe(sortBefore);
    expect(screen.onAction?.('sort', 4725)).toBe(true);
    expect(screen.getDebugState().sortMode).toBe(sortBefore);

    // Open UNVERIFIED-VISUAL detail modal from missingPersons & cancel back
    expect(screen.onAction?.('detail', 4730)).toBe(false);
    fsm.dispatch('detail');
    expect(fsm.state().subStateId).toBe('quest.detail');
    screen.render(4735);
    expect(screen.getDebugState().detailOpen).toBe(true);
    expect(screen.getDebugState().detailSourceTab).toBe('missingPersons');

    // Cancel from detail restores missingPersons when opened from missingPersons
    expect(screen.onAction?.('cancel', 4740)).toBe(true);
    fsm.setState('quest.missingPersons', 4740);
    screen.render(4742);
    expect(screen.getDebugState().detailOpen).toBe(false);

    // Tab toggle back: missingPersons -> requests via prevTab
    expect(screen.onAction?.('prevTab', 4846)).toBe(false);
    fsm.dispatch('prevTab');
    expect(fsm.state().subStateId).toBe('quest.requests');
    screen.render(4975);
    expect(screen.getDebugState().activeTab).toBe('requests');

    // Cancel from quest.requests returns to root.idle
    expect(screen.onAction?.('cancel', 4986)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('root.idle');
  });

  it('preserves missingPersons tab across quest.detail (even via direct FSM dispatch), renders Missing Person details, and supports Z/C/R sort actions', () => {
    expect(resolveQuestFontFamily()).toBe('FOT-SkipPro-E');
    expect(cssFontFamily(resolveQuestFontFamily())).toBe('"FOT-SkipPro-E", sans-serif');
    const repoRoot = resolve(__dirname, '../../..');
    for (const rel of [
      'src/screens/quest/index.ts',
      'src/screens/quest/data.ts',
      'data/measurements/quest-layout.json',
    ]) {
      const content = readFileSync(resolve(repoRoot, rel), 'utf8');
      expect(content).not.toMatch(/(?<![-\w])serif\b|Georgia|Times New Roman|FOT-ModeMinA/i);
    }

    const layout = getQuestLayout();
    expect(layout.colors.rowSelectedWhite[0]).toBeGreaterThan(0.95);
    expect(layout.colors.rowSelectedText[0]).toBeLessThan(0.1);

    const screen = createQuestScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    screen.setContext?.({ fsm } as unknown as P3RApp);

    fsm.setState('quest.requests', 4360);
    screen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 4360 }, 4360);

    // Cycle sort via Desktop PC / Gamepad actions: prevSubTab (Z), nextSubTab (C), option (R)
    expect(screen.getDebugState().sortMode).toBe('no');
    expect(screen.onAction?.('prevSubTab', 4370)).toBe(true);
    expect(screen.getDebugState().sortMode).toBe('status');
    expect(screen.onAction?.('nextSubTab', 4375)).toBe(true);
    expect(screen.getDebugState().sortMode).toBe('no');
    expect(screen.onAction?.('option', 4380)).toBe(true);
    expect(screen.getDebugState().sortMode).toBe('status');
    expect(screen.onAction?.('option', 4385)).toBe(true);
    expect(screen.getDebugState().sortMode).toBe('no');

    // Switch to Missing Persons (Tab 2) and select Yoshimi Miyama (MIS_003, index 5)
    expect(screen.onAction?.('nextTab', 4513)).toBe(false);
    fsm.dispatch('nextTab');
    expect(fsm.state().subStateId).toBe('quest.missingPersons');
    for (let i = 0; i < 5; i++) {
      screen.onAction?.('down', 4600 + i);
    }
    expect(screen.getDebugState().activeTab).toBe('missingPersons');
    expect(screen.getDebugState().selectedQuestId).toBe('MIS_003');

    const missingEntries = sortQuestEntries(buildMissingPersonEntries(), 'no');
    const selectedMissing = missingEntries[5];
    const detailCopy = formatQuestDetailContent(selectedMissing);
    expect(detailCopy.title).toContain('Yoshimi Miyama');
    expect(detailCopy.metaLine).toContain('7/6');
    expect(detailCopy.metaLine).toContain('Rescued');
    expect(detailCopy.body).toContain('24 years old');
    expect(detailCopy.body).toContain('pub');
    expect(detailCopy.reward).toContain('Reward:');
    expect(detailCopy.body).not.toContain('800 Shadows');

    // Even if FSM transitions directly to quest.detail, activeTab MUST stay missingPersons
    fsm.dispatch('detail');
    expect(fsm.state().subStateId).toBe('quest.detail');
    expect(screen.getDebugState().detailOpen).toBe(true);
    expect(screen.getDebugState().activeTab).toBe('missingPersons');
    expect(screen.getDebugState().selectedQuestId).toBe('MIS_003');

    // Pressing cancel on quest.detail transitions FSM back to quest.missingPersons (Tab 2 preserved!)
    expect(screen.onAction?.('cancel', 4750)).toBe(true);
    expect(fsm.state().subStateId).toBe('quest.missingPersons');
    expect(screen.getDebugState().detailOpen).toBe(false);
    expect(screen.getDebugState().activeTab).toBe('missingPersons');
  });
});
