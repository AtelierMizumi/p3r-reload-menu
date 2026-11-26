import * as THREE from 'three';
import { assets, fixture, fonts, measurements, text } from '../../generated';
import { type RgbaTuple } from '../../render/color';

/** Convert a normalized sRGB RGBA tuple to a linear-space RGBA tuple for Three.js sprite batching. */
export function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  const col = new THREE.Color().setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [col.r, col.g, col.b, rgba[3]];
}

export interface PersonaMeasurements {
  readonly id: string;
  readonly footageId: string;
  readonly frames: readonly [number, number];
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly titlePlgGrey: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly listTextCyan: RgbaTuple;
    readonly listArcanaPillBg: RgbaTuple;
    readonly listSelectedArcanaPill: RgbaTuple;
    readonly shardPink?: RgbaTuple;
    readonly shardOrange?: RgbaTuple;
    readonly arcanaWordCyan: RgbaTuple;
    readonly backdropMultiplyScrim: RgbaTuple;
    readonly guideShadow: RgbaTuple;
    readonly statusRightCyanWedge: RgbaTuple;
    readonly statusSkillBoxBg: RgbaTuple;
    readonly statusSkillBoxStripe: RgbaTuple;
    readonly statusNextSkillPill: RgbaTuple;
    readonly statusNextSkillTextCyan: RgbaTuple;
    readonly statusStatTrack: RgbaTuple;
    readonly statusStatFill: RgbaTuple;
    readonly statusExpTrack: RgbaTuple;
    readonly statusExpFill: RgbaTuple;
    readonly statusPlayerNameCyan: RgbaTuple;
    readonly statusArcanaLabelGrey: RgbaTuple;
    readonly statusTabOutline: RgbaTuple;
    readonly charaShadowNavy: RgbaTuple;
    readonly charaHighlightTint: RgbaTuple;
    readonly dialogOverlayDim: RgbaTuple;
    readonly dialogBorder: RgbaTuple;
    readonly dialogBg: RgbaTuple;
    readonly errorRed: RgbaTuple;
    readonly equipFlashWhite: RgbaTuple;
  };
  readonly fonts: {
    readonly primary: string;
  };
  readonly wedges: {
    readonly listTopWhiteWedge: readonly number[];
    readonly statusRightCyanWedge: readonly number[];
  };
  readonly titlePlg: {
    readonly shapeName: string;
    readonly x: number;
    readonly y: number;
    readonly scale: number;
    readonly angleDeg: number;
  };
  readonly backdrop: {
    readonly campInStartFrame: number;
    readonly listCharaStartAnimFrames: number;
    readonly statusCharaStartAnimFrames: number;
    readonly listHeroOffsetX: number;
    readonly listHeroOffsetY: number;
    readonly statusHeroOffsetX: number;
    readonly statusHeroOffsetY: number;
    readonly personaScreenMidXList: number;
    readonly personaScreenMidXStatus: number;
    readonly personaScreenMidY: number;
    readonly personaStageScale: number;
    readonly personaShadowOffsetX: number;
    readonly personaShadowOffsetY: number;
    readonly personaTurnRateDegPerFrame: number;
  };
  readonly list: {
    readonly rowStartY: number;
    readonly rowStepY: number;
    readonly selectedOffsetY: number;
    readonly belowSelectedOffsetY: number;
    readonly selectedTextShiftX: number;
    readonly selectedBarX: number;
    readonly selectedBarWidth: number;
    readonly selectedBarCornerRadius?: number;
    readonly selectedBarYOffset: number;
    readonly selectedBarHeight: number;
    readonly selectedRedHeight: number;
    readonly selectedRedOffsetY: number;
    readonly equipCardSpriteIndex: number;
    readonly equipCardX: number;
    readonly equipCardOffsetY: number;
    readonly equipCardScale: number;
    readonly equipCardAngleDeg: number;
    readonly pillSpriteIndex: number;
    readonly pillX: number;
    readonly pillWidth?: number;
    readonly pillHeight?: number;
    readonly pillCornerRadius?: number;
    readonly pillScaleX: number;
    readonly pillScaleY: number;
    readonly arcanaSpriteBase: number;
    readonly arcanaX: number;
    readonly arcanaScale: number;
    readonly lvSpriteIndex: number;
    readonly lvX: number;
    readonly lvOffsetY: number;
    readonly lvScale: number;
    readonly digitSpriteBase: number;
    readonly levelRightX: number;
    readonly levelDigitAdvance: number;
    readonly levelScale: number;
    readonly selectedLevelScale: number;
    readonly dotSpriteIndex: number;
    readonly dotX: number;
    readonly dotScale: number;
    readonly nameX: number;
    readonly nameOffsetY: number;
    readonly nameFontSize: number;
    readonly selectedNameFontSize: number;
    readonly arcanaWordCenterX: number;
    readonly arcanaWordCenterY: number;
    readonly arcanaWordWidth: number;
    readonly arcanaWordHeight: number;
    readonly promptSpriteIndex: number;
    readonly promptX: number;
    readonly promptY: number;
    readonly promptScale: number;
    readonly guideSpriteIndex: number;
    readonly guideX: number;
    readonly guideY: number;
    readonly guideScale: number;
    readonly lineSpriteIndex: number;
    readonly lineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly shadowOffsetX: number;
    readonly shadowOffsetY: number;
    readonly confettiShards?: ReadonlyArray<{
      readonly points: readonly number[];
      readonly tint: 'pink' | 'orange';
    }>;
  };
  readonly status: {
    readonly bannerAngleDeg: number;
    readonly bannerSlopeTan: number;
    readonly bannerLeftX: number;
    readonly bannerRightX: number;
    readonly bannerX0TopY: number;
    readonly bannerHeight: number;
    readonly bannerRedThickness: number;
    readonly playerNameX: number;
    readonly playerNameY: number;
    readonly playerNameFontSize: number;
    readonly chevronFilledSpriteIndex: number;
    readonly chevronOutlineSpriteIndex: number;
    readonly leftChevronX: number;
    readonly leftChevronY: number;
    readonly leftTabLabelX: number;
    readonly leftTabLabelY: number;
    readonly rightTabLabelX: number;
    readonly rightTabLabelY: number;
    readonly rightChevronX: number;
    readonly rightChevronY: number;
    readonly chevronScale: number;
    readonly tabFontSize: number;
    readonly arcanaCaptionSpriteIndex: number;
    readonly arcanaCaptionX: number;
    readonly arcanaCaptionY: number;
    readonly arcanaCaptionScale: number;
    readonly arcanaNameSpriteBase: number;
    readonly arcanaNameX: number;
    readonly arcanaNameY: number;
    readonly arcanaNameScale: number;
    readonly personaNameX: number;
    readonly personaNameY: number;
    readonly personaNameFontSize: number;
    readonly equipCardSpriteIndex: number;
    readonly equipCardX: number;
    readonly equipCardY: number;
    readonly equipCardScale: number;
    readonly equipCardAngleDeg: number;
    readonly lvSpriteIndex: number;
    readonly lvX: number;
    readonly lvY: number;
    readonly lvScale: number;
    readonly digitSpriteBase: number;
    readonly commaSpriteIndex: number;
    readonly commaOffsetY: number;
    readonly digitAdvance: number;
    readonly commaAdvance: number;
    readonly digitScale: number;
    readonly lvNumStartX: number;
    readonly lvNumY: number;
    readonly nextSpriteIndex: number;
    readonly expSpriteIndex: number;
    readonly nextX: number;
    readonly nextY: number;
    readonly expX: number;
    readonly expY: number;
    readonly nextScale: number;
    readonly expScale: number;
    readonly expNumStartX: number;
    readonly expNumY: number;
    readonly expBarSpriteIndex: number;
    readonly expBarX: number;
    readonly expBarY: number;
    readonly expBarWidth: number;
    readonly expBarHeight: number;
    readonly affinityOrbBase: number;
    readonly affinityMarkerSprites: {
      readonly normal: number;
      readonly weak: number;
      readonly resist: number;
      readonly drain: number;
      readonly unknown: number;
      readonly repel: number;
      readonly null: number;
    };
    readonly affinityCodes: {
      readonly normal: number;
      readonly null: number;
      readonly repel: number;
      readonly drain: number;
      readonly weak: number;
      readonly resist: number;
    };
    readonly affinityBaseX: number;
    readonly affinityBaseY: number;
    readonly affinityStepX: number;
    readonly affinityOrbScale: number;
    readonly affinityMarkerOffsetX: number;
    readonly affinityMarkerOffsetY: number;
    readonly affinityMarkerScale: number;
    readonly affinityWeakRingRadius: number;
    readonly affinityWeakRingThickness: number;
    readonly affinityWeakRingSegments: number;
    readonly heartSpriteIndex: number;
    readonly heartQuestionSpriteIndex: number;
    readonly heartX: number;
    readonly heartY: number;
    readonly heartScale: number;
    readonly heartQuestionX: number;
    readonly heartQuestionGapX: number;
    readonly heartQuestionY: number;
    readonly heartQuestionScale: number;
    readonly heartMinLevelDelta: number;
    readonly heartLabelX: number;
    readonly heartLabelY: number;
    readonly heartLabelFontSize: number;
    readonly skillBoxX: number;
    readonly skillBoxY: number;
    readonly skillBoxWidth: number;
    readonly skillBoxHeight: number;
    readonly skillBoxBorderPx: number;
    readonly skillBoxHeaderStripeOffsetY: number;
    readonly skillBoxStripeHeight: number;
    readonly skillBoxStripeStepY: number;
    readonly skillCol0X: number;
    readonly skillCol1X: number;
    readonly skillRow0Y: number;
    readonly skillRowStepY: number;
    readonly skillIconOffsetX: number;
    readonly skillIconOffsetY: number;
    readonly skillIconOriginY: number;
    readonly skillIconScale: number;
    readonly skillNameOffsetX: number;
    readonly skillNameOffsetY: number;
    readonly skillNameFontSize: number;
    readonly noneSkillOffsetX: number;
    readonly noneSkillScale: number;
    readonly skillColsCount: number;
    readonly skillRowsPerCol: number;
    readonly theurgiaAttrSprites: {
      readonly slash: number;
      readonly strike: number;
      readonly pierce: number;
      readonly fire: number;
      readonly ice: number;
      readonly elec: number;
      readonly wind: number;
      readonly light: number;
      readonly dark: number;
      readonly recovery: number;
      readonly support: number;
      readonly almighty: number;
      readonly ailment: number;
      readonly passive: number;
    };
    readonly theurgiaAttrIds: {
      readonly slash: number;
      readonly strike: number;
      readonly pierce: number;
      readonly fire: number;
      readonly ice: number;
      readonly elec: number;
      readonly wind: number;
      readonly almighty: number;
      readonly light: number;
      readonly dark: number;
      readonly ailment: number;
      readonly recovery: number;
      readonly support: number;
      readonly passive: number;
    };
    readonly nextSkillSpriteIndex: number;
    readonly noneSpriteIndex: number;
    readonly nextSkillX: number;
    readonly nextSkillY: number;
    readonly nextSkillScale: number;
    readonly nextSkillLvX: number;
    readonly nextSkillLvY: number;
    readonly nextSkillNumX: number;
    readonly nextSkillNumY: number;
    readonly nextSkillPillX: number;
    readonly nextSkillPillY: number;
    readonly nextSkillPillWidth: number;
    readonly nextSkillPillHeight: number;
    readonly nextSkillNoneX: number;
    readonly nextSkillNoneY: number;
    readonly nextSkillNoneScale: number;
    readonly statLabelBaseSprite: number;
    readonly statCount: number;
    readonly statBaseX: number;
    readonly statBaseY: number;
    readonly statStepX: number;
    readonly statStepY: number;
    readonly statLabelScale: number;
    readonly statNumOffsetX: number;
    readonly statNumOffsetY: number;
    readonly statNumScale: number;
    readonly statBarOffsetX: number;
    readonly statBarOffsetY: number;
    readonly statBarMaxWidth: number;
    readonly statBarHeight: number;
    readonly statMaxValue: number;
  };
  readonly keyHelp: {
    readonly y: number;
    readonly rightEdgeX: number;
    readonly buttonScale: number;
    readonly labelScale: number;
    readonly buttonLabelGap: number;
    readonly itemGap: number;
    readonly buttons: {
      readonly dpad: number;
      readonly y: number;
      readonly a: number;
      readonly b: number;
      readonly menu: number;
    };
    readonly labels: {
      readonly back: number;
      readonly viewSkillsAffinity: number;
      readonly background: number;
      readonly changePersona: number;
      readonly stats: number;
      readonly release: number;
    };
  };
  readonly releaseConfirm: {
    readonly boxX: number;
    readonly boxY: number;
    readonly boxWidth: number;
    readonly boxHeight: number;
    readonly borderPx: number;
    readonly slantStepX: number;
    readonly titleX: number;
    readonly titleY: number;
    readonly bodyX: number;
    readonly bodyY: number;
    readonly titleFontSize: number;
    readonly bodyFontSize: number;
    readonly optionWidth: number;
    readonly optionHeight: number;
    readonly yesX: number;
    readonly noX: number;
    readonly optionY: number;
    readonly optionPaddingX: number;
    readonly optionPaddingY: number;
    readonly defaultChoice: number;
    readonly yesIndex: number;
    readonly noIndex: number;
    readonly confirmTextId: string;
    readonly blockedTextId: string;
    readonly cancelLabelTextId: string;
  };
  readonly releaseBlockedBanner: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly borderPx: number;
    readonly slantStepX: number;
    readonly accentWidth: number;
    readonly fontSize: number;
    readonly textOffsetX: number;
    readonly textOffsetY: number;
    readonly durationFrames: number;
    readonly fallbackText: string;
  };
  readonly timing: {
    readonly fallbackFps: number;
    readonly hundred: number;
    readonly equipWipeDurationFrames: number;
    readonly digitBase: number;
    readonly commaGroupDigits: number;
    readonly degHalfCircle: number;
    readonly asciiZero: number;
    readonly asciiNine: number;
    readonly textCanvasPad: number;
    readonly textLineHeightRatio: number;
    readonly outlinePx: number;
    readonly half: number;
    readonly arcanaWordPadWidth: number;
    readonly personaNumPadWidth: number;
    readonly statCount: number;
    readonly growthSkillEventSlots: number;
    readonly skillLearnEventId: number;
    readonly skillPadWidth: number;
    readonly maxLearnedSkills: number;
  };
}

export const PERSONA_MEAS = measurements['persona-layout'] as unknown as PersonaMeasurements;

export interface StockPersona {
  readonly personaId: string;
  readonly personaNum: number;
  readonly name: string;
  readonly raceId: number;
  readonly level: number;
  readonly baseLevel: number;
  readonly conception: number;
  readonly nextExp: number;
  readonly stats: readonly number[];
  readonly skills: readonly string[];
  readonly nextSkill: { readonly level: number; readonly skillId: string } | null;
  readonly affinities: readonly number[];
  readonly arcanaWordUrl: string | null;
}

export interface ResolvedSkillInfo {
  readonly skillId: string;
  readonly name: string;
  readonly attrSpriteIndex: number;
}

const AFFINITY_KEYS = [
  'attr',
  'attr[1]',
  'attr[2]',
  'attr[3]',
  'attr[4]',
  'attr[5]',
  'attr[6]',
  'attr[8]',
  'attr[9]',
] as const;

/** Look up font family name from generated fonts table. */
export function resolveFontFamily(): string {
  const faces = fonts.faces as Record<string, { family?: string } | undefined>;
  return faces[PERSONA_MEAS.fonts.primary]?.family ?? 'sans-serif';
}

/** Resolve Persona localized name from DatPersonaNameDataAsset. */
export function resolvePersonaName(personaNum: number, fallbackId: string): string {
  const arr = text.names.DatPersonaNameDataAsset as Array<{ Name?: { LocalizedString?: string } }> | undefined;
  return arr?.[personaNum]?.Name?.LocalizedString ?? fallbackId;
}

/** Resolve protagonist name from fixture party[0]. */
export function resolvePlayerName(): string {
  const protagonist = fixture.party[0];
  if (!protagonist) return '';
  const charNum = Number.parseInt(protagonist.characterId.replace(/\D/g, ''), PERSONA_MEAS.timing.digitBase);
  const firstArr = text.names.DatPlayerFirstNameDataAsset as
    | Array<{ mName?: { LocalizedString?: string } }>
    | undefined;
  const lastArr = text.names.DatPlayerLastNameDataAsset as
    | Array<{ mName?: { LocalizedString?: string } }>
    | undefined;
  const first = Number.isFinite(charNum) ? (firstArr?.[charNum]?.mName?.LocalizedString ?? '') : '';
  const last = Number.isFinite(charNum) ? (lastArr?.[charNum]?.mName?.LocalizedString ?? '') : '';
  return `${first} ${last}`.trim();
}

/** Map skill attribute id from DatSkillDataAsset to SPR_UI_Camp_Theurgia sprite index. */
export function resolveSkillInfo(skillId: string): ResolvedSkillInfo {
  const num = Number.parseInt(skillId.replace(/\D/g, ''), PERSONA_MEAS.timing.digitBase);
  const namesArr = text.names.DatSkillNameDataAsset as Array<{ LocalizedString?: string }> | undefined;
  const dataArr = text.tables.DatSkillDataAsset as Array<{ attr?: number; type?: number }> | undefined;
  const name = Number.isFinite(num) ? (namesArr?.[num]?.LocalizedString ?? skillId) : skillId;
  const entry = Number.isFinite(num) ? dataArr?.[num] : undefined;
  const attr = entry?.attr ?? -1;
  const ids = PERSONA_MEAS.status.theurgiaAttrIds;
  const sprs = PERSONA_MEAS.status.theurgiaAttrSprites;

  const pairs: ReadonlyArray<readonly [number, number]> = [
    [ids.slash, sprs.slash],
    [ids.strike, sprs.strike],
    [ids.pierce, sprs.pierce],
    [ids.fire, sprs.fire],
    [ids.ice, sprs.ice],
    [ids.elec, sprs.elec],
    [ids.wind, sprs.wind],
    [ids.almighty, sprs.almighty],
    [ids.light, sprs.light],
    [ids.dark, sprs.dark],
    [ids.ailment, sprs.ailment],
    [ids.recovery, sprs.recovery],
    [ids.support, sprs.support],
    [ids.passive, sprs.passive],
  ];
  const matched = pairs.find(([id]) => id === attr);
  return {
    skillId,
    name,
    attrSpriteIndex: matched ? matched[1] : sprs.passive,
  };
}

/** Map P3R affinity bitfield code to marker sprite index and weak-ring flag. */
export function resolveAffinityMarker(code: number): { spriteIndex: number; isWeak: boolean } {
  const c = PERSONA_MEAS.status.affinityCodes;
  const m = PERSONA_MEAS.status.affinityMarkerSprites;
  if (code === c.weak) return { spriteIndex: m.weak, isWeak: true };
  if (code === c.resist) return { spriteIndex: m.resist, isWeak: false };
  if (code === c.null) return { spriteIndex: m.null, isWeak: false };
  if (code === c.repel) return { spriteIndex: m.repel, isWeak: false };
  if (code === c.drain) return { spriteIndex: m.drain, isWeak: false };
  return { spriteIndex: m.normal, isWeak: false };
}

/** Build initial stock Personas from fixture data and DataTables. */
export function createInitialStock(): { personas: StockPersona[]; equippedIndex: number } {
  const personaTable = text.tables.DatPersonaDataAsset as Array<{
    race?: number;
    level?: number;
    conception?: number;
  }> | undefined;
  const affinityTable = text.tables.DatPersonaAffinityDataAsset as Array<Record<string, number>> | undefined;
  const growthTable = text.tables.DatPersonaGrowthDataAsset as Array<Record<string, unknown>> | undefined;
  const T = PERSONA_MEAS.timing;

  let equippedIndex = 0;
  const personas: StockPersona[] = fixture.personas.map((fp, idx) => {
    const personaNum = Number.parseInt(fp.personaId.replace(/\D/g, ''), T.digitBase);
    const row = Number.isFinite(personaNum) ? personaTable?.[personaNum] : undefined;
    const raceId = row?.race ?? 1;
    const baseLevel = row?.level ?? fp.level;
    const conception = row?.conception ?? 0;
    const affRow = Number.isFinite(personaNum) ? affinityTable?.[personaNum] : undefined;
    const affinities = AFFINITY_KEYS.map((k) => affRow?.[k] ?? PERSONA_MEAS.status.affinityCodes.normal);
    const raceStr = String(raceId).padStart(T.arcanaWordPadWidth, '0');
    const arcanaAssetKey = `textures/Xrd777/UI/Camp/Persona/Textures/T_Camp_ArcanaWord_${raceStr}.png`;
    if (fp.equipped) {
      equippedIndex = idx;
    }

    const rawFixtureSkills = fp.skills ?? [];
    const ns = (fp as { nextSkill?: { level: number; skillId: string } }).nextSkill ?? null;
    let resolvedSkills: string[] = [...rawFixtureSkills];
    let resolvedNextSkill: { readonly level: number; readonly skillId: string } | null = ns
      ? { level: ns.level, skillId: ns.skillId }
      : null;

    if (resolvedSkills.length === 0 && Number.isFinite(personaNum)) {
      const growthRow = growthTable?.[personaNum];
      if (growthRow) {
        const learned: string[] = [];
        for (let slot = 0; slot < T.growthSkillEventSlots; slot += 1) {
          const evKey = slot === 0 ? 'skillEvent' : `skillEvent[${slot}]`;
          const ev = growthRow[evKey] as
            | { eventId?: number; level?: number; skillId?: number }
            | undefined;
          if (!ev || ev.eventId !== T.skillLearnEventId || !ev.skillId || ev.skillId <= 0) {
            continue;
          }
          const reqLevel = baseLevel + (ev.level ?? 0);
          const formattedId = `SKL_${String(ev.skillId).padStart(T.skillPadWidth, '0')}`;
          if (reqLevel <= fp.level) {
            if (learned.length < T.maxLearnedSkills) {
              learned.push(formattedId);
            }
          } else if (resolvedNextSkill === null) {
            resolvedNextSkill = { level: reqLevel, skillId: formattedId };
          }
        }
        resolvedSkills = learned;
      }
    }

    const statsTuple = [
      fp.stats?.st ?? fp.level,
      fp.stats?.ma ?? fp.level,
      fp.stats?.en ?? fp.level,
      fp.stats?.ag ?? fp.level,
      fp.stats?.lu ?? fp.level,
    ];

    return {
      personaId: fp.personaId,
      personaNum,
      name: resolvePersonaName(personaNum, fp.personaId),
      raceId,
      level: fp.level,
      baseLevel,
      conception,
      nextExp: fp.nextExp ?? 0,
      stats: statsTuple,
      skills: resolvedSkills,
      nextSkill: resolvedNextSkill,
      affinities,
      arcanaWordUrl: assets[arcanaAssetKey] ?? null,
    };
  });

  return { personas, equippedIndex };
}

/** Resolve release confirmation prompt string from BMD_CampSystem. */
export function resolveReleaseConfirmBody(personaName: string, blocked: boolean): string {
  const bmd = text.bmd.BMD_CampSystem;
  if (blocked) {
    return (bmd?.SYS_PERSONA_DROP_NG ?? '').trim();
  }
  return (bmd?.SYS_PERSONA_DROP ?? '').replace('{0}', personaName).trim();
}

/** Resolve release Cancel option label from DT_SystemTextName. */
export function resolveCancelLabel(): string {
  const sysNames = text.names.DT_SystemTextName as unknown as
    | Record<string, { Name?: { LocalizedString?: string } }>
    | undefined;
  const key = PERSONA_MEAS.releaseConfirm.cancelLabelTextId.split('.').pop() ?? '';
  return sysNames?.[key]?.Name?.LocalizedString ?? 'Cancel';
}

/** Build a convex triangle-fan BufferGeometry from flat [x0, y0, ...] coordinates. */
export function createPolygonGeometry(coords: readonly number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const count = Math.floor(coords.length / 2);
  if (count < 3) return geom;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = coords[i * 2];
    positions[i * 3 + 1] = coords[i * 2 + 1];
    positions[i * 3 + 2] = 0;
  }
  const indices: number[] = [];
  for (let i = 1; i < count - 1; i += 1) {
    indices.push(0, i, i + 1);
  }
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  return geom;
}

/** Build an axis-aligned rectangle BufferGeometry with UVs [0..1]. */
export function createRectGeometry(x: number, y: number, w: number, h: number): THREE.BufferGeometry {
  const geom = createPolygonGeometry([x, y, x + w, y, x + w, y + h, x, y + h]);
  geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  return geom;
}

/** Build a horizontally slanted rectangle BufferGeometry. */
export function createSlantedRectGeometry(
  x: number,
  y: number,
  w: number,
  h: number,
  slantX: number,
): THREE.BufferGeometry {
  return createPolygonGeometry([x + slantX, y, x + w + slantX, y, x + w, y + h, x, y + h]);
}

/** Build a ring geometry (annulus) for Weak affinity orb highlight. */
export function createRingGeometry(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  segments: number,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const verts: number[] = [];
  const indices: number[] = [];
  const fullCircleRad = Math.PI * 2;
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * fullCircleRad;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    verts.push(cx + cos * innerRadius, cy + sin * innerRadius, 0);
    verts.push(cx + cos * outerRadius, cy + sin * outerRadius, 0);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setIndex(indices);
  return geom;
}

/** Convert sRGB tuple to linear THREE.Color-compatible tuple on a MeshBasicMaterial. */
export function setBasicColor(mat: THREE.MeshBasicMaterial, rgba: RgbaTuple): void {
  const lin = srgbToLinearTuple(rgba);
  mat.color.setRGB(lin[0], lin[1], lin[2]);
}
