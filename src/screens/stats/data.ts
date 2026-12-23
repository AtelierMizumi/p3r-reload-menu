import { PERSONA_MEAS, type StockPersona } from '../persona/data';
import type { StatusPagePersona } from '../persona/statusPage';
import { camera, fixture, measurements, text } from '../../generated';

export type StatsSubState =
  | 'stats.partyList'
  | 'stats.characterDetail'
  | 'stats.theurgy'
  | 'stats.personaDetail'
  | 'stats.socialStats'
  | 'stats.partyOrder';

export type AffinityKind = 'neutral' | 'weak' | 'res' | 'null' | 'repel' | 'drain';

export interface StatsPartyMember {
  readonly characterId: string;
  readonly playerId: number;
  readonly firstName: string;
  readonly lastName: string;
  readonly fullName: string;
  readonly roleId: string;
  readonly inBattleParty: boolean;
  readonly seesNumber: number;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly sp: number;
  readonly maxSp: number;
  readonly nextExp: number;
  readonly attack: number;
  readonly defense: number;
  readonly attackTypeId: string;
  readonly attackTypeName: string;
  readonly equippedPersonaId: string;
}

export interface StatsTheurgyEntry {
  readonly skillId: string;
  readonly skillIndex: number;
  readonly name: string;
  readonly description: string;
  readonly attr: number;
  readonly flavorText: string;
  readonly characteristicName: string;
  readonly silhouetteSpriteIndex: number;
}

export interface StatsPersonaSkill {
  readonly skillId: string;
  readonly index: number;
  readonly name: string;
  readonly attr: number;
}

export interface StatsPersonaSnapshot {
  readonly characterId: string;
  readonly playerFullName: string;
  readonly personaId: string;
  readonly name: string;
  readonly race: number;
  readonly arcanaName: string;
  readonly level: number;
  readonly nextExp: number;
  readonly stats: {
    readonly st: number;
    readonly ma: number;
    readonly en: number;
    readonly ag: number;
    readonly lu: number;
  };
  readonly affinities: readonly AffinityKind[];
  readonly skills: readonly StatsPersonaSkill[];
  readonly nextSkill: { readonly level: number; readonly skillId: string; readonly name: string; readonly attr: number } | null;
  readonly showBackground: boolean;
  readonly viewAffinities: boolean;
}

export interface StatsSocialStatItem {
  readonly label: string;
  readonly rank: number;
  readonly maxRank: number;
  readonly title: string;
  readonly isMax: boolean;
}

export interface StatsSocialSnapshot {
  readonly academics: StatsSocialStatItem;
  readonly charm: StatsSocialStatItem;
  readonly courage: StatsSocialStatItem;
}

export interface StatsPartyOrderState {
  readonly cursorIndex: number;
  readonly swapSourceIndex: number | null;
  readonly activeBattleOrder: readonly string[];
}

export interface StatsMeasurementData {
  readonly constants: {
    readonly radixDecimal: number;
    readonly radixHex: number;
    readonly hundred: number;
    readonly thousand: number;
    readonly half: number;
    readonly quarter: number;
    readonly maxPartyCount: number;
    readonly maxBattlePartyCount: number;
    readonly maxSocialRank: number;
    readonly maxPersonaStat: number;
    readonly personaSkillSlots: number;
    readonly personaAffinityCount: number;
    readonly padTwo: number;
    readonly padFour: number;
    readonly textLineHeightRatio: number;
    readonly textCanvasPad: number;
    readonly fullAngleDeg: number;
    readonly halfAngleDeg: number;
    readonly rightAngleDeg: number;
    readonly campInStartFrame: number;
    readonly charaStartAnimFrames: number;
    readonly charaOffsetX: number;
    readonly charaOffsetY: number;
    readonly detailRotationDeg: number;
    readonly statsEnterLockFrames: number;
    readonly affinityWeak: number;
    readonly affinityRes: number;
    readonly affinityNull: number;
    readonly affinityRepel: number;
    readonly affinityDrain: number;
    readonly affinityNeutral: number;
    readonly affinityAttrIndices: readonly number[];
    readonly dimRowAlpha: number;
    readonly skillLearnEventId: number;
    readonly growthSkillEventSlots: number;
    readonly bannerSlopeTan: number;
  };
  readonly characterMap: {
    readonly seesNumber: Record<string, number>;
    readonly statusTexIndex: Record<string, string>;
    readonly theurgiaSkills: Record<string, readonly string[]>;
    readonly theurgiaFlavorKeys: Record<string, string>;
    readonly characteristicSkillIndex: Record<string, number>;
    readonly theurgiaSilhouetteSprites: Record<string, number>;
    readonly theurgiaSkillSilhouetteOverrides: Record<string, number>;
    readonly theurgiaAttrStripes: Record<string, number>;
  };
}

interface LocalizedField {
  readonly LocalizedString?: string;
  readonly SourceString?: string;
}

interface PlayerNameEntry {
  readonly mPlayerID?: number;
  readonly mName?: LocalizedField;
}

const MEAS = measurements['stats-layout'] as unknown as StatsMeasurementData;
const ROLE_NAVI = 'ROLE_NAVI';
const ROLE_LEADER = 'ROLE_LEADER';
const ROLE_PARTY = 'ROLE_PARTY';
const ROLE_RESERVE = 'ROLE_RESERVE';

function readLocalized(field: LocalizedField | string | undefined, fallback: string): string {
  if (typeof field === 'string') return field;
  return field?.LocalizedString ?? field?.SourceString ?? fallback;
}

function resolvePlayerNameFromTable(
  entries: readonly PlayerNameEntry[],
  playerId: number,
  fallback: string,
): string {
  const hit = entries.find((e) => e.mPlayerID === playerId);
  return readLocalized(hit?.mName, fallback);
}

/** Resolve the attack type display name (Slash, Strike, Pierce, or dash for Navi). */
export function resolveAttackTypeName(attackTypeId: string | undefined): string {
  if (!attackTypeId) return '—';
  const idx = Number(attackTypeId.replace(/^ATTR_/, ''));
  const arr = text.names.DatAttrNameDataAsset as LocalizedField[];
  const entry = Number.isInteger(idx) && idx >= 0 && idx < arr.length ? arr[idx] : undefined;
  return readLocalized(entry, '—');
}

/** Build the 10-member party list from fixture data and localized name tables. */
export function buildInitialStatsParty(): StatsPartyMember[] {
  const firstNames = text.names.DatPlayerFirstNameDataAsset as readonly PlayerNameEntry[];
  const lastNames = text.names.DatPlayerLastNameDataAsset as readonly PlayerNameEntry[];

  return fixture.party.map((raw) => {
    const characterId = raw.characterId;
    const playerId = Number(characterId.slice(2));
    const firstName = resolvePlayerNameFromTable(firstNames, playerId, characterId);
    const lastName = resolvePlayerNameFromTable(lastNames, playerId, '');
    const fullName =
      lastName && lastName !== firstName ? `${firstName} ${lastName}` : firstName;
    const attack = 'attack' in raw && typeof raw.attack === 'number' ? raw.attack : 0;
    const attackTypeId =
      'attackTypeId' in raw && typeof raw.attackTypeId === 'string' ? raw.attackTypeId : '';

    return {
      characterId,
      playerId,
      firstName,
      lastName,
      fullName,
      roleId: raw.roleId,
      inBattleParty: raw.inBattleParty,
      seesNumber: MEAS.characterMap.seesNumber[characterId] ?? 0,
      level: raw.level,
      hp: raw.hp,
      maxHp: raw.maxHp,
      sp: raw.sp,
      maxSp: raw.maxSp,
      nextExp: raw.nextExp,
      attack,
      defense: raw.defense,
      attackTypeId,
      attackTypeName: resolveAttackTypeName(attackTypeId),
      equippedPersonaId: raw.equippedPersonaId,
    };
  });
}

/** Resolve a skill's name, attribute index, and help description. */
export function resolveSkillEntry(skillId: string): {
  index: number;
  name: string;
  attr: number;
  description: string;
} {
  const index = Number(skillId.replace(/^SKL_/, ''));
  const names = text.names.DatSkillNameDataAsset as Array<LocalizedField | string>;
  const dataTable = text.tables.DatSkillDataAsset as Array<{ attr?: number }>;
  const name = readLocalized(names[index], skillId);
  const attr = Number(dataTable[index]?.attr ?? 0);
  const helpKey = `MSG_${String(index).padStart(MEAS.constants.padFour, '0')}_0_0`;
  const description = (text.bmd.BMD_SkillHelp?.[helpKey] ?? '').trim();
  return { index, name, attr, description };
}

/** Resolve Theurgia entries, flavor text, and characteristic skill for a party member. */
export function resolveCharacterTheurgies(characterId: string): StatsTheurgyEntry[] {
  const skillIds = MEAS.characterMap.theurgiaSkills[characterId] ?? [];
  const flavorKey = MEAS.characterMap.theurgiaFlavorKeys[characterId] ?? '';
  const flavorText = (text.bmd.BMD_TheurgiaFlavorText?.[flavorKey] ?? '').trim();
  const charSkillIdx = MEAS.characterMap.characteristicSkillIndex[characterId] ?? 0;
  const skillNames = text.names.DatSkillNameDataAsset as Array<LocalizedField | string>;
  const characteristicName = readLocalized(skillNames[charSkillIdx], '');
  const baseSil = MEAS.characterMap.theurgiaSilhouetteSprites[characterId] ?? 1;

  return skillIds.map((skillId) => {
    const info = resolveSkillEntry(skillId);
    const silOverride = MEAS.characterMap.theurgiaSkillSilhouetteOverrides[skillId];
    return {
      skillId,
      skillIndex: info.index,
      name: info.name,
      description: info.description,
      attr: info.attr,
      flavorText,
      characteristicName,
      silhouetteSpriteIndex: silOverride ?? baseSil,
    };
  });
}

function resolveAffinityKind(rawVal: number): AffinityKind {
  const c = MEAS.constants;
  if (rawVal === c.affinityWeak) return 'weak';
  if (rawVal === c.affinityRes) return 'res';
  if (rawVal === c.affinityNull) return 'null';
  if (rawVal === c.affinityRepel) return 'repel';
  if (rawVal === c.affinityDrain) return 'drain';
  return 'neutral';
}

/** Resolve Persona detail (Arcana, stats, 9 affinities, 8 skills, next skill) for a party member. */
export function resolvePersonaSnapshot(
  member: StatsPartyMember,
  showBackground: boolean,
  viewAffinities: boolean,
  stock: StockPersona | null = null,
): StatsPersonaSnapshot {
  const fixMember = fixture.party.find((p) => p.characterId === member.characterId);
  const fixtureDetail =
    fixMember && 'personaDetail' in fixMember && fixMember.personaDetail
      ? fixMember.personaDetail
      : undefined;
  const [st = 1, ma = 1, en = 1, ag = 1, lu = 1] = stock?.stats ?? [];
  const detail = stock ? { ...stock, stats: { st, ma, en, ag, lu } } : fixtureDetail;

  const personaId = detail?.personaId ?? member.equippedPersonaId;
  const pid = Number(personaId.slice(2));
  const personaNames = text.names.DatPersonaNameDataAsset as Array<{ Name?: LocalizedField }>;
  const personaDataTable = text.tables.DatPersonaDataAsset as Array<{
    race?: number;
    level?: number;
    params?: number;
    [k: string]: unknown;
  }>;
  const affinityTable = text.tables.DatPersonaAffinityDataAsset as Array<Record<string, number>>;
  const raceNames = text.names.DatRaceDataAsset as Array<{ Race?: LocalizedField }>;

  const name = readLocalized(personaNames[pid]?.Name, personaId);
  const pRow = personaDataTable[pid] ?? {};
  const race = Number(pRow.race ?? 1);
  const arcanaName = readLocalized(raceNames[race]?.Race, '');

  const affRow = affinityTable[pid] ?? {};
  const affinities: AffinityKind[] = MEAS.constants.affinityAttrIndices.map((attrIdx) => {
    const rawVal = attrIdx === 0 ? Number(affRow.attr ?? MEAS.constants.affinityNeutral) : Number(affRow[`attr[${attrIdx}]`] ?? MEAS.constants.affinityNeutral);
    return resolveAffinityKind(rawVal);
  });

  let skills: StatsPersonaSkill[] = [];
  let nextSkill: StatsPersonaSnapshot['nextSkill'] = null;

  if (detail) {
    skills = detail.skills.map((sid) => {
      const info = resolveSkillEntry(sid);
      return { skillId: sid, index: info.index, name: info.name, attr: info.attr };
    });
    if (detail.nextSkill) {
      const nextInfo = resolveSkillEntry(detail.nextSkill.skillId);
      nextSkill = {
        level: detail.nextSkill.level,
        skillId: detail.nextSkill.skillId,
        name: nextInfo.name,
        attr: nextInfo.attr,
      };
    }
  } else {
    const growthTable = text.tables.DatAllyPersonaGrowthDataAsset as Record<
      string,
      Record<string, unknown>
    >;
    const growthRow = Object.values(growthTable).find((r) => Number(r.playerId) === member.playerId);
    if (growthRow) {
      const learned: StatsPersonaSkill[] = [];
      for (const [key, val] of Object.entries(growthRow)) {
        if (!key.startsWith('skillEvent')) continue;
        const ev = val as { eventId?: number; level?: number; skillId?: number };
        if (!ev || !ev.skillId) continue;
        const sid = `SKL_${String(ev.skillId).padStart(MEAS.constants.padFour, '0')}`;
        const info = resolveSkillEntry(sid);
        if (Number(ev.level ?? 0) <= member.level) {
          if (learned.length < MEAS.constants.personaSkillSlots) {
            learned.push({ skillId: sid, index: info.index, name: info.name, attr: info.attr });
          }
        } else if (!nextSkill) {
          nextSkill = {
            level: Number(ev.level ?? 0),
            skillId: sid,
            name: info.name,
            attr: info.attr,
          };
        }
      }
      skills = learned;
    } else {
      const stockGrowthTable = text.tables.DatPersonaGrowthDataAsset as
        | Array<Record<string, unknown>>
        | undefined;
      const stockGrowthRow = stockGrowthTable?.[pid];
      if (stockGrowthRow) {
        const baseLv = Number(pRow.level ?? 1);
        const learned: StatsPersonaSkill[] = [];
        for (let slot = 0; slot < MEAS.constants.growthSkillEventSlots; slot += 1) {
          const evKey = slot === 0 ? 'skillEvent' : `skillEvent[${slot}]`;
          const ev = stockGrowthRow[evKey] as
            | { eventId?: number; level?: number; skillId?: number }
            | undefined;
          if (!ev || ev.eventId !== MEAS.constants.skillLearnEventId || !ev.skillId) continue;
          const reqLevel = baseLv + Number(ev.level ?? 0);
          const sid = `SKL_${String(ev.skillId).padStart(MEAS.constants.padFour, '0')}`;
          const info = resolveSkillEntry(sid);
          if (reqLevel <= member.level) {
            if (learned.length < MEAS.constants.personaSkillSlots) {
              learned.push({ skillId: sid, index: info.index, name: info.name, attr: info.attr });
            }
          } else if (!nextSkill) {
            nextSkill = {
              level: reqLevel,
              skillId: sid,
              name: info.name,
              attr: info.attr,
            };
          }
        }
        skills = learned;
      }
    }
  }

  const stats = detail
    ? { ...detail.stats }
    : {
        st: Number(pRow.params ?? 1),
        ma: Number(pRow['params[1]'] ?? 1),
        en: Number(pRow['params[2]'] ?? 1),
        ag: Number(pRow['params[3]'] ?? 1),
        lu: Number(pRow['params[4]'] ?? 1),
      };

  return {
    characterId: member.characterId,
    playerFullName: member.fullName,
    personaId,
    name,
    race,
    arcanaName,
    level: detail?.level ?? member.level,
    nextExp: detail?.nextExp ?? member.nextExp,
    stats,
    affinities,
    skills,
    nextSkill,
    showBackground,
    viewAffinities,
  };
}

/** What the persona status page prints for a member; a persona from the stock is shown as it is there. */
export function resolveStatusPagePersona(
  member: StatsPartyMember,
  stock: StockPersona | null,
): { persona: StatusPagePersona; hasLaterSkills: boolean } {
  if (stock) return { persona: stock, hasLaterSkills: false };
  const snap = resolvePersonaSnapshot(member, true, false);
  const codes = PERSONA_MEAS.status.affinityCodes;
  const codeOf: Record<AffinityKind, number> = {
    neutral: codes.normal,
    weak: codes.weak,
    res: codes.resist,
    null: codes.null,
    repel: codes.repel,
    drain: codes.drain,
  };
  const growth = Object.values(text.tables.DatAllyPersonaGrowthDataAsset as Record<string, Record<string, unknown>>).find(
    (row) => Number(row.playerId) === member.playerId,
  );
  const nextLevel = snap.nextSkill?.level ?? Infinity;
  const hasLaterSkills = Object.entries(growth ?? {}).some(([key, value]) => {
    const event = value as { level?: number; skillId?: number } | null;
    return key.startsWith('skillEvent') && Boolean(event?.skillId) && Number(event?.level ?? 0) > nextLevel;
  });
  const { st, ma, en, ag, lu } = snap.stats;
  return {
    persona: {
      name: snap.name,
      raceId: snap.race,
      level: snap.level,
      baseLevel: snap.level,
      conception: 0,
      nextExp: snap.nextExp,
      stats: [st, ma, en, ag, lu],
      skills: snap.skills.map((skill) => skill.skillId),
      nextSkill: snap.nextSkill,
      affinities: snap.affinities.map((kind) => codeOf[kind]),
    },
    hasLaterSkills,
  };
}

/** Resolve protagonist Social Stats (Academics, Charm, Courage) with rank titles from DT_Hero_Parameter_Name. */
export function resolveSocialStatsSnapshot(): StatsSocialSnapshot {
  const paramTable = text.tables.DT_Hero_Parameter_Name as Record<
    string,
    Record<string, LocalizedField>
  >;
  const categoryRow = paramTable['カテゴリ名'] ?? {};

  const buildItem = (
    statData: { rank: number; maxRank: number },
    fieldKey: 'Brain' | 'Charm' | 'Courage',
  ): StatsSocialStatItem => {
    const levelRow = paramTable[`Level${statData.rank}`] ?? {};
    return {
      label: readLocalized(categoryRow[fieldKey], fieldKey),
      rank: statData.rank,
      maxRank: statData.maxRank,
      title: readLocalized(levelRow[fieldKey], ''),
      isMax: statData.rank >= statData.maxRank,
    };
  };

  return {
    academics: buildItem(fixture.socialStats.academics, 'Brain'),
    charm: buildItem(fixture.socialStats.charm, 'Charm'),
    courage: buildItem(fixture.socialStats.courage, 'Courage'),
  };
}

/** Resolve the Persona capture animation ID (`BTL0001_BASE_Idle` or `BTL0009_BASE_MagicIdle`). */
export function resolvePersonaCaptureAnimType(personaId: string): 'physics' | 'magic' {
  const index = Number(personaId.slice(2));
  const row = camera.personaCapture.status.Data[index] as { AnimType?: string } | undefined;
  return row?.AnimType === 'EAnimationType::Magic' ? 'magic' : 'physics';
}

/** Swap a member in or out of the active battle party order (preserving Leader lock and Navi exclusion). */
export function applyPartyOrderSwap(
  party: StatsPartyMember[],
  activeBattleOrder: string[],
  idxA: number,
  idxB: number,
): { party: StatsPartyMember[]; activeBattleOrder: string[] } {
  if (idxA === idxB || idxA < 0 || idxB < 0 || idxA >= party.length || idxB >= party.length) {
    return { party, activeBattleOrder };
  }
  const a = party[idxA];
  const b = party[idxB];
  if (a.roleId === ROLE_NAVI || b.roleId === ROLE_NAVI) {
    return { party, activeBattleOrder };
  }
  if (a.roleId === ROLE_LEADER || b.roleId === ROLE_LEADER) {
    return { party, activeBattleOrder };
  }

  const nextOrder = [...activeBattleOrder];
  const posA = nextOrder.indexOf(a.characterId);
  const posB = nextOrder.indexOf(b.characterId);

  if (posA >= 0 && posB >= 0) {
    nextOrder[posA] = b.characterId;
    nextOrder[posB] = a.characterId;
  } else if (posA >= 0 && posB < 0) {
    nextOrder[posA] = b.characterId;
  } else if (posB >= 0 && posA < 0) {
    nextOrder[posB] = a.characterId;
  } else {
    return { party, activeBattleOrder };
  }

  const activeSet = new Set(nextOrder);
  const nextParty = party.map((m) => {
    if (m.roleId === ROLE_LEADER || m.roleId === ROLE_NAVI) return m;
    const inBattle = activeSet.has(m.characterId);
    return {
      ...m,
      inBattleParty: inBattle,
      roleId: inBattle ? ROLE_PARTY : ROLE_RESERVE,
    };
  });

  return { party: nextParty, activeBattleOrder: nextOrder };
}
