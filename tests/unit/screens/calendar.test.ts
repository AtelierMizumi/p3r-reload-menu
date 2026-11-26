import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { P3RApp } from '../../../src/app';
import { createClock } from '../../../src/engine/clock';
import { createMenuMachine } from '../../../src/engine/fsm';
import { menuGraph, meta } from '../../../src/generated';
import { cssFontFamily } from '../../../src/render/fontCss';
import { createCalendarScreen } from '../../../src/screens/calendar';
import {
  ACADEMIC_MONTHS,
  buildMonthGridDays,
  buildUnlockedJobs,
  formatSelectedDateLabel,
  resolveCalendarFontFamily,
} from '../../../src/screens/calendar/data';

describe('calendar screen data helpers', () => {
  it('builds 12 academic months from 2009-04 to 2010-03 matching CalendarDatesDataAsset', () => {
    expect(ACADEMIC_MONTHS).toHaveLength(12);
    expect(ACADEMIC_MONTHS[0]).toEqual({ year: 2009, month: 4 });
    expect(ACADEMIC_MONTHS[11]).toEqual({ year: 2010, month: 3 });

    const sepDays = buildMonthGridDays(2009, 9);
    expect(sepDays).toHaveLength(30);
    expect(sepDays[8].day).toBe(9);
    expect(sepDays[8].isToday).toBe(true);
    expect(sepDays[8].messageText).toBe('Nothing in particular');
    expect(sepDays[0].hasEventDot).toBe(true);
    expect(sepDays[4].moonAge).toBe(14);
    expect(sepDays[18].moonAge).toBe(29);
    expect(sepDays[20].isPublicHoliday).toBe(true);

    const marDays = buildMonthGridDays(2010, 3);
    expect(marDays).toHaveLength(31);
    expect(marDays[7].lineEndDay).toBe(13);
    expect(marDays[8].messageText).toBe('Finals');
    expect(marDays[29].moonAge).toBe(14);
  });

  it('formats selected date label using DT_CampCalendarWeek', () => {
    expect(formatSelectedDateLabel(2009, 9, 9)).toBe('9/9 (We)');
    expect(formatSelectedDateLabel(2009, 10, 9)).toBe('10/9 (Fr)');
    expect(formatSelectedDateLabel(2010, 3, 9)).toBe('3/9 (Tu)');
    expect(formatSelectedDateLabel(2010, 3, 31)).toBe('3/31 (We)');
  });

  it('builds unlocked part-time jobs from ArbeitInfoDataAsset and BMD_ArbeitHelp', () => {
    const jobs = buildUnlockedJobs(9, 9);
    expect(jobs.length).toBe(2);
    expect(jobs[0].helpMsgLabel).toBe(0);
    expect(jobs[0].isEvening).toBe(true);
    expect(jobs[0].description).toContain('Paulownia Mall');
    expect(jobs[1].helpMsgLabel).toBe(1);
    expect(jobs[1].isDay).toBe(true);
    expect(jobs[1].description).toContain('3,500');
  });
});

describe('calendar screen FSM and navigation handling', () => {
  it('supports left/right/up/down day navigation, month switching, jobInfo overlay, and cancel back', () => {
    const screen = createCalendarScreen();
    expect(screen.id).toBe('calendar');
    expect(screen.subStates).toEqual(['calendar.monthGrid', 'calendar.jobInfo']);

    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    fsm.setState('calendar.monthGrid', 6661);
    screen.enter(
      { screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 6661 },
      6661,
    );

    expect(screen.getDebugState().year).toBe(2009);
    expect(screen.getDebugState().month).toBe(9);
    expect(screen.getDebugState().selectedDay).toBe(9);
    expect(screen.getDebugState().selectedMessage).toBe('Nothing in particular');

    // Day navigation: right, down, left, up
    expect(screen.onAction?.('right', 6685)).toBe(true);
    expect(screen.getDebugState().selectedDay).toBe(10);
    expect(screen.onAction?.('down', 6690)).toBe(true);
    expect(screen.getDebugState().selectedDay).toBe(17);
    expect(screen.onAction?.('left', 6695)).toBe(true);
    expect(screen.getDebugState().selectedDay).toBe(16);
    expect(screen.onAction?.('up', 6700)).toBe(true);
    expect(screen.getDebugState().selectedDay).toBe(9);

    // Month switching via nextTab across 9 -> 10 -> 11 -> 12 -> 1 -> 2 -> 3
    for (let i = 0; i < 6; i++) {
      expect(screen.onAction?.('nextTab', 6759 + i)).toBe(true);
    }
    expect(screen.getDebugState().year).toBe(2010);
    expect(screen.getDebugState().month).toBe(3);
    expect(screen.getDebugState().selectedDay).toBe(9);
    expect(screen.getDebugState().selectedMessage).toBe('Finals');

    // Clamped at 2010-03
    expect(screen.onAction?.('nextTab', 6840)).toBe(true);
    expect(screen.getDebugState().month).toBe(3);

    // Same-frame multi-step navigation (6849: down x3 + right) preserves start-of-frame cursor cell
    expect(screen.onAction?.('down', 6849)).toBe(true);
    expect(screen.onAction?.('down', 6849)).toBe(true);
    expect(screen.onAction?.('down', 6849)).toBe(true);
    expect(screen.onAction?.('right', 6849)).toBe(true);
    expect(screen.getDebugState().selectedDay).toBe(31);
    expect(screen.getDebugState().selectedMessage).toBe('Nothing in particular');

    // PrevTab back to 2010-02 clamps day 31 -> 28
    expect(screen.onAction?.('prevTab', 6900)).toBe(true);
    expect(screen.getDebugState().month).toBe(2);
    expect(screen.getDebugState().selectedDay).toBe(28);

    // Toggle UNVERIFIED-VISUAL calendar.jobInfo overlay via detail
    expect(screen.onAction?.('detail', 6910)).toBe(false);
    fsm.dispatch('detail');
    expect(fsm.state().subStateId).toBe('calendar.jobInfo');
    screen.render(6911);
    expect(screen.getDebugState().jobInfoOpen).toBe(true);
    expect(screen.getDebugState().selectedJobIndex).toBe(0);

    // Navigate jobs inside jobInfo
    expect(screen.onAction?.('down', 6920)).toBe(true);
    expect(screen.getDebugState().selectedJobIndex).toBe(1);
    expect(screen.onAction?.('up', 6925)).toBe(true);
    expect(screen.getDebugState().selectedJobIndex).toBe(0);

    // Cancel from jobInfo returns to calendar.monthGrid
    expect(screen.onAction?.('cancel', 6930)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('calendar.monthGrid');
    screen.render(6931);
    expect(screen.getDebugState().jobInfoOpen).toBe(false);

    // Cancel from calendar.monthGrid returns to root.idle
    expect(screen.onAction?.('cancel', 7007)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('root.idle');
  });

  it('preserves 2010/1 (January) monthIndex across calendar.jobInfo entry/cancel and uses Camp Sans without serif fallbacks', () => {
    expect(resolveCalendarFontFamily()).toBe('FOT-SkipPro-E');
    expect(cssFontFamily(resolveCalendarFontFamily())).toBe('"FOT-SkipPro-E", sans-serif');
    const repoRoot = resolve(__dirname, '../../..');
    for (const rel of [
      'src/screens/calendar/index.ts',
      'src/screens/calendar/data.ts',
      'data/measurements/calendar-layout.json',
    ]) {
      const content = readFileSync(resolve(repoRoot, rel), 'utf8');
      expect(content).not.toMatch(/(?<![-\w])serif\b|Georgia|Times New Roman|FOT-ModeMinA/i);
    }

    const screen = createCalendarScreen();
    const clock = createClock('deterministic', meta.fps);
    const fsm = createMenuMachine(menuGraph, clock);
    screen.setContext?.({ fsm } as unknown as P3RApp);

    fsm.setState('calendar.monthGrid', 6661);
    screen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 6661 }, 6661);

    // Advance 4 months: 2009/9 -> 10 -> 11 -> 12 -> 2010/1 (monthIndex = 9)
    for (let i = 0; i < 4; i++) {
      expect(screen.onAction?.('nextTab', 6760 + i * 15)).toBe(true);
    }
    expect(screen.getDebugState().year).toBe(2010);
    expect(screen.getDebugState().month).toBe(1);
    expect(screen.getDebugState().monthIndex).toBe(9);

    // Open calendar.jobInfo on the exact same frame as last month switch (6805) AND invoke intra-screen enter()
    expect(screen.onAction?.('detail', 6805)).toBe(false);
    fsm.dispatch('detail');
    expect(fsm.state().subStateId).toBe('calendar.jobInfo');
    screen.enter(
      { screenId: 'calendar', subStateId: 'calendar.monthGrid', enteredAt: 6661, frame: 6805 },
      6805,
    );
    expect(screen.getDebugState().jobInfoOpen).toBe(true);
    expect(screen.getDebugState().year).toBe(2010);
    expect(screen.getDebugState().month).toBe(1);
    expect(screen.getDebugState().monthIndex).toBe(9);
    expect(screen.getDebugState().displayedMonthIndex).toBe(9);

    // Even if FSM jumps directly to calendar.jobInfo from root, existing 2010/1 monthIndex is preserved
    screen.enter({ screenId: 'root', subStateId: 'root.idle', enteredAt: 0, frame: 6806 }, 6806);
    expect(screen.getDebugState().year).toBe(2010);
    expect(screen.getDebugState().month).toBe(1);
    expect(screen.getDebugState().monthIndex).toBe(9);

    // Cancel back to calendar.monthGrid preserves 2010/1
    expect(screen.onAction?.('cancel', 6820)).toBe(false);
    fsm.dispatch('cancel');
    expect(fsm.state().subStateId).toBe('calendar.monthGrid');
    screen.enter(
      { screenId: 'calendar', subStateId: 'calendar.jobInfo', enteredAt: 6805, frame: 6820 },
      6820,
    );
    expect(screen.getDebugState().jobInfoOpen).toBe(false);
    expect(screen.getDebugState().year).toBe(2010);
    expect(screen.getDebugState().month).toBe(1);
    expect(screen.getDebugState().monthIndex).toBe(9);
  });
});
