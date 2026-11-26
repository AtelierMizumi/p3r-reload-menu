import { fixture, fonts, measurements, text } from '../../generated';

export type QuestTab = 'requests' | 'missingPersons';
export type QuestSortMode = 'no' | 'status';

export interface QuestLayoutConstants {
  readonly half: number;
  readonly degToRad: number;
  readonly padWidth3: number;
  readonly itemStride: number;
  readonly itemStartCat: number;
  readonly visibleLimit: number;
  readonly dateDivider: number;
}

export interface QuestLayoutData {
  readonly constants: QuestLayoutConstants;
  readonly sprites: Record<string, number>;
  readonly colors: Record<string, [number, number, number, number]>;
  readonly board: {
    readonly whiteBorderQuad: readonly number[];
    readonly darkBoardQuad: readonly number[];
    readonly topWhiteWedge: readonly number[];
    readonly gridX: number;
    readonly gridY: number;
    readonly gridScaleX: number;
    readonly gridScaleY: number;
  };
  readonly watermark: {
    readonly plgName: string;
    readonly x: number;
    readonly y: number;
    readonly scaleX: number;
    readonly scaleY: number;
    readonly angleDeg: number;
  };
  readonly tabs: {
    readonly centerX: number;
    readonly centerY: number;
    readonly bgScaleX: number;
    readonly bgScaleY: number;
    readonly pillScaleX: number;
    readonly pillScaleY: number;
    readonly chevronLeftX: number;
    readonly bumperLeftX: number;
    readonly bumperRightX: number;
    readonly chevronRightX: number;
    readonly chevronScale: number;
    readonly bumperScale: number;
    readonly yCenterOffset: number;
  };
  readonly list: {
    readonly headerY: number;
    readonly headerNoX: number;
    readonly headerTitleX: number;
    readonly headerDeadlineX: number;
    readonly headerStatusX: number;
    readonly sortTriX: number;
    readonly sortTriY: number;
    readonly sortLabelX: number;
    readonly sortLabelY: number;
    readonly firstRowY: number;
    readonly rowHeight: number;
    readonly rowPitch: number;
    readonly rowStripeHeight: number;
    readonly rowLeftX: number;
    readonly rowRightX: number;
    readonly rowSlantWidth: number;
    readonly visibleRows: number;
    readonly newBadgeX: number;
    readonly newBadgeYOffset: number;
    readonly newBadgeScale: number;
    readonly noRightX: number;
    readonly noDigitYOffset: number;
    readonly noDigitSpacing: number;
    readonly noDigitScale: number;
    readonly titleX: number;
    readonly titleYOffset: number;
    readonly titleFontSize: number;
    readonly unknownTitleYOffset: number;
    readonly unknownTitleScale: number;
    readonly deadlineCenterX: number;
    readonly deadlineYOffset: number;
    readonly deadlineScale: number;
    readonly monthWidth: number;
    readonly digitWidth: number;
    readonly statusX: number;
    readonly statusYOffset: number;
    readonly statusScale: number;
    readonly scrollbarX: number;
    readonly scrollbarY: number;
    readonly scrollbarWidth: number;
    readonly scrollbarTrackHeight: number;
    readonly scrollbarThumbMinHeight: number;
  };
  readonly lowerPanel: {
    readonly headingX: number;
    readonly headingY: number;
    readonly headingScale: number;
    readonly bulletX: number;
    readonly bulletY: number;
    readonly bulletScale: number;
    readonly textX: number;
    readonly textY: number;
    readonly textFontSize: number;
    readonly textMaxWidth: number;
    readonly lineHeight: number;
    readonly dashedX: number;
    readonly dashedY: number;
    readonly dashedScale: number;
  };
  readonly guide: {
    readonly promptY: number;
    readonly guideLabelX: number;
    readonly guideLabelY: number;
    readonly guideLineX: number;
    readonly guideLineY: number;
    readonly guideLineScaleX: number;
    readonly guideLineScaleY: number;
    readonly keyhelpRightX: number;
    readonly keyhelpY: number;
    readonly buttonScale: number;
    readonly labelScale: number;
    readonly gapButtonToLabel: number;
    readonly gapBetweenEntries: number;
  };
  readonly hero: {
    readonly animIn: string;
    readonly animLoop: string;
    readonly animInFrames: number;
    readonly silScale: number;
    readonly silOffsetX: number;
    readonly silOffsetY: number;
  };
  readonly titlesByQuestId?: Readonly<Record<string, string>>;
  readonly timing: {
    readonly inFrame: number;
    readonly outFrame: number;
    readonly listInFrame: number;
    readonly listOutFrame: number;
    readonly detailInFrame: number;
    readonly detailOutFrame: number;
    readonly tabChangeFrame: number;
    readonly sortFrame: number;
  };
  readonly fonts?: {
    readonly primary: string;
    readonly fallback: string;
  };
  readonly detail: {
    readonly cardX: number;
    readonly cardY: number;
    readonly cardW: number;
    readonly cardH: number;
    readonly padding: number;
    readonly headingOffsetY: number;
    readonly titleOffsetY: number;
    readonly metaOffsetY: number;
    readonly bodyOffsetY: number;
    readonly rewardOffsetY: number;
    readonly titleFontSize: number;
    readonly metaFontSize: number;
    readonly bodyFontSize: number;
    readonly padPx: number;
    readonly titleRightMargin: number;
    readonly starCount: number;
    readonly starGap: number;
    readonly starY: number;
  };
}

export interface QuestDetailContent {
  readonly title: string;
  readonly metaLine: string;
  readonly body: string;
  readonly reward: string;
}

export interface QuestListItem {
  readonly kind: QuestTab;
  readonly questId: string;
  readonly questNo: number;
  readonly titleText: string;
  readonly statusId: string;
  isNew: boolean;
  readonly deadlineMonth: number;
  readonly deadlineDay: number;
  readonly taskText: string;
  readonly detailText: string;
  readonly ageText: string;
  readonly sexText: string;
  readonly jobText: string;
  readonly lastSightedText: string;
  readonly rank: number;
  readonly rewardText: string;
  readonly progressTarget?: number;
}

interface VelvetQuestRow {
  readonly StartMonth?: number;
  readonly StartDay?: number;
  readonly EndMonth?: number;
  readonly EndDay?: number;
  readonly Rank?: number;
  readonly Request?: {
    readonly Type?: string;
    readonly ID?: number;
    readonly Value?: number;
  };
  readonly Reward?: {
    readonly ItemID?: number;
    readonly ItemNum?: number;
    readonly Money?: number;
  };
  readonly QuestIndex?: number;
}

interface DisappearRow {
  readonly Key?: string;
  readonly Value?: {
    readonly StartMonth?: number;
    readonly StartDays?: number;
    readonly LimitMonth?: number;
    readonly LimitDays?: number;
    readonly AwardItemID?: number;
    readonly AwardItemNum?: number;
    readonly AwardMoney?: number;
  };
}

interface FixtureQuestEntry {
  readonly questId: string;
  readonly statusId: string;
  readonly isNew?: boolean;
  readonly deadlineMonth?: number;
  readonly deadlineDay?: number;
  readonly progressTarget?: number;
}

export function getQuestLayout(): QuestLayoutData {
  return measurements['quest-layout'] as QuestLayoutData;
}

export function resolveQuestFontFamily(): string {
  const m = getQuestLayout();
  const faces = fonts.faces as Record<string, { readonly family?: string } | undefined>;
  const primaryKey = m.fonts?.primary ?? 'FOT-SkipPro-E';
  const fallbackKey = m.fonts?.fallback ?? 'Font_FOT-SkipStd-E';
  return faces[primaryKey]?.family ?? faces[fallbackKey]?.family ?? 'sans-serif';
}

const QUEST_STATUS_LABELS: Record<string, string> = {
  QUEST_AVAILABLE: 'Available',
  QUEST_IN_PROGRESS: 'In Progress',
  QUEST_REPORT: 'Report',
  QUEST_DONE: 'Completed',
  QUEST_EXPIRED: 'Expired',
  MISSING_SEARCHING: 'Searching',
  MISSING_RESCUED: 'Rescued',
  MISSING_DISCONTINUED: 'Discontinued',
  MISSING_UNKNOWN: 'Unknown',
};

export function formatQuestStatusText(statusId: string): string {
  return QUEST_STATUS_LABELS[statusId] ?? statusId;
}

export function formatQuestDetailContent(item: QuestListItem): QuestDetailContent {
  const { padWidth3 } = getQuestLayout().constants;
  const noPadded = String(Math.max(0, item.questNo)).padStart(padWidth3, '0');
  const statusLabel = formatQuestStatusText(item.statusId);
  const deadlineLabel =
    item.deadlineMonth > 0 && item.deadlineDay > 0
      ? `${item.deadlineMonth}/${item.deadlineDay}`
      : 'None';

  if (item.kind === 'requests') {
    const title = item.titleText
      ? `Request #${noPadded} — ${item.titleText}`
      : `Request #${noPadded}`;
    const body = [item.detailText, item.taskText ? `Objective: ${item.taskText}` : '']
      .filter(Boolean)
      .join('\n\n');
    return {
      title,
      metaLine: `Status: ${statusLabel}   |   Deadline: ${deadlineLabel}`,
      body,
      reward: item.rewardText ? `Reward: ${item.rewardText}` : '',
    };
  }

  const title = item.titleText
    ? `Missing Person #${noPadded} — ${item.titleText}`
    : `Missing Person #${noPadded}`;
  const body = [
    item.ageText ? `Age: ${item.ageText}` : '',
    item.sexText ? `Sex: ${item.sexText}` : '',
    item.jobText ? `Occupation: ${item.jobText}` : '',
    item.lastSightedText ? `Last Sighted: ${item.lastSightedText}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    title,
    metaLine: `Status: ${statusLabel}   |   Rescue Limit: ${deadlineLabel}`,
    body,
    reward: item.rewardText ? `Reward: ${item.rewardText}` : '',
  };
}

function getItemNameTables(): readonly (readonly string[] | undefined)[] {
  const names = text.names as Record<string, readonly string[] | undefined>;
  return [
    names.DatItemWeaponNameDataAsset,
    names.DatItemArmorNameDataAsset,
    names.DatItemShoesNameDataAsset,
    names.DatItemAccsNameDataAsset,
    names.DatItemCommonNameDataAsset,
    names.DatItemMaterialNameDataAsset,
    names.DatItemSkillcardNameDataAsset,
    names.DatItemEvitemNameDataAsset,
  ];
}

export function resolveQuestItemName(itemId: number): string {
  if (itemId <= 0) return '';
  const { itemStride } = getQuestLayout().constants;
  const catIdx = Math.floor(itemId / itemStride);
  const offset = itemId % itemStride;
  const tables = getItemNameTables();
  const table = catIdx >= 0 && catIdx < tables.length ? tables[catIdx] : undefined;
  if (!table || offset < 0 || offset >= table.length) return '';
  const name = table[offset];
  return typeof name === 'string' ? name.trim() : '';
}

export function parseQuestHelpSections(raw: string): { detail: string; task: string } {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return { detail: '', task: '' };
  const parts = normalized
    .split(/\n{2,}/)
    .map((s) => s.replace(/\n+/g, ' ').trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return { detail: '', task: '' };
  if (parts.length === 1) return { detail: parts[0], task: parts[0] };
  const task = parts[parts.length - 1];
  const detail = parts.slice(0, parts.length - 1).join('\n');
  return { detail, task };
}

export function parseMissingHelpSections(raw: string): {
  age: string;
  sex: string;
  job: string;
  lastSighted: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  const parts = normalized
    .split(/\n{2,}/)
    .map((s) => s.replace(/\n+/g, ' ').trim());
  return {
    age: parts[0] ?? '',
    sex: parts[1] ?? '',
    job: parts[2] ?? '',
    lastSighted: parts[3] ?? '',
  };
}

function formatRewardText(itemId: number, itemNum: number, money: number): string {
  if (money > 0) return `¥${money.toLocaleString('en-US')}`;
  if (itemId > 0) {
    const name = resolveQuestItemName(itemId);
    if (!name) return '';
    return itemNum > 1 ? `${name} ×${itemNum}` : name;
  }
  return '';
}

function formatQuestTemplate(template: string, row: VelvetQuestRow | undefined): string {
  if (!row?.Request) return template;
  const count = String(row.Request.Value ?? 1);
  const itemName = resolveQuestItemName(row.Request.ID ?? 0);
  return template
    .replace(/\{0\}/g, count)
    .replace(/\{1\}/g, itemName);
}

function parseQuestNumber(questId: string): number {
  const digits = questId.replace(/[^0-9]/g, '');
  return digits.length > 0 ? Number(digits) : 0;
}

export function buildRequestEntries(): QuestListItem[] {
  const { padWidth3 } = getQuestLayout().constants;
  const fixtureQuests = (fixture as { quests?: { requests?: readonly FixtureQuestEntry[] } }).quests;
  const rows = fixtureQuests?.requests ?? [];
  const vrq = ((text.tables as Record<string, unknown>).VelvetRoomQuestDataAsset ?? []) as readonly VelvetQuestRow[];
  const bmdQuest = ((text.bmd as Record<string, Record<string, string> | undefined>).BMD_Quest ?? {});

  return rows.map((entry) => {
    const qNo = parseQuestNumber(entry.questId);
    let foundIdx = -1;
    for (let i = 0; i < vrq.length; i++) {
      if (vrq[i]?.QuestIndex === qNo) {
        foundIdx = i;
        break;
      }
    }
    const row = foundIdx >= 0 ? vrq[foundIdx] : undefined;
    const msgKey =
      foundIdx >= 0 ? `MSG_REQUEST_HELP_${String(foundIdx).padStart(padWidth3, '0')}` : '';
    const rawHelp = msgKey ? bmdQuest[msgKey] ?? '' : '';
    const formatted = formatQuestTemplate(rawHelp, row);
    const { detail, task } = parseQuestHelpSections(formatted);
    const reward = row?.Reward;
    const titleOverride = getQuestLayout().titlesByQuestId?.[entry.questId];

    return {
      kind: 'requests',
      questId: entry.questId,
      questNo: qNo,
      titleText: titleOverride || task,
      statusId: entry.statusId,
      isNew: Boolean(entry.isNew),
      deadlineMonth: entry.deadlineMonth ?? row?.EndMonth ?? 0,
      deadlineDay: entry.deadlineDay ?? row?.EndDay ?? 0,
      taskText: task,
      detailText: detail,
      ageText: '',
      sexText: '',
      jobText: '',
      lastSightedText: '',
      rank: row?.Rank ?? 1,
      rewardText: formatRewardText(
        reward?.ItemID ?? 0,
        reward?.ItemNum ?? 0,
        reward?.Money ?? 0,
      ),
      progressTarget: entry.progressTarget,
    };
  });
}

export function buildMissingPersonEntries(): QuestListItem[] {
  const { padWidth3 } = getQuestLayout().constants;
  const fixtureQuests = (fixture as { quests?: { missingPersons?: readonly FixtureQuestEntry[] } }).quests;
  const rows = fixtureQuests?.missingPersons ?? [];
  const disappear = ((text.tables as Record<string, unknown>).DisappearDataAsset ?? []) as readonly DisappearRow[];
  const bmdMissing = ((text.bmd as Record<string, Record<string, string> | undefined>).BMD_DisappearHelp ?? {});

  return rows.map((entry) => {
    const qNo = parseQuestNumber(entry.questId);
    const row = disappear.find((r) => Number(r.Key ?? 0) === qNo)?.Value;
    const msgKey = `MSG_${String(qNo).padStart(padWidth3, '0')}_0_0`;
    const rawHelp = bmdMissing[msgKey] ?? '';
    const sections = parseMissingHelpSections(rawHelp);
    const titleOverride = getQuestLayout().titlesByQuestId?.[entry.questId];
    const fallbackTitle =
      sections.age && sections.job
        ? `${sections.age} / ${sections.job}`
        : sections.lastSighted;

    return {
      kind: 'missingPersons',
      questId: entry.questId,
      questNo: qNo,
      titleText: titleOverride || fallbackTitle,
      statusId: entry.statusId,
      isNew: Boolean(entry.isNew),
      deadlineMonth: entry.deadlineMonth ?? row?.LimitMonth ?? 0,
      deadlineDay: entry.deadlineDay ?? row?.LimitDays ?? 0,
      taskText: sections.lastSighted,
      detailText: sections.lastSighted,
      ageText: sections.age,
      sexText: sections.sex,
      jobText: sections.job,
      lastSightedText: sections.lastSighted,
      rank: 0,
      rewardText: formatRewardText(
        row?.AwardItemID ?? 0,
        row?.AwardItemNum ?? 0,
        row?.AwardMoney ?? 0,
      ),
    };
  });
}

const STATUS_PRIORITY: Record<string, number> = {
  QUEST_REPORT: 0,
  QUEST_AVAILABLE: 1,
  QUEST_IN_PROGRESS: 2,
  QUEST_DONE: 3,
  QUEST_EXPIRED: 4,
  MISSING_SEARCHING: 0,
  MISSING_RESCUED: 1,
  MISSING_DISCONTINUED: 2,
  MISSING_UNKNOWN: 3,
};

export function sortQuestEntries(
  items: readonly QuestListItem[],
  mode: QuestSortMode,
): QuestListItem[] {
  const copy = [...items];
  if (mode === 'no') {
    copy.sort((a, b) => b.questNo - a.questNo);
    return copy;
  }
  copy.sort((a, b) => {
    const pa = STATUS_PRIORITY[a.statusId] ?? 4;
    const pb = STATUS_PRIORITY[b.statusId] ?? 4;
    if (pa !== pb) return pa - pb;
    return b.questNo - a.questNo;
  });
  return copy;
}
