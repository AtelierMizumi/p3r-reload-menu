import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import { cssFontFamily } from '../../render/fontCss';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { characters, meta, params, plg, sprites } from '../../generated';
import { createCharaStage, type CharacterId, type CharaStage } from '../../render/chara3d';
import { rgbTupleToStyle, type RgbaTuple } from '../../render/color';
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
import { buildTextRun, glyphRunCanvasHeight, renderGlyphRunToTexture } from '../../render/text';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { CAMP_COMMON } from '../shared/campCommon';
import { FRAMES_PER_NATIVE_FRAME } from '../shared/charaShadow';
import { evaluateAnimFrames } from '../shared/easing';
import { createGuidePrompt } from '../shared/guidePrompt';
import { addSpritesAbove, createLabelFactory, createTiltedGroup, SPRITES_ABOVE_SHAPES, TILT, tiltedToScreen } from '../shared/tilted';
import {
  clearKeyHelpHitRegions,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
  handleKeyHelpPointer,
  inferActionForXsxButtonIndex,
  registerKeyHelpHitRegion,
} from '../shared/keyhelp';
import {
  createInitialStock,
  createPolygonGeometry,
  createRectGeometry,
  createConcaveGeometry,
  createRingGeometry,
  createSlantedRectGeometry,
  PERSONA_MEAS,
  resolveAffinityMarker,
  resolveCancelLabel,
  resolveFontFamily,
  resolvePlayerName,
  resolveReleaseConfirmBody,
  resolveSkillInfo,
  setBasicColor,
  srgbToLinearTuple,
  type StockPersona,
} from './data';

const CHARA_BLIT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CHARA_BLIT_FRAG = /* glsl */ `
uniform sampler2D uCharaTex;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uCharaTex, vUv);
  if (c.a <= 0.004) discard;
  vec3 straightRgb = clamp(c.rgb / c.a, 0.0, 1.0);
  gl_FragColor = vec4(straightRgb * uAlpha, c.a * uAlpha);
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

export interface PersonaScreenApi extends ScreenModule {
  onAction(action: Action, frame: number): boolean;
  dispose(): void;
  /** Frame at which the list was opened from another screen. */
  getOpenFrame(): number;
  getSelectedIndex(): number;
  getStockCount(): number;
  getEquippedPersonaId(): string;
  getEquippedPersona(): StockPersona | null;
  getCurrentPersonaId(): string;
  getCurrentPersonaSkills(): readonly string[];
  isBackgroundVisible(): boolean;
  getConfirmChoice(): number;
  isReleaseBlockedNoticeVisible(atFrame?: number): boolean;
  isSkillAffinityMode(): boolean;
}

const PERSONA_SUB_STATES: readonly SubStateId[] = [
  'persona.list',
  'persona.status',
  'persona.statusBackgroundOff',
  'persona.releaseConfirm',
];

/** Create the Camp Persona screen module (`persona.list`, `persona.status`, `statusBackgroundOff`, `releaseConfirm`). */
const FONT_ID_SKIP = 'Font_FOT-SkipPro-E';

export function createPersonaScreen(): PersonaScreenApi {
  const personaParams = params.DT_CampParamPersona.NewRow;
  const campFrames = sprites.SPR_UI_Camp.frames['0'] as unknown as SpriteDef[];
  const skillIconFrames = sprites.SPR_UI_ItemIcon_00_XSX.frames['0'] as unknown as SpriteDef[];
  const keyhelpLabelFrames = sprites.SPR_UI_Keyhelp_Camp.frames['0'] as unknown as SpriteDef[];
  const keyhelpBtnFrames = sprites.SPR_UI_Keyhelp_Camp_Button_XSX.frames['0'] as unknown as SpriteDef[];
  const fontFamily = resolveFontFamily();
  const playerName = resolvePlayerName();
  const cancelLabel = resolveCancelLabel();

  const M = PERSONA_MEAS;
  const T = M.timing;
  const C = M.colors;
  const DEG_TO_RAD = Math.PI / T.degHalfCircle;

  const LINEAR_WHITE = srgbToLinearTuple(C.white);
  const LINEAR_BLACK = srgbToLinearTuple(C.black);
  const LINEAR_CYAN = srgbToLinearTuple(C.listTextCyan);
  const LINEAR_PILL_NAVY = srgbToLinearTuple(C.listArcanaPillBg);
  const LINEAR_SEL_PILL = srgbToLinearTuple(C.listSelectedArcanaPill);
  const LINEAR_ARCANA_GREY = srgbToLinearTuple(C.statusArcanaGrey);
  const LINEAR_STATUS_CYAN = srgbToLinearTuple(C.statusCyan);
  const LINEAR_STATUS_NONE = srgbToLinearTuple(C.statusNone);
  const LINEAR_STATUS_NAVY = srgbToLinearTuple(C.statusNavy);
  const LINEAR_STATUS_BLUE = srgbToLinearTuple(C.statusBlue);
  const LINEAR_STATUS_CHEVRON = srgbToLinearTuple(C.statusChevron);

  let stock: StockPersona[] = [];
  let selectedIndex = 0;
  let equippedIndex = 0;
  let localSubState: SubStateId = 'persona.list';
  let screenEnterFrame = 0;
  let subStateEnterFrame = 0;
  let equipWipeStartFrame = -1;
  let switchFrame = -1;
  let switchFrom: readonly number[] = [];
  let confirmChoice = M.releaseConfirm.defaultChoice;
  let releaseBlockedNoticeVisible = false;
  let releaseBlockedFrame = -1;
  let skillAffinityMode = false;

  function checkReleaseBlockedActive(atFrame?: number): boolean {
    if (!releaseBlockedNoticeVisible) return false;
    if (atFrame === undefined) return true;
    if (releaseBlockedFrame < 0) return false;
    return (
      atFrame >= releaseBlockedFrame &&
      atFrame - releaseBlockedFrame < M.releaseBlockedBanner.durationFrames
    );
  }

  function clearReleaseBlockedNotice(): void {
    releaseBlockedNoticeVisible = false;
    releaseBlockedFrame = -1;
  }

  function resetStockState(): void {
    const init = createInitialStock();
    stock = init.personas;
    equippedIndex = init.equippedIndex;
    selectedIndex = 0;
    localSubState = 'persona.list';
    equipWipeStartFrame = -1;
    confirmChoice = M.releaseConfirm.defaultChoice;
    clearReleaseBlockedNotice();
    skillAffinityMode = false;
  }
  resetStockState();

  let appRef: P3RApp | null = null;
  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let listCharaStage: CharaStage | null = null;
  let statusCharaStage: CharaStage | null = null;
  let activePersonaModelId = '';
  let charaLoadPromise: Promise<void> = Promise.resolve();
  let uiTexturesPromise: Promise<void> | null = null;
  let unsubFsmTransition: (() => void) | null = null;

  const uiTextures = new Map<string, THREE.Texture>();
  const textTextureCache = new Map<string, { tex: THREE.CanvasTexture; w: number; h: number }>();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const bgScrimScene = create2DScene('persona-bg-scrim');
  const bgPolyScene = create2DScene('persona-bg-poly');
  const arcanaWordScene = create2DScene('persona-arcana-word');
  const watermarkScene = create2DScene('persona-watermark');
  const charaScene = create2DScene('persona-chara3d');
  const panelScene = create2DScene('persona-panels');
  const sprScene = create2DScene('persona-sprites');
  const textScene = create2DScene('persona-text');
  const overlayScene = create2DScene('persona-overlay');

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
    vertexShader: CHARA_BLIT_VERT,
    fragmentShader: STAT_PANEL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const labels = createLabelFactory();

  const whiteMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(whiteMat, C.white);
  const redMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(redMat, C.selectedRed);
  const navyMat = solidMat(C.statusNavy);
  const blueMat = solidMat(C.statusBlue);
  const stripeMat = solidMat(C.statusStripe);
  const statusRedMat = solidMat(C.statusRed);
  const trackMat = solidMat(C.statusTrack);
  const barShadowMat = solidMat(C.statusBarShadow);
  const fillMat = solidMat(C.statusCyan);
  const dimMat = createBasicMaterial2D({ opacity: C.dialogOverlayDim[3] });
  setBasicColor(dimMat, C.dialogOverlayDim);
  const dialogBorderMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(dialogBorderMat, C.dialogBorder);
  const dialogBgMat = createBasicMaterial2D({ opacity: C.dialogBg[3] });
  setBasicColor(dialogBgMat, C.dialogBg);
  const blackMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(blackMat, C.black);
  const pillNavyMat = createBasicMaterial2D({ opacity: C.listArcanaPillBg[3] });
  setBasicColor(pillNavyMat, C.listArcanaPillBg);
  const pillSelMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(pillSelMat, C.listSelectedArcanaPill);
  const equipFlashMat = createBasicMaterial2D({ opacity: C.equipFlashWhite[3] });
  setBasicColor(equipFlashMat, C.equipFlashWhite);
  const bgScrimMat = createBasicMaterial2D({ opacity: 1 });
  bgScrimMat.blending = THREE.MultiplyBlending;
  bgScrimMat.premultipliedAlpha = false;
  setBasicColor(bgScrimMat, C.backdropMultiplyScrim);
  bgScrimScene.add(createMesh2D(createRectGeometry(0, 0, meta.logicalWidth, meta.logicalHeight), bgScrimMat));

  const listTopWedgeMesh = createMesh2D(createPolygonGeometry(M.wedges.listTopWhiteWedge), whiteMat);

  const titleShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === M.titlePlg.shapeName);
  const titlePlgMat = createPlgMaterial(1);
  setBasicColor(titlePlgMat, C.titlePlgGrey);
  const titlePlgMesh = titleShape
    ? createMesh2D(buildPlgMesh(titleShape), titlePlgMat, M.titlePlg.x, M.titlePlg.y, 0)
    : null;
  if (titlePlgMesh) {
    titlePlgMesh.scale.set(M.titlePlg.scale, M.titlePlg.scale, 1);
    watermarkScene.add(titlePlgMesh);
  }

  const charaQuadGeom = createFullscreenQuadGeometry();
  const charaBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uCharaTex: { value: null },
      uAlpha: { value: 1 },
    },
    vertexShader: CHARA_BLIT_VERT,
    fragmentShader: CHARA_BLIT_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, 0, 0, 0);
  charaScene.add(charaBlitMesh);

  let arcanaWordMat: THREE.MeshBasicMaterial | null = null;
  const guidePrompt = createGuidePrompt();
  const sprBatch = createSpriteBatch();
  const bannerBatch = createSpriteBatch();
  const wordBatch = createSpriteBatch();
  const nextBatch = createSpriteBatch();
  const statBatch = createSpriteBatch();
  const iconBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  let lastSteadyUiKey = '';
  function clearSceneChildren(scene: THREE.Scene, disposeGeoAndMat: boolean): void {
    while (scene.children.length > 0) {
      const child = scene.children[0];
      scene.remove(child);
      if (disposeGeoAndMat) {
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              for (const m of obj.material) m.dispose();
            } else {
              obj.material?.dispose();
            }
          }
        });
      }
    }
  }

  function createPersonaCapsuleGeometry(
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

  function resolveUiTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function collectAllTextureUrls(): string[] {
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...sprites.SPR_UI_ItemIcon_00_XSX.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    for (const p of stock) {
      if (p.arcanaWordUrl) urls.add(p.arcanaWordUrl);
    }
    return [...urls];
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = collectAllTextureUrls();
    uiTexturesPromise = Promise.all(
      urls.map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false);
          tex.colorSpace = THREE.SRGBColorSpace;
          uiTextures.set(url, tex);
        }
      }),
    ).then(() => undefined);
    return uiTexturesPromise;
  }

  function getActiveSubState(): SubStateId {
    return appRef ? appRef.fsm.state().subStateId : localSubState;
  }

  function getCurrentPersona(): StockPersona | undefined {
    return stock[selectedIndex] ?? stock[0];
  }

  function resolvePersonaAnim(personaId: string): string {
    const personaMap = characters.personas as Record<string, { anims?: Record<string, unknown> }>;
    const entry = personaMap[personaId];
    const animKeys = entry?.anims ? Object.keys(entry.anims) : [];
    return animKeys[0] ?? `AM_BtlPs${personaId.slice(2)}`;
  }

  function ensurePersonaStages(): void {
    if (!appRef?.renderer) return;
    if (!listCharaStage) {
      listCharaStage = createCharaStage(appRef.renderer, 'persona', { personaCaptureMode: 'list' });
    }
    if (!statusCharaStage) {
      statusCharaStage = createCharaStage(appRef.renderer, 'persona', { personaCaptureMode: 'status' });
    }
  }

  function syncPersonaModel(personaId: string, animStartFrame: number): Promise<void> {
    ensurePersonaStages();
    if (!listCharaStage || !statusCharaStage) return Promise.resolve();
    if (activePersonaModelId === personaId) return charaLoadPromise;
    activePersonaModelId = personaId;
    const anim = resolvePersonaAnim(personaId);
    const charId = personaId as CharacterId;
    charaLoadPromise = Promise.all([
      listCharaStage.setCharacter(charId).then(() => listCharaStage?.play(anim, animStartFrame)),
      statusCharaStage.setCharacter(charId).then(() => statusCharaStage?.play(anim, animStartFrame)),
    ]).then(() => undefined);
    return charaLoadPromise;
  }

  function ensurePipeline(): void {
    if (!appRef?.renderer) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Persona',
        waterLightPrefix: 'UIM_UI_Camp_PersonaList_WaterLight',
        hologramRowKey: 'Persona',
      });
    }
    ensurePersonaStages();
    if (!compositor) {
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        { id: 'persona-bg-scrim', target: null, blendMode: 'multiply', scene: bgScrimScene, camera: cam },
        // Footage f1500, f1677: the shards float behind the white shapes and the persona.
        ...backdrop.buildHologramLayers(cam),
        { id: 'persona-bg-poly', target: null, blendMode: 'normal', scene: bgPolyScene, camera: cam },
        { id: 'persona-watermark', target: null, blendMode: 'normal', scene: watermarkScene, camera: cam },
        { id: 'persona-chara3d', target: null, blendMode: 'normal', scene: charaScene, camera: cam },
        { id: 'persona-arcana-word', target: null, blendMode: 'normal', scene: arcanaWordScene, camera: cam },
        { id: 'persona-panels', target: null, blendMode: 'normal', scene: panelScene, camera: cam },
        { id: 'persona-sprites', target: null, blendMode: 'normal', scene: sprScene, camera: cam },
        { id: 'persona-text', target: null, blendMode: 'normal', scene: textScene, camera: cam },
        { id: 'persona-overlay', target: null, blendMode: 'normal', scene: overlayScene, camera: cam },
      ];
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function getOrCreateTextTexture(
    str: string,
    fontSize: number,
    color: RgbaTuple,
    options: { outline?: boolean; italic?: boolean } = {},
  ): { tex: THREE.CanvasTexture; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    const outline = options.outline ?? false;
    const italic = options.italic ?? false;
    const key = `${str}|${fontFamily}|${fontSize}|${color.join(',')}|${outline ? 1 : 0}|${italic ? 1 : 0}`;
    const existing = textTextureCache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const fontDecl = `${italic ? 'italic bold ' : ''}${fontSize}px ${cssFontFamily(fontFamily)}`;
    ctx.font = fontDecl;
    const metrics = ctx.measureText(str);
    const pad = T.textCanvasPad;
    const w = Math.max(1, Math.ceil(metrics.width) + pad * 2);
    const h = Math.max(1, Math.ceil(fontSize * T.textLineHeightRatio) + pad);

    canvas.width = w;
    canvas.height = h;
    ctx.font = fontDecl;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    if (outline) {
      ctx.lineWidth = T.outlinePx;
      ctx.strokeStyle = rgbTupleToStyle(C.statusTabOutline);
      ctx.lineJoin = 'round';
      ctx.strokeText(str, pad, pad * T.half);
    }
    ctx.fillStyle = rgbTupleToStyle(color);
    ctx.fillText(str, pad, pad * T.half);

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    const entry = { tex, w, h };
    textTextureCache.set(key, entry);
    return entry;
  }

  function addTextMesh(
    targetScene: THREE.Scene,
    str: string,
    x: number,
    y: number,
    fontSize: number,
    color: RgbaTuple,
    options: { outline?: boolean; italic?: boolean; angleDeg?: number; centerX?: boolean } = {},
  ): void {
    if (!str) return;
    const entry = getOrCreateTextTexture(str, fontSize, color, options);
    if (!entry) return;
    const pad = T.textCanvasPad;
    const localX = options.centerX ? -entry.w * T.half : -pad;
    const localY = -pad * T.half;
    const geom = createRectGeometry(localX, localY, entry.w, entry.h);
    const mat = createBasicMaterial2D({ map: entry.tex, opacity: color[3] });
    const mesh = createMesh2D(geom, mat, x, y, 0);
    if (options.angleDeg) {
      mesh.rotation.z = options.angleDeg * DEG_TO_RAD;
    }
    targetScene.add(mesh);
  }

  /** List names in the game's own font metrics. */
  function getNameTexture(str: string, color: RgbaTuple): { tex: THREE.CanvasTexture; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    const key = `run|${str}|${color.join(',')}`;
    let entry = textTextureCache.get(key);
    if (!entry) {
      const run = buildTextRun(str, FONT_ID_SKIP, CAMP_COMMON.textStyles.list);
      const tex = renderGlyphRunToTexture(run, { color, flipY: false });
      tex.colorSpace = THREE.SRGBColorSpace;
      entry = { tex, w: Math.ceil(run.width), h: glyphRunCanvasHeight(run) };
      textTextureCache.set(key, entry);
    }
    return entry;
  }

  function drawDigitSequence(
    batch: SpriteBatch,
    str: string,
    startX: number,
    y: number,
    baseSpriteIdx: number,
    commaSpriteIdx: number | null,
    advance: number,
    commaAdvance: number,
    scale: number,
    color: RgbaTuple,
    angleDeg: number,
  ): void {
    const rad = angleDeg * DEG_TO_RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let cursorOffset = 0;

    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      let spr: SpriteDef | undefined;
      let step = advance;
      if (ch >= T.asciiZero && ch <= T.asciiNine) {
        spr = campFrames[baseSpriteIdx + (ch - T.asciiZero)];
      } else if (commaSpriteIdx !== null && str[i] === ',') {
        spr = campFrames[commaSpriteIdx];
        step = commaAdvance;
      }
      if (spr) {
        const yExtra = str[i] === ',' ? M.status.commaOffsetY : 0;
        drawSprite(batch, spr, {
          x: startX + cursorOffset * cos,
          y: y + cursorOffset * sin + yExtra,
          scaleX: scale,
          scaleY: scale,
          originX: T.half,
          originY: T.half,
          angleDeg,
          color,
        });
      }
      cursorOffset += step;
    }
  }

  function formatWithCommas(val: number): string {
    const s = String(Math.max(0, Math.floor(val)));
    let out = '';
    for (let i = 0; i < s.length; i += 1) {
      if (i > 0 && (s.length - i) % T.commaGroupDigits === 0) {
        out += ',';
      }
      out += s[i];
    }
    return out;
  }

  function drawKeyHelp(items: ReadonlyArray<{ button: number; label: number }>): void {
    clearKeyHelpHitRegions();
    const kh = M.keyHelp;
    let cursorX = kh.rightEdgeX;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      const lbl = keyhelpLabelFrames[item.label];
      const btn = getPlatformButtonSprite(item.button) ?? keyhelpBtnFrames[item.button];
      if (!lbl || !btn) continue;

      const lblW = lbl.width * kh.labelScale;
      const btnW = btn.width * kh.buttonScale;
      const lblH = lbl.height * kh.labelScale;
      const btnH = btn.height * kh.buttonScale;
      const totalW = btnW + kh.buttonLabelGap + lblW;
      const boxH = Math.max(btnH, lblH);
      const lblCenterX = cursorX - lblW * T.half;
      const btnCenterX = cursorX - lblW - kh.buttonLabelGap - btnW * T.half;

      registerKeyHelpHitRegion(
        cursorX - totalW,
        kh.y - boxH * T.half,
        totalW,
        boxH,
        inferActionForXsxButtonIndex(item.button),
      );

      drawSprite(overlayBatch, lbl, {
        x: lblCenterX,
        y: kh.y,
        scaleX: kh.labelScale,
        scaleY: kh.labelScale,
        originX: T.half,
        originY: T.half,
        color: LINEAR_WHITE,
      });
      drawSprite(overlayBatch, btn, {
        x: btnCenterX,
        y: kh.y,
        scaleX: kh.buttonScale,
        scaleY: kh.buttonScale,
        originX: T.half,
        originY: T.half,
        color: LINEAR_WHITE,
      });
      cursorX = btnCenterX - btnW * T.half - kh.itemGap;
    }
  }

  function renderReleaseBlockedBanner(): void {
    const b = M.releaseBlockedBanner;
    const msg = resolveReleaseConfirmBody('', true) || b.fallbackText;
    overlayScene.add(
      createMesh2D(
        createSlantedRectGeometry(b.x, b.y, b.width, b.height, b.slantStepX),
        dialogBorderMat,
      ),
    );
    overlayScene.add(
      createMesh2D(
        createSlantedRectGeometry(
          b.x + b.borderPx,
          b.y + b.borderPx,
          b.width - b.borderPx * 2,
          b.height - b.borderPx * 2,
          b.slantStepX,
        ),
        dialogBgMat,
      ),
    );
    overlayScene.add(
      createMesh2D(
        createSlantedRectGeometry(b.x, b.y, b.accentWidth, b.height, b.slantStepX),
        redMat,
      ),
    );
    addTextMesh(
      overlayScene,
      msg,
      b.x + b.textOffsetX,
      b.y + b.textOffsetY,
      b.fontSize,
      C.white,
    );
  }

  function renderList(elapsedSub: number, showReleaseBlockedBanner: boolean): void {
    const L = M.list;
    const siroT = evaluateAnimFrames(
      String(personaParams.PersonaInSiroItaAnimType),
      elapsedSub,
      Number(personaParams.PersonaInSiroItaWait),
      Number(personaParams.PersonaInSiroItaFrame),
    );
    const slideDist = Number(personaParams.PersonaInDist);
    const slideX = (1 - siroT) * slideDist;

    listTopWedgeMesh.position.set(slideX, 0, 0);
    bgPolyScene.add(listTopWedgeMesh);
    if (titlePlgMesh) {
      titlePlgMesh.visible = true;
      titlePlgMesh.position.set(M.titlePlg.x + slideX, M.titlePlg.y, 0);
    }

    const current = getCurrentPersona();
    if (current?.arcanaWordUrl) {
      const awTex = resolveUiTexture(current.arcanaWordUrl);
      if (awTex) {
        const awMat = createBasicMaterial2D({ map: awTex, opacity: C.arcanaWordCyan[3] });
        setBasicColor(awMat, [C.arcanaWordCyan[0], C.arcanaWordCyan[1], C.arcanaWordCyan[2], 0]);
        arcanaWordMat = awMat;
        const geom = createRectGeometry(
          -L.arcanaWordWidth * T.half,
          -L.arcanaWordHeight * T.half,
          L.arcanaWordWidth,
          L.arcanaWordHeight,
        );
        arcanaWordScene.add(createMesh2D(geom, awMat, L.arcanaWordCenterX, L.arcanaWordCenterY, 0));
      }
    }

    const eqCardSpr = campFrames[L.equipCardSpriteIndex];
    const pillSpr = campFrames[L.pillSpriteIndex];
    const lvSpr = campFrames[L.lvSpriteIndex];
    const dotSpr = campFrames[L.dotSpriteIndex];

    for (let i = 0; i < stock.length; i += 1) {
      const item = stock[i];
      const isSelected = i === selectedIndex;
      const isEquipped = i === equippedIndex;
      const extraY = i > selectedIndex ? L.belowSelectedOffsetY : isSelected ? L.selectedOffsetY : 0;
      const selShiftX = isSelected ? L.selectedTextShiftX : 0;
      const ry = L.rowStartY + i * L.rowStepY + extraY;

      if (isSelected) {
        const barRadius = L.selectedBarCornerRadius ?? 0;
        panelScene.add(
          createMesh2D(
            createRectGeometry(L.selectedBarX, ry + L.selectedRedOffsetY, L.selectedBarWidth, L.selectedRedHeight),
            redMat,
            slideX,
            0,
            0,
          ),
        );
        panelScene.add(
          createMesh2D(
            barRadius > 0
              ? createPersonaCapsuleGeometry(
                  L.selectedBarX,
                  ry + L.selectedBarYOffset,
                  L.selectedBarWidth,
                  L.selectedBarHeight,
                  barRadius,
                  true,
                )
              : createRectGeometry(L.selectedBarX, ry + L.selectedBarYOffset, L.selectedBarWidth, L.selectedBarHeight),
            whiteMat,
            slideX,
            0,
            0,
          ),
        );
      }

      if (isEquipped && eqCardSpr) {
        drawSprite(sprBatch, eqCardSpr, {
          x: L.equipCardX + slideX,
          y: ry + L.equipCardOffsetY,
          scaleX: L.equipCardScale,
          scaleY: L.equipCardScale,
          originX: T.half,
          originY: T.half,
          angleDeg: L.equipCardAngleDeg,
          color: LINEAR_WHITE,
        });
      }

      if (L.pillWidth !== undefined && L.pillHeight !== undefined) {
        panelScene.add(
          createMesh2D(
            createPersonaCapsuleGeometry(
              L.pillX,
              ry,
              L.pillWidth,
              L.pillHeight,
              L.pillCornerRadius ?? 0,
              false,
            ),
            isSelected ? pillSelMat : pillNavyMat,
            slideX,
            0,
            0,
          ),
        );
      } else if (pillSpr) {
        drawSprite(sprBatch, pillSpr, {
          x: L.pillX + slideX,
          y: ry,
          scaleX: L.pillScaleX,
          scaleY: L.pillScaleY,
          originX: T.half,
          originY: T.half,
          color: isSelected ? LINEAR_SEL_PILL : LINEAR_PILL_NAVY,
        });
      }

      const arcanaSpr = campFrames[L.arcanaSpriteBase + item.raceId];
      if (arcanaSpr) {
        drawSprite(sprBatch, arcanaSpr, {
          x: L.arcanaX + slideX,
          y: ry,
          scaleX: L.arcanaScale,
          scaleY: L.arcanaScale,
          originX: T.half,
          originY: T.half,
          color: isSelected ? LINEAR_BLACK : LINEAR_CYAN,
        });
      }

      if (isSelected && lvSpr) {
        drawSprite(sprBatch, lvSpr, {
          x: L.lvX + slideX,
          y: ry + L.lvOffsetY,
          scaleX: L.lvScale,
          scaleY: L.lvScale,
          originX: T.half,
          originY: T.half,
          color: LINEAR_BLACK,
        });
      }

      const lvStr = String(item.level);
      const digitStartX = L.levelRightX + selShiftX - (lvStr.length - 1) * L.levelDigitAdvance + slideX;
      drawDigitSequence(
        sprBatch,
        lvStr,
        digitStartX,
        ry,
        L.digitSpriteBase,
        null,
        L.levelDigitAdvance,
        0,
        isSelected ? L.selectedLevelScale : L.levelScale,
        isSelected ? LINEAR_BLACK : LINEAR_CYAN,
        0,
      );

      if (dotSpr) {
        drawSprite(sprBatch, dotSpr, {
          x: L.dotX + selShiftX + slideX,
          y: ry,
          scaleX: L.dotScale,
          scaleY: L.dotScale,
          originX: T.half,
          originY: T.half,
          color: isSelected ? LINEAR_BLACK : LINEAR_CYAN,
        });
      }

      const nameTex = getNameTexture(item.name, isSelected ? C.black : C.listTextCyan);
      if (nameTex) {
        const geom = createRectGeometry(0, 0, nameTex.w, nameTex.h);
        geom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        textScene.add(
          createMesh2D(geom, createBasicMaterial2D({ map: nameTex.tex, opacity: 1 }), L.nameX + selShiftX + slideX, ry + L.nameOffsetY, 0),
        );
      }
    }

    overlayScene.add(guidePrompt.build(L.promptSpriteIndex, L.promptX, L.promptY, resolveUiTexture));

    const kh = M.keyHelp;
    drawKeyHelp([
      { button: kh.buttons.y, label: kh.labels.stats },
      { button: kh.buttons.b, label: kh.labels.changePersona },
      { button: kh.buttons.a, label: kh.labels.back },
      { button: kh.buttons.menu, label: kh.labels.release },
    ]);

    if (showReleaseBlockedBanner) {
      renderReleaseBlockedBanner();
    }
  }

  /** Numbers and bars count up on opening, and run from the previous persona's values after a switch. */
  function shownStat(index: number, value: number, frame: number): number {
    const S = M.status;
    const curve = String(personaParams.PersonaInListAnimType);
    if (switchFrame >= subStateEnterFrame && switchFrom.length > 0) {
      const t = evaluateAnimFrames(curve, frame - switchFrame, S.rollSwitchWait, S.rollSwitchFrames);
      const from = switchFrom[index] ?? value;
      return Math.round(from + (value - from) * t);
    }
    return Math.round(value * evaluateAnimFrames(curve, frame - subStateEnterFrame, S.rollOpenWait, S.rollOpenFrames));
  }

  function isStatRollActive(frame: number): boolean {
    const S = M.status;
    return switchFrame >= 0 && frame - switchFrame <= S.rollSwitchWait + S.rollSwitchFrames + 1;
  }

  function renderStatus(frame: number, backgroundVisible: boolean): void {
    const S = M.status;
    if (titlePlgMesh) {
      titlePlgMesh.visible = false;
    }
    const current = getCurrentPersona();
    if (!backgroundVisible || !current) {
      return;
    }
    const isEquipped = selectedIndex === equippedIndex;
    const curve = String(personaParams.ItemPerListInAnimType);
    const elapsed = frame - subStateEnterFrame;
    const away = (wait: number, frames: number): number => 1 - evaluateAnimFrames(curve, elapsed, wait, frames);
    const bannerAway = away(S.openWaitFrames, S.openFrames);
    const boxAway = away(S.boxWaitFrames, S.boxFrames);
    const panelAway = away(S.panelWaitFrames, S.panelFrames);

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

    // Bright blue panels crossing the classroom.
    const panels = new THREE.Group();
    panels.position.set(S.panelOffset[0] * panelAway, S.panelOffset[1] * panelAway, 0);
    for (const points of S.bluePanels) panels.add(createMesh2D(createConcaveGeometry(points), blueMat));
    bgPolyScene.add(panels);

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
    bgPolyScene.add(sheet);

    plain(bannerBatch, S.arcanaCaptionSpriteIndex, S.arcanaCaption, LINEAR_ARCANA_GREY);
    // The arcana word leans; when the persona is equipped it gives way to the card, keeping its right edge.
    const ink = S.arcanaInk[current.raceId] ?? [0, 0];
    const wordScale = isEquipped ? S.arcanaScaleEquipped : S.arcanaScale;
    plain(wordBatch, S.arcanaNameSpriteBase + current.raceId, [0, 0], LINEAR_ARCANA_GREY);
    const word = new THREE.Group();
    word.matrixAutoUpdate = false;
    word.matrix.set(
      wordScale, -S.nameSlant, 0, S.arcanaCentreX + (ink[1] - ink[0]) * T.half * S.arcanaScale - ink[1] * wordScale,
      0, 1, 0, S.arcanaNameY,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    if (isEquipped) {
      for (const index of [S.equipCardSpriteIndex, S.sparkleSpriteIndex]) {
        const spr = campFrames[index];
        if (spr) drawSprite(bannerBatch, spr, { x: S.card[0], y: S.card[1], originX: T.half, originY: T.half, angleDeg: -TILT.angleDeg, color: LINEAR_WHITE });
      }
    }
    plain(bannerBatch, S.lvSpriteIndex, S.lv, LINEAR_BLACK);
    digits(bannerBatch, String(current.level), S.lvDigits, LINEAR_BLACK);
    plain(bannerBatch, S.nextSpriteIndex, S.next, LINEAR_BLACK);
    plain(bannerBatch, S.expSpriteIndex, S.exp, LINEAR_BLACK);
    digits(bannerBatch, formatWithCommas(current.nextExp), S.expDigits, LINEAR_BLACK);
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
    addSpritesAbove(word, wordBatch, resolveUiTexture);
    bannerInk.add(word);
    addSpritesAbove(bannerInk, bannerBatch, resolveUiTexture);
    addTo(bannerInk, labels.text(playerName, CAMP_COMMON.textStyles.list, C.statusCyan, S.playerName[0], S.playerName[1], { slant: S.nameSlant }));
    addTo(bannerInk, labels.text(current.name, CAMP_COMMON.textStyles.list, C.black, S.personaName[0], S.personaName[1], { slant: S.nameSlant }));
    addTo(bannerInk, labels.letter('L', S.letterL, S.letterOutlinePx));
    addTo(bannerInk, labels.letter('R', S.letterR, S.letterOutlinePx));
    bgPolyScene.add(bannerInk);

    // Affinities: these sprites stay upright, only their row follows the slope.
    for (let i = 0; i < current.affinities.length; i += 1) {
      const group = Math.floor(i / S.orbGroup) > 0 ? 1 : 0;
      const x = S.orb[0] + i * S.orbStep[0] + group * S.orbGroupGap[0] + bannerX;
      const y = S.orb[1] + i * S.orbStep[1] + group * S.orbGroupGap[1] + bannerY;
      const marker = resolveAffinityMarker(current.affinities[i]);
      const orb = campFrames[S.affinityOrbBase + i];
      if (marker.isWeak && orb) {
        for (const [grow, isWhite] of S.weakRings) {
          const ring = createMesh2D(
            createRingGeometry(0, 0, 0, 1, S.ringSegments),
            isWhite > 0 ? whiteMat : blueMat,
            x + orb.width * T.half,
            y + orb.height * T.half,
          );
          ring.scale.set(S.orbRadii[0] + grow, S.orbRadii[1] + grow, 1);
          ring.rotation.z = S.weakRingAngleDeg * DEG_TO_RAD;
          panelScene.add(ring);
        }
      }
      plain(sprBatch, S.affinityOrbBase + i, [x, y], LINEAR_WHITE);
      plain(sprBatch, marker.spriteIndex, [x + S.markerOffset[0], y + S.markerOffset[1]], LINEAR_WHITE);
    }

    // Skill box.
    const boxY = elapsed < S.boxWaitFrames ? meta.logicalHeight : S.boxOffsetY * boxAway;
    const [boxL, boxT, boxR, boxB] = S.box;
    panelScene.add(
      createMesh2D(createPersonaCapsuleGeometry(boxL, boxT + boxY, boxR - boxL, boxB - boxT, S.boxRadius, true), navyMat),
    );
    const slots = S.skillColsCount * S.skillRowsPerCol;
    for (let slot = 0; slot < slots; slot += 1) {
      const col = Math.floor(slot / S.skillRowsPerCol);
      const row = slot % S.skillRowsPerCol;
      const dx = col * S.stripeStepX;
      const dy = row * S.rowPitch + boxY;
      if ((col + row) % 2 === 0) {
        panelScene.add(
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
      addTo(textScene, labels.text(info.name, S.skillNameStyle, C.white, S.skillName[0] + dx, S.skillName[1] + dy, { slant: S.nameSlant }));
    }

    plain(nextBatch, S.nextSkillSpriteIndex, S.nextSkill, LINEAR_STATUS_BLUE);
    if (current.nextSkill) {
      plain(nextBatch, S.lvSpriteIndex, S.nextLv, LINEAR_STATUS_CYAN);
      digits(nextBatch, String(current.nextSkill.level), S.nextDigits, LINEAR_STATUS_CYAN);
      plain(sprBatch, S.pillSpriteIndex, [S.nextPill[0], S.nextPill[1] + boxY], LINEAR_STATUS_BLUE);
      const info = resolveSkillInfo(current.nextSkill.skillId);
      const icon = skillIconFrames[info.attrSpriteIndex];
      if (icon) {
        drawSprite(iconBatch, icon, { x: S.nextIcon[0], y: S.nextIcon[1] + boxY, scaleX: S.iconScale, scaleY: S.iconScale, color: LINEAR_WHITE });
      }
      addTo(textScene, labels.text(info.name, S.nextNameStyle, C.statusCyan, S.nextName[0], S.nextName[1] + boxY, { slant: S.nameSlant }));
    } else {
      plain(sprBatch, S.noneSpriteIndex, [S.nextNone[0], S.nextNone[1] + boxY], LINEAR_STATUS_NONE);
    }
    const nextInk = createTiltedGroup();
    nextInk.position.y += boxY;
    nextInk.add(nextBatch.buildMeshes(resolveUiTexture));
    textScene.add(nextInk, iconBatch.buildMeshes(resolveUiTexture));

    if (current.conception > 0) {
      plain(sprBatch, S.heartSpriteIndex, [S.heart[0], S.heart[1] + boxY], LINEAR_WHITE);
      if (current.level < current.baseLevel + S.heartMinLevelDelta) {
        for (const at of S.heartQuestions) plain(sprBatch, S.heartQuestionSpriteIndex, [at[0], at[1] + boxY], LINEAR_STATUS_CYAN);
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
      const shown = shownStat(i, current.stats[i] ?? 1, frame);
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
    addSpritesAbove(statSheet, statBatch, resolveUiTexture);
    panelScene.add(statSheet);

    if (equipWipeStartFrame >= 0) {
      const wipeElapsed = frame - equipWipeStartFrame;
      if (wipeElapsed >= 0 && wipeElapsed < T.equipWipeDurationFrames) {
        equipFlashMat.opacity = C.equipFlashWhite[3] * (1 - wipeElapsed / T.equipWipeDurationFrames);
        overlayScene.add(createMesh2D(createRectGeometry(0, 0, meta.logicalWidth, meta.logicalHeight), equipFlashMat));
      } else if (wipeElapsed >= T.equipWipeDurationFrames) {
        equipWipeStartFrame = -1;
      }
    }

    const kh = M.keyHelp;
    drawKeyHelp([
      { button: kh.buttons.dpad, label: kh.labels.background },
      { button: kh.buttons.y, label: kh.labels.viewSkillsAffinity },
      { button: kh.buttons.b, label: kh.labels.changePersona },
      { button: kh.buttons.a, label: kh.labels.back },
    ]);
  }

  function renderReleaseConfirmDialog(): void {
    const rc = M.releaseConfirm;
    const current = getCurrentPersona();
    const isBlocked = selectedIndex === equippedIndex;
    const bodyText = resolveReleaseConfirmBody(current?.name ?? '', isBlocked);

    overlayScene.add(createMesh2D(createRectGeometry(0, 0, meta.logicalWidth, meta.logicalHeight), dimMat));
    overlayScene.add(createMesh2D(createRectGeometry(rc.boxX, rc.boxY, rc.boxWidth, rc.boxHeight), dialogBorderMat));
    overlayScene.add(
      createMesh2D(
        createRectGeometry(
          rc.boxX + rc.borderPx,
          rc.boxY + rc.borderPx,
          rc.boxWidth - rc.borderPx * 2,
          rc.boxHeight - rc.borderPx * 2,
        ),
        dialogBgMat,
      ),
    );

    if (current) {
      addTextMesh(overlayScene, current.name, rc.titleX, rc.titleY, rc.titleFontSize, C.white);
    }
    addTextMesh(
      overlayScene,
      bodyText,
      rc.bodyX,
      rc.bodyY,
      rc.bodyFontSize,
      isBlocked ? C.errorRed : C.listTextCyan,
    );

    const optX = [rc.yesX, rc.noX];
    const optLabels = ['Yes', cancelLabel];
    for (let i = 0; i < optX.length; i += 1) {
      const isSelected = confirmChoice === i;
      overlayScene.add(
        createMesh2D(
          createSlantedRectGeometry(optX[i], rc.optionY, rc.optionWidth, rc.optionHeight, rc.slantStepX),
          isSelected ? whiteMat : blackMat,
        ),
      );
      addTextMesh(
        overlayScene,
        optLabels[i],
        optX[i] + rc.optionPaddingX,
        rc.optionY + rc.optionPaddingY,
        rc.bodyFontSize,
        isSelected ? C.black : C.white,
      );
    }
  }

  function preload(): Promise<void> {
    ensurePipeline();
    const cur = getCurrentPersona();
    return Promise.all([
      loadBootFonts(),
      ensureUiTextures(),
      backdrop ? backdrop.preload() : Promise.resolve(),
      cur ? syncPersonaModel(cur.personaId, screenEnterFrame) : Promise.resolve(),
    ]).then(() => undefined);
  }

  function enter(state: SubStateId | MenuState, frame: number): void {
    // The app passes the state being left; coming from another screen, the state to show is the menu's current one.
    const cameFromOutside = typeof state !== 'string' && state.screenId !== 'persona';
    const subId: SubStateId =
      typeof state === 'string' ? state : cameFromOutside && appRef ? appRef.fsm.state().subStateId : state.subStateId;
    const prevSub = localSubState;
    localSubState = subId;
    subStateEnterFrame = frame;
    switchFrame = -1;

    if (cameFromOutside || (subId === 'persona.list' && prevSub !== 'persona.status' && prevSub !== 'persona.releaseConfirm')) {
      screenEnterFrame = frame;
    }
    if (subId === 'persona.releaseConfirm') {
      confirmChoice = M.releaseConfirm.defaultChoice;
    } else if (subId !== 'persona.statusBackgroundOff') {
      clearReleaseBlockedNotice();
    }
    if (subId === 'persona.status' && prevSub === 'persona.list') {
      skillAffinityMode = false;
    }

    const cur = getCurrentPersona();
    if (cur) {
      void syncPersonaModel(cur.personaId, frame);
    }
  }

  function exit(_to: MenuState, _frame: number): void {
    // Preserve state across sub-screen transitions until reset().
  }

  function onAction(action: Action, frame: number): boolean {
    const sub = getActiveSubState();

    if (sub === 'persona.list') {
      if (action === 'up' || action === 'down') {
        if (stock.length === 0) return true;
        const delta = action === 'up' ? -1 : 1;
        selectedIndex = (selectedIndex + delta + stock.length) % stock.length;
        clearReleaseBlockedNotice();
        const cur = getCurrentPersona();
        if (cur) void syncPersonaModel(cur.personaId, frame);
        return true;
      }
      if (action === 'confirm') {
        equippedIndex = selectedIndex;
        equipWipeStartFrame = frame;
        clearReleaseBlockedNotice();
        return true;
      }
      if (action === 'option') {
        if (selectedIndex === equippedIndex) {
          releaseBlockedNoticeVisible = true;
          releaseBlockedFrame = frame;
          appRef?.audio?.play('cue.cancel', frame);
          return true;
        }
        clearReleaseBlockedNotice();
        confirmChoice = M.releaseConfirm.defaultChoice;
        return false;
      }
      return false;
    }

    if (sub === 'persona.status') {
      if (action === 'nextTab' || action === 'prevTab') {
        if (stock.length === 0) return true;
        const delta = action === 'prevTab' ? -1 : 1;
        const before = getCurrentPersona()?.stats ?? [];
        switchFrom = before.map((value, i) => shownStat(i, value, frame));
        switchFrame = frame;
        selectedIndex = (selectedIndex + delta + stock.length) % stock.length;
        const cur = getCurrentPersona();
        if (cur) void syncPersonaModel(cur.personaId, frame);
        return true;
      }
      if (action === 'confirm') {
        equippedIndex = selectedIndex;
        equipWipeStartFrame = frame;
        return true;
      }
      if (action === 'detail') {
        skillAffinityMode = !skillAffinityMode;
        return true;
      }
      return false;
    }

    if (sub === 'persona.releaseConfirm') {
      if (action === 'left' || action === 'right' || action === 'up' || action === 'down') {
        confirmChoice =
          confirmChoice === M.releaseConfirm.yesIndex ? M.releaseConfirm.noIndex : M.releaseConfirm.yesIndex;
        return true;
      }
      if (action === 'confirm') {
        if (confirmChoice === M.releaseConfirm.yesIndex && selectedIndex !== equippedIndex && stock.length > 1) {
          stock.splice(selectedIndex, 1);
          if (equippedIndex > selectedIndex) {
            equippedIndex -= 1;
          }
          if (selectedIndex >= stock.length) {
            selectedIndex = stock.length - 1;
          }
          const cur = getCurrentPersona();
          if (cur) void syncPersonaModel(cur.personaId, frame);
        }
        return false;
      }
      return false;
    }

    return false;
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const sub = getActiveSubState();
    const L = M.list;
    const S = M.status;
    const rc = M.releaseConfirm;

    if (sub === 'persona.list') {
      for (let i = 0; i < stock.length; i += 1) {
        const extraY = i > selectedIndex ? L.belowSelectedOffsetY : i === selectedIndex ? L.selectedOffsetY : 0;
        const ry = L.rowStartY + i * L.rowStepY + extraY;
        hitRegions.addRect(
          `persona-row-${i}`,
          L.selectedBarX,
          ry + L.selectedBarYOffset,
          L.selectedBarWidth,
          L.selectedBarHeight,
          {
            onHover: () => {
              if (selectedIndex !== i) {
                selectedIndex = i;
                clearReleaseBlockedNotice();
                const cur = getCurrentPersona();
                if (cur) void syncPersonaModel(cur.personaId, frame);
                notifyHoverSelectionChange(appRef, frame);
              }
              return true;
            },
            onClick: () => {
              selectedIndex = i;
              clearReleaseBlockedNotice();
              const cur = getCurrentPersona();
              if (cur) void syncPersonaModel(cur.personaId, frame);
              triggerScreenAction(appRef, onAction, 'confirm', frame);
              return true;
            },
          },
        );
      }
      return;
    }

    if (sub === 'persona.status' || sub === 'persona.statusBackgroundOff') {
      for (const [id, action, box, chevron] of [
        ['persona-status-prev', 'prevTab', S.letterL, S.chevronLeft],
        ['persona-status-next', 'nextTab', S.letterR, S.chevronRight],
      ] as const) {
        const a = tiltedToScreen(Math.min(box[0], chevron[0]), box[1]);
        const b = tiltedToScreen(Math.max(box[2], chevron[0]), box[3]);
        const top = Math.min(a.y, b.y);
        hitRegions.addRect(id, a.x, top, b.x - a.x, Math.max(a.y, b.y) - top, {
          onClick: () => {
            triggerScreenAction(appRef, onAction, action, frame);
            return true;
          },
        });
      }
      return;
    }

    if (sub === 'persona.releaseConfirm') {
      const optX = [rc.yesX, rc.noX];
      for (let i = 0; i < optX.length; i += 1) {
        hitRegions.addRect(`persona-release-${i}`, optX[i], rc.optionY, rc.optionWidth, rc.optionHeight, {
          onHover: () => {
            if (confirmChoice !== i) {
              confirmChoice = i;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            confirmChoice = i;
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
    }
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const sub = getActiveSubState();
    const isStatusLike = sub === 'persona.status' || sub === 'persona.statusBackgroundOff';
    const backgroundVisible = sub !== 'persona.statusBackgroundOff';
    const elapsedSub = Math.max(0, frame - subStateEnterFrame);

    backdrop.update(frame, M.backdrop.campInStartFrame);

    const cur = getCurrentPersona();
    if (cur) {
      void syncPersonaModel(cur.personaId, screenEnterFrame);
    }

    const stage = isStatusLike ? statusCharaStage : listCharaStage;
    if (stage) {
      charaBlitMat.uniforms.uCharaTex.value = stage.render(frame);
      const xOff = isStatusLike ? M.backdrop.statusHeroOffsetX : M.backdrop.listHeroOffsetX;
      const yOff = isStatusLike ? M.backdrop.statusHeroOffsetY : M.backdrop.listHeroOffsetY;
      const scale = isStatusLike ? M.status.modelScale : 1;
      // On opening, the list comes first; the persona then slides in from the right.
      const arrive = isStatusLike
        ? 1
        : evaluateAnimFrames(
            String(personaParams.PersonaInPersonaAnimType),
            frame - screenEnterFrame,
            M.list.modelDelayFrames,
            Number(personaParams.PersonaInPersonaFrame) * FRAMES_PER_NATIVE_FRAME,
          );
      charaBlitMesh.visible = isStatusLike || frame - screenEnterFrame >= M.list.modelDelayFrames;
      const [pivotX, pivotY] = M.status.modelPivot;
      charaBlitMesh.scale.set(scale, scale, 1);
      charaBlitMesh.position.set(
        xOff + (1 - arrive) * Number(personaParams.PersonaInPersonaDist) + pivotX * (1 - scale),
        yOff + pivotY * (1 - scale),
        0,
      );
    }

    if (
      releaseBlockedNoticeVisible &&
      releaseBlockedFrame >= 0 &&
      frame - releaseBlockedFrame >= M.releaseBlockedBanner.durationFrames
    ) {
      clearReleaseBlockedNotice();
    }
    const releaseBannerActive = checkReleaseBlockedActive(frame);

    const settleFrames = Number(personaParams.PersonaInSiroItaFrame ?? 1) * 4;
    const isSettled = elapsedSub > settleFrames;
    const stockKey = stock.map((s) => s.personaId).join(',');
    const uiKey = `${sub}|${selectedIndex}|${equippedIndex}|${confirmChoice}|${releaseBannerActive ? 1 : 0}|${skillAffinityMode ? 1 : 0}|${stockKey}|${getKeyHelpGlyphPlatform()}`;
    if (!isSettled || isStatRollActive(frame) || uiKey !== lastSteadyUiKey) {
      lastSteadyUiKey = isSettled ? uiKey : '';
      clearSceneChildren(bgPolyScene, false);
      clearSceneChildren(arcanaWordScene, true);
      arcanaWordMat = null;
      clearSceneChildren(panelScene, true);
      clearSceneChildren(textScene, true);
      clearSceneChildren(overlayScene, true);
      sprBatch.clear();
      for (const batch of [bannerBatch, wordBatch, nextBatch, statBatch, iconBatch]) batch.clear();
      overlayBatch.clear();

      if (isStatusLike) {
        renderStatus(frame, backgroundVisible);
      } else {
        renderList(elapsedSub, sub === 'persona.list' && releaseBannerActive);
        if (sub === 'persona.releaseConfirm') {
          renderReleaseConfirmDialog();
        }
      }

      clearSceneChildren(sprScene, true);
      sprScene.add(sprBatch.buildMeshes(resolveUiTexture));
      const overlaySprites = overlayBatch.buildMeshes(resolveUiTexture);
      overlayScene.add(overlaySprites);
    }

    if (arcanaWordMat) {
      // Only the opacity moves here, so nothing has to be rebuilt while the word fades in.
      arcanaWordMat.opacity =
        C.arcanaWordCyan[3] *
        evaluateAnimFrames(
          String(personaParams.PersonaInArcanaAnimType),
          elapsedSub,
          Number(personaParams.PersonaInArcanaWait) * FRAMES_PER_NATIVE_FRAME,
          Number(personaParams.PersonaInArcanaFrame) * FRAMES_PER_NATIVE_FRAME,
        );
    }

    compositor.render(frame);
  }

  function dispose(): void {
    unsubFsmTransition?.();
    unsubFsmTransition = null;
    lastSteadyUiKey = '';
    clearSceneChildren(sprScene, true);
    clearSceneChildren(bgScrimScene, true);
    clearSceneChildren(panelScene, true);
    clearSceneChildren(textScene, true);
    clearSceneChildren(overlayScene, true);
    clearSceneChildren(arcanaWordScene, true);
    sprBatch.dispose?.();
    overlayBatch.dispose?.();
    bgScrimMat.dispose();
    for (const entry of textTextureCache.values()) entry.tex.dispose();
    textTextureCache.clear();
    for (const tex of uiTextures.values()) tex.dispose();
    uiTextures.clear();
    charaQuadGeom.dispose();
    charaBlitMat.dispose();
    whiteMat.dispose();
    redMat.dispose();
    for (const mat of [navyMat, blueMat, stripeMat, statusRedMat, trackMat, barShadowMat, fillMat, statPanelMat]) mat.dispose();
    labels.dispose();
    dimMat.dispose();
    dialogBorderMat.dispose();
    dialogBgMat.dispose();
    blackMat.dispose();
    equipFlashMat.dispose();
    titlePlgMat.dispose();
    listCharaStage?.dispose();
    statusCharaStage?.dispose();
    backdrop?.dispose();
    compositor?.dispose();
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    if (hitRegions.handlePointer(ev, frame)) {
      return true;
    }
    return handleKeyHelpPointer(ev, (act) => triggerScreenAction(appRef, onAction, act, frame));
  }

  function reset(): void {
    hitRegions.clear();
    resetStockState();
    activePersonaModelId = '';
    const cur = getCurrentPersona();
    if (cur && appRef) {
      void syncPersonaModel(cur.personaId, 0);
    }
  }

  function setContext(app: P3RApp): void {
    appRef = app;
    unsubFsmTransition?.();
    unsubFsmTransition = app.fsm.onTransition((ev) => {
      const fromIsPersona = ev.from.screenId === 'persona';
      const toIsPersona = ev.to.screenId === 'persona';
      if (fromIsPersona && toIsPersona) {
        enter(ev.to, ev.to.frame);
      }
    });
  }

  return {
    id: 'persona',
    subStates: PERSONA_SUB_STATES,
    setContext,
    enter,
    exit,
    onAction,
    onPointer,
    render,
    preload,
    dispose,
    reset,
    getOpenFrame: () => screenEnterFrame,
    getSelectedIndex: () => selectedIndex,
    getStockCount: () => stock.length,
    getEquippedPersonaId: () => stock[equippedIndex]?.personaId ?? '',
    getEquippedPersona: () => stock[equippedIndex] ?? null,
    getCurrentPersonaId: () => stock[selectedIndex]?.personaId ?? '',
    getCurrentPersonaSkills: () => stock[selectedIndex]?.skills ?? [],
    isBackgroundVisible: () => getActiveSubState() !== 'persona.statusBackgroundOff',
    getConfirmChoice: () => confirmChoice,
    isReleaseBlockedNoticeVisible: (atFrame?: number) => checkReleaseBlockedActive(atFrame),
    isSkillAffinityMode: () => skillAffinityMode,
  };
}
