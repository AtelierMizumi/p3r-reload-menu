import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import { createRetryableOnce } from '../../engine/preload';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, notifyRealtimeCue, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import {
  curves,
  fixture,
  fonts,
  measurements,
  meta,
  params,
  plg,
  sprites,
  uim,
} from '../../generated';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
import { cssFontFamily } from '../../render/fontCss';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createImageTexture,
  createMesh2D,
  guardPooledDispose,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { createMaterial, getMaterialTextureBindings } from '../../render/materials';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { createUimPlayer, type UimDef, type UimPlayer } from '../../render/uim';
import { createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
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
  ACADEMIC_MONTHS,
  buildMonthGridDays,
  buildUnlockedJobs,
  findAcademicMonthIndex,
  formatSelectedDateLabel,
  getCalendarLayout,
  resolveCalendarFontFamily,
  type CalendarDayCell,
  type CalendarJobEntry,
} from './data';

const CALENDAR_SUBSTATES = ['calendar.monthGrid', 'calendar.jobInfo'] as const;
const ANIM_CURVE_ENTER = 'CurveUp2';
const ANIM_CURVE_LINEAR = 'Linear';
const WATER_LIGHT_PREFIX = 'UIM_UI_Camp_Calendar_WaterLight';
const HOLOGRAM_ROW_KEY = 'Calender';
const FULL_ALPHA = 1;
const ZERO_ALPHA = 0;

export interface CalendarDebugState {
  readonly subState: SubStateId;
  readonly monthIndex: number;
  readonly displayedMonthIndex: number;
  readonly year: number;
  readonly month: number;
  readonly selectedDay: number;
  readonly selectedMessage: string;
  readonly jobInfoOpen: boolean;
  readonly selectedJobIndex: number;
  readonly unlockedJobs: readonly CalendarJobEntry[];
}

export interface CalendarScreenModule extends ScreenModule {
  getDebugState(): CalendarDebugState;
}

interface ParamColor {
  readonly R: number;
  readonly G: number;
  readonly B: number;
  readonly A: number;
}

interface ParamVec2 {
  readonly X: number;
  readonly Y: number;
}

interface FieldBackdropMeasurement {
  readonly url: string;
}

interface RootLayoutWaterCount {
  readonly backdrop: {
    readonly waterLightFrameCount: number;
  };
}

interface TextTextureEntry {
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;
  readonly width: number;
  readonly height: number;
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

function createTopDownQuad(width: number, height: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0,
    width, 0, 0,
    0, height, 0,
    width, height, 0,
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

function createLineQuadGeometry(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
): THREE.BufferGeometry {
  const halfT = thickness * getCalendarLayout().constants.half;
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array([
    x0, y0 - halfT, 0,
    x1, y1 - halfT, 0,
    x0, y0 + halfT, 0,
    x1, y1 + halfT, 0,
  ]);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex([0, 1, 2, 2, 1, 3]);
  return geom;
}

function srgbToLinearColor(rgba: RgbaTuple): THREE.Color {
  return new THREE.Color().setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
}

function srgbToLinearTuple(rgba: RgbaTuple, alphaScale = FULL_ALPHA): RgbaTuple {
  const c = srgbToLinearColor(rgba);
  return [c.r, c.g, c.b, rgba[3] * alphaScale];
}

function makeLinearMat(rgba: RgbaTuple, alphaScale = FULL_ALPHA): THREE.MeshBasicMaterial {
  const mat = createBasicMaterial2D({ opacity: rgba[3] * alphaScale });
  mat.color.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return mat;
}

function getCalParamFrame(key: string): number {
  const row = params.DT_CampCalendarEditParameterDataTable[key] as { Frame?: number } | undefined;
  return Number(row?.Frame ?? 0);
}

function clearSceneMeshes(scene: THREE.Scene): void {
  while (scene.children.length > 0) {
    const child = scene.children[0];
    scene.remove(child);
    if (child instanceof THREE.Group) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            for (const mat of obj.material) mat.dispose();
          } else {
            obj.material?.dispose();
          }
        }
      });
    }
  }
}

class CalendarTextDrawer {
  private readonly cache = new Map<string, TextTextureEntry & { releaseMat: () => void }>();
  private readonly quad = createTopDownQuad(1, 1);
  private readonly releaseQuad = guardPooledDispose(this.quad);

  draw(
    scene: THREE.Scene,
    opts: {
      text: string;
      x: number;
      y: number;
      fontSize: number;
      color: RgbaTuple;
      family?: string;
      bold?: boolean;
      italic?: boolean;
      outline?: boolean;
      outlineColor?: RgbaTuple;
      outlinePx?: number;
      lineHeight?: number;
      centerX?: boolean;
      alpha?: number;
    },
  ): void {
    const str = opts.text.trim();
    if (!str || typeof document === 'undefined') return;
    const m = getCalendarLayout();
    const fam = opts.family ?? this.resolvePrimaryFontFamily();
    const bold = opts.bold ?? false;
    const italic = opts.italic ?? false;
    const outline = opts.outline ?? false;
    const outlinePx = opts.outlinePx ?? m.constants.outlinePx;
    const lineHeight = opts.lineHeight ?? opts.fontSize * m.constants.lineHeightRatio;
    const key = [
      str,
      fam,
      opts.fontSize,
      opts.color.join(','),
      bold ? 1 : 0,
      italic ? 1 : 0,
      outline ? outlinePx : 0,
      lineHeight,
    ].join('|');

    let entry = this.cache.get(key);
    if (!entry) {
      entry = this.renderEntry(
        str,
        fam,
        opts.fontSize,
        lineHeight,
        opts.color,
        bold,
        italic,
        outline,
        opts.outlineColor ?? m.colors.black,
        outlinePx,
      );
      this.cache.set(key, entry);
    }
    entry.material.opacity = opts.alpha ?? opts.color[3];
    const drawX = opts.centerX ? opts.x - entry.width * m.constants.half : opts.x;
    const mesh = createMesh2D(this.quad, entry.material, drawX, opts.y, 0);
    mesh.scale.set(entry.width, entry.height, 1);
    scene.add(mesh);
  }

  private resolvePrimaryFontFamily(): string {
    return resolveCalendarFontFamily();
  }

  private renderEntry(
    str: string,
    family: string,
    fontSize: number,
    lineHeight: number,
    color: RgbaTuple,
    bold: boolean,
    italic: boolean,
    outline: boolean,
    outlineColor: RgbaTuple,
    outlinePx: number,
  ): TextTextureEntry & { releaseMat: () => void } {
    const m = getCalendarLayout();
    const pad = m.constants.fontPad + (outline ? outlinePx : 0);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const weight = bold ? 'bold ' : '';
    const style = italic ? 'italic ' : '';
    const fontSpec = `${style}${weight}${fontSize}px ${cssFontFamily(family)}`;

    if (!ctx) {
      const tex = new THREE.CanvasTexture(canvas);
      const fallbackMat = createBasicMaterial2D({ map: tex, opacity: FULL_ALPHA });
      return {
        texture: tex,
        material: fallbackMat,
        releaseMat: guardPooledDispose(fallbackMat),
        width: 1,
        height: 1,
      };
    }

    const lines = str.split('\n');
    ctx.font = fontSpec;
    let maxW = 1;
    for (const line of lines) {
      maxW = Math.max(maxW, Math.ceil(ctx.measureText(line).width));
    }
    const w = maxW + pad * 2;
    const h = Math.max(1, Math.ceil(lines.length * lineHeight) + pad * 2);
    canvas.width = w;
    canvas.height = h;

    ctx.clearRect(0, 0, w, h);
    ctx.font = fontSpec;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    for (let i = 0; i < lines.length; i++) {
      const ly = pad + i * lineHeight;
      if (outline) {
        ctx.lineWidth = outlinePx;
        ctx.strokeStyle = rgbTupleToStyle(outlineColor);
        ctx.lineJoin = 'round';
        ctx.strokeText(lines[i], pad, ly);
      }
      ctx.fillStyle = rgbTupleToStyle(color);
      ctx.fillText(lines[i], pad, ly);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    const mat = createBasicMaterial2D({ map: tex, opacity: color[3] });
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

function buildWaterLightPlayers(prefix: string, count: number): UimPlayer[] {
  const m = getCalendarLayout();
  const uimMap = uim as Record<string, UimDef>;
  const players: UimPlayer[] = [];
  for (let i = 0; i < count; i++) {
    const key = `${prefix}_${String(i).padStart(m.constants.padWidth, '0')}`;
    const def = uimMap[key];
    if (def) {
      players.push(createUimPlayer(def));
    }
  }
  return players;
}

function collectCalendarTextureUrls(): string[] {
  const m = getCalendarLayout();
  const s = m.sprites;
  const urls = new Set<string>();
  const fieldMeas = measurements['field-backdrop'] as FieldBackdropMeasurement;
  if (fieldMeas?.url) urls.add(fieldMeas.url);
  if (curves.CA_UI_Camp_Calendar?.url) urls.add(curves.CA_UI_Camp_Calendar.url);

  const bindings = getMaterialTextureBindings('MI_UI_Camp_Calendar_BG');
  for (const b of Object.values(bindings)) {
    if (b.url && !b.isRenderTarget) urls.add(b.url);
  }

  const singleIds = [
    s.titleCalendar,
    s.year2009,
    s.year2010,
    s.cursorTriangle,
    s.todayLabel,
    s.eventDot,
    s.moonFull,
    s.moonNewRing,
    s.moonHalfLeft,
    s.moonHalfRight,
    s.moonFullGlow,
    s.datePill,
    s.scheduleBullet,
    s.jobsTitle,
    s.jobCardFrame,
    s.jobCardCafe,
    s.jobCardSkillshop,
    s.jobCardMovie,
    s.jobCardSolid,
    s.jobSun,
    s.jobMoon,
    s.promptPlansFg,
    s.promptPlansBg,
    s.guideLabel,
    s.guideLine,
    s.chevronOutline,
    s.chevronSolid,
  ];
  for (const id of singleIds) {
    const fr = getCampSprite(id);
    if (fr) urls.add(fr.texture);
  }
  for (let i = 0; i < m.constants.monthsInYear; i++) {
    const fr = getCampSprite(s.sideMonthBase + i);
    if (fr) urls.add(fr.texture);
  }
  for (let i = 0; i < m.constants.daysInWeek; i++) {
    const fr = getCampSprite(s.weekdayBase + i);
    if (fr) urls.add(fr.texture);
  }
  const maxDays = ACADEMIC_MONTHS.reduce(
    (acc, entry) => Math.max(acc, buildMonthGridDays(entry.year, entry.month).length),
    0,
  );
  for (let i = 0; i < maxDays; i++) {
    const fr = getCampSprite(s.dayNumberBase + i);
    if (fr) urls.add(fr.texture);
  }
  for (const id of [s.khCheckJobs, s.khBack, s.khClose]) {
    const fr = getKeyHelpLabelSprite(id);
    if (fr) urls.add(fr.texture);
  }
  for (const u of getKeyHelpTextureUrls()) {
    urls.add(u);
  }
  return [...urls];
}

function buildMonthPlgGeometries(): Map<number, THREE.BufferGeometry> {
  const m = getCalendarLayout();
  const out = new Map<number, THREE.BufferGeometry>();
  for (let month = 1; month <= m.constants.monthsInYear; month++) {
    const shape = plg.PLG_UI_Camp.shapes.find((sh) => sh.name === `CALENDAR${month}`);
    if (shape) {
      out.set(month, buildPlgMesh(shape));
    }
  }
  return out;
}

/** Create the Camp Calendar screen module (`calendar.monthGrid` and `UNVERIFIED-VISUAL` `calendar.jobInfo`). */
export function createCalendarScreen(): CalendarScreenModule {
  let appRef: P3RApp | null = null;
  let disposed = false;
  const preloadOnce = createRetryableOnce(async () => {
    setupRenderObjects();
    if (backdrop) {
      await backdrop.preload();
    }
    const urls = collectCalendarTextureUrls();
    const failed: string[] = [];
    await Promise.all([
      loadBootFonts(),
      ...urls.map(async (url) => {
        if (textures.has(url)) return;
        try {
          const img = await loadTextureImage(url);
          if (img) textures.set(url, createImageTexture(img, false));
        } catch {
          failed.push(url);
        }
      }),
    ]);
    bindBgMaterialTextures();
    // Throw so the retryable wrapper does not latch; the next preload refetches only the missing URLs.
    if (failed.length > 0) {
      throw new Error(`calendar preload: ${failed.length} texture(s) failed`);
    }
  });

  const defaultMonthIdx = findAcademicMonthIndex(fixture.calendar.year, fixture.calendar.month);
  let monthIndex = defaultMonthIdx;
  let prevMonthIndex = defaultMonthIdx;
  let selectedDay = fixture.calendar.today;
  let prevCursorCol = 0;
  let prevCursorRow = 0;
  let cursorMoveFrame = 0;
  let monthChangeFrame = 0;
  let enterFrame = 0;
  let jobInfoOpen = false;
  let selectedJobIndex = 0;
  let currentDays: CalendarDayCell[] = [];
  let unlockedJobs: CalendarJobEntry[] = buildUnlockedJobs(
    fixture.calendar.month,
    fixture.calendar.today,
  );

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;

  const textures = new Map<string, THREE.Texture>();
  const underBatch = createSpriteBatch();
  const mainBatch = createSpriteBatch();
  const jobModalBatch = createSpriteBatch();
  const textDrawer = new CalendarTextDrawer();
  const spriteMatCache = new Map<string, THREE.Material>();

  let bgShaderScene: THREE.Scene | null = null;
  let bgShaderMat: THREE.ShaderMaterial | null = null;
  let bgQuadGeom: THREE.BufferGeometry | null = null;

  let waterScene: THREE.Scene | null = null;
  let waterAPlayers: UimPlayer[] = [];
  let waterBPlayers: UimPlayer[] = [];
  let waterAGeoms: THREE.BufferGeometry[] = [];
  let waterBGeoms: THREE.BufferGeometry[] = [];
  let waterAMesh: THREE.Mesh | null = null;
  let waterBMesh: THREE.Mesh | null = null;
  let waterAMat: THREE.MeshBasicMaterial | null = null;
  let waterBMat: THREE.MeshBasicMaterial | null = null;
  let lastSteadyUiKey = '';

  let plgScene: THREE.Scene | null = null;
  let monthGeoms = new Map<number, THREE.BufferGeometry>();
  let monthMesh: THREE.Mesh | null = null;
  let monthPlgMat: THREE.MeshBasicMaterial | null = null;
  let jobBgGeom: THREE.BufferGeometry | null = null;
  let jobBgMesh: THREE.Mesh | null = null;
  let jobBgMat: THREE.MeshBasicMaterial | null = null;
  let lineGroup: THREE.Group | null = null;
  let lineMat: THREE.MeshBasicMaterial | null = null;

  let underSprScene: THREE.Scene | null = null;
  let mainSprScene: THREE.Scene | null = null;
  let textScene: THREE.Scene | null = null;

  let jobModalBgScene: THREE.Scene | null = null;
  let jobModalSprScene: THREE.Scene | null = null;
  let jobModalTextScene: THREE.Scene | null = null;
  let jobModalLayers: LayerDef[] = [];

  function refreshMonthDays(): void {
    const entry = ACADEMIC_MONTHS[monthIndex] ?? ACADEMIC_MONTHS[0];
    currentDays = buildMonthGridDays(entry.year, entry.month);
    if (selectedDay < 1) selectedDay = 1;
    if (selectedDay > currentDays.length) selectedDay = currentDays.length;
  }

  function getSelectedCell(): CalendarDayCell {
    return currentDays[selectedDay - 1] ?? currentDays[0];
  }

  function syncFromFsm(): void {
    const sub = appRef?.fsm.state().subStateId;
    if (sub === 'calendar.jobInfo') {
      jobInfoOpen = true;
    } else if (sub === 'calendar.monthGrid') {
      jobInfoOpen = false;
    }
  }

  function resolveSpriteMaterial(tex: THREE.Texture | null, url: string): THREE.Material {
    const cached = spriteMatCache.get(url);
    if (cached) return cached;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    spriteMatCache.set(url, mat);
    return mat;
  }

  function setupRenderObjects(): void {
    if (compositor || !appRef) return;
    const m = getCalendarLayout();
    const common = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
    const rootWater = measurements['root-layout'] as RootLayoutWaterCount;
    const wlCount = rootWater.backdrop.waterLightFrameCount;

    backdrop = createCampBackdrop({
      screenKey: 'Calendar',
      waterLightPrefix: WATER_LIGHT_PREFIX,
      hologramRowKey: HOLOGRAM_ROW_KEY,
    });

    bgShaderScene = create2DScene('calendar-bg-shader');
    bgShaderMat = createMaterial('MI_UI_Camp_Calendar_BG', {
      scalars: {
        Sircle_Center_Point_X: m.bgShader.centerXNorm,
        Sircle_Center_Point_Y: m.bgShader.centerYNorm,
        Mask_Sircle_Size: m.bgShader.maskRadiusNorm,
        Mask_Sircle_Scale: m.bgShader.maskRadiusNorm + m.bgShader.maskFeatherNorm,
        White_Sircle_Size: m.bgShader.whiteRadiusNorm,
        White_Sircle_Scale: m.bgShader.whiteRadiusNorm + m.bgShader.whiteFeatherNorm,
        Curve: m.bgShader.curveVOffset,
        UseGamma: m.bgShader.useGamma,
        Blur: m.bgShader.blurMask,
      },
      depthTest: false,
      depthWrite: false,
    });
    bgShaderMat.uniforms.u_Resolution.value = new THREE.Vector2(
      m.constants.logicalWidth,
      m.constants.logicalHeight,
    );
    bgQuadGeom = createTopDownQuad(m.constants.logicalWidth, m.constants.logicalHeight);
    bgShaderScene.add(createMesh2D(bgQuadGeom, bgShaderMat, 0, 0, 0));

    waterScene = create2DScene('calendar-waterlight');
    waterAPlayers = buildWaterLightPlayers(`${WATER_LIGHT_PREFIX}_a`, wlCount);
    waterBPlayers = buildWaterLightPlayers(`${WATER_LIGHT_PREFIX}_b`, wlCount);
    const colA = common.NamiCalendarAColor as ParamColor;
    const ofsA = common.NamiCalendarAOfsPos as ParamVec2;
    const scaleA = common.NamiCalendarAScale as ParamVec2;
    const colB = common.NamiCalendarBColor as ParamColor;
    const ofsB = common.NamiCalendarBOfsPos as ParamVec2;
    const scaleB = common.NamiCalendarBScale as ParamVec2;

    waterAMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(
        colA.R / m.constants.byteMax,
        colA.G / m.constants.byteMax,
        colA.B / m.constants.byteMax,
      ),
      opacity: (colA.A / m.constants.byteMax) * m.bgShader.waterLightOpacity,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    waterBMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(
        colB.R / m.constants.byteMax,
        colB.G / m.constants.byteMax,
        colB.B / m.constants.byteMax,
      ),
      opacity: (colB.A / m.constants.byteMax) * m.bgShader.waterLightOpacity,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    waterAGeoms = waterAPlayers.map((p) => {
      const g = p.geometryAt(0);
      guardPooledDispose(g);
      return g;
    });
    waterBGeoms = waterBPlayers.map((p) => {
      const g = p.geometryAt(0);
      guardPooledDispose(g);
      return g;
    });
    const firstWaterAGeom = waterAGeoms[0] ?? new THREE.BufferGeometry();
    const firstWaterBGeom = waterBGeoms[0] ?? new THREE.BufferGeometry();
    waterAMesh = createMesh2D(
      firstWaterAGeom,
      waterAMat,
      m.constants.logicalWidth * m.constants.half + ofsA.X,
      m.constants.logicalHeight * m.constants.half + ofsA.Y,
      0,
    );
    waterAMesh.scale.set(scaleA.X, scaleA.Y, 1);
    waterBMesh = createMesh2D(
      firstWaterBGeom,
      waterBMat,
      m.constants.logicalWidth * m.constants.half + ofsB.X,
      m.constants.logicalHeight * m.constants.half + ofsB.Y,
      0,
    );
    waterBMesh.scale.set(scaleB.X, scaleB.Y, 1);
    waterScene.add(waterBMesh);
    waterScene.add(waterAMesh);

    plgScene = create2DScene('calendar-plg');
    monthGeoms = buildMonthPlgGeometries();
    monthPlgMat = createPlgMaterial(FULL_ALPHA);
    monthPlgMat.color.copy(srgbToLinearColor(m.colors.monthNavy));
    const initialMonthGeom = monthGeoms.get(ACADEMIC_MONTHS[monthIndex].month) ?? new THREE.BufferGeometry();
    monthMesh = createMesh2D(
      initialMonthGeom,
      monthPlgMat,
      m.header.currentMonthX,
      m.header.currentMonthY,
      0,
    );
    monthMesh.scale.set(m.header.currentMonthScale, m.header.currentMonthScale, 1);
    plgScene.add(monthMesh);

    const jobShape = plg.PLG_UI_Camp.shapes.find((sh) => sh.name === 'JOBBG');
    if (jobShape) {
      jobBgGeom = buildPlgMesh(jobShape);
      jobBgMat = createPlgMaterial(FULL_ALPHA);
      jobBgMat.color.copy(srgbToLinearColor(m.colors.jobYellow));
      jobBgMesh = createMesh2D(jobBgGeom, jobBgMat, m.jobPanel.jobBgX, m.jobPanel.jobBgY, 0);
      jobBgMesh.scale.set(m.jobPanel.jobBgScale, m.jobPanel.jobBgScale, 1);
      jobBgMesh.rotation.z = m.jobPanel.jobBgAngleDeg * m.constants.degToRad;
      plgScene.add(jobBgMesh);
    }

    lineMat = makeLinearMat(m.colors.white);
    lineGroup = new THREE.Group();
    plgScene.add(lineGroup);

    underSprScene = create2DScene('calendar-spr-under');
    mainSprScene = create2DScene('calendar-spr');
    textScene = create2DScene('calendar-text');

    jobModalBgScene = create2DScene('calendar-jobinfo-bg');
    const modalBackdropMat = makeLinearMat(m.colors.jobModalBackdrop);
    const modalQuad = createTopDownQuad(m.constants.logicalWidth, m.constants.logicalHeight);
    jobModalBgScene.add(createMesh2D(modalQuad, modalBackdropMat, 0, 0, 0));

    const detailBgShape = plg.PLG_UI_Camp.shapes.find((sh) => sh.name === 'CALENDARDetailBG');
    if (detailBgShape) {
      const detailMat = createPlgMaterial(m.colors.jobModalBg[3]);
      detailMat.color.copy(srgbToLinearColor(m.colors.jobModalBg));
      const detailMesh = createMesh2D(
        buildPlgMesh(detailBgShape),
        detailMat,
        m.jobInfoOverlay.detailBgCenterX,
        m.jobInfoOverlay.detailBgCenterY,
        0,
      );
      detailMesh.scale.set(m.jobInfoOverlay.detailBgScaleX, m.jobInfoOverlay.detailBgScaleY, 1);
      detailMesh.rotation.z = m.jobInfoOverlay.detailBgAngleDeg * m.constants.degToRad;
      jobModalBgScene.add(detailMesh);
    }

    jobModalSprScene = create2DScene('calendar-jobinfo-spr');
    jobModalTextScene = create2DScene('calendar-jobinfo-text');

    jobModalLayers = [
      {
        id: 'calendar-jobinfo-bg',
        visible: false,
        target: null,
        blendMode: 'normal',
        scene: jobModalBgScene,
        camera: cam,
      },
      {
        id: 'calendar-jobinfo-spr',
        visible: false,
        target: null,
        blendMode: 'normal',
        scene: jobModalSprScene,
        camera: cam,
      },
      {
        id: 'calendar-jobinfo-text',
        visible: false,
        target: null,
        blendMode: 'normal',
        scene: jobModalTextScene,
        camera: cam,
      },
    ];

    const layers: LayerDef[] = [
      ...backdrop.buildLayers(cam),
      {
        id: 'calendar-bg-shader',
        target: null,
        blendMode: 'normal',
        scene: bgShaderScene,
        camera: cam,
      },
      {
        id: 'calendar-plg',
        target: null,
        blendMode: 'normal',
        scene: plgScene,
        camera: cam,
      },
      {
        id: 'calendar-spr-under',
        target: null,
        blendMode: 'normal',
        scene: underSprScene,
        camera: cam,
      },
      {
        id: 'calendar-spr',
        target: null,
        blendMode: 'normal',
        scene: mainSprScene,
        camera: cam,
      },
      {
        id: 'calendar-text',
        target: null,
        blendMode: 'normal',
        scene: textScene,
        camera: cam,
      },
      ...jobModalLayers,
    ];
    // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
    layers.push(...backdrop.buildHologramLayers(cam));
    compositor = createCompositor(appRef.renderer, layers);
  }

  function bindBgMaterialTextures(): void {
    if (!bgShaderMat) return;
    const fieldMeas = measurements['field-backdrop'] as FieldBackdropMeasurement;
    const fieldTex = fieldMeas?.url ? textures.get(fieldMeas.url) : null;
    if (fieldTex) {
      fieldTex.wrapS = THREE.ClampToEdgeWrapping;
      fieldTex.wrapT = THREE.ClampToEdgeWrapping;
      bgShaderMat.uniforms.u_RT_Temp1.value = fieldTex;
    }
    const curveTex = curves.CA_UI_Camp_Calendar?.url
      ? textures.get(curves.CA_UI_Camp_Calendar.url)
      : null;
    if (curveTex) {
      curveTex.wrapS = THREE.ClampToEdgeWrapping;
      curveTex.wrapT = THREE.ClampToEdgeWrapping;
      bgShaderMat.uniforms.u_CA_UI_Camp_Calendar.value = curveTex;
    }
  }

  function drawGuideAndKeyHelp(batch: SpriteBatch, modalOpen: boolean): void {
    const m = getCalendarLayout();
    const s = m.sprites;
    const g = m.guide;
    const white = m.colors.white;

    if (!modalOpen) {
      const promptFg = getCampSprite(s.promptPlansFg);
      if (promptFg) {
        drawSprite(batch, promptFg, {
          x: g.promptX + g.promptShadowOffset,
          y: g.promptY + g.promptShadowOffset,
          scaleX: g.promptScale,
          scaleY: g.promptScale,
          color: m.colors.helpShadow,
        });
        drawSprite(batch, promptFg, {
          x: g.promptX,
          y: g.promptY,
          scaleX: g.promptScale,
          scaleY: g.promptScale,
          color: white,
        });
      }
      const guideLbl = getCampSprite(s.guideLabel);
      if (guideLbl) {
        drawSprite(batch, guideLbl, {
          x: g.guideLabelX,
          y: g.guideLabelY,
          scaleX: FULL_ALPHA,
          scaleY: FULL_ALPHA,
          color: m.colors.guideNavy,
        });
      }
      if (lineGroup && lineMat) {
        const gLineMat = makeLinearMat(m.colors.guideNavy);
        const gLineGeom = createLineQuadGeometry(
          g.guideLineX,
          g.guideLineY,
          g.guideLineX + g.guideLineWidth,
          g.guideLineY,
          g.guideLineThickness,
        );
        lineGroup.add(createMesh2D(gLineGeom, gLineMat, 0, 0, 0));
      }
    }

    const pairs: Array<{ btn: number; lbl: number }> = modalOpen
      ? [{ btn: s.btnA, lbl: s.khClose }]
      : [
          { btn: s.btnY, lbl: s.khCheckJobs },
          { btn: s.btnA, lbl: s.khBack },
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
    let cx = g.keyhelpRightX - totalW;
    for (const item of resolved) {
      const btnW = item.btnSpr.width * g.buttonScale;
      const lblW = item.lblSpr.width * g.labelScale;
      const btnH = item.btnSpr.height * g.buttonScale;
      const lblH = item.lblSpr.height * g.labelScale;
      const btnY = g.keyhelpY + (lblH - btnH) * m.constants.half;
      registerKeyHelpHitRegion(
        cx,
        g.keyhelpY,
        btnW + g.gapButtonToLabel + lblW,
        Math.max(btnH, lblH),
        inferActionForXsxButtonIndex(item.btnId),
      );
      drawSprite(batch, item.btnSpr, {
        x: cx,
        y: btnY,
        scaleX: g.buttonScale,
        scaleY: g.buttonScale,
        color: white,
      });
      cx += btnW + g.gapButtonToLabel;
      drawSprite(batch, item.lblSpr, {
        x: cx,
        y: g.keyhelpY,
        scaleX: g.labelScale,
        scaleY: g.labelScale,
        color: white,
      });
      cx += lblW + g.gapBetweenEntries;
    }
  }

  function computeDisplayedMonthTransition(frame: number): {
    readonly displayMonthIndex: number;
    readonly switchAlpha: number;
    readonly switchSlideX: number;
  } {
    if (jobInfoOpen) {
      return { displayMonthIndex: monthIndex, switchAlpha: FULL_ALPHA, switchSlideX: 0 };
    }
    const m = getCalendarLayout();
    const dtSwitch = Math.max(0, frame - monthChangeFrame);
    const swOut = Math.max(1, getCalParamFrame('Edit_Month_Change_Fade_Out_Frame'));
    const swInDelay = swOut + 2 + getCalParamFrame('Edit_Month_Change_Fade_In_Delay');
    const swIn = Math.max(1, getCalParamFrame('Edit_Month_Change_Fade_In_Frame'));
    if (monthChangeFrame <= enterFrame) {
      return { displayMonthIndex: monthIndex, switchAlpha: FULL_ALPHA, switchSlideX: 0 };
    }
    if (dtSwitch < swOut) {
      const tOut = (dtSwitch + 1) / swOut;
      return {
        displayMonthIndex: prevMonthIndex,
        switchAlpha: Math.max(ZERO_ALPHA, FULL_ALPHA - tOut),
        switchSlideX: -m.header.monthSwitchSlidePx * tOut,
      };
    }
    if (dtSwitch < swInDelay) {
      return { displayMonthIndex: monthIndex, switchAlpha: ZERO_ALPHA, switchSlideX: 0 };
    }
    const tIn = evaluateAnimFrames(ANIM_CURVE_LINEAR, dtSwitch, swInDelay, swIn);
    return {
      displayMonthIndex: monthIndex,
      switchAlpha: tIn,
      switchSlideX: m.header.monthSwitchSlidePx * (FULL_ALPHA - tIn),
    };
  }

  function renderCalendarContent(frame: number): void {
    const m = getCalendarLayout();
    const c = m.constants;
    const s = m.sprites;
    const entry = ACADEMIC_MONTHS[monthIndex] ?? ACADEMIC_MONTHS[0];

    const elapsedEnter = Math.max(0, frame - enterFrame);
    const monthInDelay = getCalParamFrame('Edit_Month_Fade_In_Delay');
    const monthInFrame = getCalParamFrame('Edit_Month_Fade_In_Frame');
    const dayInDelay = getCalParamFrame('Edit_Day_Fade_In_Delay');
    const dayInFrame = getCalParamFrame('Edit_Day_Fade_In_Frame');
    const jobInDelay = getCalParamFrame('Edit_Job_Banner_In_Anima_Slide_In_Delay');
    const jobInFrame = getCalParamFrame('Edit_Job_Banner_In_Anima_Slide_In_Frame');
    const jobStagger = getCalParamFrame('Edid_Job_Banner_In_Anima_1_Delay');
    const l1r1InDelay = getCalParamFrame('Edit_L1R1_Fade_In_Delay');
    const l1r1InFrame = getCalParamFrame('Edit_L1R1_Fade_In_Frame');
    const cursorMoveFrames = Math.max(1, getCalParamFrame('Edit_Day_Cursor_Move_Frame'));

    const monthEnterAlpha = evaluateAnimFrames(ANIM_CURVE_ENTER, elapsedEnter, monthInDelay, monthInFrame);
    const dayEnterAlpha = evaluateAnimFrames(ANIM_CURVE_ENTER, elapsedEnter, dayInDelay, dayInFrame);
    const l1r1Alpha = evaluateAnimFrames(ANIM_CURVE_ENTER, elapsedEnter, l1r1InDelay, l1r1InFrame);

    // Month switch crossfade + horizontal slide (settled immediately while jobInfo modal is open)
    const { displayMonthIndex, switchAlpha, switchSlideX } = computeDisplayedMonthTransition(frame);
    const displayEntry = ACADEMIC_MONTHS[displayMonthIndex] ?? entry;
    const displayDays =
      displayMonthIndex === monthIndex
        ? currentDays
        : buildMonthGridDays(displayEntry.year, displayEntry.month);

    const contentAlpha = monthEnterAlpha * switchAlpha;
    const dayAlpha = dayEnterAlpha * switchAlpha;

    const selCell = displayDays[Math.min(selectedDay - 1, displayDays.length - 1)] ?? getSelectedCell();
    const cursorElapsed =
      cursorMoveFrame > enterFrame ? Math.max(1, frame - cursorMoveFrame + 1) : Math.max(0, frame - cursorMoveFrame);
    const cursorT =
      cursorMoveFrame > enterFrame
        ? evaluateAnimFrames(ANIM_CURVE_LINEAR, cursorElapsed, 0, cursorMoveFrames + 1)
        : FULL_ALPHA;
    const lastJobIdx = Math.max(0, unlockedJobs.length - 1);
    const lastJobAlpha = evaluateAnimFrames(
      ANIM_CURVE_ENTER,
      elapsedEnter,
      jobInDelay + lastJobIdx * jobStagger,
      jobInFrame,
    );
    const isSettled =
      monthEnterAlpha >= FULL_ALPHA &&
      dayEnterAlpha >= FULL_ALPHA &&
      l1r1Alpha >= FULL_ALPHA &&
      lastJobAlpha >= FULL_ALPHA &&
      switchAlpha >= FULL_ALPHA &&
      switchSlideX === 0 &&
      cursorT >= FULL_ALPHA;
    const uiKey = `${monthIndex}|${selectedDay}|${jobInfoOpen}|${selectedJobIndex}|${getKeyHelpGlyphPlatform()}`;
    if (isSettled && uiKey === lastSteadyUiKey) {
      return;
    }
    lastSteadyUiKey = isSettled ? uiKey : '';

    // Update big current month PLG
    if (monthMesh && monthPlgMat) {
      const nextGeom = monthGeoms.get(displayEntry.month);
      if (nextGeom && monthMesh.geometry !== nextGeom) {
        monthMesh.geometry = nextGeom;
      }
      monthMesh.position.set(m.header.currentMonthX + switchSlideX, m.header.currentMonthY, 0);
      monthPlgMat.opacity = contentAlpha;
      monthMesh.visible = contentAlpha > ZERO_ALPHA;
    }

    underBatch.clear();
    mainBatch.clear();
    clearSceneMeshes(underSprScene!);
    clearSceneMeshes(mainSprScene!);
    clearSceneMeshes(textScene!);

    if (lineGroup && lineMat) {
      while (lineGroup.children.length > 0) {
        const child = lineGroup.children[0];
        lineGroup.remove(child);
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (child.material !== lineMat && !Array.isArray(child.material)) {
            child.material.dispose();
          }
        }
      }
      lineMat.opacity = dayAlpha;
      for (const dayCell of displayDays) {
        if (dayCell.lineEndDay === null) continue;
        const endCell = displayDays[dayCell.lineEndDay - 1];
        if (!endCell) continue;
        const x0 = m.grid.firstColX + dayCell.weekdayCol * m.grid.colPitch;
        const y0 = m.grid.firstRowY + dayCell.row * m.grid.rowPitch + m.grid.lineOffsetY;
        const x1 = m.grid.firstColX + endCell.weekdayCol * m.grid.colPitch;
        const y1 = m.grid.firstRowY + endCell.row * m.grid.rowPitch + m.grid.lineOffsetY;
        const lineGeom = createLineQuadGeometry(x0, y0, x1, y1, m.grid.lineThickness);
        lineGroup.add(createMesh2D(lineGeom, lineMat, 0, 0, 0));
      }
    }

    // Header: CALENDAR + Year + Side Months + L/R + Chevrons
    const titleSpr = getCampSprite(s.titleCalendar);
    if (titleSpr) {
      drawSprite(mainBatch, titleSpr, {
        x: m.header.titleX,
        y: m.header.titleY,
        scaleX: m.header.titleScale,
        scaleY: m.header.titleScale,
        color: srgbToLinearTuple(m.colors.white, monthEnterAlpha),
      });
    }

    const yearIdx = displayEntry.year >= c.endYear ? s.year2010 : s.year2009;
    const yearSpr = getCampSprite(yearIdx);
    if (yearSpr) {
      drawSprite(mainBatch, yearSpr, {
        x: m.header.yearX,
        y: m.header.yearY,
        scaleX: m.header.yearScale,
        scaleY: m.header.yearScale,
        color: srgbToLinearTuple(m.colors.white, contentAlpha),
      });
    }

    const hasPrev = displayMonthIndex > 0;
    const hasNext = displayMonthIndex < ACADEMIC_MONTHS.length - 1;
    if (hasPrev) {
      const prevEntry = ACADEMIC_MONTHS[displayMonthIndex - 1];
      const prevSpr = getCampSprite(s.sideMonthBase + (prevEntry.month - 1));
      if (prevSpr) {
        drawSprite(mainBatch, prevSpr, {
          x: m.header.prevMonthX + switchSlideX,
          y: m.header.sideMonthY,
          originX: c.half,
          originY: c.half,
          scaleX: m.header.sideMonthScale,
          scaleY: m.header.sideMonthScale,
          color: srgbToLinearTuple(m.colors.monthNavy, contentAlpha),
        });
      }
    }
    if (hasNext) {
      const nextEntry = ACADEMIC_MONTHS[displayMonthIndex + 1];
      const nextSpr = getCampSprite(s.sideMonthBase + (nextEntry.month - 1));
      if (nextSpr) {
        drawSprite(mainBatch, nextSpr, {
          x: m.header.nextMonthX + switchSlideX,
          y: m.header.sideMonthY,
          originX: c.half,
          originY: c.half,
          scaleX: m.header.sideMonthScale,
          scaleY: m.header.sideMonthScale,
          color: srgbToLinearTuple(m.colors.monthNavy, contentAlpha),
        });
      }
    }

    const chevSolid = getCampSprite(s.chevronSolid);
    const chevOutline = getCampSprite(s.chevronOutline);
    const leftChevCol = hasPrev ? m.colors.chevronRed : m.colors.chevronDisabled;
    const rightChevCol = hasNext ? m.colors.chevronRed : m.colors.chevronDisabled;
    if (chevSolid) {
      drawSprite(mainBatch, chevSolid, {
        x: m.header.chevronLeftX,
        y: m.header.chevronY,
        originX: c.half,
        originY: c.half,
        scaleX: m.header.chevronScale,
        scaleY: m.header.chevronScale,
        color: srgbToLinearTuple(leftChevCol, l1r1Alpha),
      });
      drawSprite(mainBatch, chevSolid, {
        x: m.header.chevronRightX,
        y: m.header.chevronY,
        originX: c.half,
        originY: c.half,
        scaleX: -m.header.chevronScale,
        scaleY: m.header.chevronScale,
        color: srgbToLinearTuple(rightChevCol, l1r1Alpha),
      });
    }
    if (chevOutline) {
      drawSprite(mainBatch, chevOutline, {
        x: m.header.chevronLeftX,
        y: m.header.chevronY,
        originX: c.half,
        originY: c.half,
        scaleX: m.header.chevronScale,
        scaleY: m.header.chevronScale,
        color: srgbToLinearTuple(hasPrev ? m.colors.white : m.colors.black, l1r1Alpha),
      });
      drawSprite(mainBatch, chevOutline, {
        x: m.header.chevronRightX,
        y: m.header.chevronY,
        originX: c.half,
        originY: c.half,
        scaleX: -m.header.chevronScale,
        scaleY: m.header.chevronScale,
        color: srgbToLinearTuple(hasNext ? m.colors.white : m.colors.black, l1r1Alpha),
      });
    }

    const fontFaces = fonts.faces as Record<string, { readonly family?: string } | undefined>;
    const bumperFam = fontFaces[m.fonts?.bumper ?? 'Amrys-Medium']?.family ?? 'sans-serif';
    textDrawer.draw(textScene!, {
      text: 'L',
      x: m.header.bumperLeftX,
      y: m.header.bumperY,
      fontSize: m.header.bumperFontSize,
      family: bumperFam,
      bold: true,
      italic: true,
      outline: true,
      color: hasPrev ? m.colors.white : m.colors.bumperDisabled,
      alpha: l1r1Alpha,
    });
    textDrawer.draw(textScene!, {
      text: 'R',
      x: m.header.bumperRightX,
      y: m.header.bumperY,
      fontSize: m.header.bumperFontSize,
      family: bumperFam,
      bold: true,
      italic: true,
      outline: true,
      color: hasNext ? m.colors.white : m.colors.bumperDisabled,
      alpha: l1r1Alpha,
    });

    // Weekday headers (SUN..SAT)
    for (let col = 0; col < c.daysInWeek; col++) {
      const wdSpr = getCampSprite(s.weekdayBase + col);
      if (!wdSpr) continue;
      let colTint = m.colors.white;
      if (col === c.sundayCol) colTint = m.colors.sundayRed;
      else if (col === c.saturdayCol) colTint = m.colors.saturdayCyan;
      drawSprite(mainBatch, wdSpr, {
        x: m.grid.firstColX + col * m.grid.colPitch,
        y: m.grid.weekdayY,
        originX: c.half,
        originY: c.half,
        scaleX: m.grid.weekdayScale,
        scaleY: m.grid.weekdayScale,
        color: srgbToLinearTuple(colTint, monthEnterAlpha),
      });
    }

    // Interpolate selected cursor position
    const curCol = prevCursorCol + (selCell.weekdayCol - prevCursorCol) * cursorT;
    const curRow = prevCursorRow + (selCell.row - prevCursorRow) * cursorT;

    // Moon phase circles (underneath cursor and day numbers)
    for (const dayCell of displayDays) {
      if (dayCell.moonPhase === 'none') continue;
      const cx = m.grid.firstColX + dayCell.weekdayCol * m.grid.colPitch + switchSlideX;
      const cy = m.grid.firstRowY + dayCell.row * m.grid.rowPitch;

      if (dayCell.moonPhase === 'full') {
        if (!dayCell.isPast) {
          const glowSpr = getCampSprite(s.moonFullGlow);
          if (glowSpr) {
            drawSprite(underBatch, glowSpr, {
              x: cx,
              y: cy,
              originX: c.half,
              originY: c.half,
              scaleX: m.grid.moonGlowScale,
              scaleY: m.grid.moonGlowScale,
              color: srgbToLinearTuple(m.colors.moonFullGold, dayAlpha),
            });
          }
        }
        const fullSpr = getCampSprite(s.moonFull);
        if (fullSpr) {
          const tint = dayCell.isPast ? m.colors.moonFullPast : m.colors.moonFullGold;
          drawSprite(underBatch, fullSpr, {
            x: cx,
            y: cy,
            originX: c.half,
            originY: c.half,
            scaleX: m.grid.moonScale,
            scaleY: m.grid.moonScale,
            color: srgbToLinearTuple(tint, dayAlpha),
          });
        }
      } else if (dayCell.moonPhase === 'new') {
        const ringSpr = getCampSprite(s.moonNewRing);
        if (ringSpr) {
          drawSprite(underBatch, ringSpr, {
            x: cx,
            y: cy,
            originX: c.half,
            originY: c.half,
            scaleX: m.grid.moonScale,
            scaleY: m.grid.moonScale,
            color: srgbToLinearTuple(m.colors.moonNewRingGold, dayAlpha),
          });
        }
      } else {
        const halfSpr = getCampSprite(
          dayCell.moonPhase === 'lastQuarter' ? s.moonHalfLeft : s.moonHalfRight,
        );
        if (halfSpr) {
          drawSprite(underBatch, halfSpr, {
            x: cx,
            y: cy,
            originX: c.half,
            originY: c.half,
            scaleX: m.grid.moonScale,
            scaleY: m.grid.moonScale,
            color: srgbToLinearTuple(m.colors.moonHalfWhite, dayAlpha),
          });
        }
      }
    }

    // Pink triangle cursor (underneath day numbers)
    const cursorSpr = getCampSprite(s.cursorTriangle);
    if (cursorSpr && dayAlpha > ZERO_ALPHA) {
      const cx = m.grid.firstColX + curCol * m.grid.colPitch + m.grid.cursorOffsetX;
      const cy = m.grid.firstRowY + curRow * m.grid.rowPitch + m.grid.cursorOffsetY;
      drawSprite(underBatch, cursorSpr, {
        x: cx,
        y: cy,
        originX: c.half,
        originY: c.half,
        scaleX: m.grid.cursorScale,
        scaleY: m.grid.cursorScale,
        color: srgbToLinearTuple(m.colors.pinkCursor, dayAlpha),
      });
    }

    // Day numbers, TODAY label, and event dots
    for (const dayCell of displayDays) {
      const cx = m.grid.firstColX + dayCell.weekdayCol * m.grid.colPitch + switchSlideX;
      const cy = m.grid.firstRowY + dayCell.row * m.grid.rowPitch;
      const isSelected =
        dayCell.day === selCell.day &&
        (cursorT >= FULL_ALPHA ||
          (prevCursorCol === selCell.weekdayCol && prevCursorRow === selCell.row));

      let dayTint = m.colors.white;
      if (isSelected) {
        dayTint = m.colors.black;
      } else if (dayCell.weekdayCol === c.sundayCol || dayCell.isPublicHoliday) {
        dayTint = m.colors.sundayRed;
      } else if (dayCell.weekdayCol === c.saturdayCol) {
        dayTint = m.colors.saturdayCyan;
      }
      const dim = dayCell.isPast && !isSelected ? m.colors.pastDimAlpha : FULL_ALPHA;
      const daySpr = getCampSprite(s.dayNumberBase + (dayCell.day - 1));
      if (daySpr) {
        drawSprite(mainBatch, daySpr, {
          x: cx,
          y: cy,
          originX: c.half,
          originY: c.half,
          scaleX: m.grid.dayScale,
          scaleY: m.grid.dayScale,
          color: srgbToLinearTuple(dayTint, dayAlpha * dim),
        });
      }

      if (dayCell.isToday) {
        const todaySpr = getCampSprite(s.todayLabel);
        if (todaySpr) {
          drawSprite(mainBatch, todaySpr, {
            x: cx + m.grid.todayOffsetX,
            y: cy + m.grid.todayOffsetY,
            originX: c.half,
            originY: c.half,
            scaleX: m.grid.todayScale,
            scaleY: m.grid.todayScale,
            color: srgbToLinearTuple(m.colors.white, dayAlpha),
          });
        }
      }

      if (dayCell.hasEventDot) {
        const dotSpr = getCampSprite(s.eventDot);
        if (dotSpr) {
          drawSprite(mainBatch, dotSpr, {
            x: cx + m.grid.dotOffsetX,
            y: cy + m.grid.dotOffsetY,
            originX: c.half,
            originY: c.half,
            scaleX: m.grid.dotScale,
            scaleY: m.grid.dotScale,
            color: srgbToLinearTuple(m.colors.white, dayAlpha),
          });
        }
      }
    }

    // Top-right Part-Time JOBS panel
    const jobsTitleSpr = getCampSprite(s.jobsTitle);
    if (jobsTitleSpr) {
      drawSprite(mainBatch, jobsTitleSpr, {
        x: m.jobPanel.jobsTitleX,
        y: m.jobPanel.jobsTitleY,
        scaleX: m.jobPanel.jobsTitleScale,
        scaleY: m.jobPanel.jobsTitleScale,
        color: srgbToLinearTuple(m.colors.monthNavy, monthEnterAlpha),
      });
    }

    for (let i = 0; i < unlockedJobs.length; i++) {
      const job = unlockedJobs[i];
      const jobAlpha = evaluateAnimFrames(
        ANIM_CURVE_ENTER,
        elapsedEnter,
        jobInDelay + i * jobStagger,
        jobInFrame,
      );
      const cardX = m.jobPanel.cardX;
      const cardY = m.jobPanel.cardFirstY + i * m.jobPanel.cardPitchY;
      const cardSpr = getCampSprite(job.cardSpriteIndex);
      if (cardSpr) {
        drawSprite(mainBatch, cardSpr, {
          x: cardX,
          y: cardY,
          scaleX: m.jobPanel.cardScale,
          scaleY: m.jobPanel.cardScale,
          color: srgbToLinearTuple(m.colors.white, jobAlpha),
        });
      }
      const sunSpr = getCampSprite(s.jobSun);
      if (sunSpr) {
        drawSprite(mainBatch, sunSpr, {
          x: cardX + m.jobPanel.sunOffsetX,
          y: cardY + m.jobPanel.sunOffsetY,
          scaleX: m.jobPanel.iconScale,
          scaleY: m.jobPanel.iconScale,
          color: srgbToLinearTuple(job.isDay ? m.colors.sunYellow : m.colors.iconDim, jobAlpha),
        });
      }
      const moonSpr = getCampSprite(s.jobMoon);
      if (moonSpr) {
        drawSprite(mainBatch, moonSpr, {
          x: cardX + m.jobPanel.moonOffsetX,
          y: cardY + m.jobPanel.moonOffsetY,
          scaleX: m.jobPanel.iconScale,
          scaleY: m.jobPanel.iconScale,
          color: srgbToLinearTuple(job.isEvening ? m.colors.white : m.colors.iconDim, jobAlpha),
        });
      }
    }

    // Selected date cyan pill + schedule description
    const dateLabel = formatSelectedDateLabel(displayEntry.year, displayEntry.month, selCell.day);
    const pillSpr = getCampSprite(s.datePill);
    if (pillSpr) {
      drawSprite(mainBatch, pillSpr, {
        x: m.schedulePanel.pillX,
        y: m.schedulePanel.pillY,
        scaleX: m.schedulePanel.pillScale,
        scaleY: m.schedulePanel.pillScale,
        color: srgbToLinearTuple(m.colors.datePillCyan, dayAlpha),
      });
    }
    textDrawer.draw(textScene!, {
      text: dateLabel,
      x: m.schedulePanel.dateTextX,
      y: m.schedulePanel.dateTextY,
      fontSize: m.schedulePanel.dateFontSize,
      bold: true,
      color: m.colors.black,
      alpha: dayAlpha,
    });

    const bulletSpr = getCampSprite(s.scheduleBullet);
    if (bulletSpr) {
      drawSprite(mainBatch, bulletSpr, {
        x: m.schedulePanel.bulletX,
        y: m.schedulePanel.bulletY,
        scaleX: m.schedulePanel.bulletScale,
        scaleY: m.schedulePanel.bulletScale,
        color: srgbToLinearTuple(m.colors.scheduleBullet, dayAlpha),
      });
    }
    const isNoSchedule = selCell.messageKey === 'MSG_NOSCHEDULE';
    textDrawer.draw(textScene!, {
      text: selCell.messageText,
      x: m.schedulePanel.msgX,
      y: m.schedulePanel.msgY,
      fontSize: m.schedulePanel.msgFontSize,
      lineHeight: m.schedulePanel.msgLineHeight,
      color: isNoSchedule ? m.colors.scheduleNoneText : m.colors.scheduleEventText,
      alpha: dayAlpha,
    });

    drawGuideAndKeyHelp(mainBatch, jobInfoOpen);

    underSprScene!.add(underBatch.buildMeshes((u) => textures.get(u) ?? null, resolveSpriteMaterial));
    mainSprScene!.add(mainBatch.buildMeshes((u) => textures.get(u) ?? null, resolveSpriteMaterial));

    // UNVERIFIED-VISUAL Check Jobs overlay (calendar.jobInfo)
    for (const layer of jobModalLayers) {
      layer.visible = jobInfoOpen;
    }
    if (jobInfoOpen && jobModalSprScene && jobModalTextScene) {
      jobModalBatch.clear();
      clearSceneMeshes(jobModalSprScene);
      clearSceneMeshes(jobModalTextScene);

      if (jobsTitleSpr) {
        drawSprite(jobModalBatch, jobsTitleSpr, {
          x: m.jobInfoOverlay.titleX,
          y: m.jobInfoOverlay.titleY,
          scaleX: m.jobInfoOverlay.titleScale,
          scaleY: m.jobInfoOverlay.titleScale,
          color: srgbToLinearTuple(m.colors.white),
        });
      }

      for (let i = 0; i < unlockedJobs.length; i++) {
        const job = unlockedJobs[i];
        const isSel = i === selectedJobIndex;
        const cardX = m.jobInfoOverlay.listX + (isSel ? m.jobInfoOverlay.cursorOffsetX : 0);
        const cardY = m.jobInfoOverlay.listFirstY + i * m.jobInfoOverlay.listPitchY;
        if (isSel) {
          const solidSpr = getCampSprite(s.jobCardSolid);
          if (solidSpr) {
            drawSprite(jobModalBatch, solidSpr, {
              x: cardX,
              y: cardY,
              scaleX: m.jobInfoOverlay.listScale,
              scaleY: m.jobInfoOverlay.listScale,
              color: srgbToLinearTuple(m.colors.pinkCursor),
            });
          }
        }
        const cardSpr = getCampSprite(job.cardSpriteIndex);
        if (cardSpr) {
          drawSprite(jobModalBatch, cardSpr, {
            x: cardX,
            y: cardY,
            scaleX: m.jobInfoOverlay.listScale,
            scaleY: m.jobInfoOverlay.listScale,
            color: srgbToLinearTuple(isSel ? m.colors.jobSelectedTint : m.colors.jobDimTint),
          });
        }
      }

      const activeJob = unlockedJobs[selectedJobIndex];
      if (activeJob) {
        textDrawer.draw(jobModalTextScene, {
          text: activeJob.description,
          x: m.jobInfoOverlay.detailX,
          y: m.jobInfoOverlay.detailY,
          fontSize: m.jobInfoOverlay.detailFontSize,
          lineHeight: m.jobInfoOverlay.detailLineHeight,
          color: m.colors.jobDetailText,
        });
      }

      drawGuideAndKeyHelp(jobModalBatch, true);
      jobModalSprScene.add(
        jobModalBatch.buildMeshes((u) => textures.get(u) ?? null, resolveSpriteMaterial),
      );
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    syncFromFsm();
    hitRegions.clear();
    const m = getCalendarLayout();

    if (jobInfoOpen) {
      for (let i = 0; i < unlockedJobs.length; i += 1) {
        const jy = m.jobInfoOverlay.listFirstY + i * m.jobInfoOverlay.listPitchY;
        const jw = m.header.nextMonthX - m.jobInfoOverlay.listX;
        hitRegions.addRect(`cal-job-${i}`, m.jobInfoOverlay.listX, jy, jw, m.jobInfoOverlay.listPitchY, {
          onHover: () => {
            if (selectedJobIndex !== i) {
              selectedJobIndex = i;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            selectedJobIndex = i;
            notifyRealtimeCue(appRef, 'cue.confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    hitRegions.addRect(
      'cal-month-prev',
      m.header.prevMonthX,
      m.header.bumperY,
      m.header.bumperLeftX - m.header.prevMonthX + m.header.bumperFontSize,
      m.header.bumperFontSize * 2,
      {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'prevTab', frame);
          return true;
        },
      },
    );
    hitRegions.addRect(
      'cal-month-next',
      m.header.bumperRightX,
      m.header.bumperY,
      m.header.nextMonthX - m.header.bumperRightX + m.header.bumperFontSize,
      m.header.bumperFontSize * 2,
      {
        onClick: () => {
          triggerScreenAction(appRef, selfApi.onAction, 'nextTab', frame);
          return true;
        },
      },
    );

    const halfW = m.grid.colPitch * m.constants.half;
    const halfH = m.grid.rowPitch * m.constants.half;
    for (const dayCell of currentDays) {
      const cx = m.grid.firstColX + dayCell.weekdayCol * m.grid.colPitch;
      const cy = m.grid.firstRowY + dayCell.row * m.grid.rowPitch;
      hitRegions.addRect(`cal-day-${dayCell.day}`, cx - halfW, cy - halfH, m.grid.colPitch, m.grid.rowPitch, {
        onHover: () => {
          if (selectedDay !== dayCell.day) {
            const prev = getSelectedCell();
            prevCursorCol = prev.weekdayCol;
            prevCursorRow = prev.row;
            selectedDay = dayCell.day;
            cursorMoveFrame = frame;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          if (selectedDay !== dayCell.day) {
            const prev = getSelectedCell();
            prevCursorCol = prev.weekdayCol;
            prevCursorRow = prev.row;
            selectedDay = dayCell.day;
            cursorMoveFrame = frame;
          }
          notifyRealtimeCue(appRef, 'cue.confirm', frame);
          return true;
        },
      });
    }
  }

  const selfApi = {
    id: 'calendar',
    subStates: CALENDAR_SUBSTATES,

    setContext(app: P3RApp): void {
      appRef = app;
    },

    onPointer(ev: PointerInput, frame: number): boolean {
      syncHitRegions(frame);
      return hitRegions.handlePointer(ev, frame);
    },

    preload(_subStateId: SubStateId): Promise<void> {
      if (!appRef) return Promise.resolve();
      return preloadOnce();
    },

    enter(from: MenuState, frame: number): void {
      const sub = appRef?.fsm.state().subStateId;
      lastSteadyUiKey = '';
      if (from.screenId !== 'calendar') {
        enterFrame = frame;
        monthChangeFrame = frame;
        cursorMoveFrame = frame;
      }
      if (from.screenId === 'root' && sub !== 'calendar.jobInfo') {
        monthIndex = defaultMonthIdx;
        prevMonthIndex = defaultMonthIdx;
        selectedDay = fixture.calendar.today;
        jobInfoOpen = false;
        selectedJobIndex = 0;
        unlockedJobs = buildUnlockedJobs(fixture.calendar.month, fixture.calendar.today);
      }
      refreshMonthDays();
      const cell = getSelectedCell();
      prevCursorCol = cell.weekdayCol;
      prevCursorRow = cell.row;
      syncFromFsm();
    },

    exit(_to: MenuState, _frame: number): void {
      jobInfoOpen = false;
    },

    reset(): void {
      hitRegions.clear();
      lastSteadyUiKey = '';
      monthIndex = defaultMonthIdx;
      prevMonthIndex = defaultMonthIdx;
      selectedDay = fixture.calendar.today;
      jobInfoOpen = false;
      selectedJobIndex = 0;
      unlockedJobs = buildUnlockedJobs(fixture.calendar.month, fixture.calendar.today);
      refreshMonthDays();
      const cell = getSelectedCell();
      prevCursorCol = cell.weekdayCol;
      prevCursorRow = cell.row;
      cursorMoveFrame = 0;
      monthChangeFrame = 0;
      enterFrame = 0;
    },

    onAction(action: Action, frame: number): boolean {
      syncFromFsm();
      const m = getCalendarLayout();

      if (jobInfoOpen) {
        if (action === 'up' || action === 'down') {
          if (unlockedJobs.length > 0) {
            const delta = action === 'down' ? 1 : -1;
            selectedJobIndex =
              (selectedJobIndex + delta + unlockedJobs.length) % unlockedJobs.length;
          }
          return true;
        }
        if (action === 'cancel' || action === 'detail') {
          jobInfoOpen = false;
          return false;
        }
        return false;
      }

      if (action === 'prevTab' || action === 'nextTab') {
        const delta = action === 'nextTab' ? 1 : -1;
        const nextIdx = Math.max(0, Math.min(ACADEMIC_MONTHS.length - 1, monthIndex + delta));
        if (nextIdx !== monthIndex) {
          prevMonthIndex = monthIndex;
          monthIndex = nextIdx;
          monthChangeFrame = frame;
          refreshMonthDays();
          const cell = getSelectedCell();
          prevCursorCol = cell.weekdayCol;
          prevCursorRow = cell.row;
          cursorMoveFrame = frame;
        }
        return true;
      }

      if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
        const prevCell = getSelectedCell();
        const stepMap: Record<string, number> = {
          left: -1,
          right: 1,
          up: -m.constants.daysInWeek,
          down: m.constants.daysInWeek,
        };
        const candidate = selectedDay + (stepMap[action] ?? 0);
        if (candidate >= 1 && candidate <= currentDays.length) {
          if (cursorMoveFrame !== frame) {
            prevCursorCol = prevCell.weekdayCol;
            prevCursorRow = prevCell.row;
            cursorMoveFrame = frame;
          }
          selectedDay = candidate;
        }
        return true;
      }

      if (action === 'detail') {
        jobInfoOpen = true;
        return false;
      }

      if (action === 'cancel') {
        return false;
      }

      return false;
    },

    render(frame: number): void {
      if (disposed || !appRef) return;
      setupRenderObjects();
      if (!compositor || !backdrop || !bgShaderMat) return;
      syncFromFsm();
      refreshMonthDays();

      backdrop.update(frame, enterFrame);

      const m = getCalendarLayout();
      const elapsedEnter = Math.max(0, frame - enterFrame);
      const maskDelay = getCalParamFrame('Edit_Mask_Sircle_Scale_Up_Delay');
      const maskFrame = getCalParamFrame('Edit_Mask_Sircle_Scale_Up_Frame');
      const whiteFrame = getCalParamFrame('Edit_White_Sircle_Scale_Up_Frame');

      const maskT = evaluateAnimFrames(ANIM_CURVE_ENTER, elapsedEnter, maskDelay, maskFrame);
      const whiteT = evaluateAnimFrames(ANIM_CURVE_ENTER, elapsedEnter, 0, whiteFrame);
      const maskR = m.bgShader.maskRadiusNorm * maskT;
      const whiteR = m.bgShader.whiteRadiusNorm * whiteT;
      bgShaderMat.uniforms.u_Mask_Sircle_Size.value = maskR;
      bgShaderMat.uniforms.u_Mask_Sircle_Scale.value = maskR + m.bgShader.maskFeatherNorm;
      bgShaderMat.uniforms.u_White_Sircle_Size.value = whiteR;
      bgShaderMat.uniforms.u_White_Sircle_Scale.value = whiteR + m.bgShader.whiteFeatherNorm;

      const common = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
      const rootWater = measurements['root-layout'] as RootLayoutWaterCount;
      const wlCount = Math.max(1, rootWater.backdrop.waterLightFrameCount);
      const namiOneFrame = Math.max(1, Number(common.NamiOneFrame ?? 1));
      const wlIndex = Math.floor(elapsedEnter / namiOneFrame) % wlCount;
      if (waterAMesh && waterAGeoms[wlIndex] && waterAMesh.geometry !== waterAGeoms[wlIndex]) {
        waterAMesh.geometry = waterAGeoms[wlIndex];
      }
      if (waterBMesh && waterBGeoms[wlIndex] && waterBMesh.geometry !== waterBGeoms[wlIndex]) {
        waterBMesh.geometry = waterBGeoms[wlIndex];
      }

      renderCalendarContent(frame);
      compositor.render(frame);
    },

    getDebugState(): CalendarDebugState {
      syncFromFsm();
      refreshMonthDays();
      const entry = ACADEMIC_MONTHS[monthIndex] ?? ACADEMIC_MONTHS[0];
      const cell = getSelectedCell();
      const currentFrame = appRef?.clock?.frame ?? Math.max(enterFrame, monthChangeFrame);
      const { displayMonthIndex } = computeDisplayedMonthTransition(currentFrame);
      return {
        subState: appRef?.fsm.state().subStateId ?? (jobInfoOpen ? 'calendar.jobInfo' : 'calendar.monthGrid'),
        monthIndex,
        displayedMonthIndex: displayMonthIndex,
        year: entry.year,
        month: entry.month,
        selectedDay,
        selectedMessage: cell?.messageText ?? '',
        jobInfoOpen,
        selectedJobIndex,
        unlockedJobs,
      };
    },
  };
  return selfApi;
}
