import { createGuidePrompt } from '../shared/guidePrompt';
import { toPoints } from '../shared/polygon';
import { createQuestListPage, listAlpha, QUEST_LIST } from './listPage';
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
  drawKeyHelpBar,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  type KeyHelpEntry,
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
  const urls = new Set<string>(sprites.SPR_UI_Camp.textures);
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
  let boardGroup: THREE.Group | null = null;
  const listPage = createQuestListPage((url) => textures.get(url) ?? null);
  const guidePrompt = createGuidePrompt();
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

  function clearSceneGroup(scene: THREE.Object3D | null): void {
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
    const band = createBasicMaterial2D({ opacity: FULL_OPACITY });
    boardScene.add(createMesh2D(new THREE.ShapeGeometry(new THREE.Shape(toPoints(QUEST_LIST.topBand))), band));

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

    boardGroup = new THREE.Group();
    boardScene.add(boardGroup);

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

      const board = boardGroup;
      if (board && board.userData.tab !== activeTab) {
        clearSceneGroup(board);
        board.userData.tab = activeTab;
        listPage.drawBoard(board, activeTab);
        const [red, green, blue] = QUEST_LIST.looks[activeTab].shape;
        silhouetteMat?.uniforms.uColor.value.set(red, green, blue, 1);
      }
      listPage.clear();
      if (highlightScene) {
        listPage.drawList(highlightScene, {
          tab: activeTab,
          items: list,
          cursor: cursorIdx,
          scroll: scrollIdx,
          visible: m.list.visibleRows,
          sortedByStatus: sortMode === 'no',
          alpha: listAlpha(frame - enterFrame, tabChangeFrame > enterFrame ? frame - tabChangeFrame : null),
        });
      }

      // Guide & KeyHelp
      const questLayout = layout.DT_UILayout_CampQuest as Record<string, { X: number; Y: number }>;
      const help = questLayout[activeTab === 'requests' ? 'QUEST_HELP_REQUEST_ROOT' : 'QUEST_HELP_MISSING_ROOT'];
      uiScene?.add(
        guidePrompt.build(activeTab === 'requests' ? s.promptRequests : s.promptMissing, help?.X ?? 0, help?.Y ?? 0, (url) => textures.get(url) ?? null),
      );
      const sort: KeyHelpEntry = { button: 'RT', label: sortMode === 'no' ? 'sortByNo' : 'sortByStatus', action: 'sort' };
      const info: KeyHelpEntry = { button: 'Y', label: 'info', action: 'detail' };
      const back: KeyHelpEntry = { button: 'A', label: detailOpen ? 'close' : 'back', action: 'cancel' };
      drawKeyHelpBar(batch, detailOpen ? [back] : activeTab === 'requests' ? [sort, info, back] : [info, back, sort], {
        y: m.guide.keyhelpY,
        rightX: m.guide.keyhelpRightX,
      });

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
