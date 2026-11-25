import { describe, expect, it } from 'vitest';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { menuGraph, meta } from '../../../src/generated';
import { createQuestScreen } from '../../../src/screens/quest';
import {
  buildMissingPersonEntries,
  buildRequestEntries,
  parseMissingHelpSections,
  parseQuestHelpSections,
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
});
