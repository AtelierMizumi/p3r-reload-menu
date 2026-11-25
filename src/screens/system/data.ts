import { fixture, layout, measurements, params, text } from '../../generated';

export type SystemTopKey =
  | 'TUTORIAL'
  | 'CONFIG'
  | 'DICTIONARY'
  | 'LOAD_DATA'
  | 'SAVE_DATA'
  | 'REWIND'
  | 'RETURN_TO_TITLE';

export interface SystemTopItem {
  readonly key: SystemTopKey;
  readonly openAction: string;
  readonly layoutKey: string;
  readonly paramKey: string;
  readonly cursorParamKey: string;
  readonly layoutOnKey: string;
  readonly layoutOffKey: string;
  readonly helpPosKey: string;
  readonly cursorWhiteKey: string;
  readonly cursorRedKey: string;
  readonly menuSpriteIndex: number;
  readonly helpFgSpriteIndex: number;
  readonly helpBgSpriteIndex: number;
  readonly brightTint: boolean;
}

export interface TutorialEntry {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly sortId: number;
}

export interface TutorialTab {
  readonly categoryId: string;
  readonly suffix: string;
  readonly tabSpriteIndex: number;
  readonly entries: readonly TutorialEntry[];
}

export interface ConfigCategory {
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface ConfigDetailEntry {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly options: readonly string[];
  readonly defaultOptionIndex: number;
}

export interface DictionaryEntry {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly sortId: number;
}

export interface SaveSlotEntry {
  readonly slot: number;
  readonly empty: boolean;
  readonly characterId: string;
  readonly playerName: string;
  readonly level: number;
  readonly month: number;
  readonly day: number;
  readonly weekdayId: string;
  readonly weekdayIndex: number;
  readonly timeOfDayId: string;
  readonly timeOfDayIndex: number;
  readonly moonAge: number;
  readonly locationId: string;
  readonly locationName: string;
  readonly playTimeSeconds: number;
  readonly playTimeText: string;
  readonly difficultyId: string;
  readonly difficultyIndex: number;
  readonly clearData?: boolean;
}

export interface ReturnToTitleText {
  readonly prompt: string;
  readonly warning: string;
  readonly yesLabel: string;
  readonly noLabel: string;
}

interface SystemLayoutConstants {
  readonly constants: {
    readonly padWidth2: number;
    readonly padWidth3: number;
    readonly secondsPerHour: number;
    readonly secondsPerMinute: number;
    readonly totalSaveSlots: number;
    readonly difficultyIndexMap: Record<string, number>;
    readonly weekdayIndexMap: Record<string, number>;
    readonly timeOfDayIndexMap: Record<string, number>;
  };
  readonly locationNames: Record<string, string>;
  readonly sprites: {
    readonly menuItems: Record<SystemTopKey, number>;
    readonly menuHelp: Record<SystemTopKey, { readonly fg: number; readonly bg: number }>;
    readonly tabLabels: Record<string, number>;
  };
}

function getLayoutData(): SystemLayoutConstants {
  return measurements['system-layout'] as unknown as SystemLayoutConstants;
}

const SLICE_CFG_PREFIX_LEN = 4;
const SLICE_CHAR_PREFIX_LEN = 2;

const CATEGORY_SUFFIX_MAP: Record<string, { readonly upper: string; readonly title: string }> = {
  TUT_CAT_BATTLE: { upper: 'BATTLE', title: 'Battle' },
  TUT_CAT_DUNGEON: { upper: 'DUNGEON', title: 'Dungeon' },
  TUT_CAT_DAILY: { upper: 'DAILY', title: 'Daily' },
  TUT_CAT_COMBINE: { upper: 'COMBINE', title: 'Combine' },
  TUT_CAT_SYSTEM: { upper: 'SYSTEM', title: 'System' },
};

const CONFIG_CATEGORY_ITEMS: Record<string, readonly string[]> = {
  CFG_23: fixture.unverifiedVisualDefaults['system.configDetail'].entryIds,
  CFG_24: ['CFG_31', 'CFG_01', 'CFG_02', 'CFG_03', 'CFG_04', 'CFG_32', 'CFG_33', 'CFG_08'],
  CFG_25: ['CFG_34', 'CFG_35', 'CFG_36', 'CFG_37', 'CFG_38'],
  CFG_26: ['CFG_39', 'CFG_40', 'CFG_41', 'CFG_42'],
  CFG_27: ['CFG_28', 'CFG_29', 'CFG_30'],
};

const TOP_ITEM_DEFS: ReadonlyArray<{
  readonly key: SystemTopKey;
  readonly openAction: string;
  readonly layoutKey: string;
  readonly paramKey: string;
  readonly cursorParamKey: string;
  readonly brightTint: boolean;
}> = [
  {
    key: 'TUTORIAL',
    openAction: 'open.tutorial',
    layoutKey: 'TUTORIAL',
    paramKey: 'Tutorial',
    cursorParamKey: 'Tutorial',
    brightTint: false,
  },
  {
    key: 'CONFIG',
    openAction: 'open.config',
    layoutKey: 'CONFIG',
    paramKey: 'Config',
    cursorParamKey: 'Config',
    brightTint: true,
  },
  {
    key: 'DICTIONARY',
    openAction: 'open.dictionary',
    layoutKey: 'DICTIONARY',
    paramKey: 'Dictionary',
    cursorParamKey: 'Dictionary',
    brightTint: false,
  },
  {
    key: 'LOAD_DATA',
    openAction: 'open.loadData',
    layoutKey: 'DATALOAD',
    paramKey: 'Dataload',
    cursorParamKey: 'DataLoad',
    brightTint: false,
  },
  {
    key: 'SAVE_DATA',
    openAction: 'open.saveData',
    layoutKey: 'DATASAVE',
    paramKey: 'Datasave',
    cursorParamKey: 'DataSave',
    brightTint: true,
  },
  {
    key: 'REWIND',
    openAction: 'open.rewind',
    layoutKey: 'ROLLBACK',
    paramKey: 'Rollback',
    cursorParamKey: 'RollBack',
    brightTint: false,
  },
  {
    key: 'RETURN_TO_TITLE',
    openAction: 'open.returnToTitle',
    layoutKey: 'BACKTOTITLE',
    paramKey: 'Title',
    cursorParamKey: 'ReturnToTitle',
    brightTint: false,
  },
];

function buildSystemTopItems(): readonly SystemTopItem[] {
  const sp = getLayoutData().sprites;
  return TOP_ITEM_DEFS.map((def) => ({
    key: def.key,
    openAction: def.openAction,
    layoutKey: def.layoutKey,
    paramKey: def.paramKey,
    cursorParamKey: def.cursorParamKey,
    layoutOnKey: `SYSTEM_ITEM_ON_${def.layoutKey}`,
    layoutOffKey: `SYSTEM_ITEM_OFF_${def.layoutKey}`,
    helpPosKey: `SYSTEM_HELP_${def.layoutKey}`,
    cursorWhiteKey: `SYSTEM_${def.layoutKey}_W`,
    cursorRedKey: `SYSTEM_${def.layoutKey}_R`,
    menuSpriteIndex: sp.menuItems[def.key],
    helpFgSpriteIndex: sp.menuHelp[def.key].fg,
    helpBgSpriteIndex: sp.menuHelp[def.key].bg,
    brightTint: def.brightTint,
  }));
}

/** Ordered list of all 7 System Top menu items backed by DT_UILayout_CampSystem and SPR_UI_Camp. */
export const SYSTEM_TOP_ITEMS: readonly SystemTopItem[] = buildSystemTopItems();

function cleanBmdText(raw: string): string {
  return raw.replace(/\n+$/g, '').trim();
}

function readBmdBody(bmdKey: string): string {
  const bmdMap = text.bmd as Record<string, Record<string, string> | undefined>;
  const entry = bmdMap[bmdKey];
  if (!entry) return '';
  return Object.values(entry).map(cleanBmdText).filter(Boolean).join('\n\n');
}

function extractTrailingNumber(id: string): string {
  const parts = id.split('_');
  const tail = parts[parts.length - 1];
  const parsed = Number(tail);
  return Number.isFinite(parsed) ? String(parsed) : tail;
}

/** Build the 5 Tutorial category tabs and their sorted entries with BMD body copy. */
export function buildTutorialTabs(): TutorialTab[] {
  const layoutData = getLayoutData();
  const pad3 = layoutData.constants.padWidth3;
  const tables = text.tables as Record<string, Record<string, Record<string, unknown>>>;
  const fixtureTutorial = fixture.system.tutorial;

  return fixtureTutorial.categories.map((categoryId) => {
    const names = CATEGORY_SUFFIX_MAP[categoryId] ?? { upper: 'SYSTEM', title: 'System' };
    const metaTable = tables[`DT_TutorialTable_${names.upper}`] ?? {};
    const nameTable = tables[`DT_Tutorial_${names.upper}_Name`] ?? {};
    const fixtureEntries = fixtureTutorial.entries.filter((e) => e.categoryId === categoryId);

    const entries: TutorialEntry[] = [];
    if (fixtureEntries.length > 0) {
      for (const item of fixtureEntries) {
        const rowKey = extractTrailingNumber(item.tutorialId);
        const row = metaTable[rowKey] as { SortID?: number } | undefined;
        const nameRow = nameTable[rowKey] as { Name?: { LocalizedString?: string } } | undefined;
        const title = nameRow?.Name?.LocalizedString ?? item.tutorialId;
        const bmdKey = `BMD_Tutorial_${names.title}_${rowKey.padStart(pad3, '0')}`;
        entries.push({
          id: item.tutorialId,
          title,
          body: readBmdBody(bmdKey),
          sortId: typeof row?.SortID === 'number' ? row.SortID : entries.length,
        });
      }
    } else {
      for (const [rowKey, rowVal] of Object.entries(metaTable)) {
        if (rowKey === '0') continue;
        const row = rowVal as { OpenFlagName?: string; SortID?: number };
        const nameRow = nameTable[rowKey] as { Name?: { LocalizedString?: string } } | undefined;
        const title = nameRow?.Name?.LocalizedString ?? '';
        if (!title) continue;
        const bmdKey = `BMD_Tutorial_${names.title}_${rowKey.padStart(pad3, '0')}`;
        entries.push({
          id: row.OpenFlagName ?? `${categoryId}_${rowKey}`,
          title,
          body: readBmdBody(bmdKey),
          sortId: typeof row.SortID === 'number' ? row.SortID : entries.length,
        });
      }
    }

    entries.sort((a, b) => a.sortId - b.sortId);
    return {
      categoryId,
      suffix: names.upper,
      tabSpriteIndex: layoutData.sprites.tabLabels[categoryId] ?? 0,
      entries,
    };
  });
}

function getConfigRow(cfgId: string): {
  readonly Comment?: { readonly LocalizedString?: string };
  readonly Name1?: { readonly LocalizedString?: string };
  readonly Name2?: { readonly LocalizedString?: string };
} | undefined {
  const rowKey = String(Number(cfgId.slice(SLICE_CFG_PREFIX_LEN)));
  const tbl = text.tables.DT_ConfigContents as Record<
    string,
    {
      readonly Comment?: { readonly LocalizedString?: string };
      readonly Name1?: { readonly LocalizedString?: string };
      readonly Name2?: { readonly LocalizedString?: string };
    }
  >;
  return tbl[rowKey];
}

function getSystemText(key: string): string {
  const tbl = text.tables.DT_SystemTextName as Record<
    string,
    { readonly Name?: { readonly LocalizedString?: string } }
  >;
  return tbl[key]?.Name?.LocalizedString ?? key;
}

/** Build the 5 Config top-level categories from DT_ConfigContents. */
export function buildConfigCategories(): ConfigCategory[] {
  return fixture.system.config.categories.map((id) => {
    const row = getConfigRow(id);
    return {
      id,
      label: row?.Name1?.LocalizedString ?? id,
      description: row?.Name2?.LocalizedString ?? '',
    };
  });
}

function resolveOptionsForConfigId(cfgId: string): {
  readonly options: readonly string[];
  readonly defaultOptionIndex: number;
} {
  if (cfgId === 'CFG_22') {
    return {
      options: [
        getSystemText('2000'),
        getSystemText('2001'),
        getSystemText('2002'),
        getSystemText('2003'),
        getSystemText('2004'),
      ],
      defaultOptionIndex: 2,
    };
  }
  if (cfgId === 'CFG_21' || cfgId === 'CFG_31' || cfgId === 'CFG_01' || cfgId === 'CFG_02' || cfgId === 'CFG_03' || cfgId === 'CFG_32' || cfgId === 'CFG_35') {
    return {
      options: [
        getSystemText('2116'),
        getSystemText('2117'),
        getSystemText('2118'),
        getSystemText('2119'),
        getSystemText('2120'),
        getSystemText('2121'),
        getSystemText('2122'),
      ],
      defaultOptionIndex: 2,
    };
  }
  if (cfgId === 'CFG_08') {
    return {
      options: [getSystemText('2102'), getSystemText('2103')],
      defaultOptionIndex: 1,
    };
  }
  if (cfgId === 'CFG_37') {
    return {
      options: [getSystemText('2123'), getSystemText('2124')],
      defaultOptionIndex: 1,
    };
  }
  if (cfgId === 'CFG_34' || cfgId === 'CFG_36') {
    return {
      options: [getSystemText('2112'), getSystemText('2113'), getSystemText('2114')],
      defaultOptionIndex: 2,
    };
  }
  return {
    options: [getSystemText('2100'), getSystemText('2101')],
    defaultOptionIndex: 1,
  };
}

/** Build detailed config rows for a selected Config category. */
export function buildConfigDetailEntries(categoryId: string): ConfigDetailEntry[] {
  const ids = CONFIG_CATEGORY_ITEMS[categoryId] ?? CONFIG_CATEGORY_ITEMS.CFG_23;
  return ids.map((id) => {
    const row = getConfigRow(id);
    const { options, defaultOptionIndex } = resolveOptionsForConfigId(id);
    return {
      id,
      label: row?.Name1?.LocalizedString ?? id,
      description: row?.Name2?.LocalizedString ?? '',
      options,
      defaultOptionIndex,
    };
  });
}

/** Build the 12 unlocked Dictionary entries from fixture and DT_DictionaryTable. */
export function buildDictionaryEntries(): DictionaryEntry[] {
  const pad3 = getLayoutData().constants.padWidth3;
  const dictTable = text.tables.DT_DictionaryTable as Record<
    string,
    { readonly OpenFlagName?: string; readonly SortID?: number }
  >;
  const dictNames = text.tables.DT_DictionaryTable_Name as Record<
    string,
    { readonly Name?: { readonly LocalizedString?: string } }
  >;

  return fixture.system.dictionary.entries.map((flagId, idx) => {
    const match = Object.entries(dictTable).find(([, val]) => val.OpenFlagName === flagId);
    const rowKey = match?.[0] ?? String(idx + 1);
    const sortId = match?.[1]?.SortID ?? idx + 1;
    const title = dictNames[rowKey]?.Name?.LocalizedString ?? flagId;
    const bmdKey = `BMD_Dictionary_${rowKey.padStart(pad3, '0')}`;
    return {
      id: flagId,
      title,
      body: readBmdBody(bmdKey),
      sortId,
    };
  });
}

/** Format cumulative seconds into P3R Save/Load playtime `HHH:MM`. */
export function formatPlayTime(seconds: number): string {
  const { padWidth2, padWidth3, secondsPerHour, secondsPerMinute } = getLayoutData().constants;
  const totalSec = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSec / secondsPerHour);
  const minutes = Math.floor((totalSec % secondsPerHour) / secondsPerMinute);
  return `${String(hours).padStart(padWidth3, '0')}:${String(minutes).padStart(padWidth2, '0')}`;
}

/** Resolve character display name (e.g. `PC0001` -> `Makoto Yuki`) from DatPlayerNameDataAsset. */
export function resolvePlayerName(characterId: string): string {
  const numId = Number(characterId.slice(SLICE_CHAR_PREFIX_LEN));
  const rows = text.names.DatPlayerNameDataAsset as ReadonlyArray<{
    readonly mPlayerID?: number;
    readonly mName?: { readonly LocalizedString?: string };
  }>;
  const found = rows.find((r) => r.mPlayerID === numId);
  return found?.mName?.LocalizedString ?? characterId;
}

/** Resolve location display name from extracted footage measurements or fallback ID. */
export function resolveLocationName(locationId: string): string {
  return getLayoutData().locationNames[locationId] ?? locationId;
}

function findMoonAge(day: number): number {
  const found = fixture.calendar.days.find((d) => d.day === day);
  return found?.moonAge ?? 0;
}

/** Build Rewind slots from fixture.system.rewind.slots. */
export function buildRewindSlots(): SaveSlotEntry[] {
  const c = getLayoutData().constants;
  return fixture.system.rewind.slots.map((s) => ({
    slot: s.slot,
    empty: false,
    characterId: s.characterId,
    playerName: resolvePlayerName(s.characterId),
    level: s.level,
    month: s.month,
    day: s.day,
    weekdayId: s.weekdayId,
    weekdayIndex: c.weekdayIndexMap[s.weekdayId] ?? 0,
    timeOfDayId: s.timeOfDayId,
    timeOfDayIndex: c.timeOfDayIndexMap[s.timeOfDayId] ?? 0,
    moonAge: findMoonAge(s.day),
    locationId: s.locationId,
    locationName: resolveLocationName(s.locationId),
    playTimeSeconds: s.playTimeSeconds,
    playTimeText: formatPlayTime(s.playTimeSeconds),
    difficultyId: s.difficultyId,
    difficultyIndex: c.difficultyIndexMap[s.difficultyId] ?? 2,
  }));
}

/** Build the 16 Save/Load slots seeded in memory from fixture rewind/defaults. */
export function buildSaveLoadSlots(): SaveSlotEntry[] {
  const c = getLayoutData().constants;
  const total = c.totalSaveSlots;
  const bySlot = new Map<number, SaveSlotEntry>();

  for (const slotEntry of buildRewindSlots()) {
    bySlot.set(slotEntry.slot, slotEntry);
  }

  const loadDefault = fixture.unverifiedVisualDefaults['system.loadData'];
  const saveDefault = fixture.unverifiedVisualDefaults['system.saveData'];
  if (!bySlot.has(loadDefault.slot)) {
    bySlot.set(loadDefault.slot, {
      slot: loadDefault.slot,
      empty: false,
      characterId: loadDefault.characterId,
      playerName: resolvePlayerName(loadDefault.characterId),
      level: loadDefault.level,
      month: loadDefault.month,
      day: loadDefault.day,
      weekdayId: 'WEEKDAY_WED',
      weekdayIndex: c.weekdayIndexMap.WEEKDAY_WED ?? 3,
      timeOfDayId: saveDefault.timeOfDayId,
      timeOfDayIndex: c.timeOfDayIndexMap[saveDefault.timeOfDayId] ?? 4,
      moonAge: findMoonAge(loadDefault.day),
      locationId: saveDefault.locationId,
      locationName: resolveLocationName(saveDefault.locationId),
      playTimeSeconds: loadDefault.playTimeSeconds,
      playTimeText: formatPlayTime(loadDefault.playTimeSeconds),
      difficultyId: 'DIFFICULTY_NORMAL',
      difficultyIndex: c.difficultyIndexMap.DIFFICULTY_NORMAL ?? 2,
    });
  }

  const out: SaveSlotEntry[] = [];
  for (let i = 1; i <= total; i++) {
    const existing = bySlot.get(i);
    if (existing) {
      out.push(existing);
    } else {
      out.push({
        slot: i,
        empty: true,
        characterId: saveDefault.characterId,
        playerName: '',
        level: 0,
        month: 0,
        day: 0,
        weekdayId: '',
        weekdayIndex: 0,
        timeOfDayId: '',
        timeOfDayIndex: 0,
        moonAge: 0,
        locationId: '',
        locationName: '',
        playTimeSeconds: 0,
        playTimeText: '',
        difficultyId: '',
        difficultyIndex: 0,
      });
    }
  }
  return out;
}

/** Resolve Return to Title confirmation prompt and warning copy from BMD_CampSystem. */
export function getReturnToTitleText(): ReturnToTitleText {
  const bmd = text.bmd.BMD_CampSystem;
  return {
    prompt: cleanBmdText(bmd.SYS_SYSTEM_BACK_TO_TITLE),
    warning: cleanBmdText(bmd.SYS_RECHECK_BACK_TO_TITL),
    yesLabel: getSystemText('2100') === 'ON' ? 'Yes' : getSystemText('2100'),
    noLabel: 'No',
  };
}

/** Resolve Save/Load/Rewind confirmation prompt copy from BMD_CampSystem. */
export function getActionConfirmCopy(
  mode: 'load' | 'save' | 'overwrite' | 'rewind',
): { readonly prompt: string; readonly yesLabel: string; readonly noLabel: string } {
  const bmd = text.bmd.BMD_CampSystem;
  if (mode === 'load') {
    return { prompt: cleanBmdText(bmd.SYS_SAVE_LOAD_CHECK), yesLabel: 'Yes', noLabel: 'No' };
  }
  if (mode === 'rewind') {
    return { prompt: cleanBmdText(bmd.SYS_SAVE_ROLLBACK_CHECK), yesLabel: 'Yes', noLabel: 'No' };
  }
  if (mode === 'overwrite') {
    return { prompt: cleanBmdText(bmd.SYS_SAVE_OVERWRITE_CHECK), yesLabel: 'Yes', noLabel: 'No' };
  }
  return { prompt: cleanBmdText(bmd.SYS_SAVE_OVERWRITE_CHECK), yesLabel: 'Yes', noLabel: 'No' };
}

/** Read raw DT_UILayout_CampSystem layout dictionary. */
export function getCampSystemLayoutRows(): Record<
  string,
  { readonly X: number; readonly Y: number; readonly Scale: number; readonly Angle: number }
> {
  return layout.DT_UILayout_CampSystem as Record<
    string,
    { readonly X: number; readonly Y: number; readonly Scale: number; readonly Angle: number }
  >;
}

/** Read DT_UITriangularCursor_CampSystem vertex definitions. */
export function getCampSystemTriangles(): Record<
  string,
  {
    readonly X0: number;
    readonly X1: number;
    readonly X2: number;
    readonly Y0: number;
    readonly Y1: number;
    readonly Y2: number;
  }
> {
  return layout.DT_UITriangularCursor_CampSystem as Record<
    string,
    {
      readonly X0: number;
      readonly X1: number;
      readonly X2: number;
      readonly Y0: number;
      readonly Y1: number;
      readonly Y2: number;
    }
  >;
}

/** Read DT_CampParamSystem.NewRow values. */
export function getCampParamSystem(): Record<string, unknown> {
  return params.DT_CampParamSystem.NewRow as Record<string, unknown>;
}
