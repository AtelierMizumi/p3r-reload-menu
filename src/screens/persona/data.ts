import type { TextStyleDef } from '../../render/text';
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
    readonly statusNavy: RgbaTuple;
    readonly statusChevron: RgbaTuple;
    readonly statusNone: RgbaTuple;
    readonly statusBlue: RgbaTuple;
    readonly statusPanel: RgbaTuple;
    readonly statusStripe: RgbaTuple;
    readonly statusCyan: RgbaTuple;
    readonly statusArcanaGrey: RgbaTuple;
    readonly statusTrack: RgbaTuple;
    readonly statusBarShadow: RgbaTuple;
    readonly statusRed: RgbaTuple;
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
    /** The persona shows up this many frames after the list. */
    readonly modelDelayFrames: number;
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
  };
  readonly status: {
    readonly chevronFilledSpriteIndex: number;
    readonly chevronOutlineSpriteIndex: number;
    readonly arcanaCaptionSpriteIndex: number;
    readonly arcanaNameSpriteBase: number;
    readonly equipCardSpriteIndex: number;
    readonly lvSpriteIndex: number;
    readonly digitSpriteBase: number;
    readonly commaSpriteIndex: number;
    readonly commaOffsetY: number;
    readonly nextSpriteIndex: number;
    readonly expSpriteIndex: number;
    readonly affinityOrbBase: number;
    readonly affinityMarkerSprites: Readonly<Record<'normal' | 'weak' | 'resist' | 'drain' | 'unknown' | 'repel' | 'null', number>>;
    readonly affinityCodes: Readonly<Record<'normal' | 'null' | 'repel' | 'drain' | 'weak' | 'resist', number>>;
    readonly heartSpriteIndex: number;
    readonly heartQuestionSpriteIndex: number;
    readonly heartMinLevelDelta: number;
    readonly skillColsCount: number;
    readonly skillRowsPerCol: number;
    readonly theurgiaAttrSprites: Readonly<Record<'slash' | 'strike' | 'pierce' | 'fire' | 'ice' | 'elec' | 'wind' | 'light' | 'dark' | 'recovery' | 'support' | 'almighty' | 'ailment' | 'passive', number>>;
    readonly theurgiaAttrIds: Readonly<Record<'slash' | 'strike' | 'pierce' | 'fire' | 'ice' | 'elec' | 'wind' | 'almighty' | 'light' | 'dark' | 'recovery' | 'support' | 'passive', number>> & {
      readonly ailment: readonly number[];
    };
    readonly nextSkillSpriteIndex: number;
    readonly noneSpriteIndex: number;
    readonly statLabelBaseSprite: number;
    readonly statCount: number;
    readonly statMaxValue: number;
    readonly pillSpriteIndex: number;
    readonly sparkleSpriteIndex: number;
    readonly sheetLeft: number;
    readonly sheetRight: number;
    readonly sheetTop: number;
    readonly redTop: number;
    readonly redBottom: number;
    readonly bannerBottom: number;
    readonly bandBottom: number;
    readonly arcanaCaption: readonly number[];
    readonly arcanaCentreX: number;
    readonly arcanaNameY: number;
    readonly arcanaInk: readonly (readonly number[])[];
    readonly personaName: readonly number[];
    readonly playerName: readonly number[];
    readonly card: readonly number[];
    readonly lv: readonly number[];
    readonly lvDigits: readonly number[];
    readonly digitAdvance: number;
    readonly digitBeforeCommaAdvance: number;
    readonly commaAdvance: number;
    readonly commaDy: number;
    readonly next: readonly number[];
    readonly exp: readonly number[];
    readonly expDigits: readonly number[];
    readonly letterL: readonly number[];
    readonly letterR: readonly number[];
    readonly letterOutlinePx: number;
    readonly chevronLeft: readonly number[];
    readonly chevronRight: readonly number[];
    readonly chevronOutlineShift: readonly number[];
    readonly orb: readonly number[];
    readonly orbStep: readonly number[];
    readonly orbGroup: number;
    readonly orbGroupGap: readonly number[];
    readonly markerOffset: readonly number[];
    readonly weakRingAngleDeg: number;
    readonly orbRadii: readonly number[];
    readonly weakRings: readonly (readonly number[])[];
    readonly ringSegments: number;
    readonly box: readonly number[];
    readonly boxRadius: number;
    readonly stripeSize: readonly number[];
    readonly stripe: readonly number[];
    readonly stripeStepX: number;
    readonly rowPitch: number;
    readonly stripeRadius: number;
    readonly icon: readonly number[];
    readonly iconScale: number;
    readonly skillName: readonly number[];
    readonly none: readonly number[];
    readonly nextSkill: readonly number[];
    readonly nextLv: readonly number[];
    readonly nextDigits: readonly number[];
    readonly nextPill: readonly number[];
    readonly nextIcon: readonly number[];
    readonly nextName: readonly number[];
    readonly nextNone: readonly number[];
    readonly heart: readonly number[];
    readonly heartQuestions: readonly (readonly number[])[];
    readonly statLabel: readonly number[];
    readonly statLabelStep: readonly number[];
    readonly statLabelFillPx: number;
    readonly statPanel: readonly number[];
    readonly statPanelFade: readonly number[];
    readonly statDigits: readonly number[];
    readonly statRowStep: readonly number[];
    readonly statBar: readonly number[];
    readonly statBarHeight: number;
    readonly statBarSkew: number;
    readonly statBarLength: number;
    readonly statBarShadow: readonly number[];
    readonly blueSheet: readonly number[];
    /** Square window in the blue sheet: centre x, centre y, centre-to-corner distance. */
    readonly window: readonly number[];
    readonly windowFrames: number;
    readonly windowLineInset: number;
    readonly windowLineWidth: number;
    readonly wipeLeadFrames: number;
    readonly kick: number;
    readonly kickFrames: number;
    readonly laterSkillMarks: number;
    /** Blue edge around every affinity orb: how far it grows past the orb, and 0 for blue. */
    readonly orbHalo: readonly (readonly number[])[];
    readonly modelFadeWait: number;
    readonly modelFadeFrames: number;
    readonly openWaitFrames: number;
    readonly openFrames: number;
    readonly openOffset: readonly number[];
    readonly boxWaitFrames: number;
    readonly boxFrames: number;
    readonly boxOffsetY: number;
    readonly panelWaitFrames: number;
    readonly panelFrames: number;
    readonly panelOffset: readonly number[];
    readonly rollOpenWait: number;
    readonly rollOpenFrames: number;
    readonly rollSwitchWait: number;
    readonly rollSwitchFrames: number;
    readonly nameSlant: number;
    readonly arcanaScale: number;
    readonly arcanaScaleEquipped: number;
    readonly skillNameStyle: TextStyleDef;
    readonly nextNameStyle: TextStyleDef;
    readonly modelScale: number;
    readonly modelPivot: readonly number[];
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
    ...ids.ailment.map((id) => [id, sprs.ailment] as const),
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

/** Filled outline with any number of dents, from flat x, y pairs. */
export function createConcaveGeometry(coords: readonly number[]): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i + 1 < coords.length; i += 2) points.push(new THREE.Vector2(coords[i], coords[i + 1]));
  return new THREE.ShapeGeometry(new THREE.Shape(points));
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

export function createPersonaCapsuleGeometry(
  cx: number,
  cy: number,
  width: number,
  height: number,
  radius: number,
  leftSquare = false,
): THREE.BufferGeometry {
  const half = 1 / 2;
  const r = Math.max(0, Math.min(radius, width * half, height * half));
  const x0 = cx - (leftSquare ? 0 : width * half);
  const x1 = x0 + width;
  const y0 = cy - (leftSquare ? 0 : height * half);
  const y1 = y0 + height;
  const shape = new THREE.Shape();
  if (leftSquare) {
    shape.moveTo(x0, y0);
    shape.lineTo(x1 - r, y0);
    shape.quadraticCurveTo(x1, y0, x1, y0 + r);
    shape.lineTo(x1, y1 - r);
    shape.quadraticCurveTo(x1, y1, x1 - r, y1);
    shape.lineTo(x0, y1);
  } else {
    shape.moveTo(x0 + r, y0);
    shape.lineTo(x1 - r, y0);
    shape.quadraticCurveTo(x1, y0, x1, y0 + r);
    shape.lineTo(x1, y1 - r);
    shape.quadraticCurveTo(x1, y1, x1 - r, y1);
    shape.lineTo(x0 + r, y1);
    shape.quadraticCurveTo(x0, y1, x0, y1 - r);
    shape.lineTo(x0, y0 + r);
    shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  }
  return new THREE.ShapeGeometry(shape, 4);
}
