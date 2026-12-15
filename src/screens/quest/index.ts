import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import { createHitRegionRegistry, notifyHoverSelectionChange, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { layout, meta, plg, sprites } from '../../generated';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import { cssFontFamily } from '../../render/fontCss';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  guardPooledDispose,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { evaluateAnimFrames } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
  inferActionForXsxButtonIndex,
  registerKeyHelpHitRegion,
} from '../shared/keyhelp';
import {
  buildMissingPersonEntries,
  buildRequestEntries,
  formatQuestDetailContent,
  getQuestLayout,
  resolveQuestFontFamily,
  sortQuestEntries,
  type QuestListItem,
  type QuestSortMode,
  type QuestTab,
} from './data';

const QUEST_SUBSTATES = ['quest.requests', 'quest.missingPersons', 'quest.detail'] as const;
const ONE_FRAME_STEP = 1;
const MIN_SCALE = 1;
const ZERO_INDEX = 0;
const FULL_OPACITY = 1;

interface QuestSpriteTextEntry {
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;
  readonly width: number;
  readonly height: number;
}

function makeScreenMappedQuadGeometry(
  pts: readonly number[],
  logicalW: number,
  logicalH: number,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const [x0, y0, x1, y1, x2, y2, x3, y3] = pts;
  const positions = new Float32Array([
    x0, y0, 0,
    x1, y1, 0,
    x2, y2, 0,
    x3, y3, 0,
  ]);
  const uvs = new Float32Array([
    x0 / logicalW, 1 - y0 / logicalH,
    x1 / logicalW, 1 - y1 / logicalH,
    x2 / logicalW, 1 - y2 / logicalH,
    x3 / logicalW, 1 - y3 / logicalH,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}

function makeQuadPolygonGeometry(
  pts: readonly number[],
  topColor: RgbaTuple,
  bottomColor: RgbaTuple,
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const [x0, y0, x1, y1, x2, y2, x3, y3] = pts;
  const positions = new Float32Array([
    x0, y0, 0,
    x1, y1, 0,
    x2, y2, 0,
    x3, y3, 0,
  ]);
  const tc = new THREE.Color().setRGB(topColor[0], topColor[1], topColor[2], THREE.SRGBColorSpace);
  const bc = new THREE.Color().setRGB(bottomColor[0], bottomColor[1], bottomColor[2], THREE.SRGBColorSpace);
  const colors = new Float32Array([
    tc.r, tc.g, tc.b, topColor[3],
    tc.r, tc.g, tc.b, topColor[3],
    bc.r, bc.g, bc.b, bottomColor[3],
    bc.r, bc.g, bc.b, bottomColor[3],
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  return geom;
}

function makeSlantedRowQuad(
  x: number,
  y: number,
  w: number,
  h: number,
  slant: number,
  color: RgbaTuple,
): THREE.BufferGeometry {
  return makeQuadPolygonGeometry(
    [x, y, x + w, y, x + w + slant, y + h, x + slant, y + h],
    color,
    color,
  );
}

function createLinearColorMaterial(color: RgbaTuple): THREE.MeshBasicMaterial {
  const mat = createBasicMaterial2D({ opacity: color[3] });
  mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
  return mat;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  textStr: string,
  maxWidth: number,
): string[] {
  const paragraphs = textStr.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function createTopDownUnitQuad(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
    1, 1, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,
    1, 0,
    0, 1,
    1, 1,
  ]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  return geom;
}

class CanvasTextDrawer {
  private readonly cache = new Map<string, QuestSpriteTextEntry & { releaseMat: () => void }>();
  private readonly quad = createTopDownUnitQuad();
  private readonly releaseQuad = guardPooledDispose(this.quad);

  draw(
    scene: THREE.Scene,
    opts: {
      text: string;
      x: number;
      y: number;
      fontSize: number;
      lineHeight: number;
      maxWidth: number;
      color: RgbaTuple;
      bold?: boolean;
      italic?: boolean;
      alpha?: number;
    },
  ): void {
    const trimmed = opts.text.trim();
    if (!trimmed || typeof document === 'undefined') return;
    const key = `${trimmed}|${opts.fontSize}|${opts.maxWidth}|${opts.lineHeight}|${opts.color.join(',')}|${opts.bold ? 1 : 0}|${opts.italic ? 1 : 0}`;
    let entry = this.cache.get(key);
    if (!entry) {
      entry = this.renderEntry(
        trimmed,
        opts.fontSize,
        opts.lineHeight,
        opts.maxWidth,
        opts.color,
        Boolean(opts.bold),
        Boolean(opts.italic),
      );
      this.cache.set(key, entry);
    }
    if (!entry) return;
    entry.material.opacity = opts.alpha ?? FULL_OPACITY;
    const mesh = createMesh2D(this.quad, entry.material, opts.x, opts.y, 0);
    mesh.scale.set(entry.width, entry.height, 1);
    scene.add(mesh);
  }

  private renderEntry(
    textStr: string,
    fontSize: number,
    lineHeight: number,
    maxWidth: number,
    color: RgbaTuple,
    bold: boolean,
    italic: boolean,
  ): QuestSpriteTextEntry & { releaseMat: () => void } {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const family = resolveQuestFontFamily();
    const stylePrefix = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}`;
    const fontSpec = `${stylePrefix}${fontSize}px ${cssFontFamily(family)}`;
    if (!ctx) {
      const fallbackTex = new THREE.CanvasTexture(canvas);
      const fallbackMat = createBasicMaterial2D({ map: fallbackTex, opacity: FULL_OPACITY });
      return {
        texture: fallbackTex,
        material: fallbackMat,
        releaseMat: guardPooledDispose(fallbackMat),
        width: 1,
        height: 1,
      };
    }
    ctx.font = fontSpec;
    const lines = wrapTextLines(ctx, textStr, maxWidth);
    const pad = getQuestLayout().detail.padPx;
    let measuredW = 1;
    for (const ln of lines) {
      measuredW = Math.max(measuredW, Math.ceil(ctx.measureText(ln).width));
    }
    const w = Math.min(maxWidth + pad * 2, measuredW + pad * 2);
    const h = Math.max(lineHeight + pad * 2, lines.length * lineHeight + pad * 2);
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.font = fontSpec;
    ctx.textBaseline = 'top';
    ctx.fillStyle = rgbTupleToStyle(color);
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], pad, pad + i * lineHeight);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    tex.needsUpdate = true;
    const mat = createBasicMaterial2D({ map: tex, opacity: FULL_OPACITY });
    return { texture: tex, material: mat, releaseMat: guardPooledDispose(mat), width: w, height: h };
  }

  dispose(): void {
    for (const entry of this.cache.values()) {
      entry.releaseMat();
      entry.texture.dispose();
    }
    this.cache.clear();
    this.releaseQuad();
  }
}

function getCampSprite(idx: number): SpriteDef | undefined {
  const arr = sprites.SPR_UI_Camp.frames['0'];
  return idx >= 0 && idx < arr.length ? arr[idx] : undefined;
}

function getKeyHelpLabelSprite(idx: number): SpriteDef | undefined {
  const arr = sprites.SPR_UI_Keyhelp_Camp.frames['0'];
  return idx >= 0 && idx < arr.length ? arr[idx] : undefined;
}

function getButtonSprite(idx: number): SpriteDef | undefined {
  return getPlatformButtonSprite(idx);
}

function drawStatusPill(
  batch: SpriteBatch,
  item: QuestListItem,
  selected: boolean,
  x: number,
  y: number,
): void {
  const m = getQuestLayout();
  const s = m.sprites;
  const c = m.colors;
  const scale = m.list.statusScale;

  if (item.kind === 'requests') {
    const solidSpr = getCampSprite(s.statusSolid);
    const labelIdxMap: Record<string, number> = {
      QUEST_AVAILABLE: s.statusAvailable,
      QUEST_IN_PROGRESS: s.statusInProgress,
      QUEST_REPORT: s.statusReport,
      QUEST_DONE: s.statusDone,
      QUEST_EXPIRED: s.statusExpired,
    };
    const pillColorMap: Record<string, RgbaTuple> = {
      QUEST_AVAILABLE: c.pillAvailableGreen,
      QUEST_IN_PROGRESS: c.pillCyan,
      QUEST_REPORT: c.pillReportGold,
      QUEST_DONE: c.pillDoneGrey,
      QUEST_EXPIRED: c.pillExpiredRed,
    };
    const pillTint = selected ? c.pillDarkBg : (pillColorMap[item.statusId] ?? c.pillCyan);
    const txtTint = selected ? c.white : c.pillCyanText;
    if (solidSpr) {
      drawSprite(batch, solidSpr, { x, y, scaleX: scale, scaleY: scale, color: pillTint });
    }
    const labelSpr = getCampSprite(labelIdxMap[item.statusId] ?? s.statusInProgress);
    if (labelSpr) {
      drawSprite(batch, labelSpr, { x, y, scaleX: scale, scaleY: scale, color: txtTint });
    }
    return;
  }

  const outlineSpr = getCampSprite(s.statusOutline);
  const labelIdxMap: Record<string, number> = {
    MISSING_SEARCHING: s.statusSearching,
    MISSING_RESCUED: s.statusRescued,
    MISSING_DISCONTINUED: s.statusDiscontinued,
    MISSING_UNKNOWN: s.statusUnknown,
  };
  const tint = selected ? c.rowSelectedText : c.rowUnselectedMissingText;
  if (outlineSpr) {
    drawSprite(batch, outlineSpr, { x, y, scaleX: scale, scaleY: scale, color: tint });
  }
  const labelSpr = getCampSprite(labelIdxMap[item.statusId] ?? s.statusRescued);
  if (labelSpr) {
    drawSprite(batch, labelSpr, { x, y, scaleX: scale, scaleY: scale, color: tint });
  }
}

function drawQuestNumber(
  batch: SpriteBatch,
  questNo: number,
  rightX: number,
  y: number,
  color: RgbaTuple,
): void {
  const m = getQuestLayout();
  const digits = String(Math.max(0, questNo));
  let curX = rightX;
  for (let i = digits.length - 1; i >= 0; i--) {
    const d = Number(digits[i]);
    const spr = getCampSprite(m.sprites.digitSlantBase + d);
    curX -= m.list.noDigitSpacing;
    if (spr) {
      drawSprite(batch, spr, {
        x: curX,
        y,
        scaleX: m.list.noDigitScale,
        scaleY: m.list.noDigitScale,
        color,
      });
    }
  }
}

function drawDeadline(
  batch: SpriteBatch,
  month: number,
  day: number,
  centerX: number,
  y: number,
  color: RgbaTuple,
): void {
  const m = getQuestLayout();
  if (month <= 0 || day <= 0) {
    const dashSpr = getCampSprite(m.sprites.dash);
    if (dashSpr) {
      const w = dashSpr.width * m.list.deadlineScale;
      drawSprite(batch, dashSpr, {
        x: centerX - w * m.constants.half,
        y,
        scaleX: m.list.deadlineScale,
        scaleY: m.list.deadlineScale,
        color,
      });
    }
    return;
  }

  const monthSpr = getCampSprite(m.sprites.monthBase + (month - 1));
  const dayStr = String(day);
  const totalW = m.list.monthWidth + dayStr.length * m.list.digitWidth;
  let curX = centerX - totalW * m.constants.half;
  if (monthSpr) {
    drawSprite(batch, monthSpr, {
      x: curX,
      y,
      scaleX: m.list.deadlineScale,
      scaleY: m.list.deadlineScale,
      color,
    });
  }
  curX += m.list.monthWidth;
  for (let i = 0; i < dayStr.length; i++) {
    const d = Number(dayStr[i]);
    const digitSpr = getCampSprite(m.sprites.digitBoldBase + d);
    if (digitSpr) {
      drawSprite(batch, digitSpr, {
        x: curX,
        y,
        scaleX: m.list.deadlineScale,
        scaleY: m.list.deadlineScale,
        color,
      });
    }
    curX += m.list.digitWidth;
  }
}

function drawQuestKeyHelpRow(
  batch: SpriteBatch,
  tab: QuestTab,
  sortMode: QuestSortMode,
  detailOpen: boolean,
): void {
  const m = getQuestLayout();
  const s = m.sprites;
  const g = m.guide;
  const white = m.colors.white;
  const sortLabelIdx = sortMode === 'no' ? s.khSortNo : s.khSortStatus;

  const pairs: Array<{ btn: number; lbl: number }> = detailOpen
    ? [{ btn: s.btnA, lbl: s.khClose }]
    : tab === 'requests'
      ? [
          { btn: s.btnRT, lbl: sortLabelIdx },
          { btn: s.btnY, lbl: s.khInfo },
          { btn: s.btnA, lbl: s.khBack },
        ]
      : [
          { btn: s.btnY, lbl: s.khInfo },
          { btn: s.btnA, lbl: s.khBack },
          { btn: s.btnRT, lbl: sortLabelIdx },
        ];

  const resolved = pairs
    .map((p) => ({
      btnId: p.btn,
      btnSpr: getButtonSprite(p.btn),
      lblSpr: getKeyHelpLabelSprite(p.lbl),
    }))
    .filter(
      (p): p is { btnId: number; btnSpr: SpriteDef; lblSpr: SpriteDef } =>
        Boolean(p.btnSpr && p.lblSpr),
    );

  let totalW = 0;
  for (let i = 0; i < resolved.length; i++) {
    totalW +=
      resolved[i].btnSpr.width * g.buttonScale +
      g.gapButtonToLabel +
      resolved[i].lblSpr.width * g.labelScale;
    if (i > 0) totalW += g.gapBetweenEntries;
  }

  clearKeyHelpHitRegions();
  let curX = g.keyhelpRightX - totalW;
  for (const item of resolved) {
    const btnW = item.btnSpr.width * g.buttonScale;
    const lblW = item.lblSpr.width * g.labelScale;
    const btnH = item.btnSpr.height * g.buttonScale;
    const lblH = item.lblSpr.height * g.labelScale;
    const btnY = g.keyhelpY + (lblH - btnH) * m.constants.half;
    registerKeyHelpHitRegion(
      curX,
      g.keyhelpY,
      btnW + g.gapButtonToLabel + lblW,
      Math.max(btnH, lblH),
      inferActionForXsxButtonIndex(item.btnId),
    );
    drawSprite(batch, item.btnSpr, {
      x: curX,
      y: btnY,
      scaleX: g.buttonScale,
      scaleY: g.buttonScale,
      color: white,
    });
    curX += btnW + g.gapButtonToLabel;
    drawSprite(batch, item.lblSpr, {
      x: curX,
      y: g.keyhelpY,
      scaleX: g.labelScale,
      scaleY: g.labelScale,
      color: white,
    });
    curX += lblW + g.gapBetweenEntries;
  }
}

export interface QuestDebugState {
  readonly activeTab: QuestTab;
  readonly sortMode: QuestSortMode;
  readonly cursorIndex: number;
  readonly scrollOffset: number;
  readonly detailOpen: boolean;
  readonly detailSourceTab: QuestTab;
  readonly requestCount: number;
  readonly missingCount: number;
  readonly selectedQuestId: string | null;
}

export interface QuestScreenModule extends ScreenModule {
  getDebugState(): QuestDebugState;
}

function collectQuestTextureUrls(): string[] {
  const m = getQuestLayout();
  const urls = new Set<string>();
  const s = m.sprites;
  const campIds = [
    s.tabBgPill,
    s.tabActivePill,
    s.tabRequestsLabel,
    s.tabMissingLabel,
    s.tabChevron,
    s.colNo,
    s.colQuest,
    s.colName,
    s.colDeadline,
    s.colStatus,
    s.sortTriangle,
    s.sortLabel,
    s.newBadge,
    s.unknownTitle,
    s.unknownName,
    s.dash,
    s.dashedLine,
    s.statusAvailable,
    s.statusInProgress,
    s.statusReport,
    s.statusDone,
    s.statusExpired,
    s.statusSearching,
    s.statusRescued,
    s.statusDiscontinued,
    s.statusUnknown,
    s.statusOutline,
    s.statusSolid,
    s.bulletDot,
    s.taskHeading,
    s.lastSightedHeading,
    s.requestDetailsHeading,
    s.profileHeading,
    s.nameChip,
    s.sexChip,
    s.ageChip,
    s.jobChip,
    s.chipPill,
    s.rewardTriangle,
    s.earnedBadge,
    s.difficultyLabel,
    s.policeLogo,
    s.gridTex,
    s.guideLabel,
    s.guideLine,
    s.promptRequests,
    s.promptMissing,
    s.slashSlant,
  ];
  for (let i = 0; i < m.constants.dateDivider + 2; i++) {
    campIds.push(s.monthBase + i);
  }
  for (let i = 0; i < m.constants.dateDivider; i++) {
    campIds.push(s.digitBoldBase + i);
    campIds.push(s.digitSlantBase + i);
  }
  for (const id of campIds) {
    const fr = getCampSprite(id);
    if (fr) urls.add(fr.texture);
  }
  for (const id of [s.khSortNo, s.khSortStatus, s.khInfo, s.khBack, s.khClose]) {
    const fr = getKeyHelpLabelSprite(id);
    if (fr) urls.add(fr.texture);
  }
  for (const u of getKeyHelpTextureUrls()) {
    urls.add(u);
  }
  return [...urls];
}

export function createQuestScreen(): QuestScreenModule {
  let appRef: P3RApp | null = null;
  let preloaded = false;
  let disposed = false;

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;
  let currentHeroAnim = '';
  let enterFrame = 0;
  let tabChangeFrame = 0;
  let cursorAnimFrame = 0;

  let activeTab: QuestTab = 'requests';
  let sortMode: QuestSortMode = 'no';
  let requestsCursor = 0;
  let missingCursor = 0;
  let requestsScroll = 0;
  let missingScroll = 0;
  let detailOpen = false;
  let detailSourceTab: QuestTab = 'requests';
  let lastSteadyUiKey = '';

  let baseRequests: QuestListItem[] = buildRequestEntries();
  let baseMissing: QuestListItem[] = buildMissingPersonEntries();
  let sortedRequests: QuestListItem[] = sortQuestEntries(baseRequests, sortMode);
  let sortedMissing: QuestListItem[] = sortQuestEntries(baseMissing, sortMode);

  const textures = new Map<string, THREE.Texture>();
  const batch: SpriteBatch = createSpriteBatch();
  const textDrawer = new CanvasTextDrawer();

  let silhouetteScene: THREE.Scene | null = null;
  let silhouetteMat: THREE.ShaderMaterial | null = null;
  let heroScene: THREE.Scene | null = null;
  let heroMat: THREE.MeshBasicMaterial | null = null;
  let boardScene: THREE.Scene | null = null;
  let reqBoardMesh: THREE.Mesh | null = null;
  let misBoardMesh: THREE.Mesh | null = null;
  let highlightScene: THREE.Scene | null = null;
  let uiScene: THREE.Scene | null = null;
  let textScene: THREE.Scene | null = null;
  let detailScene: THREE.Scene | null = null;
  let detailLayer: LayerDef | null = null;
  let spriteMaterialCache = new Map<string, THREE.Material>();

  function getActiveList(): QuestListItem[] {
    return activeTab === 'requests' ? sortedRequests : sortedMissing;
  }

  function getActiveCursor(): number {
    return activeTab === 'requests' ? requestsCursor : missingCursor;
  }

  function setActiveCursor(val: number): void {
    const list = getActiveList();
    if (list.length === 0) return;
    const next = ((val % list.length) + list.length) % list.length;
    const vis = getQuestLayout().list.visibleRows;
    if (activeTab === 'requests') {
      requestsCursor = next;
      if (next < requestsScroll) requestsScroll = next;
      else if (next >= requestsScroll + vis) requestsScroll = next - vis + 1;
    } else {
      missingCursor = next;
      if (next < missingScroll) missingScroll = next;
      else if (next >= missingScroll + vis) missingScroll = next - vis + 1;
    }
  }

  function syncFromFsm(): void {
    const sub = appRef?.fsm.state().subStateId;
    if (sub === 'quest.requests') {
      activeTab = 'requests';
      detailSourceTab = 'requests';
      detailOpen = false;
    } else if (sub === 'quest.missingPersons') {
      activeTab = 'missingPersons';
      detailSourceTab = 'missingPersons';
      detailOpen = false;
    } else if (sub === 'quest.detail') {
      if (!detailOpen) {
        detailSourceTab = activeTab;
        const curItem = getActiveList()[getActiveCursor()];
        if (curItem && curItem.kind === 'missingPersons') {
          curItem.isNew = false;
        }
      }
      activeTab = detailSourceTab;
      detailOpen = true;
    }
  }

  function rebuildSortedLists(): void {
    sortedRequests = sortQuestEntries(baseRequests, sortMode);
    sortedMissing = sortQuestEntries(baseMissing, sortMode);
    requestsCursor = Math.min(requestsCursor, Math.max(0, sortedRequests.length - 1));
    missingCursor = Math.min(missingCursor, Math.max(0, sortedMissing.length - 1));
    requestsScroll = 0;
    missingScroll = 0;
  }

  function clearSceneGroup(scene: THREE.Scene | null): void {
    if (!scene) return;
    while (scene.children.length > 0) {
      scene.remove(scene.children[0]);
    }
  }

  function setupRenderObjects(): void {
    if (!appRef || silhouetteScene) return;
    const m = getQuestLayout();

    silhouetteScene = create2DScene('quest-silhouette');
    const silGeom = makeScreenMappedQuadGeometry(
      m.board.darkBoardQuad,
      meta.logicalWidth,
      meta.logicalHeight,
    );
    silhouetteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: null },
        uColor: {
          value: new THREE.Vector4(
            m.colors.silhouetteDark[0],
            m.colors.silhouetteDark[1],
            m.colors.silhouetteDark[2],
            m.colors.silhouetteDark[3],
          ),
        },
        uUvScale: { value: 1 / m.hero.silScale },
        uUvOffset: {
          value: new THREE.Vector2(
            -m.hero.silOffsetX / meta.logicalWidth,
            m.hero.silOffsetY / meta.logicalHeight,
          ),
        },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uTex;',
        'uniform vec4 uColor;',
        'uniform float uUvScale;',
        'uniform vec2 uUvOffset;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 sampleUv = (vUv + uUvOffset - 0.5) * uUvScale + 0.5;',
        '  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) discard;',
        '  float a = texture2D(uTex, sampleUv).a;',
        '  gl_FragColor = vec4(uColor.rgb, uColor.a * a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    silhouetteScene.add(createMesh2D(silGeom, silhouetteMat, 0, 0, 0));

    heroScene = create2DScene('quest-hero');
    heroMat = createBasicMaterial2D({ opacity: FULL_OPACITY });
    const heroQuadGeom = createFullscreenQuadGeometry(meta.logicalWidth, meta.logicalHeight);
    heroScene.add(createMesh2D(heroQuadGeom, heroMat, 0, 0, 0));

    boardScene = create2DScene('quest-board');
    const topWedgeMesh = new THREE.Mesh(
      makeQuadPolygonGeometry(m.board.topWhiteWedge, m.colors.topWedge, m.colors.topWedge),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    boardScene.add(topWedgeMesh);

    const questShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === m.watermark.plgName);
    if (questShape) {
      const plgMat = createPlgMaterial(m.colors.plgWatermark[3]);
      plgMat.color.setRGB(
        m.colors.plgWatermark[0],
        m.colors.plgWatermark[1],
        m.colors.plgWatermark[2],
        THREE.SRGBColorSpace,
      );
      const plgMesh = createMesh2D(
        buildPlgMesh(questShape),
        plgMat,
        m.watermark.x,
        m.watermark.y,
        0,
      );
      plgMesh.scale.set(m.watermark.scaleX, m.watermark.scaleY, 1);
      plgMesh.rotation.z = m.watermark.angleDeg * m.constants.degToRad;
      boardScene.add(plgMesh);
    }

    const borderMesh = new THREE.Mesh(
      makeQuadPolygonGeometry(
        m.board.whiteBorderQuad,
        m.colors.boardBorderWhite,
        m.colors.boardBorderWhite,
      ),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    boardScene.add(borderMesh);

    const reqMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    reqBoardMesh = new THREE.Mesh(
      makeQuadPolygonGeometry(
        m.board.darkBoardQuad,
        m.colors.boardBgRequestsTop,
        m.colors.boardBgRequestsBottom,
      ),
      reqMat,
    );
    boardScene.add(reqBoardMesh);

    const misMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    misBoardMesh = new THREE.Mesh(
      makeQuadPolygonGeometry(
        m.board.darkBoardQuad,
        m.colors.boardBgMissingTop,
        m.colors.boardBgMissingBottom,
      ),
      misMat,
    );
    boardScene.add(misBoardMesh);

    highlightScene = create2DScene('quest-highlight');
    uiScene = create2DScene('quest-ui');
    textScene = create2DScene('quest-text');
    detailScene = create2DScene('quest-detail');

    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Quest',
        waterLightPrefix: 'UIM_UI_Camp_Quest_WaterLight',
        hologramRowKey: 'Quest',
      });
    }
    if (!compositor) {
      detailLayer = {
        id: 'quest-detail',
        target: null,
        visible: false,
        scene: detailScene,
        camera: cam,
        blendMode: 'normal',
      };
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        {
          id: 'quest-hero',
          target: null,
          scene: heroScene,
          camera: cam,
          blendMode: 'normal',
          render: (ctx) => {
            if (!charaStage) return;
            charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
            charaStage.setBackdropOffsetPx(0, 0);
            const charaTex = charaStage.render(ctx.frame);
            if (silhouetteMat) silhouetteMat.uniforms.uTex.value = charaTex;
            if (heroMat) {
              heroMat.map = charaTex;
              heroMat.needsUpdate = true;
            }
          },
        },
        { id: 'quest-board', target: null, scene: boardScene, camera: cam, blendMode: 'normal' },
        { id: 'quest-silhouette', target: null, scene: silhouetteScene, camera: cam, blendMode: 'normal' },
        { id: 'quest-highlight', target: null, scene: highlightScene, camera: cam, blendMode: 'normal' },
        { id: 'quest-ui', target: null, scene: uiScene, camera: cam, blendMode: 'normal' },
        { id: 'quest-text', target: null, scene: textScene, camera: cam, blendMode: 'normal' },
        detailLayer,
      ];
      // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
      layers.push(...backdrop.buildHologramLayers(cam));
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function renderDetailOverlay(item: QuestListItem | undefined, frame: number): void {
    if (!detailScene || !detailOpen || !item) return;
    const m = getQuestLayout();
    const d = m.detail;
    const c = m.colors;
    const s = m.sprites;
    const alpha = evaluateAnimFrames(
      'CurveUp2',
      frame - tabChangeFrame,
      0,
      m.timing.detailInFrame,
    );
    const dimGeom = createFullscreenQuadGeometry(meta.logicalWidth, meta.logicalHeight);
    const dimMat = createLinearColorMaterial([
      c.detailBackdrop[0],
      c.detailBackdrop[1],
      c.detailBackdrop[2],
      c.detailBackdrop[3] * alpha,
    ]);
    detailScene.add(createMesh2D(dimGeom, dimMat, 0, 0, 0));

    const cardGeom = makeSlantedRowQuad(
      d.cardX,
      d.cardY,
      d.cardW,
      d.cardH,
      m.list.rowSlantWidth * 2,
      c.detailCardBg,
    );
    const cardMesh = new THREE.Mesh(
      cardGeom,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: alpha,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    detailScene.add(cardMesh);

    const headingSpr = getCampSprite(
      item.kind === 'requests' ? s.requestDetailsHeading : s.profileHeading,
    );
    if (headingSpr) {
      drawSprite(batch, headingSpr, {
        x: d.cardX + d.padding,
        y: d.cardY + d.headingOffsetY,
        scaleX: 1,
        scaleY: 1,
        color: c.headingCyan,
      });
    }

    const detailCopy = formatQuestDetailContent(item);
    const contentMaxW = d.cardW - d.padding * 2;

    textDrawer.draw(detailScene, {
      text: detailCopy.title,
      x: d.cardX + d.padding,
      y: d.cardY + d.titleOffsetY,
      fontSize: d.titleFontSize,
      lineHeight: d.titleFontSize,
      maxWidth: contentMaxW,
      color: c.white,
      bold: true,
      alpha,
    });

    textDrawer.draw(detailScene, {
      text: detailCopy.metaLine,
      x: d.cardX + d.padding,
      y: d.cardY + d.metaOffsetY,
      fontSize: d.metaFontSize,
      lineHeight: d.metaFontSize,
      maxWidth: contentMaxW,
      color: c.detailAccentCyan,
      alpha,
    });

    textDrawer.draw(detailScene, {
      text: detailCopy.body,
      x: d.cardX + d.padding,
      y: d.cardY + d.bodyOffsetY,
      fontSize: d.bodyFontSize,
      lineHeight: m.lowerPanel.lineHeight,
      maxWidth: contentMaxW,
      color: c.white,
      alpha,
    });

    if (detailCopy.reward) {
      textDrawer.draw(detailScene, {
        text: detailCopy.reward,
        x: d.cardX + d.padding,
        y: d.cardY + d.rewardOffsetY,
        fontSize: d.bodyFontSize,
        lineHeight: m.lowerPanel.lineHeight,
        maxWidth: contentMaxW,
        color: c.detailAccentCyan,
        alpha,
      });
    }

    if (item.kind === 'requests') {
      const diffSpr = getCampSprite(s.difficultyLabel);
      if (diffSpr) {
        drawSprite(batch, diffSpr, {
          x: d.cardX + d.padding,
          y: d.starY,
          scaleX: 1,
          scaleY: 1,
          color: c.headingCyan,
        });
      }
    } else {
      const policeSpr = getCampSprite(s.policeLogo);
      if (policeSpr) {
        drawSprite(batch, policeSpr, {
          x: d.cardX + d.cardW - policeSpr.width - d.padding,
          y: d.cardY + d.padding,
          scaleX: m.constants.half,
          scaleY: m.constants.half,
          color: c.white,
        });
      }
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    syncFromFsm();
    hitRegions.clear();
    const q = getQuestLayout();

    if (detailOpen) {
      hitRegions.addRect('quest-detail-close', 0, 0, meta.logicalWidth, meta.logicalHeight, {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'cancel', frame);
          return true;
        },
      });
      return;
    }

    const tabH = q.list.rowHeight * 2;
    hitRegions.addRect(
      'quest-tab-prev',
      q.tabs.chevronLeftX,
      q.tabs.centerY - q.list.rowHeight,
      q.tabs.centerX - q.tabs.chevronLeftX,
      tabH,
      {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'prevTab', frame);
          return true;
        },
      },
    );
    hitRegions.addRect(
      'quest-tab-next',
      q.tabs.centerX,
      q.tabs.centerY - q.list.rowHeight,
      q.tabs.chevronRightX - q.tabs.centerX + q.list.rowHeight,
      tabH,
      {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'nextTab', frame);
          return true;
        },
      },
    );

    hitRegions.addRect(
      'quest-sort',
      q.list.headerStatusX,
      q.list.sortTriY - q.detail.padPx * 2,
      q.list.rowRightX - q.list.headerStatusX,
      q.list.firstRowY - q.list.sortTriY,
      {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'option', frame);
          return true;
        },
      },
    );

    const list = getActiveList();
    const scroll = activeTab === 'requests' ? requestsScroll : missingScroll;
    const visCount = Math.min(q.list.visibleRows, Math.max(0, list.length - scroll));
    const rowW = q.list.rowRightX - q.list.rowLeftX;
    for (let r = 0; r < visCount; r += 1) {
      const idx = scroll + r;
      const ry = q.list.firstRowY + r * q.list.rowPitch;
      hitRegions.addRect(`quest-row-${r}`, q.list.rowLeftX, ry, rowW, q.list.rowHeight, {
        onHover: () => {
          if (getActiveCursor() !== idx) {
            setActiveCursor(idx);
            cursorAnimFrame = frame;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          setActiveCursor(idx);
          cursorAnimFrame = frame;
          triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
          return true;
        },
      });
    }
  }

  const selfApi = {
    id: 'quest',
    subStates: QUEST_SUBSTATES,

    setContext(app: P3RApp): void {
      appRef = app;
    },

    onPointer(ev: PointerInput, frame: number): boolean {
      syncHitRegions(frame);
      return hitRegions.handlePointer(ev, frame);
    },

    async preload(_subStateId: SubStateId): Promise<void> {
      if (preloaded || !appRef) return;
      preloaded = true;
      setupRenderObjects();
      if (backdrop) {
        await backdrop.preload();
      }

      const urls = collectQuestTextureUrls();
      await Promise.all([
        loadBootFonts(),
        ...urls.map(async (url) => {
          if (textures.has(url)) return;
          try {
            const img = await loadTextureImage(url);
            if (img) textures.set(url, createImageTexture(img));
          } catch {
            // Optional sheet not available in test environment
          }
        }),
      ]);

      charaStage = createCharaStage(appRef.renderer, 'quest');
      await charaStage.setCharacter('PC0051');
      const m = getQuestLayout();
      currentHeroAnim = m.hero.animIn;
      await charaStage.play(currentHeroAnim, enterFrame);
    },

    enter(from: MenuState, frame: number): void {
      enterFrame = frame;
      tabChangeFrame = frame;
      cursorAnimFrame = frame;
      if (from.screenId === 'root') {
        baseRequests = buildRequestEntries();
        baseMissing = buildMissingPersonEntries();
        sortMode = 'no';
        requestsCursor = 0;
        missingCursor = 0;
        requestsScroll = 0;
        missingScroll = 0;
        detailOpen = false;
        activeTab = 'requests';
        detailSourceTab = 'requests';
        rebuildSortedLists();
      } else if (from.subStateId === 'quest.missingPersons') {
        activeTab = 'missingPersons';
        detailSourceTab = 'missingPersons';
      } else if (from.subStateId === 'quest.requests') {
        activeTab = 'requests';
        detailSourceTab = 'requests';
      }
      syncFromFsm();
      if (charaStage) {
        const anim = getQuestLayout().hero.animIn;
        currentHeroAnim = anim;
        void charaStage.play(anim, frame);
      }
    },

    exit(_to: MenuState, _frame: number): void {
      detailOpen = false;
    },

    reset(): void {
      hitRegions.clear();
      baseRequests = buildRequestEntries();
      baseMissing = buildMissingPersonEntries();
      sortMode = 'no';
      requestsCursor = 0;
      missingCursor = 0;
      requestsScroll = 0;
      missingScroll = 0;
      detailOpen = false;
      activeTab = 'requests';
      detailSourceTab = 'requests';
      lastSteadyUiKey = '';
      rebuildSortedLists();
    },

    onAction(action: Action, frame: number): boolean {
      syncFromFsm();
      const list = getActiveList();

      if (action === 'down' || action === 'up') {
        if (detailOpen || list.length === 0) return true;
        const curIdx = getActiveCursor();
        const prevItem = list[curIdx];
        if (prevItem && prevItem.kind === 'missingPersons') {
          prevItem.isNew = false;
        }
        const delta = action === 'down' ? ONE_FRAME_STEP : -ONE_FRAME_STEP;
        setActiveCursor(curIdx + delta);
        cursorAnimFrame = frame;
        return true;
      }

      if (
        action === 'sort' ||
        action === 'subAction' ||
        action === 'pageDown' ||
        action === 'prevSubTab' ||
        action === 'nextSubTab' ||
        action === 'option'
      ) {
        if (detailOpen) return true;
        sortMode = sortMode === 'no' ? 'status' : 'no';
        rebuildSortedLists();
        cursorAnimFrame = frame;
        return true;
      }

      if (action === 'nextTab' || action === 'prevTab') {
        if (detailOpen) return true;
        activeTab = action === 'nextTab' ? 'missingPersons' : 'requests';
        detailSourceTab = activeTab;
        tabChangeFrame = frame;
        return false;
      }

      if (action === 'detail' || action === 'confirm') {
        if (detailOpen) return true;
        detailSourceTab = activeTab;
        const curItem = list[getActiveCursor()];
        if (curItem && curItem.kind === 'missingPersons') {
          curItem.isNew = false;
        }
        detailOpen = true;
        tabChangeFrame = frame;
        if (action === 'confirm' && appRef?.fsm) {
          appRef.fsm.setState('quest.detail', frame);
          return true;
        }
        return false;
      }

      if (action === 'cancel') {
        if (detailOpen) {
          const restoreMissing =
            activeTab === 'missingPersons' || detailSourceTab === 'missingPersons';
          detailOpen = false;
          tabChangeFrame = frame;
          if (restoreMissing) {
            activeTab = 'missingPersons';
            detailSourceTab = 'missingPersons';
            if (appRef?.fsm) {
              appRef.fsm.setState('quest.missingPersons', frame);
            }
            return true;
          }
          return !appRef;
        }
        return false;
      }

      return false;
    },

    render(frame: number): void {
      if (disposed || !appRef) return;
      syncFromFsm();
      setupRenderObjects();

      const m = getQuestLayout();
      const s = m.sprites;
      const c = m.colors;

      if (charaStage) {
        const elapsed = frame - enterFrame;
        const wantedAnim =
          elapsed >= m.hero.animInFrames ? m.hero.animLoop : m.hero.animIn;
        const animStart =
          elapsed >= m.hero.animInFrames
            ? enterFrame + m.hero.animInFrames
            : enterFrame;
        if (wantedAnim !== currentHeroAnim) {
          currentHeroAnim = wantedAnim;
          void charaStage.play(wantedAnim, animStart);
        }
      }

      if (reqBoardMesh && misBoardMesh) {
        reqBoardMesh.visible = activeTab === 'requests';
        misBoardMesh.visible = activeTab === 'missingPersons';
      }

      const list = getActiveList();
      const cursorIdx = getActiveCursor();
      const scrollIdx = activeTab === 'requests' ? requestsScroll : missingScroll;
      const selectedItem = list[cursorIdx];
      const settleFrames = m.hero.animInFrames;
      const isSettled =
        frame - enterFrame > settleFrames &&
        frame - tabChangeFrame > settleFrames &&
        frame - cursorAnimFrame > settleFrames;
      const uiKey = `${activeTab}|${sortMode}|${cursorIdx}|${scrollIdx}|${detailOpen ? 1 : 0}|${selectedItem?.isNew ? 1 : 0}|${getKeyHelpGlyphPlatform()}`;
      if (isSettled && uiKey === lastSteadyUiKey) {
        backdrop?.update(frame, enterFrame);
        if (detailLayer) detailLayer.visible = detailOpen;
        compositor?.render(frame);
        return;
      }
      lastSteadyUiKey = isSettled ? uiKey : '';

      clearSceneGroup(highlightScene);
      clearSceneGroup(uiScene);
      clearSceneGroup(textScene);
      clearSceneGroup(detailScene);
      batch.clear();

      // Grid overlay
      const gridSpr = getCampSprite(s.gridTex);
      if (gridSpr) {
        drawSprite(batch, gridSpr, {
          x: m.board.gridX,
          y: m.board.gridY,
          scaleX: m.board.gridScaleX,
          scaleY: m.board.gridScaleY,
          color: c.gridOverlay,
        });
      }

      // Tab bar
      const chevSpr = getCampSprite(s.tabChevron);
      if (chevSpr) {
        const cy = m.tabs.centerY - chevSpr.height * m.tabs.chevronScale * m.constants.half;
        drawSprite(batch, chevSpr, {
          x: m.tabs.chevronLeftX,
          y: cy,
          scaleX: m.tabs.chevronScale,
          scaleY: m.tabs.chevronScale,
          color: c.tabChevronRed,
        });
        drawSprite(batch, chevSpr, {
          x: m.tabs.chevronRightX + chevSpr.width * m.tabs.chevronScale,
          y: cy,
          scaleX: -m.tabs.chevronScale,
          scaleY: m.tabs.chevronScale,
          color: c.tabChevronRed,
        });
      }
      const lbSpr = getButtonSprite(s.btnLB);
      if (lbSpr) {
        drawSprite(batch, lbSpr, {
          x: m.tabs.bumperLeftX - lbSpr.width * m.tabs.bumperScale * m.constants.half,
          y: m.tabs.centerY - lbSpr.height * m.tabs.bumperScale * m.constants.half,
          scaleX: m.tabs.bumperScale,
          scaleY: m.tabs.bumperScale,
          color: c.white,
        });
      }
      const rbSpr = getButtonSprite(s.btnRB);
      if (rbSpr) {
        drawSprite(batch, rbSpr, {
          x: m.tabs.bumperRightX - rbSpr.width * m.tabs.bumperScale * m.constants.half,
          y: m.tabs.centerY - rbSpr.height * m.tabs.bumperScale * m.constants.half,
          scaleX: m.tabs.bumperScale,
          scaleY: m.tabs.bumperScale,
          color: c.white,
        });
      }
      const tabBgSpr = getCampSprite(s.tabBgPill);
      if (tabBgSpr) {
        drawSprite(batch, tabBgSpr, {
          x: m.tabs.centerX - tabBgSpr.width * m.tabs.bgScaleX * m.constants.half,
          y: m.tabs.centerY - tabBgSpr.height * m.tabs.bgScaleY * m.constants.half,
          scaleX: m.tabs.bgScaleX,
          scaleY: m.tabs.bgScaleY,
          color: c.tabPillDark,
        });
      }

      const questLayout = layout.DT_UILayout_CampQuest as Record<string, { X: number; Y: number }>;
      const reqTabX = m.tabs.centerX + (questLayout.QUEST_TAB_REQUEST?.X ?? 0);
      const misTabX = m.tabs.centerX + (questLayout.QUEST_TAB_MISSING?.X ?? 0);
      const activePillSpr = getCampSprite(s.tabActivePill);
      if (activePillSpr) {
        const ax = activeTab === 'requests' ? reqTabX : misTabX;
        drawSprite(batch, activePillSpr, {
          x: ax - activePillSpr.width * m.tabs.pillScaleX * m.constants.half,
          y: m.tabs.centerY - activePillSpr.height * m.tabs.pillScaleY * m.constants.half,
          scaleX: m.tabs.pillScaleX,
          scaleY: m.tabs.pillScaleY,
          color: c.white,
        });
      }
      const reqLabelSpr = getCampSprite(s.tabRequestsLabel);
      if (reqLabelSpr) {
        drawSprite(batch, reqLabelSpr, {
          x: reqTabX - reqLabelSpr.width * m.constants.half,
          y: m.tabs.centerY - reqLabelSpr.height * m.constants.half,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: activeTab === 'requests' ? c.black : c.white,
        });
      }
      const misLabelSpr = getCampSprite(s.tabMissingLabel);
      if (misLabelSpr) {
        drawSprite(batch, misLabelSpr, {
          x: misTabX - misLabelSpr.width * m.constants.half,
          y: m.tabs.centerY - misLabelSpr.height * m.constants.half,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: activeTab === 'missingPersons' ? c.black : c.white,
        });
      }

      // Column headers
      const hdrTint = activeTab === 'requests' ? c.headerRequestsText : c.headerMissingText;
      const sortTriSpr = getCampSprite(s.sortTriangle);
      if (sortTriSpr) {
        drawSprite(batch, sortTriSpr, {
          x: m.list.sortTriX,
          y: m.list.sortTriY,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: c.sortTriangleBlue,
        });
      }
      const sortLblSpr = getCampSprite(s.sortLabel);
      if (sortLblSpr) {
        drawSprite(batch, sortLblSpr, {
          x: m.list.sortLabelX,
          y: m.list.sortLabelY,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: c.sortLabelBlue,
        });
      }
      const colPairs: Array<[number, number]> = [
        [s.colNo, m.list.headerNoX],
        [activeTab === 'requests' ? s.colQuest : s.colName, m.list.headerTitleX],
        [s.colDeadline, m.list.headerDeadlineX],
        [s.colStatus, m.list.headerStatusX],
      ];
      for (const [sprIdx, hx] of colPairs) {
        const spr = getCampSprite(sprIdx);
        if (spr) {
          drawSprite(batch, spr, {
            x: hx,
            y: m.list.headerY,
            scaleX: MIN_SCALE,
            scaleY: MIN_SCALE,
            color: hdrTint,
          });
        }
      }

      // Scrollbar
      if (highlightScene) {
        const trackGeom = makeSlantedRowQuad(
          m.list.scrollbarX,
          m.list.scrollbarY,
          m.list.scrollbarWidth,
          m.list.scrollbarTrackHeight,
          0,
          c.scrollbarTrack,
        );
        highlightScene.add(
          new THREE.Mesh(
            trackGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          ),
        );
        const total = Math.max(1, list.length);
        const isSmallList = total <= m.list.visibleRows;
        const thumbH = isSmallList
          ? m.list.scrollbarThumbMinHeight
          : Math.max(
              m.list.scrollbarThumbMinHeight,
              (m.list.visibleRows / total) * m.list.scrollbarTrackHeight,
            );
        const maxSteps = Math.max(1, isSmallList ? total - 1 : total - m.list.visibleRows);
        const stepPos = isSmallList ? cursorIdx : scrollIdx;
        const thumbY =
          m.list.scrollbarY +
          (stepPos / maxSteps) * Math.max(0, m.list.scrollbarTrackHeight - thumbH);
        const thumbGeom = makeSlantedRowQuad(
          m.list.scrollbarX,
          thumbY,
          m.list.scrollbarWidth,
          thumbH,
          0,
          c.scrollbarThumb,
        );
        highlightScene.add(
          new THREE.Mesh(
            thumbGeom,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          ),
        );
      }

      // List rows
      const maxVisible = Math.min(m.list.visibleRows, list.length - scrollIdx);
      const rowUnselectedColor =
        activeTab === 'requests' ? c.rowUnselectedRequestText : c.rowUnselectedMissingText;

      for (let r = 0; r < maxVisible; r++) {
        const item = list[scrollIdx + r];
        const selected = scrollIdx + r === cursorIdx;
        const rowY = m.list.firstRowY + r * m.list.rowPitch;
        const textColor = selected ? c.rowSelectedText : rowUnselectedColor;

        if (selected && highlightScene) {
          const stripeGeom = makeSlantedRowQuad(
            m.list.rowLeftX,
            rowY - m.list.rowStripeHeight,
            m.list.rowRightX - m.list.rowLeftX,
            m.list.rowStripeHeight,
            0,
            c.rowSelectedStripePink,
          );
          const barGeom = makeSlantedRowQuad(
            m.list.rowLeftX,
            rowY,
            m.list.rowRightX - m.list.rowLeftX,
            m.list.rowHeight,
            m.list.rowSlantWidth,
            c.rowSelectedWhite,
          );
          const barMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          highlightScene.add(new THREE.Mesh(barGeom, barMat));
          highlightScene.add(new THREE.Mesh(stripeGeom, barMat));
        }

        if (item.kind === 'missingPersons' && item.isNew) {
          const newSpr = getCampSprite(s.newBadge);
          if (newSpr) {
            drawSprite(batch, newSpr, {
              x: m.list.newBadgeX,
              y: rowY + m.list.newBadgeYOffset,
              scaleX: m.list.newBadgeScale,
              scaleY: m.list.newBadgeScale,
              color: c.white,
            });
          }
        }

        drawQuestNumber(batch, item.questNo, m.list.noRightX, rowY + m.list.noDigitYOffset, textColor);

        if (item.kind === 'missingPersons' && item.isNew) {
          const unkSpr = getCampSprite(s.unknownName);
          if (unkSpr) {
            drawSprite(batch, unkSpr, {
              x: m.list.titleX,
              y: rowY + m.list.unknownTitleYOffset,
              scaleX: m.list.unknownTitleScale,
              scaleY: m.list.unknownTitleScale,
              color: textColor,
            });
          }
        } else if (item.titleText && textScene) {
          textDrawer.draw(textScene, {
            text: item.titleText,
            x: m.list.titleX,
            y: rowY + m.list.titleYOffset,
            fontSize: m.list.titleFontSize,
            lineHeight: m.list.titleFontSize,
            maxWidth: m.list.deadlineCenterX - m.list.titleX - m.detail.titleRightMargin,
            color: textColor,
            bold: selected,
          });
        }

        drawDeadline(
          batch,
          item.deadlineMonth,
          item.deadlineDay,
          m.list.deadlineCenterX,
          rowY + m.list.deadlineYOffset,
          textColor,
        );

        drawStatusPill(batch, item, selected, m.list.statusX, rowY + m.list.statusYOffset);
      }

      // Lower panel: Task / Last Sighted
      const lowerHeadSpr = getCampSprite(
        activeTab === 'requests' ? s.taskHeading : s.lastSightedHeading,
      );
      if (lowerHeadSpr) {
        drawSprite(batch, lowerHeadSpr, {
          x: m.lowerPanel.headingX,
          y: m.lowerPanel.headingY,
          scaleX: m.lowerPanel.headingScale,
          scaleY: m.lowerPanel.headingScale,
          color: c.headingCyan,
        });
      }
      const dotSpr = getCampSprite(s.bulletDot);
      if (dotSpr) {
        drawSprite(batch, dotSpr, {
          x: m.lowerPanel.bulletX,
          y: m.lowerPanel.bulletY,
          scaleX: m.lowerPanel.bulletScale,
          scaleY: m.lowerPanel.bulletScale,
          color: c.white,
        });
      }
      if (selectedItem) {
        if (activeTab === 'missingPersons' && selectedItem.isNew) {
          const dashLineSpr = getCampSprite(s.dashedLine);
          if (dashLineSpr) {
            drawSprite(batch, dashLineSpr, {
              x: m.lowerPanel.dashedX,
              y: m.lowerPanel.dashedY,
              scaleX: m.lowerPanel.dashedScale,
              scaleY: m.lowerPanel.dashedScale,
              color: c.rowUnselectedMissingText,
            });
          }
        } else if (selectedItem.taskText && textScene) {
          textDrawer.draw(textScene, {
            text: selectedItem.taskText,
            x: m.lowerPanel.textX,
            y: m.lowerPanel.textY,
            fontSize: m.lowerPanel.textFontSize,
            lineHeight: m.lowerPanel.lineHeight,
            maxWidth: m.lowerPanel.textMaxWidth,
            color: c.white,
          });
        }
      }

      // Guide & KeyHelp
      const helpRootKey =
        activeTab === 'requests' ? 'QUEST_HELP_REQUEST_ROOT' : 'QUEST_HELP_MISSING_ROOT';
      const promptX = questLayout[helpRootKey]?.X ?? m.guide.guideLabelX;
      const promptSpr = getCampSprite(
        activeTab === 'requests' ? s.promptRequests : s.promptMissing,
      );
      if (promptSpr) {
        drawSprite(batch, promptSpr, {
          x: promptX,
          y: m.guide.promptY,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: c.white,
        });
      }
      const guideLblSpr = getCampSprite(s.guideLabel);
      if (guideLblSpr) {
        drawSprite(batch, guideLblSpr, {
          x: m.guide.guideLabelX,
          y: m.guide.guideLabelY,
          scaleX: MIN_SCALE,
          scaleY: MIN_SCALE,
          color: c.white,
        });
      }
      const guideLineSpr = getCampSprite(s.guideLine);
      if (guideLineSpr) {
        drawSprite(batch, guideLineSpr, {
          x: m.guide.guideLineX,
          y: m.guide.guideLineY,
          scaleX: m.guide.guideLineScaleX,
          scaleY: m.guide.guideLineScaleY,
          color: c.white,
        });
      }
      drawQuestKeyHelpRow(batch, activeTab, sortMode, detailOpen);

      if (detailOpen) {
        renderDetailOverlay(selectedItem, frame);
      }

      if (uiScene) {
        const group = batch.buildMeshes(
          (url) => textures.get(url) ?? null,
          (tex, url) => {
            const cached = spriteMaterialCache.get(url);
            if (cached) return cached;
            const mat = new THREE.MeshBasicMaterial({
              map: tex,
              vertexColors: true,
              transparent: true,
              depthTest: false,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            spriteMaterialCache.set(url, mat);
            return mat;
          },
        );
        uiScene.add(group);
      }

      backdrop?.update(frame, enterFrame);
      if (detailLayer) {
        detailLayer.visible = detailOpen;
      }
      compositor?.render(frame);
    },

    getDebugState(): QuestDebugState {
      syncFromFsm();
      const list = getActiveList();
      const idx = getActiveCursor();
      return {
        activeTab,
        sortMode,
        cursorIndex: idx,
        scrollOffset: activeTab === 'requests' ? requestsScroll : missingScroll,
        detailOpen,
        detailSourceTab,
        requestCount: sortedRequests.length,
        missingCount: sortedMissing.length,
        selectedQuestId: list[idx]?.questId ?? null,
      };
    },
  };
  return selfApi;
}
