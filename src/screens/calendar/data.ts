import { fixture, fonts, measurements, text } from '../../generated';
import type { RgbaTuple } from '../../render/color';

export interface CalendarLayoutMeasurement {
  readonly id: string;
  readonly footageId: string;
  readonly frames: readonly [number, number];
  readonly fonts?: {
    readonly primary: string;
    readonly fallback: string;
    readonly bumper: string;
  };
  readonly constants: {
    readonly half: number;
    readonly logicalWidth: number;
    readonly logicalHeight: number;
    readonly monthsInYear: number;
    readonly daysInWeek: number;
    readonly saturdayCol: number;
    readonly sundayCol: number;
    readonly startYear: number;
    readonly startMonth: number;
    readonly endYear: number;
    readonly endMonth: number;
    readonly yearSwitchMonth: number;
    readonly firstSchoolMonth: number;
    readonly firstSchoolDay: number;
    readonly moonFullAge: number;
    readonly moonNewAge: number;
    readonly moonLastQuarterAge: number;
    readonly moonFirstQuarterAge: number;
    readonly padWidth: number;
    readonly degToRad: number;
    readonly byteMax: number;
    readonly fontPad: number;
    readonly lineHeightRatio: number;
    readonly outlinePx: number;
  };
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly monthNavy: RgbaTuple;
    readonly jobYellow: RgbaTuple;
    readonly pinkCursor: RgbaTuple;
    readonly sundayRed: RgbaTuple;
    readonly saturdayCyan: RgbaTuple;
    readonly pastDimAlpha: number;
    readonly moonFullGold: RgbaTuple;
    readonly moonFullPast: RgbaTuple;
    readonly moonNewRingGold: RgbaTuple;
    readonly moonHalfWhite: RgbaTuple;
    readonly datePillCyan: RgbaTuple;
    readonly scheduleBullet: RgbaTuple;
    readonly scheduleNoneText: RgbaTuple;
    readonly scheduleEventText: RgbaTuple;
    readonly chevronRed: RgbaTuple;
    readonly chevronDisabled: RgbaTuple;
    readonly bumperDisabled: RgbaTuple;
    readonly sunYellow: RgbaTuple;
    readonly iconDim: RgbaTuple;
    readonly guideNavy: RgbaTuple;
    readonly helpShadow: RgbaTuple;
    readonly jobModalBackdrop: RgbaTuple;
    readonly jobModalBg: RgbaTuple;
    readonly jobDetailText: RgbaTuple;
    readonly jobSelectedTint: RgbaTuple;
    readonly jobDimTint: RgbaTuple;
  };
  readonly sprites: {
    readonly titleCalendar: number;
    readonly year2009: number;
    readonly year2010: number;
    readonly sideMonthBase: number;
    readonly dayNumberBase: number;
    readonly weekdayBase: number;
    readonly cursorTriangle: number;
    readonly todayLabel: number;
    readonly eventDot: number;
    readonly moonFull: number;
    readonly moonNewRing: number;
    readonly moonHalfLeft: number;
    readonly moonHalfRight: number;
    readonly moonFullGlow: number;
    readonly datePill: number;
    readonly scheduleBullet: number;
    readonly jobsTitle: number;
    readonly jobCardFrame: number;
    readonly jobCardCafe: number;
    readonly jobCardSkillshop: number;
    readonly jobCardMovie: number;
    readonly jobCardSolid: number;
    readonly jobSun: number;
    readonly jobMoon: number;
    readonly promptPlansFg: number;
    readonly promptPlansBg: number;
    readonly guideLabel: number;
    readonly guideLine: number;
    readonly chevronOutline: number;
    readonly chevronSolid: number;
    readonly khCheckJobs: number;
    readonly khBack: number;
    readonly khClose: number;
    readonly btnY: number;
    readonly btnA: number;
  };
  readonly bgShader: {
    readonly centerXNorm: number;
    readonly centerYNorm: number;
    readonly maskRadiusNorm: number;
    readonly maskFeatherNorm: number;
    readonly whiteRadiusNorm: number;
    readonly whiteFeatherNorm: number;
    readonly curveVOffset: number;
    readonly useGamma: number;
    readonly blurMask: number;
    readonly waterLightOpacity: number;
  };
  readonly header: {
    readonly titleX: number;
    readonly titleY: number;
    readonly titleScale: number;
    readonly yearX: number;
    readonly yearY: number;
    readonly yearScale: number;
    readonly prevMonthX: number;
    readonly nextMonthX: number;
    readonly sideMonthY: number;
    readonly sideMonthScale: number;
    readonly currentMonthX: number;
    readonly currentMonthY: number;
    readonly currentMonthScale: number;
    readonly chevronLeftX: number;
    readonly chevronRightX: number;
    readonly chevronY: number;
    readonly chevronScale: number;
    readonly bumperLeftX: number;
    readonly bumperRightX: number;
    readonly bumperY: number;
    readonly bumperFontSize: number;
    readonly monthSwitchSlidePx: number;
  };
  readonly grid: {
    readonly firstColX: number;
    readonly colPitch: number;
    readonly weekdayY: number;
    readonly weekdayScale: number;
    readonly firstRowY: number;
    readonly rowPitch: number;
    readonly dayScale: number;
    readonly cursorOffsetX: number;
    readonly cursorOffsetY: number;
    readonly cursorScale: number;
    readonly todayOffsetX: number;
    readonly todayOffsetY: number;
    readonly todayScale: number;
    readonly dotOffsetX: number;
    readonly dotOffsetY: number;
    readonly dotScale: number;
    readonly lineThickness: number;
    readonly lineOffsetY: number;
    readonly moonScale: number;
    readonly moonGlowScale: number;
  };
  readonly schedulePanel: {
    readonly pillX: number;
    readonly pillY: number;
    readonly pillScale: number;
    readonly dateTextX: number;
    readonly dateTextY: number;
    readonly dateFontSize: number;
    readonly bulletX: number;
    readonly bulletY: number;
    readonly bulletScale: number;
    readonly msgX: number;
    readonly msgY: number;
    readonly msgFontSize: number;
    readonly msgLineHeight: number;
  };
  readonly jobPanel: {
    readonly jobBgX: number;
    readonly jobBgY: number;
    readonly jobBgScale: number;
    readonly jobBgAngleDeg: number;
    readonly jobsTitleX: number;
    readonly jobsTitleY: number;
    readonly jobsTitleScale: number;
    readonly cardX: number;
    readonly cardFirstY: number;
    readonly cardPitchY: number;
    readonly cardScale: number;
    readonly sunOffsetX: number;
    readonly sunOffsetY: number;
    readonly moonOffsetX: number;
    readonly moonOffsetY: number;
    readonly iconScale: number;
  };
  readonly jobInfoOverlay: {
    readonly detailBgCenterX: number;
    readonly detailBgCenterY: number;
    readonly detailBgScaleX: number;
    readonly detailBgScaleY: number;
    readonly detailBgAngleDeg: number;
    readonly titleX: number;
    readonly titleY: number;
    readonly titleScale: number;
    readonly listX: number;
    readonly listFirstY: number;
    readonly listPitchY: number;
    readonly listScale: number;
    readonly cursorOffsetX: number;
    readonly detailX: number;
    readonly detailY: number;
    readonly detailFontSize: number;
    readonly detailLineHeight: number;
  };
  readonly guide: {
    readonly promptX: number;
    readonly promptY: number;
    readonly promptScale: number;
    readonly promptShadowOffset: number;
    readonly guideLabelX: number;
    readonly guideLabelY: number;
    readonly guideLineX: number;
    readonly guideLineY: number;
    readonly guideLineWidth: number;
    readonly guideLineThickness: number;
    readonly keyhelpRightX: number;
    readonly keyhelpY: number;
    readonly buttonScale: number;
    readonly labelScale: number;
    readonly gapButtonToLabel: number;
    readonly gapBetweenEntries: number;
  };
  readonly revealedEvents: ReadonlyArray<{
    readonly month: number;
    readonly day: number;
    readonly endDay?: number;
    readonly msgKey: string;
    readonly drawLine?: boolean;
  }>;
}

export interface AcademicMonthEntry {
  readonly year: number;
  readonly month: number;
}

export type MoonPhaseKind = 'none' | 'full' | 'new' | 'lastQuarter' | 'firstQuarter';

export interface CalendarDayCell {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly weekdayCol: number;
  readonly row: number;
  readonly moonAge: number;
  readonly moonPhase: MoonPhaseKind;
  readonly isHoliday: boolean;
  readonly isPublicHoliday: boolean;
  readonly isToday: boolean;
  readonly isPast: boolean;
  readonly hasEventDot: boolean;
  readonly lineEndDay: number | null;
  readonly messageKey: string;
  readonly messageText: string;
}

export interface CalendarJobEntry {
  readonly helpMsgLabel: number;
  readonly orderableTime: string;
  readonly isDay: boolean;
  readonly isEvening: boolean;
  readonly unlockDayCount: number;
  readonly holidayWork: boolean;
  readonly cardSpriteIndex: number;
  readonly description: string;
}

interface RawCalendarDateRow {
  readonly Month: number;
  readonly Day: number;
  readonly MoonAge: number;
  readonly IsHoliday: boolean;
  readonly IsPublicHoliday: boolean;
}

interface RawArbeitRow {
  readonly HelpMSGLabel: number;
  readonly OrderableTimes: string;
  readonly UnlockDayCNT: number;
  readonly HolidayWork: boolean;
}

interface RawStringRow {
  readonly String?: string;
}

/** Return the calibrated calendar layout measurement document. */
export function getCalendarLayout(): CalendarLayoutMeasurement {
  return measurements['calendar-layout'] as CalendarLayoutMeasurement;
}

/** Resolve the primary geometric Camp Sans font family for Calendar UI text. */
export function resolveCalendarFontFamily(): string {
  const m = getCalendarLayout();
  const faces = fonts.faces as Record<string, { readonly family?: string } | undefined>;
  const primaryKey = m.fonts?.primary ?? 'FOT-SkipPro-E';
  const fallbackKey = m.fonts?.fallback ?? 'Font_FOT-SkipStd-E';
  return faces[primaryKey]?.family ?? faces[fallbackKey]?.family ?? 'sans-serif';
}

function buildAcademicMonths(): readonly AcademicMonthEntry[] {
  const c = getCalendarLayout().constants;
  const out: AcademicMonthEntry[] = [];
  for (let i = 0; i < c.monthsInYear; i++) {
    const rawMonth = c.startMonth + i;
    const month = rawMonth > c.monthsInYear ? rawMonth - c.monthsInYear : rawMonth;
    const year = month < c.startMonth ? c.endYear : c.startYear;
    out.push({ year, month });
  }
  return out;
}

export const ACADEMIC_MONTHS: readonly AcademicMonthEntry[] = buildAcademicMonths();

/** Find the index in ACADEMIC_MONTHS for a given (year, month). */
export function findAcademicMonthIndex(year: number, month: number): number {
  const idx = ACADEMIC_MONTHS.findIndex((m) => m.year === year && m.month === month);
  return idx >= 0 ? idx : 0;
}

function getMoonPhaseKind(moonAge: number): MoonPhaseKind {
  const c = getCalendarLayout().constants;
  if (moonAge === c.moonFullAge) return 'full';
  if (moonAge === c.moonNewAge) return 'new';
  if (moonAge === c.moonLastQuarterAge) return 'lastQuarter';
  if (moonAge === c.moonFirstQuarterAge) return 'firstQuarter';
  return 'none';
}

function cleanBmdString(raw: string | undefined): string {
  return (raw ?? '').replace(/\r/g, '').trim();
}

/** Build the ordered CalendarDayCell entries for a given (year, month). */
export function buildMonthGridDays(year: number, month: number): CalendarDayCell[] {
  const m = getCalendarLayout();
  const c = m.constants;
  const rawDates = (text.tables.CalendarDatesDataAsset as unknown as RawCalendarDateRow[]) ?? [];
  const monthRows = rawDates.filter((r) => r.Month === month);
  const bmd = text.bmd.BMD_CalendarDateMessages ?? {};
  const noScheduleText = cleanBmdString(bmd.MSG_NOSCHEDULE);

  const todayMonthIdx = findAcademicMonthIndex(fixture.calendar.year, fixture.calendar.month);
  const targetMonthIdx = findAcademicMonthIndex(year, month);
  const todayDay = fixture.calendar.today;

  const fixtureByDay = new Map<number, (typeof fixture.calendar.days)[number]>();
  if (year === fixture.calendar.year && month === fixture.calendar.month) {
    for (const d of fixture.calendar.days) {
      fixtureByDay.set(d.day, d);
    }
  }

  const firstWeekdayCol = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const eventsForMonth = m.revealedEvents.filter((ev) => ev.month === month);

  return monthRows.map((row) => {
    const day = row.Day;
    const fxDay = fixtureByDay.get(day);
    const moonAge = fxDay?.moonAge ?? row.MoonAge;
    const isHoliday = fxDay?.isHoliday ?? row.IsHoliday;
    const isPublicHoliday = fxDay?.isPublicHoliday ?? row.IsPublicHoliday;

    const offset = firstWeekdayCol + (day - 1);
    const weekdayCol = offset % c.daysInWeek;
    const rowIdx = Math.floor(offset / c.daysInWeek);

    const matchingEvent =
      eventsForMonth.find((ev) => day >= ev.day && day <= (ev.endDay ?? ev.day)) ?? null;
    const lineStartEvent =
      eventsForMonth.find((ev) => ev.drawLine && ev.day === day && ev.endDay !== undefined) ?? null;
    const isLineEndpoint = eventsForMonth.some(
      (ev) => ev.drawLine && (ev.day === day || ev.endDay === day),
    );
    const hasPointEvent = eventsForMonth.some((ev) => !ev.drawLine && ev.day === day);
    const hasEventDot = fxDay ? fxDay.hasEventDot : hasPointEvent || isLineEndpoint;

    const messageKey = matchingEvent?.msgKey ?? 'MSG_NOSCHEDULE';
    const messageText = cleanBmdString(bmd[messageKey]) || noScheduleText;

    const isToday = year === fixture.calendar.year && month === fixture.calendar.month && day === todayDay;
    const isPast =
      targetMonthIdx < todayMonthIdx || (targetMonthIdx === todayMonthIdx && day < todayDay);

    return {
      year,
      month,
      day,
      weekdayCol,
      row: rowIdx,
      moonAge,
      moonPhase: getMoonPhaseKind(moonAge),
      isHoliday,
      isPublicHoliday,
      isToday,
      isPast,
      hasEventDot,
      lineEndDay: lineStartEvent?.endDay ?? null,
      messageKey,
      messageText,
    };
  });
}

/** Format the selected date header string using DT_CampCalendarWeek (e.g. "9/9 (We)"). */
export function formatSelectedDateLabel(year: number, month: number, day: number): string {
  const weekdayCol = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekTable = text.tables.DT_CampCalendarWeek as unknown as Record<string, RawStringRow>;
  const weekSuffix = weekTable[String(weekdayCol)]?.String ?? '';
  return `${month}/${day} ${weekSuffix}`.trim();
}

function countElapsedSchoolDays(month: number, day: number): number {
  const m = getCalendarLayout();
  const c = m.constants;
  const rawDates = (text.tables.CalendarDatesDataAsset as unknown as RawCalendarDateRow[]) ?? [];
  const targetIdx = findAcademicMonthIndex(
    month < c.startMonth ? c.endYear : c.startYear,
    month,
  );
  let total = 0;
  for (let i = 0; i <= targetIdx; i++) {
    const entry = ACADEMIC_MONTHS[i];
    const rows = rawDates.filter((r) => r.Month === entry.month);
    for (const r of rows) {
      if (i === 0 && r.Day < c.firstSchoolDay) continue;
      if (i === targetIdx && r.Day > day) continue;
      total += 1;
    }
  }
  return total;
}

/** Build the unlocked part-time job entries from ArbeitInfoDataAsset and BMD_ArbeitHelp. */
export function buildUnlockedJobs(currentMonth: number, currentDay: number): CalendarJobEntry[] {
  const m = getCalendarLayout();
  const s = m.sprites;
  const rawJobs = (text.tables.ArbeitInfoDataAsset as unknown as RawArbeitRow[]) ?? [];
  const bmd = text.bmd.BMD_ArbeitHelp ?? {};
  const elapsedDays = countElapsedSchoolDays(currentMonth, currentDay);

  const labelToMeta: Record<number, { bmdKey: string; spriteIndex: number }> = {
    0: { bmdKey: 'MSG_ARBEIT_CAFE', spriteIndex: s.jobCardCafe },
    1: { bmdKey: 'MSG_ARBEIT_SKILLSHOP', spriteIndex: s.jobCardSkillshop },
    2: { bmdKey: 'MSG_ARBEIT_MOVIE', spriteIndex: s.jobCardMovie },
  };

  // Footage displays Chagall Café (HelpMSGLabel 0, Evening) above Be blue V (HelpMSGLabel 1, Afternoon).
  const unlocked = rawJobs
    .filter((row) => row.UnlockDayCNT <= elapsedDays)
    .sort((a, b) => a.HelpMSGLabel - b.HelpMSGLabel || a.UnlockDayCNT - b.UnlockDayCNT);

  return unlocked.map((row) => {
    const metaInfo = labelToMeta[row.HelpMSGLabel] ?? labelToMeta[0];
    const isEvening = row.OrderableTimes.includes('Evening');
    const isDay = row.OrderableTimes.includes('Afternoon');
    return {
      helpMsgLabel: row.HelpMSGLabel,
      orderableTime: row.OrderableTimes,
      isDay,
      isEvening,
      unlockDayCount: row.UnlockDayCNT,
      holidayWork: row.HolidayWork,
      cardSpriteIndex: metaInfo.spriteIndex,
      description: cleanBmdString(bmd[metaInfo.bmdKey]),
    };
  });
}
