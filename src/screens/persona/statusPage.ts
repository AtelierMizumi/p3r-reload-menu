import * as THREE from 'three';
import { meta, params, sprites } from '../../generated';
import type { RgbaTuple } from '../../render/color';
import { createBasicMaterial2D, createMesh2D } from '../../render/compositor';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { CAMP_COMMON } from '../shared/campCommon';
import { outsideWindow, toPoints } from '../shared/polygon';
import { evaluateAnimFrames } from '../shared/easing';
import { addSpritesAbove, createLabelFactory, createTiltedGroup, SPRITES_ABOVE_SHAPES, TILT } from '../shared/tilted';
import {
  createPersonaCapsuleGeometry,
  createRectGeometry,
  createRingGeometry,
  createSlantedRectGeometry,
  PERSONA_MEAS,
  resolveAffinityMarker,
  resolveSkillInfo,
  setBasicColor,
  srgbToLinearTuple,
  type StockPersona,
} from './data';

const M = PERSONA_MEAS;

/** What the page prints about a persona; party members' personas have no stock entry. */
export type StatusPagePersona = Pick<
  StockPersona,
  'name' | 'raceId' | 'level' | 'baseLevel' | 'conception' | 'nextExp' | 'stats' | 'skills' | 'nextSkill' | 'affinities'
>;

export interface StatusPageClock {
  readonly sinceOpen: number;
  /** Frames since the last switch to another persona on this page, if there was one. */
  readonly sinceSwitch: number | null;
  readonly previousStats: readonly number[];
}

export interface StatusPageArgs {
  readonly scenes: {
    readonly back: THREE.Scene;
    readonly panels: THREE.Scene;
    readonly sprites: THREE.Scene;
    readonly text: THREE.Scene;
  };
  readonly persona: StatusPagePersona;
  readonly ownerName: string;
  readonly isEquipped: boolean;
  readonly clock: StatusPageClock;
  /** From the list the banner slides in; behind the bubble wipe (Stats) it is already in place. */
  readonly opening: 'list' | 'wipe';
  /** Growth beyond the next skill is still hidden: the box ends in question marks. */
  readonly hasLaterSkills?: boolean;
  readonly resolveTexture: (url: string) => THREE.Texture | null;
}

export interface PersonaStatusPage {
  draw(args: StatusPageArgs): void;
  /** Empty the sprite batches before the next draw. */
  clear(): void;
  dispose(): void;
}

export function isSwitchActive(sinceSwitch: number | null): boolean {
  const S = M.status;
  return sinceSwitch !== null && sinceSwitch <= S.rollSwitchWait + S.rollSwitchFrames + 1;
}

/** After a switch the new persona fades in over the page. */
export function modelAlpha(sinceSwitch: number | null): number {
  const S = M.status;
  if (sinceSwitch === null) return 1;
  return Math.max(0, Math.min(1, (sinceSwitch - S.modelFadeWait) / S.modelFadeFrames));
}

/** Numbers and bars count up on opening, and run from the previous persona's values after a switch. */
export function shownStat(index: number, value: number, clock: StatusPageClock): number {
  const S = M.status;
  const curve = String(params.DT_CampParamPersona.NewRow.PersonaInListAnimType);
  if (clock.sinceSwitch !== null) {
    const from = clock.previousStats[index] ?? value;
    return Math.round(from + (value - from) * evaluateAnimFrames(curve, clock.sinceSwitch, S.rollSwitchWait, S.rollSwitchFrames));
  }
  return Math.round(value * evaluateAnimFrames(curve, clock.sinceOpen, S.rollOpenWait, S.rollOpenFrames));
}

const PAGE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STAT_PANEL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec2 uFade;
varying vec2 vUv;
void main() {
  float a = smoothstep(0.0, uFade.x, vUv.x) * (1.0 - smoothstep(uFade.y, 1.0, vUv.x));
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

function diamond(x: number, y: number, r: number): THREE.Vector2[] {
  return toPoints([x, y - r, x + r, y, x, y + r, x - r, y]);
}

function formatWithCommas(val: number): string {
  const s = String(Math.max(0, Math.floor(val)));
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (i > 0 && (s.length - i) % M.timing.commaGroupDigits === 0) {
      out += ',';
    }
    out += s[i];
  }
  return out;
}

/** Persona status page, shared by the Persona screen and the PERSONA tab of the Stats screen. */
export function createPersonaStatusPage(): PersonaStatusPage {
  const campFrames = sprites.SPR_UI_Camp.frames['0'] as unknown as SpriteDef[];
  const skillIconFrames = sprites.SPR_UI_ItemIcon_00_XSX.frames['0'] as unknown as SpriteDef[];
  const personaParams = params.DT_CampParamPersona.NewRow;
  const T = M.timing;
  const C = M.colors;
  const DEG_TO_RAD = Math.PI / T.degHalfCircle;
  const LINEAR_WHITE = srgbToLinearTuple(C.white);
  const LINEAR_BLACK = srgbToLinearTuple(C.black);
  const LINEAR_ARCANA_GREY = srgbToLinearTuple(C.statusArcanaGrey);
  const LINEAR_STATUS_CYAN = srgbToLinearTuple(C.statusCyan);
  const LINEAR_STATUS_NONE = srgbToLinearTuple(C.statusNone);
  const LINEAR_STATUS_NAVY = srgbToLinearTuple(C.statusNavy);
  const LINEAR_STATUS_BLUE = srgbToLinearTuple(C.statusBlue);
  const LINEAR_STATUS_CHEVRON = srgbToLinearTuple(C.statusChevron);

  function solidMat(color: RgbaTuple): THREE.MeshBasicMaterial {
    const mat = createBasicMaterial2D({ opacity: color[3] });
    setBasicColor(mat, color);
    return mat;
  }
  /** Blue sheet under the five stats: see-through at its left edge, solid under the numbers. */
  const statPanelMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color().setRGB(C.statusPanel[0], C.statusPanel[1], C.statusPanel[2], THREE.SRGBColorSpace) },
      uFade: { value: new THREE.Vector2(M.status.statPanelFade[0], M.status.statPanelFade[1]) },
    },
    vertexShader: PAGE_VERT,
    fragmentShader: STAT_PANEL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const labels = createLabelFactory();
  const navyMat = solidMat(C.statusNavy);
  const blueMat = solidMat(C.statusBlue);
  const stripeMat = solidMat(C.statusStripe);
  const statusRedMat = solidMat(C.statusRed);
  const trackMat = solidMat(C.statusTrack);
  const barShadowMat = solidMat(C.statusBarShadow);
  const fillMat = solidMat(C.statusCyan);
  const whiteMat = solidMat(C.white);
  const materials: THREE.Material[] = [navyMat, blueMat, stripeMat, statusRedMat, trackMat, barShadowMat, fillMat, whiteMat, statPanelMat];

  const sprBatch = createSpriteBatch();
  const bannerBatch = createSpriteBatch();
  const wordBatch = createSpriteBatch();
  const nextBatch = createSpriteBatch();
  const statBatch = createSpriteBatch();
  const iconBatch = createSpriteBatch();
  const batches = [sprBatch, bannerBatch, wordBatch, nextBatch, statBatch, iconBatch];

  function draw({ scenes, persona: current, ownerName, isEquipped, clock: given, opening, hasLaterSkills = false, resolveTexture }: StatusPageArgs): void {
    const S = M.status;
    const curve = String(personaParams.ItemPerListInAnimType);
    const isWipe = opening === 'wipe';
    const elapsed = given.sinceOpen + (isWipe ? S.wipeLeadFrames : 0);
    const clock = { ...given, sinceOpen: elapsed };
    const away = (wait: number, frames: number): number => 1 - evaluateAnimFrames(curve, elapsed, wait, frames);
    const bannerAway = isWipe ? 0 : away(S.openWaitFrames, S.openFrames);
    const boxAway = away(S.boxWaitFrames, S.boxFrames);
    const panelAway = isWipe ? 0 : away(S.panelWaitFrames, S.panelFrames);
    // A switch knocks banner text and skill box to the left for a moment.
    const kick = clock.sinceSwitch !== null && clock.sinceSwitch < S.kickFrames ? S.kick : 0;
    const kickX = kick * Math.cos(TILT.angleDeg * DEG_TO_RAD);
    const kickY = kick * Math.sin(TILT.angleDeg * DEG_TO_RAD);
    const kicked = (at: readonly number[]): readonly number[] => [at[0] + kick, at[1]];

    const plain = (batch: SpriteBatch, index: number, at: readonly number[], color: RgbaTuple, scale = 1): void => {
      const spr = campFrames[index];
      if (spr) drawSprite(batch, spr, { x: at[0], y: at[1], scaleX: scale, scaleY: scale, color });
    };
    const digits = (batch: SpriteBatch, value: string, at: readonly number[], color: RgbaTuple): void => {
      let x = at[0];
      for (let i = 0; i < value.length; i += 1) {
        if (value[i] === ',') {
          plain(batch, S.commaSpriteIndex, [x, at[1] + S.commaDy], color);
          x += S.commaAdvance;
        } else {
          plain(batch, S.digitSpriteBase + Number(value[i]), [x, at[1]], color);
          x += value[i + 1] === ',' ? S.digitBeforeCommaAdvance : S.digitAdvance;
        }
      }
    };
    const addTo = (parent: THREE.Object3D, mesh: THREE.Object3D | null): void => {
      if (mesh) parent.add(mesh);
    };

    // Blue sheet over the lower half, with a square window onto the classroom that opens from its middle.
    const sheetBack = new THREE.Group();
    sheetBack.position.set(S.panelOffset[0] * panelAway, S.panelOffset[1] * panelAway, 0);
    const [holeX, holeY, holeR] = S.window;
    const open = evaluateAnimFrames(curve, elapsed, S.boxWaitFrames, S.windowFrames);
    for (const piece of outsideWindow(toPoints(S.blueSheet), open > 0 ? diamond(holeX, holeY, holeR * open) : [])) {
      sheetBack.add(createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(piece)), blueMat));
    }
    if (open > 0) {
      const inner = holeR * open - S.windowLineInset;
      if (inner > S.windowLineWidth) {
        const line = new THREE.Shape(diamond(holeX, holeY, inner));
        line.holes.push(new THREE.Path(diamond(holeX, holeY, inner - S.windowLineWidth)));
        sheetBack.add(createMesh2D(new THREE.ShapeGeometry(line), blueMat));
      }
    }
    scenes.back.add(sheetBack);

    // Banner sheet: navy corner, red rule, white band, blue band.
    const bannerX = S.openOffset[0] * bannerAway;
    const bannerY = S.openOffset[1] * bannerAway;
    const sheetW = S.sheetRight - S.sheetLeft;
    const sheet = createTiltedGroup();
    sheet.position.x += bannerX;
    sheet.position.y += bannerY;
    for (const [top, bottom, mat] of [
      [S.sheetTop, S.redTop, navyMat],
      [S.redTop, S.redBottom, statusRedMat],
      [S.redBottom, S.bannerBottom, whiteMat],
      [S.bannerBottom, S.bandBottom, blueMat],
    ] as const) {
      sheet.add(createMesh2D(createRectGeometry(S.sheetLeft, top, sheetW, bottom - top), mat));
    }
    scenes.back.add(sheet);

    plain(bannerBatch, S.arcanaCaptionSpriteIndex, kicked(S.arcanaCaption), LINEAR_ARCANA_GREY);
    // The arcana word leans; when the persona is equipped it gives way to the card, keeping its right edge.
    const ink = S.arcanaInk[current.raceId] ?? [0, 0];
    const wordScale = isEquipped ? S.arcanaScaleEquipped : S.arcanaScale;
    plain(wordBatch, S.arcanaNameSpriteBase + current.raceId, [0, 0], LINEAR_ARCANA_GREY);
    const word = new THREE.Group();
    word.matrixAutoUpdate = false;
    word.matrix.set(
      wordScale, -S.nameSlant, 0, kick + S.arcanaCentreX + (ink[1] - ink[0]) * T.half * S.arcanaScale - ink[1] * wordScale,
      0, 1, 0, S.arcanaNameY,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    if (isEquipped) {
      for (const index of [S.equipCardSpriteIndex, S.sparkleSpriteIndex]) {
        const spr = campFrames[index];
        if (spr) drawSprite(bannerBatch, spr, { x: S.card[0] + kick, y: S.card[1], originX: T.half, originY: T.half, angleDeg: -TILT.angleDeg, color: LINEAR_WHITE });
      }
    }
    plain(bannerBatch, S.lvSpriteIndex, kicked(S.lv), LINEAR_BLACK);
    digits(bannerBatch, String(current.level), kicked(S.lvDigits), LINEAR_BLACK);
    plain(bannerBatch, S.nextSpriteIndex, kicked(S.next), LINEAR_BLACK);
    plain(bannerBatch, S.expSpriteIndex, kicked(S.exp), LINEAR_BLACK);
    digits(bannerBatch, formatWithCommas(current.nextExp), kicked(S.expDigits), LINEAR_BLACK);
    for (const [at, angleDeg, turn] of [
      [S.chevronLeft, 0, 1],
      [S.chevronRight, T.degHalfCircle, -1],
    ] as const) {
      const fill = campFrames[S.chevronFilledSpriteIndex];
      const outline = campFrames[S.chevronOutlineSpriteIndex];
      const pose = { originX: T.half, originY: T.half, angleDeg };
      if (fill) drawSprite(bannerBatch, fill, { ...pose, x: at[0], y: at[1], color: LINEAR_STATUS_CHEVRON });
      if (outline) {
        drawSprite(bannerBatch, outline, {
          ...pose,
          x: at[0] + S.chevronOutlineShift[0] * turn,
          y: at[1] + S.chevronOutlineShift[1] * turn,
          color: LINEAR_WHITE,
        });
      }
    }
    const bannerInk = createTiltedGroup();
    bannerInk.position.x += bannerX;
    bannerInk.position.y += bannerY;
    bannerInk.renderOrder = SPRITES_ABOVE_SHAPES;
    addSpritesAbove(word, wordBatch, resolveTexture);
    bannerInk.add(word);
    addSpritesAbove(bannerInk, bannerBatch, resolveTexture);
    addTo(bannerInk, labels.text(ownerName, CAMP_COMMON.textStyles.list, C.statusCyan, S.playerName[0] + kick, S.playerName[1], { centred: true, slant: S.nameSlant }));
    addTo(bannerInk, labels.text(current.name, CAMP_COMMON.textStyles.list, C.black, S.personaName[0] + kick, S.personaName[1], { slant: S.nameSlant }));
    addTo(bannerInk, labels.letter('L', S.letterL, S.letterOutlinePx));
    addTo(bannerInk, labels.letter('R', S.letterR, S.letterOutlinePx));
    scenes.back.add(bannerInk);

    // Affinities: these sprites stay upright, only their row follows the slope.
    for (let i = 0; i < current.affinities.length; i += 1) {
      const group = Math.floor(i / S.orbGroup) > 0 ? 1 : 0;
      const x = S.orb[0] + i * S.orbStep[0] + group * S.orbGroupGap[0] + bannerX + kickX;
      const y = S.orb[1] + i * S.orbStep[1] + group * S.orbGroupGap[1] + bannerY + kickY;
      const marker = resolveAffinityMarker(current.affinities[i]);
      const orb = campFrames[S.affinityOrbBase + i];
      if (orb) {
        for (const [grow, isWhite] of marker.isWeak ? S.weakRings : S.orbHalo) {
          const ring = createMesh2D(
            createRingGeometry(0, 0, 0, 1, S.ringSegments),
            isWhite > 0 ? whiteMat : blueMat,
            x + orb.width * T.half,
            y + orb.height * T.half,
          );
          ring.scale.set(S.orbRadii[0] + grow, S.orbRadii[1] + grow, 1);
          ring.rotation.z = S.weakRingAngleDeg * DEG_TO_RAD;
          scenes.panels.add(ring);
        }
      }
      plain(sprBatch, S.affinityOrbBase + i, [x, y], LINEAR_WHITE);
      plain(sprBatch, marker.spriteIndex, [x + S.markerOffset[0], y + S.markerOffset[1]], LINEAR_WHITE);
    }

    // Skill box.
    const boxY = elapsed < S.boxWaitFrames ? meta.logicalHeight : S.boxOffsetY * boxAway;
    const [boxL, boxT, boxR, boxB] = S.box;
    const boxX = kick;
    scenes.panels.add(
      createMesh2D(createPersonaCapsuleGeometry(boxL + boxX, boxT + boxY, boxR - boxL, boxB - boxT, S.boxRadius, true), navyMat),
    );
    const slots = S.skillColsCount * S.skillRowsPerCol;
    for (let slot = 0; slot < slots; slot += 1) {
      const col = Math.floor(slot / S.skillRowsPerCol);
      const row = slot % S.skillRowsPerCol;
      const dx = col * S.stripeStepX + boxX;
      const dy = row * S.rowPitch + boxY;
      if ((col + row) % 2 === 0) {
        scenes.panels.add(
          createMesh2D(
            createPersonaCapsuleGeometry(S.stripe[0] + dx, S.stripe[1] + dy, S.stripeSize[0], S.stripeSize[1], S.stripeRadius, true),
            stripeMat,
          ),
        );
      }
      const skillId = current.skills[slot];
      if (!skillId) {
        plain(sprBatch, S.noneSpriteIndex, [S.none[0] - S.stripeStepX + dx, S.none[1] + dy], LINEAR_STATUS_NONE);
        continue;
      }
      const info = resolveSkillInfo(skillId);
      const icon = skillIconFrames[info.attrSpriteIndex];
      if (icon) {
        drawSprite(iconBatch, icon, { x: S.icon[0] + dx, y: S.icon[1] + dy, scaleX: S.iconScale, scaleY: S.iconScale, color: LINEAR_WHITE });
      }
      addTo(scenes.text, labels.text(info.name, S.skillNameStyle, C.white, S.skillName[0] + dx, S.skillName[1] + dy, { slant: S.nameSlant }));
    }

    plain(nextBatch, S.nextSkillSpriteIndex, S.nextSkill, LINEAR_STATUS_BLUE);
    if (current.nextSkill) {
      plain(nextBatch, S.lvSpriteIndex, S.nextLv, LINEAR_STATUS_CYAN);
      digits(nextBatch, String(current.nextSkill.level), S.nextDigits, LINEAR_STATUS_CYAN);
      plain(sprBatch, S.pillSpriteIndex, [S.nextPill[0] + boxX, S.nextPill[1] + boxY], LINEAR_STATUS_BLUE);
      const info = resolveSkillInfo(current.nextSkill.skillId);
      const icon = skillIconFrames[info.attrSpriteIndex];
      if (icon) {
        drawSprite(iconBatch, icon, { x: S.nextIcon[0] + boxX, y: S.nextIcon[1] + boxY, scaleX: S.iconScale, scaleY: S.iconScale, color: LINEAR_WHITE });
      }
      addTo(scenes.text, labels.text(info.name, S.nextNameStyle, C.statusCyan, S.nextName[0] + boxX, S.nextName[1] + boxY, { slant: S.nameSlant }));
    } else {
      plain(sprBatch, S.noneSpriteIndex, [S.nextNone[0] + boxX, S.nextNone[1] + boxY], LINEAR_STATUS_NONE);
    }
    const nextInk = createTiltedGroup();
    nextInk.position.x += boxX;
    nextInk.position.y += boxY;
    nextInk.add(nextBatch.buildMeshes(resolveTexture));
    scenes.text.add(nextInk, iconBatch.buildMeshes(resolveTexture));

    if (hasLaterSkills) {
      for (let i = 0; i < S.laterSkillMarks; i += 1) {
        const at = S.heartQuestions[1];
        const step = S.heartQuestions[1][0] - S.heartQuestions[0][0];
        plain(sprBatch, S.heartQuestionSpriteIndex, [at[0] - i * step + boxX, at[1] + boxY], LINEAR_STATUS_CYAN);
      }
    }
    if (current.conception > 0) {
      plain(sprBatch, S.heartSpriteIndex, [S.heart[0] + boxX, S.heart[1] + boxY], LINEAR_WHITE);
      if (current.level < current.baseLevel + S.heartMinLevelDelta) {
        for (const at of S.heartQuestions) plain(sprBatch, S.heartQuestionSpriteIndex, [at[0] + boxX, at[1] + boxY], LINEAR_STATUS_CYAN);
      }
    }

    // Five stats on their own sheet.
    const statSheet = createTiltedGroup();
    statSheet.position.y += boxY;
    const [panelL, panelT, panelR, panelB] = S.statPanel;
    statSheet.add(createMesh2D(createRectGeometry(panelL, panelT, panelR - panelL, panelB - panelT), statPanelMat));
    const bar = (x: number, y: number, length: number, mat: THREE.Material): void => {
      statSheet.add(createMesh2D(createSlantedRectGeometry(x - S.statBarSkew, y, length, S.statBarHeight, S.statBarSkew), mat));
    };
    for (let i = 0; i < S.statCount; i += 1) {
      const shown = shownStat(i, current.stats[i] ?? 1, clock);
      const labelAt = [S.statLabel[0] + i * S.statLabelStep[0], S.statLabel[1] + i * S.statLabelStep[1] + boxY];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, 1], [1, -1]] as const) {
        plain(sprBatch, S.statLabelBaseSprite + i, [labelAt[0] + dx * S.statLabelFillPx, labelAt[1] + dy * S.statLabelFillPx], LINEAR_STATUS_NAVY);
      }
      plain(sprBatch, S.statLabelBaseSprite + i, labelAt, LINEAR_STATUS_CYAN);
      const rowX = i * S.statRowStep[0];
      const rowY = i * S.statRowStep[1];
      digits(statBatch, String(shown), [S.statDigits[0] + rowX, S.statDigits[1] + rowY], LINEAR_WHITE);
      const x = S.statBar[0] + rowX;
      const y = S.statBar[1] + rowY;
      bar(x + S.statBarShadow[0], y + S.statBarShadow[1], S.statBarLength, barShadowMat);
      bar(x, y, S.statBarLength, trackMat);
      bar(x, y, S.statBarLength * Math.max(0, Math.min(1, shown / S.statMaxValue)), fillMat);
    }
    addSpritesAbove(statSheet, statBatch, resolveTexture);
    scenes.panels.add(statSheet);
    scenes.sprites.add(sprBatch.buildMeshes(resolveTexture));
  }

  return {
    draw,
    clear() {
      for (const batch of batches) batch.clear();
    },
    dispose() {
      for (const batch of batches) batch.dispose?.();
      for (const mat of materials) mat.dispose();
      labels.dispose();
    },
  };
}
