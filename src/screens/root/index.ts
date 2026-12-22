import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, notifyRealtimeCue, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { isReducedMotion } from '../../engine/motion';
import {
  assets,
  fixture,
  layout,
  measurements,
  meta,
  params,
  plg,
  sprites,
  uim,
} from '../../generated';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import { createCharaBlitMaterial, setCharaBlitExitTint } from '../../render/charaBlit';
import type { RgbaTuple } from '../../render/color';
import {
  create2DCamera,
  create2DScene,
  createBasicMaterial2D,
  createCompositor,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { createUimPlayer } from '../../render/uim';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import {
  CAMP_WIPE_MASK_GAIN,
  CAMP_WIPE_MASK_THRESHOLD,
  campWalletVisible,
  campWipeTracker,
  createCampExitTint,
  exitTintColors,
  type CampExitTint,
} from '../shared/campWipe';
import { evaluateAnimFrames } from '../shared/easing';
import { clearKeyHelpHitRegions, drawKeyHelpBar, getKeyHelpTextureUrls } from '../shared/keyhelp';

export interface RootMenuItemDef {
  readonly id: 'skill' | 'item' | 'equip' | 'persona' | 'stats' | 'quest' | 'socialLink' | 'calendar' | 'system';
  readonly key: 'SKILL' | 'ITEM' | 'EQUIP' | 'PERSONA' | 'STATS' | 'QUEST' | 'COMMU' | 'CALENDAR' | 'SYSTEM';
  readonly layoutKey: string;
  readonly helpLayoutKey: string;
  readonly whiteCursorKey: string;
  readonly redCursorKey: string;
  readonly openAction: string;
  readonly spriteIndex: number;
  readonly helpFgIndex: number;
  readonly helpBgIndex: number;
}

interface RootLayoutMeasurement {
  readonly menuGroupOrigin: { readonly x: number; readonly y: number };
  readonly menuSelectedScale: number;
  readonly menuItemSprites: Record<string, number>;
  readonly menuHelpSprites: Record<string, { readonly fg: number; readonly bg: number }>;
  readonly colors: {
    readonly white: RgbaTuple;
    readonly black: RgbaTuple;
    readonly unselectedCyan: RgbaTuple;
    readonly selectedRed: RgbaTuple;
    readonly cursorPink: RgbaTuple;
    readonly topNumGrey: RgbaTuple;
    readonly helpShadow: RgbaTuple;
  };
  readonly titleMain: { readonly x: number; readonly y: number; readonly scale: number };
  readonly topNum: {
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
    readonly scale: number;
  };
  readonly leftWhiteStrip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly leftWhiteWedge: { readonly vertices: readonly number[] };
  readonly wallet: {
    readonly baseX: number;
    readonly baseY: number;
    readonly width: number;
    readonly height: number;
    readonly borderPx: number;
    readonly textX: number;
    readonly textY: number;
    readonly digitScale: number;
    readonly digitAdvance: number;
    readonly commaAdvance: number;
    readonly yenAdvance: number;
    readonly labelX: number;
    readonly labelY: number;
    readonly labelScale: number;
    readonly labelSpriteIndex: number;
    readonly commaSpriteIndex: number;
    readonly yenSpriteIndex: number;
    readonly solidSpriteIndex: number;
  };
  readonly commandHelp: {
    readonly commandFgIndex: number;
    readonly commandBgIndex: number;
    readonly lineFgIndex: number;
    readonly lineBgIndex: number;
    readonly commandX: number;
    readonly commandY: number;
    readonly commandScale: number;
    readonly lineX: number;
    readonly lineY: number;
    readonly lineScaleX: number;
    readonly lineScaleY: number;
    readonly helpOffsetX: number;
    readonly helpOffsetY: number;
    readonly helpScale: number;
  };
  readonly suiteki: {
    readonly startSpriteIndex: number;
    readonly frameCount: number;
    readonly durationFrames: number;
    readonly scaleX: number;
    readonly scaleY: number;
  };
  readonly backdrop: {
    readonly campInStartFrame: number;
    readonly charaEnterFrames: number;
    readonly charaStartOffsetX: number;
    readonly siroItaStartOffsetX: number;
    readonly siroItaFrames: number;
    readonly charaStartAnimFrames: number;
    readonly heroOffsetX: number;
    readonly heroOffsetY: number;
    readonly heroClipTopX: number;
    readonly heroClipBotX: number;
    readonly heroClipFeather: number;
  };
}

interface LayoutRowPoint {
  readonly X: number;
  readonly Y: number;
  readonly Angle: number;
  readonly Scale: number;
}

interface CursorTriangleRow {
  readonly X0: number;
  readonly Y0: number;
  readonly X1: number;
  readonly Y1: number;
  readonly X2: number;
  readonly Y2: number;
}

export interface RootScreenModule extends ScreenModule {
  getSelectedIndex(): number;
  getSelectedItem(): RootMenuItemDef;
}

const CHAR_CODE_ZERO = '0'.charCodeAt(0);
const CHAR_CODE_NINE = '9'.charCodeAt(0);
const HALF = 1 / 2;
const HERO_MASK_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskTop.png';
const HERO_ANIM_START = 'A_PC0051_UIA0001_BASE_CampTopStart';
const HERO_ANIM_LOOP = 'A_PC0051_UIA0002_BASE_CampTopLoop';

function buildRootMenuItems(meas: RootLayoutMeasurement): readonly RootMenuItemDef[] {
  const specs: ReadonlyArray<{
    id: RootMenuItemDef['id'];
    key: RootMenuItemDef['key'];
    layoutSuffix: string;
    openAction: string;
  }> = [
    { id: 'skill', key: 'SKILL', layoutSuffix: 'SKILL', openAction: 'open.skill' },
    { id: 'item', key: 'ITEM', layoutSuffix: 'ITEM', openAction: 'open.item' },
    { id: 'equip', key: 'EQUIP', layoutSuffix: 'EQUIP', openAction: 'open.equip' },
    { id: 'persona', key: 'PERSONA', layoutSuffix: 'PERSONA', openAction: 'open.persona' },
    { id: 'stats', key: 'STATS', layoutSuffix: 'STATUS', openAction: 'open.stats' },
    { id: 'quest', key: 'QUEST', layoutSuffix: 'QUEST', openAction: 'open.quest' },
    { id: 'socialLink', key: 'COMMU', layoutSuffix: 'COMMU', openAction: 'open.socialLink' },
    { id: 'calendar', key: 'CALENDAR', layoutSuffix: 'CALENDAR', openAction: 'open.calendar' },
    { id: 'system', key: 'SYSTEM', layoutSuffix: 'SYSTEM', openAction: 'open.system' },
  ];

  return specs.map((spec) => {
    const helpIdx = meas.menuHelpSprites[spec.key];
    return {
      id: spec.id,
      key: spec.key,
      layoutKey: `TOP_ITEM_${spec.layoutSuffix}`,
      helpLayoutKey: `TOP_HELP_${spec.layoutSuffix}`,
      whiteCursorKey: `TOP_${spec.layoutSuffix}_W`,
      redCursorKey: `TOP_${spec.layoutSuffix}_R`,
      openAction: spec.openAction,
      spriteIndex: meas.menuItemSprites[spec.key],
      helpFgIndex: helpIdx.fg,
      helpBgIndex: helpIdx.bg,
    };
  });
}

const ROOT_MEAS = measurements['root-layout'] as RootLayoutMeasurement;

export function suitekiFrameIndex(elapsedCamp: number): number | null {
  const { startSpriteIndex, frameCount, durationFrames } = ROOT_MEAS.suiteki;
  if (elapsedCamp < 0 || elapsedCamp >= durationFrames) return null;
  return startSpriteIndex + Math.min(frameCount - 1, Math.floor((elapsedCamp / durationFrames) * frameCount));
}
export const ROOT_MENU_ITEMS: readonly RootMenuItemDef[] = buildRootMenuItems(ROOT_MEAS);

function createDynamicTriangleGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array(3 * 3);
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute('position', posAttr);
  geom.setIndex([0, 1, 2]);
  return geom;
}

function updateTriangleGeometry(
  geom: THREE.BufferGeometry,
  tri: CursorTriangleRow,
  offsetX: number,
  offsetY: number,
): void {
  const posAttr = geom.getAttribute('position') as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  arr[0] = offsetX + tri.X0;
  arr[1] = offsetY + tri.Y0;
  arr[2] = 0;
  arr[3] = offsetX + tri.X1;
  arr[4] = offsetY + tri.Y1;
  arr[3 + 2] = 0;
  arr[3 + 3] = offsetX + tri.X2;
  arr[3 + 4] = offsetY + tri.Y2;
  arr[4 + 4] = 0;
  posAttr.needsUpdate = true;
}

function createPolygonQuadGeometry(verts: readonly number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertCount = Math.floor(verts.length / 2);
  const positions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i += 1) {
    const src = i * 2;
    const dst = i * 3;
    positions[dst] = verts[src] ?? 0;
    positions[dst + 1] = verts[src + 1] ?? 0;
    positions[dst + 2] = 0;
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex([0, 1, 2, 0, 2, 3]);
  return geom;
}

const srgbTmpColor = new THREE.Color();

function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  srgbTmpColor.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [srgbTmpColor.r, srgbTmpColor.g, srgbTmpColor.b, rgba[3]];
}

function setBasicColor(mat: THREE.MeshBasicMaterial, rgba: RgbaTuple): void {
  mat.color.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  mat.opacity = rgba[3];
}

function formatYen(amount: number): string {
  return `¥${Math.max(0, Math.floor(amount)).toLocaleString('en-US')}`;
}

/** Create the Camp Root screen module (`root.idle`). */
export function createRootScreen(): RootScreenModule {
  const topParams = params.DT_CampParamTop.NewRow as Record<string, unknown>;
  const campFrames = sprites.SPR_UI_Camp.frames['0'];

  let appRef: P3RApp | null = null;
  let selectedIndex = 0;
  let campOpenFrame = ROOT_MEAS.backdrop.campInStartFrame;
  let screenEnterFrame = 0;
  let cursorSelectFrame = 0;
  let hasOpenedCamp = false;

  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let exitTint: CampExitTint | null = null;
  let charaStage: CharaStage | null = null;
  let charaReadyPromise: Promise<void> | null = null;
  let currentHeroAnim = '';
  let uiTexturesPromise: Promise<void> | null = null;
  const uiTextures = new Map<string, THREE.Texture>();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const whiteWedgeScene = create2DScene('root-white-wedge');
  const charaScene = create2DScene('root-chara3d');
  const titlePlgScene = create2DScene('root-title-plg');
  const baseSprScene = create2DScene('root-base-spr');
  const redCursorScene = create2DScene('root-red-cursor');
  const whiteCursorScene = create2DScene('root-white-cursor');
  const selectedBlackScene = create2DScene('root-selected-black-spr');
  const selectedSprScene = create2DScene('root-selected-spr');
  const walletBgScene = create2DScene('root-wallet-bg');
  const overlaySprScene = create2DScene('root-overlay-spr');
  const suitekiScene = create2DScene('root-suiteki');

  const whiteWedgeMat = createBasicMaterial2D({ color: new THREE.Color(1, 1, 1), opacity: 1 });
  const stripGeom = createPolygonQuadGeometry([
    ROOT_MEAS.leftWhiteStrip.x, ROOT_MEAS.leftWhiteStrip.y,
    ROOT_MEAS.leftWhiteStrip.x + ROOT_MEAS.leftWhiteStrip.width, ROOT_MEAS.leftWhiteStrip.y,
    ROOT_MEAS.leftWhiteStrip.x + ROOT_MEAS.leftWhiteStrip.width, ROOT_MEAS.leftWhiteStrip.y + ROOT_MEAS.leftWhiteStrip.height,
    ROOT_MEAS.leftWhiteStrip.x, ROOT_MEAS.leftWhiteStrip.y + ROOT_MEAS.leftWhiteStrip.height,
  ]);
  const wedgeGeom = createPolygonQuadGeometry(ROOT_MEAS.leftWhiteWedge.vertices);
  const stripMesh = createMesh2D(stripGeom, whiteWedgeMat, 0, 0, 0);
  const wedgeMesh = createMesh2D(wedgeGeom, whiteWedgeMat, 0, 0, 0);
  whiteWedgeScene.add(stripMesh);
  whiteWedgeScene.add(wedgeMesh);

  const LINEAR_UNSELECTED_CYAN = srgbToLinearTuple(ROOT_MEAS.colors.unselectedCyan);
  const LINEAR_SELECTED_RED = srgbToLinearTuple(ROOT_MEAS.colors.selectedRed);
  const LINEAR_HELP_SHADOW = srgbToLinearTuple(ROOT_MEAS.colors.helpShadow);

  const charaQuadGeom = createFullscreenQuadGeometry();
  const charaBlitMat = createCharaBlitMaterial({
    clipTopX: ROOT_MEAS.backdrop.heroClipTopX,
    clipBotX: ROOT_MEAS.backdrop.heroClipBotX,
    clipFeather: ROOT_MEAS.backdrop.heroClipFeather,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, 0, 0, 0);
  charaScene.add(charaBlitMesh);

  const walletBorderMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(walletBorderMat, ROOT_MEAS.colors.black);
  const walletFillMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(walletFillMat, ROOT_MEAS.colors.white);
  const walletW = ROOT_MEAS.wallet.width;
  const walletH = ROOT_MEAS.wallet.height;
  const innerW = walletW - ROOT_MEAS.wallet.borderPx * 2;
  const innerH = walletH - ROOT_MEAS.wallet.borderPx * 2;
  const walletBorderGeom = createPolygonQuadGeometry([0, 0, walletW, 0, walletW, walletH, 0, walletH]);
  const walletFillGeom = createPolygonQuadGeometry([0, 0, innerW, 0, innerW, innerH, 0, innerH]);
  const walletBorderMesh = createMesh2D(walletBorderGeom, walletBorderMat, 0, 0, 0);
  const walletFillMesh = createMesh2D(walletFillGeom, walletFillMat, 0, 0, 0);
  walletBgScene.add(walletBorderMesh);
  walletBgScene.add(walletFillMesh);

  const titleMainShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === 'TitleLogo_MAIN');
  const topNumShapes = Array.from({ length: ROOT_MEAS.menuItemSprites ? ROOT_MENU_ITEMS.length + 1 : 0 }, (_, idx) =>
    plg.PLG_UI_Camp.shapes.find((s) => s.name === `Top_Num_${idx}`),
  );

  const mainPlgMat = createPlgMaterial(1);
  setBasicColor(mainPlgMat, ROOT_MEAS.colors.black);
  const mainMesh = titleMainShape ? createMesh2D(buildPlgMesh(titleMainShape), mainPlgMat, 0, 0, 0) : null;
  if (mainMesh) {
    mainMesh.scale.set(ROOT_MEAS.titleMain.scale, ROOT_MEAS.titleMain.scale, 1);
    titlePlgScene.add(mainMesh);
  }

  const numPlgMat = createPlgMaterial(1);
  setBasicColor(numPlgMat, ROOT_MEAS.colors.topNumGrey);
  const numMeshes = topNumShapes.map((shape) => {
    if (!shape) return null;
    const mesh = createMesh2D(buildPlgMesh(shape), numPlgMat, 0, 0, 0);
    mesh.scale.set(ROOT_MEAS.topNum.scale, ROOT_MEAS.topNum.scale, 1);
    mesh.visible = false;
    titlePlgScene.add(mesh);
    return mesh;
  });

  const redCursorMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(redCursorMat, ROOT_MEAS.colors.cursorPink);
  const whiteCursorMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(whiteCursorMat, ROOT_MEAS.colors.white);

  const redCursorMesh = createMesh2D(createDynamicTriangleGeometry(), redCursorMat, 0, 0, 0);
  const whiteCursorMesh = createMesh2D(createDynamicTriangleGeometry(), whiteCursorMat, 0, 0, 0);
  redCursorMesh.frustumCulled = false;
  whiteCursorMesh.frustumCulled = false;
  redCursorScene.add(redCursorMesh);
  whiteCursorScene.add(whiteCursorMesh);

  const bouncePlayer = createUimPlayer(uim.UIM_UI_Camp_Cursor_In_Bounce);
  const pulsePlayer = createUimPlayer(uim.UIM_UI_Camp_Cursor_On);
  const txtCursorPlayer = createUimPlayer(uim.UIM_UI_Camp_Txt_Cursor_On);
  const bounceRefGeom = bouncePlayer.geometryAt(0);
  const pulseRefGeom = pulsePlayer.geometryAt(0);
  const txtCursorRefGeom = txtCursorPlayer.geometryAt(0);
  const txtCursorBasePos = txtCursorRefGeom.getAttribute('position');
  const txtCursorBaseW = Math.abs(txtCursorBasePos.getX(1) - txtCursorBasePos.getX(0));

  const baseBatch = createSpriteBatch();
  const selectedBlackBatch = createSpriteBatch();
  const selectedBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  const suitekiBatch = createSpriteBatch();

  function clearGroup(scene: THREE.Scene): void {
    while (scene.children.length > 0) {
      const child = scene.children[0];
      scene.remove(child);
      if (child instanceof THREE.Group) {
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

  function resolveUiTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    const maskUrl = assets[HERO_MASK_KEY];
    if (maskUrl) urls.add(maskUrl);
    uiTexturesPromise = Promise.all(
      [...urls].map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false);
          uiTextures.set(url, tex);
          if (maskUrl && url === maskUrl) {
            charaBlitMat.uniforms.uHeroMaskTex.value = tex;
            charaBlitMat.uniforms.uHasMask.value = 1;
          }
        }
      }),
    ).then(() => undefined);
    return uiTexturesPromise;
  }

  function ensureCharaStageReady(): Promise<void> {
    if (charaReadyPromise) return charaReadyPromise;
    if (!appRef) return Promise.resolve();
    const stage = createCharaStage(appRef.renderer, 'root');
    charaStage = stage;
    charaReadyPromise = stage
      .setCharacter('PC0051')
      .then(() => stage.play(HERO_ANIM_LOOP, campOpenFrame))
      .then(() => stage.play(HERO_ANIM_START, campOpenFrame))
      .then(() => {
        currentHeroAnim = HERO_ANIM_START;
      });
    return charaReadyPromise;
  }

  function ensurePipeline(): void {
    if (!appRef) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Top',
        waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
        hologramRowKey: 'Top',
      });
    }
    if (!compositor) {
      const tint = createCampExitTint(appRef.renderer);
      exitTint = tint;
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        {
          id: 'root-white-wedge',
          target: null,
          blendMode: 'normal',
          scene: whiteWedgeScene,
          camera: cam,
        },
        {
          id: 'root-title-plg',
          target: null,
          blendMode: 'normal',
          scene: titlePlgScene,
          camera: cam,
        },
        // MB_UI_P_Hologram shards: over the black title type and the ground, under Makoto. Footage root idle
        // (frames 200, 250) shows purple shards on the black type, and none on white skin or the wedge.
        ...backdrop.buildHologramLayers(cam),
        {
          id: 'root-exit-fill',
          target: null,
          blendMode: 'normal',
          render: (ctx) => {
            if (!appRef) return;
            const exiting = tint.update(campWipeTracker.outgoing('root', ctx.frame));
            setCharaBlitExitTint(
              charaBlitMat,
              exiting ? tint.maskTexture : null,
              exitTintColors().silhouette,
              CAMP_WIPE_MASK_THRESHOLD,
              CAMP_WIPE_MASK_GAIN,
              exitTintColors().inkBand,
            );
            appRef.renderer.setRenderTarget(ctx.target);
          },
          scene: tint.fillScene,
          camera: tint.fillCamera,
        },
        {
          id: 'root-chara3d',
          target: null,
          blendMode: 'normal',
          render: (ctx) => {
            if (!charaStage) return;
            charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
            charaStage.setBackdropOffsetPx(charaBlitMesh.position.x, charaBlitMesh.position.y);
            charaBlitMat.uniforms.uCharaTex.value = charaStage.render(ctx.frame);
          },
          scene: charaScene,
          camera: cam,
        },
        {
          id: 'root-base-spr',
          target: null,
          blendMode: 'normal',
          scene: baseSprScene,
          camera: cam,
        },
        {
          id: 'root-red-cursor',
          target: null,
          blendMode: 'normal',
          scene: redCursorScene,
          camera: cam,
        },
        {
          id: 'root-white-cursor-fill',
          target: null,
          blendMode: 'normal',
          scene: whiteCursorScene,
          camera: cam,
        },
        {
          id: 'root-white-cursor-mask',
          target: null,
          blendMode: 'mask',
          stencilRef: 1,
          scene: whiteCursorScene,
          camera: cam,
        },
        {
          id: 'root-selected-black-spr',
          target: null,
          blendMode: 'stencil-not-equal',
          stencilRef: 1,
          scene: selectedBlackScene,
          camera: cam,
        },
        {
          id: 'root-selected-spr',
          target: null,
          blendMode: 'stencil',
          stencilRef: 1,
          scene: selectedSprScene,
          camera: cam,
        },
        {
          id: 'root-wallet-bg',
          target: null,
          blendMode: 'normal',
          scene: walletBgScene,
          camera: cam,
        },
        {
          id: 'root-overlay-spr',
          target: null,
          blendMode: 'normal',
          scene: overlaySprScene,
          camera: cam,
        },
        {
          id: 'root-suiteki',
          target: null,
          blendMode: 'normal',
          scene: suitekiScene,
          camera: cam,
        },
      ];
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  /** `visible` is false while the root exit wipe has hidden the wallet (footage-fit, see campWalletVisible). */
  function drawWalletBox(batch: SpriteBatch, slideX: number, visible: boolean): void {
    walletBorderMesh.visible = visible;
    walletFillMesh.visible = visible;
    if (!visible) return;
    const w = ROOT_MEAS.wallet;
    const boxX = w.baseX + slideX;
    const boxY = w.baseY + (layout.DT_UILayout_CampRoot.TOP_MONEY as LayoutRowPoint).Y;

    walletBorderMesh.position.set(boxX, boxY, 0);
    walletFillMesh.position.set(boxX + w.borderPx, boxY + w.borderPx, 0);

    const formatted = formatYen(fixture.money);
    let cursorX = w.textX + slideX;
    for (const ch of formatted) {
      let spr: SpriteDef | undefined;
      let adv = w.digitAdvance;
      const code = ch.charCodeAt(0);
      if (ch === '¥') {
        spr = campFrames[w.yenSpriteIndex];
        adv = w.yenAdvance;
      } else if (ch === ',') {
        spr = campFrames[w.commaSpriteIndex];
        adv = w.commaAdvance;
      } else if (code >= CHAR_CODE_ZERO && code <= CHAR_CODE_NINE) {
        spr = campFrames[code - CHAR_CODE_ZERO];
        adv = w.digitAdvance;
      }
      if (spr) {
        drawSprite(batch, spr, {
          x: cursorX,
          y: w.textY,
          scaleX: w.digitScale,
          scaleY: w.digitScale,
          color: ROOT_MEAS.colors.black,
        });
      }
      cursorX += adv;
    }

    const labelSpr = campFrames[w.labelSpriteIndex];
    if (labelSpr) {
      drawSprite(batch, labelSpr, {
        x: w.labelX + slideX,
        y: w.labelY,
        scaleX: w.labelScale,
        scaleY: w.labelScale,
        color: ROOT_MEAS.colors.black,
      });
    }
  }

  function drawCommandHelp(batch: SpriteBatch, item: RootMenuItemDef): void {
    const ch = ROOT_MEAS.commandHelp;
    const helpPos = layout.DT_UILayout_CampRoot[item.helpLayoutKey] as LayoutRowPoint;
    const helpX = helpPos.X + ch.helpOffsetX;
    const helpY = helpPos.Y + ch.helpOffsetY;

    const fgSpr = campFrames[item.helpFgIndex];
    if (fgSpr) {
      drawSprite(batch, fgSpr, {
        x: helpX + 1,
        y: helpY + 1,
        scaleX: ch.helpScale,
        scaleY: ch.helpScale,
        color: LINEAR_HELP_SHADOW,
      });
      drawSprite(batch, fgSpr, {
        x: helpX,
        y: helpY,
        scaleX: ch.helpScale,
        scaleY: ch.helpScale,
        color: ROOT_MEAS.colors.white,
      });
    }

    const cmdFg = campFrames[ch.commandFgIndex];
    if (cmdFg) {
      drawSprite(batch, cmdFg, {
        x: ch.commandX + 1,
        y: ch.commandY + 1,
        scaleX: ch.commandScale,
        scaleY: ch.commandScale,
        color: LINEAR_HELP_SHADOW,
      });
      drawSprite(batch, cmdFg, {
        x: ch.commandX,
        y: ch.commandY,
        scaleX: ch.commandScale,
        scaleY: ch.commandScale,
        color: ROOT_MEAS.colors.white,
      });
    }

    const lineFg = campFrames[ch.lineFgIndex];
    if (lineFg) {
      drawSprite(batch, lineFg, {
        x: ch.lineX + 1,
        y: ch.lineY + 1,
        scaleX: ch.lineScaleX,
        scaleY: ch.lineScaleY,
        color: LINEAR_HELP_SHADOW,
      });
      drawSprite(batch, lineFg, {
        x: ch.lineX,
        y: ch.lineY,
        scaleX: ch.lineScaleX,
        scaleY: ch.lineScaleY,
        color: ROOT_MEAS.colors.white,
      });
    }
  }

  function getBounceElapsedFrames(frame: number): number {
    const initialEnter = screenEnterFrame === campOpenFrame && cursorSelectFrame === screenEnterFrame;
    const waitFrames = initialEnter ? Number(topParams.TopInWhiteCursorWait ?? 0) : 0;
    return frame - (cursorSelectFrame + waitFrames);
  }

  function computeSelectedTextScale(frame: number): number {
    if (appRef && isReducedMotion(appRef.clock.mode)) return 1;
    const dt = getBounceElapsedFrames(frame);
    if (dt < 0 || dt >= txtCursorPlayer.frameCount) return 1;
    txtCursorPlayer.updateGeometryAt(dt, txtCursorRefGeom);
    const pos = txtCursorRefGeom.getAttribute('position');
    const w = Math.abs(pos.getX(1) - pos.getX(0));
    return txtCursorBaseW > 0 ? w / txtCursorBaseW : 1;
  }

  function computeCursorBounceOffset(frame: number): { dx: number; scaleY: number } {
    if (appRef && isReducedMotion(appRef.clock.mode)) return { dx: 0, scaleY: 1 };
    const dt = getBounceElapsedFrames(frame);
    if (dt < 0) return { dx: 0, scaleY: 1 };
    if (dt < bouncePlayer.frameCount) {
      bouncePlayer.updateGeometryAt(dt, bounceRefGeom);
      const pos = bounceRefGeom.getAttribute('position');
      const cx = (pos.getX(0) + pos.getX(1)) * HALF;
      const dx = cx - (-bouncePlayer.geometryAt(0).getAttribute('position').getX(0) + bouncePlayer.geometryAt(0).getAttribute('position').getX(0));
      const baseCx = (bouncePlayer.geometryAt(0).getAttribute('position').getX(0) + bouncePlayer.geometryAt(0).getAttribute('position').getX(1)) * HALF;
      return { dx: cx - baseCx + dx * 0, scaleY: 1 };
    }
    const pulseDt = dt - bouncePlayer.frameCount;
    if (pulseDt < pulsePlayer.frameCount) {
      pulsePlayer.updateGeometryAt(pulseDt, pulseRefGeom);
      const pos = pulseRefGeom.getAttribute('position');
      const h = Math.abs(pos.getY(2) - pos.getY(0));
      const basePos = pulsePlayer.geometryAt(0).getAttribute('position');
      const baseH = Math.abs(basePos.getY(2) - basePos.getY(0));
      return { dx: 0, scaleY: baseH > 0 ? h / baseH : 1 };
    }
    return { dx: 0, scaleY: 1 };
  }

  function setContext(app: P3RApp): void {
    appRef = app;
    ensurePipeline();
  }

  async function preload(_subStateId: SubStateId): Promise<void> {
    ensurePipeline();
    await Promise.all([
      backdrop?.preload() ?? Promise.resolve(),
      ensureUiTextures(),
      ensureCharaStageReady(),
    ]);
    if (charaStage && appRef) {
      const reducedMotion = isReducedMotion(appRef.clock.mode);
      const elapsedCamp = Math.max(0, appRef.clock.frame - campOpenFrame);
      const isInitialEnter = !reducedMotion && screenEnterFrame === campOpenFrame;
      const targetHeroAnim =
        isInitialEnter && elapsedCamp < ROOT_MEAS.backdrop.charaStartAnimFrames
          ? HERO_ANIM_START
          : HERO_ANIM_LOOP;
      const animStart = targetHeroAnim === HERO_ANIM_START
        ? campOpenFrame
        : campOpenFrame + ROOT_MEAS.backdrop.charaStartAnimFrames;
      currentHeroAnim = targetHeroAnim;
      await charaStage.play(targetHeroAnim, animStart);
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const campFramesDef = sprites.SPR_UI_Camp?.frames;
    const pitch =
      ROOT_MENU_ITEMS.length > 1
        ? (layout.DT_UILayout_CampRoot[ROOT_MENU_ITEMS[1].layoutKey] as LayoutRowPoint).Y -
          (layout.DT_UILayout_CampRoot[ROOT_MENU_ITEMS[0].layoutKey] as LayoutRowPoint).Y
        : 0;
    for (let i = 0; i < ROOT_MENU_ITEMS.length; i += 1) {
      const item = ROOT_MENU_ITEMS[i];
      const pt = layout.DT_UILayout_CampRoot[item.layoutKey] as LayoutRowPoint;
      const fr = campFramesDef?.[String(item.spriteIndex)]?.[0];
      const w = (fr?.width ?? Math.abs(pitch) * 4) * ROOT_MEAS.menuSelectedScale;
      const h = (fr?.height ?? Math.abs(pitch)) * ROOT_MEAS.menuSelectedScale;
      const cx = ROOT_MEAS.menuGroupOrigin.x + pt.X;
      const cy = ROOT_MEAS.menuGroupOrigin.y + pt.Y;
      hitRegions.addRect(`root-${item.id}`, cx - w * HALF, cy - h * HALF, w, h, {
        onHover: () => {
          if (selectedIndex !== i) {
            selectedIndex = i;
            cursorSelectFrame = frame;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          selectedIndex = i;
          cursorSelectFrame = frame;
          if (appRef) {
            notifyRealtimeCue(appRef, 'cue.confirm', frame);
            appRef.fsm.dispatch(item.openAction);
          } else {
            triggerScreenAction(appRef, onAction, 'confirm', frame);
          }
          return true;
        },
      });
    }
  }

  function reset(): void {
    hitRegions.clear();
    selectedIndex = 0;
    campOpenFrame = ROOT_MEAS.backdrop.campInStartFrame;
    screenEnterFrame = 0;
    cursorSelectFrame = 0;
    hasOpenedCamp = false;
  }

  function onAction(action: Action, frame: number): boolean | void {
    if (action === 'down') {
      selectedIndex = (selectedIndex + 1) % ROOT_MENU_ITEMS.length;
      cursorSelectFrame = frame;
      return;
    }
    if (action === 'up') {
      selectedIndex = (selectedIndex - 1 + ROOT_MENU_ITEMS.length) % ROOT_MENU_ITEMS.length;
      cursorSelectFrame = frame;
      return;
    }
    if (action === 'confirm' && appRef) {
      const selected = ROOT_MENU_ITEMS[selectedIndex];
      appRef.fsm.dispatch(selected.openAction);
      return true;
    }
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    return hitRegions.handlePointer(ev, frame);
  }

  function enter(from: MenuState, frame: number): void {
    if (!hasOpenedCamp || from.screenId === 'root') {
      campOpenFrame = frame > 0 ? frame : ROOT_MEAS.backdrop.campInStartFrame;
      hasOpenedCamp = true;
    }
    screenEnterFrame = frame;
    cursorSelectFrame = frame;
  }

  function exit(_to: MenuState, _frame: number): void {
    // Preserve selectedIndex across submenu round-trips.
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const reducedMotion = isReducedMotion(appRef.clock.mode);
    const elapsedCamp = Math.max(0, frame - campOpenFrame);
    const elapsedEnter = Math.max(0, frame - screenEnterFrame);
    const isInitialEnter = !reducedMotion && screenEnterFrame === campOpenFrame;

    backdrop.update(frame, campOpenFrame, reducedMotion);

    // 1. Left white wedge & vertical MAIN strip
    const titleT = isInitialEnter
      ? evaluateAnimFrames(
          String(topParams.TopInTitleAnimType),
          elapsedEnter,
          Number(topParams.TopInTitleWait),
          Number(topParams.TopInTitleFrame),
        )
      : 1;
    const titleDist = Number(topParams.TopInDist);
    const titleOffsetX = (1 - titleT) * titleDist;

    const wedgeT = isInitialEnter
      ? evaluateAnimFrames(
          String(topParams.TopInTitleAnimType),
          elapsedEnter,
          Number(topParams.TopInTitleWait),
          ROOT_MEAS.backdrop.siroItaFrames,
        )
      : 1;
    const wedgeOffsetX = (1 - wedgeT) * ROOT_MEAS.backdrop.siroItaStartOffsetX;
    stripMesh.position.set(titleOffsetX, 0, 0);
    wedgeMesh.position.set(wedgeOffsetX, 0, 0);

    // 2. 3D Protagonist PC0051
    if (charaStage) {
      const targetHeroAnim =
        isInitialEnter && elapsedCamp < ROOT_MEAS.backdrop.charaStartAnimFrames
          ? HERO_ANIM_START
          : HERO_ANIM_LOOP;
      if (currentHeroAnim !== targetHeroAnim) {
        currentHeroAnim = targetHeroAnim;
        const animStart = targetHeroAnim === HERO_ANIM_START
          ? campOpenFrame
          : campOpenFrame + ROOT_MEAS.backdrop.charaStartAnimFrames;
        void charaStage.play(targetHeroAnim, animStart);
      }
      const charaT = isInitialEnter
        ? evaluateAnimFrames(
            String(topParams.TopInTitleAnimType),
            elapsedEnter,
            Number(topParams.TopInTitleWait),
            ROOT_MEAS.backdrop.charaEnterFrames,
          )
        : 1;
      charaBlitMesh.position.set(
        (1 - charaT) * ROOT_MEAS.backdrop.charaStartOffsetX + ROOT_MEAS.backdrop.heroOffsetX,
        ROOT_MEAS.backdrop.heroOffsetY,
        0,
      );
    }

    // 3. PLG TitleLogo_MAIN & Top_Num_0..9
    if (mainMesh) {
      mainMesh.position.set(ROOT_MEAS.titleMain.x + titleOffsetX, ROOT_MEAS.titleMain.y, 0);
    }
    const numFirstDigit = 0;
    const numSecondDigit = selectedIndex + 1;
    for (let i = 0; i < numMeshes.length; i++) {
      const nm = numMeshes[i];
      if (!nm) continue;
      if (i === numFirstDigit) {
        nm.visible = true;
        nm.position.set(ROOT_MEAS.topNum.x0 + titleOffsetX, ROOT_MEAS.topNum.y0, 0);
      } else if (i === numSecondDigit) {
        nm.visible = true;
        nm.position.set(ROOT_MEAS.topNum.x1 + titleOffsetX, ROOT_MEAS.topNum.y1, 0);
      } else {
        nm.visible = false;
      }
    }

    // 4. Menu items (SKILL..SYSTEM) + Cursors
    baseBatch.clear();
    selectedBlackBatch.clear();
    selectedBatch.clear();
    overlayBatch.clear();
    suitekiBatch.clear();

    const menuInterval = Number(topParams.TopInMenuInterval);
    const menuWait = Number(topParams.TopInMenuWait);
    const menuFrames = Number(topParams.TopInMenuFrame);
    const menuDist = Number(topParams.TopInMenuDist);
    const menuAnimType = String(topParams.TopInMenuAnimType);

    for (let i = 0; i < ROOT_MENU_ITEMS.length; i++) {
      const item = ROOT_MENU_ITEMS[i];
      const pt = layout.DT_UILayout_CampRoot[item.layoutKey] as LayoutRowPoint;
      const spr = campFrames[item.spriteIndex];
      if (!spr) continue;

      const itemT = isInitialEnter
        ? evaluateAnimFrames(menuAnimType, elapsedEnter, menuWait + i * menuInterval, menuFrames)
        : 1;
      const dx = (1 - itemT) * menuDist;
      const x = ROOT_MEAS.menuGroupOrigin.x + pt.X + dx;
      const y = ROOT_MEAS.menuGroupOrigin.y + pt.Y;

      if (i === selectedIndex) {
        const selectedScale = ROOT_MEAS.menuSelectedScale * computeSelectedTextScale(frame);
        drawSprite(selectedBlackBatch, spr, {
          x,
          y,
          scaleX: selectedScale,
          scaleY: selectedScale,
          angleDeg: pt.Angle,
          originX: HALF,
          originY: HALF,
          color: ROOT_MEAS.colors.black,
        });
        drawSprite(selectedBatch, spr, {
          x,
          y,
          scaleX: selectedScale,
          scaleY: selectedScale,
          angleDeg: pt.Angle,
          originX: HALF,
          originY: HALF,
          color: LINEAR_SELECTED_RED,
        });
      } else {
        drawSprite(baseBatch, spr, {
          x,
          y,
          scaleX: pt.Scale,
          scaleY: pt.Scale,
          angleDeg: pt.Angle,
          originX: HALF,
          originY: HALF,
          color: LINEAR_UNSELECTED_CYAN,
        });
      }
    }

    const activeItem = ROOT_MENU_ITEMS[selectedIndex];
    const activePt = layout.DT_UILayout_CampRoot[activeItem.layoutKey] as LayoutRowPoint;
    const activeCx = ROOT_MEAS.menuGroupOrigin.x + activePt.X;
    const activeCy = ROOT_MEAS.menuGroupOrigin.y + activePt.Y;

    const whiteCursorT = isInitialEnter
      ? evaluateAnimFrames(
          String(topParams.TopInWhiteCursorAnimType),
          elapsedEnter,
          Number(topParams.TopInWhiteCursorWait),
          Number(topParams.TopInWhiteCursorFrame),
        )
      : 1;
    const redCursorT = isInitialEnter
      ? evaluateAnimFrames(
          String(topParams.TopInRedCursorAnimType),
          elapsedEnter,
          Number(topParams.TopInRedCursorWait),
          Number(topParams.TopInRedCursorFrame),
        )
      : 1;

    const bounce = computeCursorBounceOffset(frame);
    const whiteTri = layout.DT_UITriangularCursor_CampRoot[activeItem.whiteCursorKey] as CursorTriangleRow;
    const redTri = layout.DT_UITriangularCursor_CampRoot[activeItem.redCursorKey] as CursorTriangleRow;

    updateTriangleGeometry(whiteCursorMesh.geometry, whiteTri, activeCx + bounce.dx, activeCy);
    whiteCursorMesh.visible = whiteCursorT > 0;
    whiteCursorMesh.scale.set(1, bounce.scaleY, 1);
    whiteCursorMesh.position.set((1 - whiteCursorT) * menuDist, 0, 0);

    updateTriangleGeometry(redCursorMesh.geometry, redTri, activeCx + bounce.dx, activeCy);
    redCursorMesh.visible = redCursorT > 0;
    redCursorMesh.scale.set(1, bounce.scaleY, 1);
    redCursorMesh.position.set((1 - redCursorT) * menuDist, 0, 0);

    // 5. Wallet & Command Help & KeyHelp
    clearKeyHelpHitRegions();
    drawWalletBox(overlayBatch, 0, campWalletVisible(campWipeTracker.outgoing('root', frame)));
    drawCommandHelp(overlayBatch, activeItem);
    drawKeyHelpBar(overlayBatch, [
      { button: 'B', label: 'confirm' },
      { button: 'A', label: 'close' },
    ]);

    // 6. Suiteki entry water splash, timed against the measured Camp opening.
    const suitekiIdx = isInitialEnter ? suitekiFrameIndex(elapsedCamp) : null;
    if (suitekiIdx !== null) {
      const suitekiSpr = campFrames[suitekiIdx];
      if (suitekiSpr) {
        drawSprite(suitekiBatch, suitekiSpr, {
          x: 0,
          y: 0,
          scaleX: ROOT_MEAS.suiteki.scaleX,
          scaleY: ROOT_MEAS.suiteki.scaleY,
          color: ROOT_MEAS.colors.white,
        });
      }
    }

    clearGroup(baseSprScene);
    baseSprScene.add(baseBatch.buildMeshes(resolveUiTexture));

    clearGroup(selectedBlackScene);
    selectedBlackScene.add(selectedBlackBatch.buildMeshes(resolveUiTexture));

    clearGroup(selectedSprScene);
    selectedSprScene.add(selectedBatch.buildMeshes(resolveUiTexture));

    clearGroup(overlaySprScene);
    overlaySprScene.add(overlayBatch.buildMeshes(resolveUiTexture));

    clearGroup(suitekiScene);
    suitekiScene.add(suitekiBatch.buildMeshes(resolveUiTexture));

    compositor.render(frame);
  }

  function dispose(): void {
    clearGroup(baseSprScene);
    clearGroup(selectedBlackScene);
    clearGroup(selectedSprScene);
    clearGroup(overlaySprScene);
    clearGroup(suitekiScene);
    baseBatch.dispose?.();
    selectedBlackBatch.dispose?.();
    selectedBatch.dispose?.();
    overlayBatch.dispose?.();
    suitekiBatch.dispose?.();
    stripGeom.dispose();
    wedgeGeom.dispose();
    charaQuadGeom.dispose();
    walletBorderGeom.dispose();
    walletFillGeom.dispose();
    bounceRefGeom.dispose();
    pulseRefGeom.dispose();
    txtCursorRefGeom.dispose();
    whiteWedgeMat.dispose();
    charaBlitMat.dispose();
    walletBorderMat.dispose();
    walletFillMat.dispose();
    mainPlgMat.dispose();
    numPlgMat.dispose();
    redCursorMat.dispose();
    whiteCursorMat.dispose();
    mainMesh?.geometry.dispose();
    for (const nm of numMeshes) {
      nm?.geometry.dispose();
    }
    redCursorMesh.geometry.dispose();
    whiteCursorMesh.geometry.dispose();
    for (const tex of uiTextures.values()) {
      tex.dispose();
    }
    uiTextures.clear();
    backdrop?.dispose();
    charaStage?.dispose();
    compositor?.dispose();
    exitTint?.dispose();
    exitTint = null;
  }

  return {
    id: 'root',
    subStates: ['root.idle'],
    setContext,
    preload,
    reset,
    onAction,
    onPointer,
    enter,
    exit,
    render,
    getSelectedIndex: () => selectedIndex,
    getSelectedItem: () => ROOT_MENU_ITEMS[selectedIndex],
    dispose,
  } as RootScreenModule & { dispose(): void };
}
