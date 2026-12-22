import * as THREE from 'three';
import type { P3RApp, ScreenModule } from '../../app';
import { loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { assets, meta, params, plg, sprites } from '../../generated';
import { createCharaStage, type CharaStage } from '../../render/chara3d';
import type { RgbaTuple } from '../../render/color';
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
import { CAMP_COMMON } from '../shared/campCommon';
import { createGuidePrompt } from '../shared/guidePrompt';
import { drawPartyRow, partyRowPolygons } from '../shared/partyPanel';
import { evaluateAnimFrames } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  drawSpriteWithShadow,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
  getPlatformButtonSprite,
} from '../shared/keyhelp';
import {
  buildInitialItemTabs,
  buildPartyMembers,
  getValidTargetPartyIndices,
  ITEM_MEAS,
  ITEM_TAB_DEFS,
  type PartyMemberEntry,
  type ResolvedItemEntry,
} from './data';
import { createTextSpriteCache } from './textHelper';

export { ITEM_TAB_DEFS } from './data';

export interface ItemScreenModule extends ScreenModule {
  getActiveTabIndex(): number;
  getSelectedIndex(): number;
  getScrollOffset(): number;
  getVisibleItems(): readonly ResolvedItemEntry[];
  isItemNew(index: number): boolean;
  isSelectedItemUsable(): boolean;
  getTargetPartyIndex(): number;
  getConfirmChoice(): number;
  getPartyMember(index: number): PartyMemberEntry;
  setPartyMemberHpSp(index: number, patch: { hp?: number; sp?: number }): void;
}

const HALF = 1 / 2;
const TEN = 4 + 4 + 2;
const CHAR_CODE_ZERO = '0'.charCodeAt(0);
const CHAR_CODE_NINE = '9'.charCodeAt(0);
const HERO_ANIM_START = 'A_PC0051_UIA0005_BASE_CampItemStart';
const HERO_ANIM_LOOP = 'A_PC0051_UIA0006_BASE_CampItemLoop';
const HERO_MASK_KEY = 'textures/Xrd777/UI/Camp/Textures/HeroGaussMask/T_UI_HeroGaussMaskItem.png';

const CHARA_MASK_VERT = /* glsl */ `
varying vec2 vUv;
varying float vLogicalY;
void main() {
  vUv = uv;
  vLogicalY = (modelMatrix * vec4(position, 1.0)).y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CHARA_MASK_FRAG = /* glsl */ `
uniform sampler2D uCharaTex;
uniform sampler2D uHeroMaskTex;
uniform float uHasMask;
uniform float uClipTopX;
uniform float uClipBotX;
uniform float uClipFeather;
uniform vec3 uSilDark;
uniform vec3 uSilLight;
uniform float uSilAlpha;
uniform float uHeaderBottomY;
uniform vec3 uHeaderTone;
uniform float uEdgeSlope;
varying float vLogicalY;
varying vec2 vUv;
void main() {
  // Below the captured frame the body edge keeps running along its own slope.
  float below = max(vUv.y - 1.0, 0.0) + max(-vUv.y, 0.0);
  vec4 chara = texture2D(uCharaTex, vec2(vUv.x + below * uEdgeSlope, vUv.y));
  vec3 straightRgb = chara.a > 0.0001 ? clamp(chara.rgb / chara.a, 0.0, 1.0) : vec3(0.0);
  // The game shows the white header through the hair as one flat grey.
  straightRgb = mix(straightRgb, uHeaderTone, step(vLogicalY, uHeaderBottomY));
  gl_FragColor = vec4(straightRgb, chara.a * uSilAlpha);
  #include <colorspace_fragment>
}
`;

const srgbTmp = new THREE.Color();

function srgbToLinearTuple(rgba: RgbaTuple): RgbaTuple {
  srgbTmp.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  return [srgbTmp.r, srgbTmp.g, srgbTmp.b, rgba[3]];
}

function setBasicColor(mat: THREE.MeshBasicMaterial, rgba: RgbaTuple): void {
  mat.color.setRGB(rgba[0], rgba[1], rgba[2], THREE.SRGBColorSpace);
  mat.opacity = rgba[3];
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
  const indices: number[] = [];
  for (let i = 1; i + 1 < vertCount; i += 1) {
    indices.push(0, i, i + 1);
  }
  geom.setIndex(indices);
  return geom;
}

function createSlantedRectGeometry(
  x: number,
  y: number,
  width: number,
  height: number,
  skewBottomX: number,
): THREE.BufferGeometry {
  return createPolygonQuadGeometry([
    x, y,
    x + width, y,
    x + width + skewBottomX, y + height,
    x + skewBottomX, y + height,
  ]);
}

/** Grow a fullscreen quad on every side by (marginX, marginY), letting UVs run past 0..1 to repeat the edge pixels. */
function extendQuadBeyondOffset(geom: THREE.BufferGeometry, marginX: number, marginY: number): void {
  const pos = geom.getAttribute('position');
  const uv = geom.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const right = pos.getX(i) > 0;
    const bottom = pos.getY(i) > 0;
    pos.setXY(i, pos.getX(i) + (right ? marginX : -marginX), pos.getY(i) + (bottom ? marginY : -marginY));
    const du = marginX / meta.logicalWidth;
    const dv = marginY / meta.logicalHeight;
    uv.setXY(i, uv.getX(i) + (uv.getX(i) > HALF ? du : -du), uv.getY(i) + (uv.getY(i) > HALF ? dv : -dv));
  }
}

/** Horizontal pill with fully rounded ends, origin at its top-left corner. */
function createCapsuleGeometry(width: number, height: number): THREE.BufferGeometry {
  const r = height * HALF;
  const shape = new THREE.Shape();
  shape.moveTo(r, 0);
  shape.lineTo(width - r, 0);
  shape.absarc(width - r, r, r, -Math.PI * HALF, Math.PI * HALF, false);
  shape.lineTo(r, height);
  shape.absarc(r, r, r, Math.PI * HALF, Math.PI * (1 + HALF), false);
  return new THREE.ShapeGeometry(shape);
}

function disposeSceneMeshes(scene: THREE.Scene): void {
  while (scene.children.length > 0) {
    const child = scene.children[0];
    scene.remove(child);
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

function drawNumericSprites(
  batch: SpriteBatch,
  frames: readonly SpriteDef[],
  value: number,
  startDigitIdx: number,
  x: number,
  y: number,
  advance: number,
  scale: number,
  color: RgbaTuple,
): number {
  const str = String(Math.max(0, Math.floor(value)));
  let cursorX = x;
  for (const ch of str) {
    const code = ch.charCodeAt(0);
    if (code >= CHAR_CODE_ZERO && code <= CHAR_CODE_NINE) {
      const spr = frames[startDigitIdx + (code - CHAR_CODE_ZERO)];
      if (spr) {
        drawSprite(batch, spr, {
          x: cursorX,
          y,
          scaleX: scale,
          scaleY: scale,
          color,
        });
      }
    }
    cursorX += advance;
  }
  return cursorX;
}

/** Create the Camp Item screen module (`item.list`, `item.targetSelect`, `item.confirmDialog`). */
export function createItemScreen(): ItemScreenModule {
  const itemParams = params.DT_CampParamItem.NewRow as Record<string, unknown>;
  const commonParams = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
  const campFrames = sprites.SPR_UI_Camp.frames['0'];
  const itemIconFrames = sprites.SPR_UI_ItemIcon_00_XSX?.frames['0'] ?? [];
  const partyFrames = sprites.SPR_UI_Camp_PartyPanel.frames['0'];
  const xsxButtonFrames = sprites.SPR_UI_Keyhelp_Camp_Button_XSX.frames['0'];

  const LINEAR_WHITE = srgbToLinearTuple(ITEM_MEAS.colors.white);
  const LINEAR_BLACK = srgbToLinearTuple(ITEM_MEAS.colors.black);
  const LINEAR_SELECTED_RED = srgbToLinearTuple(ITEM_MEAS.colors.selectedRed);
  const LINEAR_TAB_ARROW_RED = srgbToLinearTuple(ITEM_MEAS.colors.tabArrowRed);
  const LINEAR_USABLE_CYAN = srgbToLinearTuple(ITEM_MEAS.colors.usableCyan);
  const LINEAR_UNUSABLE_BLUE = srgbToLinearTuple(ITEM_MEAS.colors.unusableBlue);
  const LINEAR_HP_CYAN = srgbToLinearTuple(ITEM_MEAS.colors.hpCyan);
  const LINEAR_SP_YELLOW = srgbToLinearTuple(ITEM_MEAS.colors.spYellow);
  const LINEAR_HELP_SHADOW = srgbToLinearTuple(ITEM_MEAS.colors.helpShadow);

  let partyMembers: PartyMemberEntry[] = buildPartyMembers();
  const validTargets = getValidTargetPartyIndices(partyMembers);

  let tabs = buildInitialItemTabs();
  let activeTabIndex = ITEM_MEAS.tabs.defaultTabIndex;
  let selectedIndex = 0;
  let scrollOffset = 0;
  let prevCursorRow = 0;
  let cursorSlideStartFrame = 0;
  let targetListPos = 0;
  let confirmChoice = 0;

  let appRef: P3RApp | null = null;
  let campOpenFrame = 0;
  let screenEnterFrame = 0;
  let tabSwitchFrame = 0;
  let currentHeroAnim = '';

  let compositor: Compositor | null = null;
  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;
  let charaReadyPromise: Promise<void> | null = null;
  let uiTexturesPromise: Promise<void> | null = null;
  const uiTextures = new Map<string, THREE.Texture>();
  const textCache = createTextSpriteCache();

  const cam = create2DCamera(meta.logicalWidth, meta.logicalHeight);
  const bgPlgScene = create2DScene('item-bg-plg');
  const charaScene = create2DScene('item-chara3d');
  const partyBarScene = create2DScene('item-party-bars');
  const partyTextScene = create2DScene('item-party-text');
  const listCursorScene = create2DScene('item-list-cursor');
  const listSpriteScene = create2DScene('item-list-sprites');
  const listTextScene = create2DScene('item-list-text');
  const overlayScene = create2DScene('item-overlay');
  const dialogScene = create2DScene('item-dialog');

  const topWhiteMat = createBasicMaterial2D({ opacity: 1 });
  setBasicColor(topWhiteMat, ITEM_MEAS.colors.white);
  const topWhiteGeom = createPolygonQuadGeometry(ITEM_MEAS.topWhiteWedge.vertices);
  const topWhiteMesh = createMesh2D(topWhiteGeom, topWhiteMat, 0, 0, 0);

  const itemPlgShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === ITEM_MEAS.titlePlg.shapeName);
  const itemPlgMat = createPlgMaterial(ITEM_MEAS.colors.titlePlgGrey[3]);
  setBasicColor(itemPlgMat, ITEM_MEAS.colors.titlePlgGrey);
  const itemPlgMesh = itemPlgShape
    ? createMesh2D(buildPlgMesh(itemPlgShape), itemPlgMat, ITEM_MEAS.titlePlg.x, ITEM_MEAS.titlePlg.y, 0)
    : null;
  if (itemPlgMesh) {
    itemPlgMesh.rotation.z = THREE.MathUtils.degToRad(ITEM_MEAS.titlePlg.angleDeg);
    itemPlgMesh.scale.set(ITEM_MEAS.titlePlg.scale, ITEM_MEAS.titlePlg.scale, 1);
  }

  // The hero is drawn off-centre, so the quad is stretched back to the screen's left and bottom edges with clamped UVs.
  const charaQuadGeom = createFullscreenQuadGeometry();
  extendQuadBeyondOffset(charaQuadGeom, ITEM_MEAS.hero.offsetX * 2, ITEM_MEAS.hero.offsetY * 2);
  const silDarkLin = srgbToLinearTuple(ITEM_MEAS.hero.silDark);
  const silLightLin = srgbToLinearTuple(ITEM_MEAS.hero.silLight);
  const charaBlitMat = new THREE.ShaderMaterial({
    uniforms: {
      uCharaTex: { value: null },
      uHeroMaskTex: { value: null },
      uHasMask: { value: 0 },
      uClipTopX: { value: ITEM_MEAS.hero.clipTopX },
      uClipBotX: { value: ITEM_MEAS.hero.clipBotX },
      uClipFeather: { value: ITEM_MEAS.hero.clipFeather },
      uSilDark: { value: new THREE.Vector3(silDarkLin[0], silDarkLin[1], silDarkLin[2]) },
      uSilLight: { value: new THREE.Vector3(silLightLin[0], silLightLin[1], silLightLin[2]) },
      uSilAlpha: { value: ITEM_MEAS.hero.silAlpha },
      uEdgeSlope: { value: ITEM_MEAS.hero.silhouetteEdgeSlope },
      uHeaderBottomY: { value: ITEM_MEAS.topWhiteWedge.vertices[ITEM_MEAS.topWhiteWedge.vertices.length - 1] },
      uHeaderTone: { value: new THREE.Vector3(...srgbToLinearTuple(ITEM_MEAS.hero.headerTone).slice(0, 3)) },
    },
    vertexShader: CHARA_MASK_VERT,
    fragmentShader: CHARA_MASK_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const charaBlitMesh = createMesh2D(charaQuadGeom, charaBlitMat, 0, 0, 0);
  charaScene.add(charaBlitMesh);

  const guidePrompt = createGuidePrompt();
  const partyPortraitBatch = createSpriteBatch();
  const partyBarBatch = createSpriteBatch();
  const listSpriteBatch = createSpriteBatch();
  const overlayBatch = createSpriteBatch();
  let lastSteadyUiKey = '';
  const itemShardEntries = (ITEM_MEAS.hero.shards ?? []).map((shard) => {
    const sc =
      shard.tint === 'pink'
        ? (ITEM_MEAS.colors.shardPink ?? ITEM_MEAS.colors.white)
        : (ITEM_MEAS.colors.shardOrange ?? ITEM_MEAS.colors.white);
    const sMat = createBasicMaterial2D({ opacity: sc[3] });
    setBasicColor(sMat, sc);
    const sGeom = createPolygonQuadGeometry(shard.points);
    return {
      mesh: createMesh2D(sGeom, sMat, 0, 0, 0),
      releaseGeom: guardPooledDispose(sGeom),
      releaseMat: guardPooledDispose(sMat),
    };
  });

  function resolveUiTexture(url: string): THREE.Texture | null {
    return uiTextures.get(url) ?? null;
  }

  function ensureUiTextures(): Promise<void> {
    if (uiTexturesPromise) return uiTexturesPromise;
    const urls = new Set<string>([
      ...sprites.SPR_UI_Camp.textures,
      ...(sprites.SPR_UI_ItemIcon_00_XSX?.textures ?? []),
      ...sprites.SPR_UI_Camp_PartyPanel.textures,
      ...sprites.SPR_UI_Keyhelp_Camp_Button_XSX.textures,
      ...getKeyHelpTextureUrls(),
    ]);
    const maskUrl = assets[HERO_MASK_KEY];
    if (maskUrl) urls.add(maskUrl);
    uiTexturesPromise = Promise.all(
      [...urls].map(async (url) => {
        const img = await loadTextureImage(url);
        if (img) {
          const tex = createImageTexture(img, false, { colorSpace: THREE.SRGBColorSpace });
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
    const stage = createCharaStage(appRef.renderer, 'item', { renderMode: 'itemSilhouette' });
    charaStage = stage;
    charaReadyPromise = stage
      .setCharacter('PC0051')
      .then(() => stage.play(HERO_ANIM_START, screenEnterFrame))
      .then(() => {
        currentHeroAnim = HERO_ANIM_START;
      });
    return charaReadyPromise;
  }

  function ensurePipeline(): void {
    if (!appRef) return;
    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Item',
        waterLightPrefix: 'UIM_UI_Camp_Item_WaterLight',
        hologramRowKey: 'Item',
      });
    }
    if (!compositor) {
      const layers: LayerDef[] = [
        ...backdrop.buildLayers(cam),
        { id: 'item-bg-plg', target: null, blendMode: 'normal', scene: bgPlgScene, camera: cam },
        {
          id: 'item-chara3d',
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
        // MB_UI_P_Hologram shards: hard light over the scene; the game never shows them on the party rows or the list.
        ...backdrop.buildHologramLayers(cam),
        { id: 'item-party-bars', target: null, blendMode: 'normal', scene: partyBarScene, camera: cam },
        { id: 'item-party-text', target: null, blendMode: 'normal', scene: partyTextScene, camera: cam },
        { id: 'item-list-cursor', target: null, blendMode: 'normal', scene: listCursorScene, camera: cam },
        { id: 'item-list-sprites', target: null, blendMode: 'normal', scene: listSpriteScene, camera: cam },
        { id: 'item-list-text', target: null, blendMode: 'normal', scene: listTextScene, camera: cam },
        { id: 'item-overlay', target: null, blendMode: 'normal', scene: overlayScene, camera: cam },
        { id: 'item-dialog', target: null, blendMode: 'normal', scene: dialogScene, camera: cam },
      ];
      compositor = createCompositor(appRef.renderer, layers);
    }
  }

  function getActiveList(): ResolvedItemEntry[] {
    return tabs[activeTabIndex] ?? [];
  }

  function syncScrollToSelected(): void {
    const list = getActiveList();
    const vis = ITEM_MEAS.list.visibleRows;
    if (list.length <= vis) {
      scrollOffset = 0;
      return;
    }
    if (selectedIndex < scrollOffset) {
      scrollOffset = selectedIndex;
    } else if (selectedIndex >= scrollOffset + vis) {
      scrollOffset = selectedIndex - vis + 1;
    }
    scrollOffset = Math.max(0, Math.min(scrollOffset, list.length - vis));
  }

  function markLeftItemVisited(prevIndex: number): void {
    const list = getActiveList();
    if (prevIndex >= 0 && prevIndex < list.length && prevIndex !== selectedIndex) {
      list[prevIndex].isNew = false;
    }
  }

  function moveListCursor(delta: number, frame: number): void {
    const list = getActiveList();
    if (list.length === 0) return;
    prevCursorRow = selectedIndex - scrollOffset;
    const prevIdx = selectedIndex;
    selectedIndex = (selectedIndex + delta + list.length) % list.length;
    markLeftItemVisited(prevIdx);
    syncScrollToSelected();
    cursorSlideStartFrame = frame;
  }

  function switchTab(delta: number, frame: number): void {
    const count = ITEM_TAB_DEFS.length;
    activeTabIndex = (activeTabIndex + delta + count) % count;
    selectedIndex = 0;
    scrollOffset = 0;
    prevCursorRow = 0;
    tabSwitchFrame = frame;
    cursorSlideStartFrame = frame;
  }

  function applySelectedItemOnTarget(frame: number): void {
    const list = getActiveList();
    const item = list[selectedIndex];
    if (!item || !item.usableInCamp) return;

    const targetedIdx = validTargets[targetListPos] ?? 0;
    const pctBase = ITEM_MEAS.constants.percentBase;
    for (let i = 0; i < partyMembers.length; i += 1) {
      const m = partyMembers[i];
      if (!m || m.roleId === 'ROLE_NAVI') continue;
      if (!item.targetsAllAllies && i !== targetedIdx) continue;

      if (item.hpRestorePercent > 0) {
        m.hp = Math.min(m.maxHp, m.hp + Math.round((m.maxHp * item.hpRestorePercent) / pctBase));
      } else if (item.hpRestoreFlat > 0) {
        m.hp = Math.min(m.maxHp, m.hp + item.hpRestoreFlat);
      }

      if (item.spRestorePercent > 0) {
        m.sp = Math.min(m.maxSp, m.sp + Math.round((m.maxSp * item.spRestorePercent) / pctBase));
      } else if (item.spRestoreFlat > 0) {
        m.sp = Math.min(m.maxSp, m.sp + item.spRestoreFlat);
      }
    }

    const usedItemId = item.itemId;
    const nextQty = item.quantity - 1;
    for (const tabList of tabs) {
      for (let idx = tabList.length - 1; idx >= 0; idx -= 1) {
        if (tabList[idx].itemId === usedItemId) {
          if (nextQty > 0) {
            tabList[idx].quantity = nextQty;
          } else {
            tabList.splice(idx, 1);
          }
        }
      }
    }

    if (selectedIndex >= list.length) {
      selectedIndex = Math.max(0, list.length - 1);
    }
    syncScrollToSelected();
    lastSteadyUiKey = '';
    if (!appRef?.input) {
      appRef?.audio?.play('cue.confirm', frame);
    }
  }

  function setPartyMemberHpSp(index: number, patch: { hp?: number; sp?: number }): void {
    const m = partyMembers[index];
    if (!m) return;
    if (patch.hp !== undefined) {
      m.hp = Math.max(0, Math.min(m.maxHp, Math.floor(patch.hp)));
    }
    if (patch.sp !== undefined) {
      m.sp = Math.max(0, Math.min(m.maxSp, Math.floor(patch.sp)));
    }
    lastSteadyUiKey = '';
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
      const elapsedEnter = Math.max(0, appRef.clock.frame - screenEnterFrame);
      const targetAnim = elapsedEnter < ITEM_MEAS.hero.startAnimFrames ? HERO_ANIM_START : HERO_ANIM_LOOP;
      const animStart = targetAnim === HERO_ANIM_START
        ? screenEnterFrame
        : screenEnterFrame + ITEM_MEAS.hero.startAnimFrames;
      if (currentHeroAnim !== targetAnim) {
        currentHeroAnim = targetAnim;
        await charaStage.play(targetAnim, animStart);
      }
    }
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const rawSub = appRef?.fsm.state().subStateId;
    const subState = rawSub?.startsWith('item.') ? rawSub : 'item.list';
    const t = ITEM_MEAS.tabs;
    const l = ITEM_MEAS.list;
    const pp = ITEM_MEAS.partyPanel;
    const cd = ITEM_MEAS.confirmDialog;

    if (subState === 'item.list') {
      const arrowW = Math.max(l.rowHeight, t.lbX - t.leftArrowX);
      const arrowH = l.rowHeight;
      hitRegions.addRect('item-tab-prev', t.leftArrowX - arrowW * (1 / 2), t.leftArrowY - arrowH * (1 / 2), arrowW * 2, arrowH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'prevTab', frame);
          return true;
        },
      });
      hitRegions.addRect('item-tab-next', t.rbX, t.rightArrowY - arrowH * (1 / 2), t.rightArrowX - t.rbX + arrowW, arrowH, {
        onClick: () => {
          triggerScreenAction(appRef, onAction, 'nextTab', frame);
          return true;
        },
      });

      const list = getActiveList();
      const visCount = Math.min(l.visibleRows, Math.max(0, list.length - scrollOffset));
      const rowW = l.cursorRightX - l.cursorLeftX;
      for (let r = 0; r < visCount; r += 1) {
        const idx = scrollOffset + r;
        const ry = l.startY + r * l.rowPitchY;
        hitRegions.addRect(`item-row-${r}`, l.cursorLeftX + r * l.slantStepX, ry, rowW, l.rowHeight, {
          onHover: () => {
            if (selectedIndex !== idx) {
              prevCursorRow = selectedIndex - scrollOffset;
              selectedIndex = idx;
              cursorSlideStartFrame = frame;
              syncScrollToSelected();
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            prevCursorRow = selectedIndex - scrollOffset;
            selectedIndex = idx;
            syncScrollToSelected();
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (subState === 'item.targetSelect') {
      for (let pos = 0; pos < validTargets.length; pos += 1) {
        const memberIdx = validTargets[pos];
        const ry = pp.startY + memberIdx * pp.rowPitchY;
        hitRegions.addRect(`item-target-${memberIdx}`, 0, ry, l.cursorLeftX, pp.rowHeight, {
          onHover: () => {
            if (targetListPos !== pos) {
              targetListPos = pos;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            targetListPos = pos;
            triggerScreenAction(appRef, onAction, 'confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    if (subState === 'item.confirmDialog') {
      const optX = [cd.yesX, cd.noX];
      for (let i = 0; i < optX.length; i += 1) {
        hitRegions.addRect(`item-confirm-${i}`, optX[i], cd.optionY, cd.optionWidth, cd.optionHeight, {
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

  function reset(): void {
    hitRegions.clear();
    partyMembers = buildPartyMembers();
    tabs = buildInitialItemTabs();
    activeTabIndex = ITEM_MEAS.tabs.defaultTabIndex;
    selectedIndex = 0;
    scrollOffset = 0;
    prevCursorRow = 0;
    cursorSlideStartFrame = 0;
    targetListPos = 0;
    confirmChoice = 0;
    campOpenFrame = 0;
    screenEnterFrame = 0;
    tabSwitchFrame = 0;
    lastSteadyUiKey = '';
  }

  function onAction(action: Action, frame: number): boolean | void {
    const rawSub = appRef?.fsm.state().subStateId;
    const subState = rawSub?.startsWith('item.') ? rawSub : 'item.list';

    if (subState === 'item.list') {
      if (action === 'down') {
        moveListCursor(1, frame);
      } else if (action === 'up') {
        moveListCursor(-1, frame);
      } else if (action === 'prevTab' || action === 'left') {
        switchTab(-1, frame);
      } else if (action === 'nextTab' || action === 'right') {
        switchTab(1, frame);
      } else if (action === 'confirm') {
        const item = getActiveList()[selectedIndex];
        if (item?.usableInCamp) {
          targetListPos = 0;
          return;
        }
        return true;
      }
      return;
    }

    if (subState === 'item.targetSelect') {
      if (action === 'down') {
        targetListPos = (targetListPos + 1) % validTargets.length;
      } else if (action === 'up') {
        targetListPos = (targetListPos - 1 + validTargets.length) % validTargets.length;
      } else if (action === 'confirm') {
        confirmChoice = 0;
      }
      return;
    }

    if (subState === 'item.confirmDialog') {
      if (action === 'left' || action === 'up' || action === 'right' || action === 'down') {
        confirmChoice = confirmChoice === 0 ? 1 : 0;
      } else if (action === 'confirm') {
        if (confirmChoice === 0) {
          applySelectedItemOnTarget(frame);
        }
      }
    }
  }

  function onPointer(ev: PointerInput, frame: number): boolean {
    syncHitRegions(frame);
    return hitRegions.handlePointer(ev, frame);
  }

  function enter(from: MenuState, frame: number): void {
    if (from.screenId !== 'item') {
      screenEnterFrame = frame;
      tabSwitchFrame = frame;
      cursorSlideStartFrame = frame;
      if (campOpenFrame === 0) {
        campOpenFrame = frame;
      }
    }
  }

  function exit(_to: MenuState, _frame: number): void {
    // Preserve active tab & selection until reset.
  }

  function renderPartyPanel(
    subState: SubStateId,
    selectedItem: ResolvedItemEntry | undefined,
  ): void {
    const pp = CAMP_COMMON.partyRow;
    const cursor = ITEM_MEAS.partyPanel;
    const isTargetMode = subState === 'item.targetSelect' || subState === 'item.confirmDialog';
    const targetedIdx = validTargets[targetListPos] ?? 0;
    const targetAll = Boolean(selectedItem?.targetsAllAllies);

    for (let i = 0; i < partyMembers.length; i += 1) {
      const m = partyMembers[i];
      const y = pp.startY + i * pp.pitchY;

      const isTargeted =
        isTargetMode && m.roleId !== 'ROLE_NAVI' && (targetAll || i === targetedIdx);

      if (isTargeted) {
        const redMat = createBasicMaterial2D({ opacity: 1 });
        setBasicColor(redMat, ITEM_MEAS.colors.selectedRed);
        partyBarScene.add(
          createMesh2D(
            createSlantedRectGeometry(0, y + cursor.targetCursorRedOffsetY, cursor.targetCursorWidth, cursor.targetCursorHeight, ITEM_MEAS.list.slantStepX),
            redMat,
            0,
            0,
            0,
          ),
        );
      }

      const placement = { x: 0, y, selected: false };
      const polys = partyRowPolygons(m.roleId, placement);
      for (const verts of [polys.roleBox, polys.bar]) {
        if (!verts) continue;
        const barMat = createBasicMaterial2D({ opacity: 1 });
        setBasicColor(barMat, ITEM_MEAS.colors.black);
        partyBarScene.add(createMesh2D(createPolygonQuadGeometry(verts), barMat, 0, 0, 0));
      }
      drawPartyRow(partyPortraitBatch, partyBarBatch, m, placement);

      textCache.draw(partyTextScene, {
        ...CAMP_COMMON.textStyles.body,
        fontId: ITEM_MEAS.partyPanel.nameFontId,
        textId: m.firstNameTextId,
        x: pp.nameCentreX,
        y: y + pp.nameY,
        color: ITEM_MEAS.colors.white,
        alignCenter: true,
      });
    }
  }

  function renderTabsHeader(tabOffsetX: number, isListInactive: boolean): void {
    const t = ITEM_MEAS.tabs;
    const paneAlpha = isListInactive ? ITEM_MEAS.list.inactivePaneAlpha : 1;
    const arrowCol: RgbaTuple = [
      LINEAR_TAB_ARROW_RED[0],
      LINEAR_TAB_ARROW_RED[1],
      LINEAR_TAB_ARROW_RED[2],
      LINEAR_TAB_ARROW_RED[3] * paneAlpha,
    ];
    const whiteCol: RgbaTuple = [
      LINEAR_WHITE[0],
      LINEAR_WHITE[1],
      LINEAR_WHITE[2],
      LINEAR_WHITE[3] * paneAlpha,
    ];
    const blackCol: RgbaTuple = [
      LINEAR_BLACK[0],
      LINEAR_BLACK[1],
      LINEAR_BLACK[2],
      LINEAR_BLACK[3] * paneAlpha,
    ];
    const ringLinear = srgbToLinearTuple(ITEM_MEAS.colors.dotRingGrey);
    const ringCol: RgbaTuple = [ringLinear[0], ringLinear[1], ringLinear[2], paneAlpha];
    const addArrow = (x: number, y: number, direction: 1 | -1): void => {
      const parts: ReadonlyArray<readonly [ReadonlyArray<readonly number[]>, RgbaTuple]> = [
        [t.arrowOutline, ITEM_MEAS.colors.tabArrowRed],
        [t.arrowTips, ITEM_MEAS.colors.black],
        [t.arrowFill, ITEM_MEAS.colors.white],
      ];
      for (const [quads, color] of parts) {
        for (const quad of quads) {
          const mat = createBasicMaterial2D({ opacity: paneAlpha });
          setBasicColor(mat, color);
          const verts = quad.map((v, i) => (i % 2 === 0 ? v * direction : v));
          overlayScene.add(createMesh2D(createPolygonQuadGeometry(verts), mat, x + tabOffsetX, y, 0));
        }
      }
    };
    addArrow(t.leftArrowX, t.leftArrowY, 1);
    addArrow(t.rightArrowX, t.rightArrowY, -1);

    const lbSpr = getPlatformButtonSprite(t.lbSpriteIndex) ?? xsxButtonFrames[t.lbSpriteIndex];
    if (lbSpr) {
      drawSprite(overlayBatch, lbSpr, {
        x: t.lbX + tabOffsetX,
        y: t.lbY,
        scaleX: t.bumperScale,
        scaleY: t.bumperScale,
        color: whiteCol,
      });
    }
    const rbSpr = getPlatformButtonSprite(t.rbSpriteIndex) ?? xsxButtonFrames[t.rbSpriteIndex];
    if (rbSpr) {
      drawSprite(overlayBatch, rbSpr, {
        x: t.rbX + tabOffsetX,
        y: t.rbY,
        scaleX: t.bumperScale,
        scaleY: t.bumperScale,
        color: whiteCol,
      });
    }

    const tabDef = ITEM_TAB_DEFS[activeTabIndex];
    textCache.draw(listTextScene, {
      fontId: t.titleFontId,
      textId: tabDef.textId,
      x: t.titleCenterX + tabOffsetX,
      y: t.titleY,
      ...CAMP_COMMON.textStyles.body,
      color: ITEM_MEAS.colors.black,
      alignCenter: true,
      alpha: paneAlpha,
    });

    const dotSpr = campFrames[t.dotSpriteIndex];
    const activeRingSpr = campFrames[t.dotActiveSpriteIndex];
    const halfSpan = ((t.tabCount - 1) * t.dotSpacing) * HALF;
    for (let i = 0; i < t.tabCount; i += 1) {
      const dx = t.dotsCenterX + tabOffsetX - halfSpan + i * t.dotSpacing;
      if (dotSpr) {
        drawSprite(overlayBatch, dotSpr, {
          x: dx,
          y: t.dotsY,
          originX: HALF,
          originY: HALF,
          scaleX: t.dotScale,
          scaleY: t.dotScale,
          color: blackCol,
        });
      }
      if (i === activeTabIndex && activeRingSpr) {
        drawSprite(overlayBatch, activeRingSpr, {
          x: dx,
          y: t.dotsY,
          originX: HALF,
          originY: HALF,
          scaleX: t.dotScale,
          scaleY: t.dotScale,
          color: ringCol,
        });
      }
    }
  }

  function renderItemList(
    frame: number,
    listOffsetX: number,
    subState: SubStateId,
  ): ResolvedItemEntry | undefined {
    const l = ITEM_MEAS.list;
    const isListInactive = subState !== 'item.list';
    const paneAlpha = isListInactive ? l.inactivePaneAlpha : 1;
    const list = getActiveList();
    if (list.length === 0) {
      textCache.draw(listTextScene, {
        fontId: l.nameFontId,
        textId: l.noneTextId,
        x: l.noneTextX + listOffsetX,
        y: l.noneTextY,
        fontSize: l.noneTextFontSize,
        color: ITEM_MEAS.colors.usableCyan,
        alpha: paneAlpha,
      });
      return undefined;
    }

    const visCount = Math.min(l.visibleRows, list.length - scrollOffset);
    const activeRow = selectedIndex - scrollOffset;

    const slideElapsed = Math.max(0, frame - cursorSlideStartFrame);
    const whiteSlideT = evaluateAnimFrames(
      String(commonParams.ListAllSlideAnimType ?? 'EOneAnimType::CurveUp3'),
      slideElapsed,
      0,
      Number(commonParams.ListAllSlideBackFrame ?? 2),
    );
    const redSlideT = evaluateAnimFrames(
      String(commonParams.ListRedSlideAnimType ?? 'EOneAnimType::CurveUp2'),
      slideElapsed,
      Number(commonParams.ListRedSlideWait ?? 0),
      Number(commonParams.ListRedSlideBackFrame ?? 1),
    );

    const interpWhiteRow = prevCursorRow + (activeRow - prevCursorRow) * whiteSlideT;
    const interpRedRow = prevCursorRow + (activeRow - prevCursorRow) * redSlideT;

    const redY = l.startY + interpRedRow * l.rowPitchY + l.cursorRedTopOffset;
    const redX = l.cursorLeftX + interpRedRow * l.slantStepX + listOffsetX;
    const cursorBorderColor = isListInactive
      ? ITEM_MEAS.colors.inactiveCursorBorder
      : ITEM_MEAS.colors.selectedRed;
    const redMat = createBasicMaterial2D({ opacity: cursorBorderColor[3] });
    setBasicColor(redMat, cursorBorderColor);
    listCursorScene.add(
      createMesh2D(
        createSlantedRectGeometry(
          redX,
          redY,
          l.cursorRightX - redX,
          l.rowHeight + l.cursorRedHeight,
          l.slantStepX,
        ),
        redMat,
        0,
        0,
        0,
      ),
    );

    const whiteY = l.startY + interpWhiteRow * l.rowPitchY + l.cursorTopOffset;
    const whiteX = l.cursorLeftX + interpWhiteRow * l.slantStepX + listOffsetX;
    const cursorFillColor = isListInactive ? ITEM_MEAS.colors.inactiveCursorFill : ITEM_MEAS.colors.white;
    const whiteMat = createBasicMaterial2D({ opacity: cursorFillColor[3] });
    setBasicColor(whiteMat, cursorFillColor);
    listCursorScene.add(
      createMesh2D(
        createSlantedRectGeometry(whiteX, whiteY, l.cursorRightX - whiteX, l.rowHeight, l.slantStepX),
        whiteMat,
        0,
        0,
        0,
      ),
    );

    const rowWhiteTint: RgbaTuple = [
      LINEAR_WHITE[0],
      LINEAR_WHITE[1],
      LINEAR_WHITE[2],
      LINEAR_WHITE[3] * paneAlpha,
    ];
    const rowBlackTint: RgbaTuple = [
      LINEAR_BLACK[0],
      LINEAR_BLACK[1],
      LINEAR_BLACK[2],
      LINEAR_BLACK[3] * paneAlpha,
    ];

    for (let r = 0; r < visCount; r += 1) {
      const idx = scrollOffset + r;
      const item = list[idx];
      const rowY = l.startY + r * l.rowPitchY;
      const slantX = r * l.slantStepX + listOffsetX;
      const isSelected = idx === selectedIndex;

      const rowInk = (dim: number): RgbaTuple =>
        item.usableInCamp
          ? rowWhiteTint
          : [rowWhiteTint[0] * dim, rowWhiteTint[1] * dim, rowWhiteTint[2] * dim, rowWhiteTint[3]];

      const itemIconIdx = l.itemIconSprites[item.iconKind] ?? l.skillCardSpriteIndex;
      const itemIconSpr = itemIconFrames[itemIconIdx];
      if (itemIconSpr) {
        drawSprite(listSpriteBatch, itemIconSpr, {
          x: l.iconX + slantX,
          y: rowY + l.iconYOffset,
          scaleX: l.iconScale,
          scaleY: l.iconScale,
          color: rowInk(l.unusableIconTint),
        });
      }

      if (item.isNew && campFrames[l.newBadgeSpriteIndex]) {
        drawSprite(listSpriteBatch, campFrames[l.newBadgeSpriteIndex], {
          x: l.newBadgeX + slantX,
          y: rowY + l.newBadgeYOffset,
          scaleX: l.newBadgeScale,
          scaleY: l.newBadgeScale,
          color: rowWhiteTint,
        });
      }

      const nameColor = isSelected
        ? isListInactive
          ? ITEM_MEAS.colors.inactiveSelectedText
          : item.usableInCamp
            ? ITEM_MEAS.colors.black
            : ITEM_MEAS.colors.selectedUnusableGrey
        : item.usableInCamp
          ? ITEM_MEAS.colors.usableCyan
          : ITEM_MEAS.colors.unusableBlue;

      textCache.draw(listTextScene, {
        fontId: l.nameFontId,
        textId: item.nameTextId,
        x: l.nameX + slantX,
        y: rowY + l.nameYOffset,
        ...CAMP_COMMON.textStyles.list,
        color: nameColor,
        alpha: isSelected && isListInactive ? nameColor[3] : paneAlpha,
      });

      const pillMat = createBasicMaterial2D({ opacity: paneAlpha });
      setBasicColor(pillMat, ITEM_MEAS.colors.black);
      listCursorScene.add(
        createMesh2D(
          createCapsuleGeometry(l.qtyPillWidth, l.qtyPillHeight),
          pillMat,
          l.qtyPillX + slantX,
          rowY + l.qtyPillYOffset,
          0,
        ),
      );

      const crossSpr = campFrames[l.qtyCrossSpriteIndex];
      if (crossSpr) {
        drawSprite(listSpriteBatch, crossSpr, {
          x: l.qtyCrossX + slantX,
          y: rowY + l.qtyCrossYOffset,
          scaleX: l.qtyCrossScale,
          scaleY: l.qtyCrossScale,
          color: rowInk(l.unusableCountTint),
        });
      }
      const qtyStr = String(item.quantity);
      const digitSpanX = ((qtyStr.length - 1) * l.qtyDigitAdvance + campFrames[l.qtyDigitStartSpriteIndex].width) * HALF;
      drawNumericSprites(
        listSpriteBatch,
        campFrames,
        item.quantity,
        l.qtyDigitStartSpriteIndex,
        l.qtyDigitCentreX + slantX - digitSpanX,
        rowY + l.qtyDigitYOffset,
        l.qtyDigitAdvance,
        l.qtyDigitScale,
        rowInk(l.unusableCountTint),
      );
    }

    if (list.length > 0) {
      const sbTrackMat = createBasicMaterial2D({ opacity: paneAlpha });
      setBasicColor(sbTrackMat, ITEM_MEAS.colors.black);
      sbTrackMat.opacity = paneAlpha;
      listCursorScene.add(
        createMesh2D(
          createSlantedRectGeometry(
            l.scrollbarX + listOffsetX,
            l.scrollbarY,
            l.scrollbarWidth,
            l.scrollbarHeight,
            l.scrollbarSkewX,
          ),
          sbTrackMat,
          0,
          0,
          0,
        ),
      );

      const innerH = l.scrollbarHeight - l.scrollbarBorderPx * 2;
      const listTotal = Math.max(list.length, l.scrollbarListTotals[ITEM_TAB_DEFS[activeTabIndex].id] ?? 0);
      const visFrac = Math.min(1, l.visibleRows / listTotal);
      const thumbH = Math.max(TEN, innerH * visFrac);
      const maxScroll = Math.max(1, list.length - l.visibleRows);
      const frac = list.length > l.visibleRows ? scrollOffset / maxScroll : 0;
      const thumbOffsetY = l.scrollbarBorderPx + (innerH - thumbH) * frac;
      const skewFracTop = thumbOffsetY / l.scrollbarHeight;
      const skewFracSpan = thumbH / l.scrollbarHeight;
      const sbThumbMat = createBasicMaterial2D({ opacity: paneAlpha });
      setBasicColor(sbThumbMat, ITEM_MEAS.colors.white);
      sbThumbMat.opacity = paneAlpha;
      listCursorScene.add(
        createMesh2D(
          createSlantedRectGeometry(
            l.scrollbarX + listOffsetX + l.scrollbarBorderPx + l.scrollbarSkewX * skewFracTop,
            l.scrollbarY + thumbOffsetY,
            l.scrollbarWidth - l.scrollbarBorderPx * 2,
            thumbH,
            l.scrollbarSkewX * skewFracSpan,
          ),
          sbThumbMat,
          0,
          0,
          0,
        ),
      );
    }

    if (isListInactive) {
      const paneDimMat = createBasicMaterial2D({ opacity: ITEM_MEAS.colors.inactivePaneDim[3] });
      setBasicColor(paneDimMat, ITEM_MEAS.colors.inactivePaneDim);
      overlayScene.add(createMesh2D(createPolygonQuadGeometry(l.inactiveDimPolygon), paneDimMat, 0, 0, 0));
    }

    return list[selectedIndex];
  }

  function renderInfoAndHelp(
    subState: SubStateId,
    selectedItem: ResolvedItemEntry | undefined,
  ): void {
    const info = ITEM_MEAS.info;
    const hb = ITEM_MEAS.helpBar;

    if (selectedItem) {
      const infoSpr = campFrames[info.badgeSpriteIndex];
      if (infoSpr) {
        drawSprite(overlayBatch, infoSpr, {
          x: info.badgeX,
          y: info.badgeY,
          scaleX: info.badgeScale,
          scaleY: info.badgeScale,
          color: LINEAR_HP_CYAN,
        });
      }
      textCache.draw(listTextScene, {
        fontId: info.descFontId,
        textId: selectedItem.helpTextId,
        x: info.descX,
        y: info.descY,
        ...CAMP_COMMON.textStyles.body,
        color: ITEM_MEAS.colors.descCyan,
        maxWidth: info.descMaxWidth,
        lineHeight: info.descLineHeight,
      });
    }

    const promptIdx =
      subState === 'item.targetSelect' || subState === 'item.confirmDialog'
        ? hb.promptTargetSpriteIndex
        : hb.promptListSpriteIndex;
    overlayScene.add(guidePrompt.build(promptIdx, hb.promptX, hb.promptY, resolveUiTexture));

    clearKeyHelpHitRegions();
    drawKeyHelpBar(overlayBatch, [
      { button: 'B', label: 'confirm' },
      { button: 'A', label: 'back' },
    ]);
  }

  function renderConfirmDialog(selectedItem: ResolvedItemEntry | undefined): void {
    const cd = ITEM_MEAS.confirmDialog;
    const targetMember = partyMembers[validTargets[targetListPos] ?? 0];

    const dimMat = createBasicMaterial2D({ opacity: ITEM_MEAS.colors.targetOverlayDim[3] });
    setBasicColor(dimMat, ITEM_MEAS.colors.targetOverlayDim);
    dialogScene.add(
      createMesh2D(createSlantedRectGeometry(0, 0, meta.logicalWidth, meta.logicalHeight, 0), dimMat, 0, 0, 0),
    );

    const borderMat = createBasicMaterial2D({ opacity: 1 });
    setBasicColor(borderMat, ITEM_MEAS.colors.dialogBorder);
    dialogScene.add(
      createMesh2D(
        createSlantedRectGeometry(cd.boxX, cd.boxY, cd.boxWidth, cd.boxHeight, 0),
        borderMat,
        0,
        0,
        0,
      ),
    );

    const bgMat = createBasicMaterial2D({ opacity: ITEM_MEAS.colors.dialogBg[3] });
    setBasicColor(bgMat, ITEM_MEAS.colors.dialogBg);
    dialogScene.add(
      createMesh2D(
        createSlantedRectGeometry(
          cd.boxX + cd.borderPx,
          cd.boxY + cd.borderPx,
          cd.boxWidth - cd.borderPx * 2,
          cd.boxHeight - cd.borderPx * 2,
          0,
        ),
        bgMat,
        0,
        0,
        0,
      ),
    );

    if (selectedItem) {
      textCache.draw(dialogScene, {
        fontId: cd.fontId,
        textId: selectedItem.nameTextId,
        x: cd.titleX,
        y: cd.titleY,
        fontSize: cd.titleFontSize,
        color: ITEM_MEAS.colors.white,
      });
      textCache.draw(dialogScene, {
        fontId: cd.fontId,
        textId: selectedItem.helpTextId,
        x: cd.bodyX,
        y: cd.bodyY,
        fontSize: cd.bodyFontSize,
        color: ITEM_MEAS.colors.descCyan,
        maxWidth: cd.boxWidth - cd.optionPaddingX * 3,
      });
    }
    if (targetMember) {
      textCache.draw(dialogScene, {
        fontId: cd.fontId,
        textId: targetMember.firstNameTextId,
        x: cd.titleX + cd.optionWidth,
        y: cd.titleY,
        fontSize: cd.titleFontSize,
        color: ITEM_MEAS.colors.usableCyan,
      });
    }

    const optCoords = [cd.yesX, cd.noX];
    const optLabels = ['tables.DT_UIUseTextName.108', 'tables.DT_SystemTextName.3006'];
    for (let i = 0; i < optCoords.length; i += 1) {
      const ox = optCoords[i];
      const isSelected = confirmChoice === i;
      const optMat = createBasicMaterial2D({ opacity: 1 });
      setBasicColor(optMat, isSelected ? ITEM_MEAS.colors.white : ITEM_MEAS.colors.black);
      dialogScene.add(
        createMesh2D(
          createSlantedRectGeometry(ox, cd.optionY, cd.optionWidth, cd.optionHeight, ITEM_MEAS.list.slantStepX),
          optMat,
          0,
          0,
          0,
        ),
      );
      textCache.draw(dialogScene, {
        fontId: cd.fontId,
        textId: optLabels[i],
        x: ox + cd.optionPaddingX,
        y: cd.optionY + cd.optionPaddingY,
        fontSize: cd.bodyFontSize,
        color: isSelected ? ITEM_MEAS.colors.black : ITEM_MEAS.colors.white,
      });
    }
  }

  function render(frame: number): void {
    syncHitRegions(frame);
    if (!appRef) return;
    ensurePipeline();
    if (!compositor || !backdrop) return;

    const rawSub = appRef.fsm.state().subStateId;
    const subState = rawSub.startsWith('item.') ? rawSub : 'item.list';
    const elapsedEnter = Math.max(0, frame - screenEnterFrame);
    const inDist = Number(itemParams.ItemInDist ?? -TEN * TEN);

    backdrop.update(frame, campOpenFrame);

    const siroT = evaluateAnimFrames(
      String(itemParams.ItemSiroItaAnimType ?? 'EOneAnimType::CurveUp1'),
      elapsedEnter,
      Number(itemParams.ItemSiroItaWait ?? 0),
      Number(itemParams.ItemSiroItaFrame ?? TEN),
    );
    const tabT = evaluateAnimFrames(
      String(itemParams.ItemTabAnimType ?? 'EOneAnimType::CurveUp2'),
      elapsedEnter,
      Number(itemParams.ItemTabWait ?? 0),
      Number(itemParams.ItemTabFrame ?? TEN),
    );
    const listT = evaluateAnimFrames(
      String(itemParams.ItemListAnimType ?? 'EOneAnimType::CurveUp2'),
      elapsedEnter,
      Number(itemParams.ItemListWait ?? 2),
      Number(itemParams.ItemListFrame ?? TEN),
    );
    const silT = evaluateAnimFrames(
      String(itemParams.ItemSilhouetteAnimType ?? 'EOneAnimType::CurveUp2'),
      elapsedEnter,
      Number(itemParams.ItemSilhouetteWait ?? TEN),
      Number(itemParams.ItemSilhouetteFrame ?? TEN * 2),
    );

    const siroOffsetX = (1 - siroT) * -inDist;
    const tabOffsetX = (1 - tabT) * -inDist;
    const listOffsetX = (1 - listT) * -inDist;

    if (charaStage) {
      const targetAnim = elapsedEnter < ITEM_MEAS.hero.startAnimFrames ? HERO_ANIM_START : HERO_ANIM_LOOP;
      if (currentHeroAnim !== targetAnim) {
        currentHeroAnim = targetAnim;
        const animStart = targetAnim === HERO_ANIM_START
          ? screenEnterFrame
          : screenEnterFrame + ITEM_MEAS.hero.startAnimFrames;
        void charaStage.play(targetAnim, animStart);
      }

      const orig = itemParams.ItemSilhouetteOriginal as { X?: number; Y?: number } | undefined;
      const target = itemParams.ItemSilhouetteTarget as { X?: number; Y?: number } | undefined;
      const ox = (orig?.X ?? 0) + ((target?.X ?? 0) - (orig?.X ?? 0)) * silT;
      const oy = (orig?.Y ?? 0) + ((target?.Y ?? 0) - (orig?.Y ?? 0)) * silT;
      charaBlitMesh.position.set(ITEM_MEAS.hero.offsetX + ox, ITEM_MEAS.hero.offsetY + oy, 0);
    }

    const slideElapsed = Math.max(0, frame - cursorSlideStartFrame);
    const settleFrames = TEN * 3;
    const isSettled =
      siroT >= 1 &&
      tabT >= 1 &&
      listT >= 1 &&
      silT >= 1 &&
      elapsedEnter > settleFrames &&
      slideElapsed > settleFrames;
    const activeList = getActiveList();
    const activeItem = activeList[selectedIndex];
    const activeItemKey = activeItem
      ? `${activeItem.itemId}:${activeItem.quantity}:${activeItem.isNew ? 1 : 0}`
      : 'empty';
    const partyHpSpKey = partyMembers.map((p) => `${p.hp}/${p.sp}`).join(',');
    const uiKey = `${subState}|${activeTabIndex}|${selectedIndex}|${scrollOffset}|${activeList.length}|${targetListPos}|${confirmChoice}|${activeItemKey}|${partyHpSpKey}|${getKeyHelpGlyphPlatform()}`;
    if (!isSettled || uiKey !== lastSteadyUiKey) {
      lastSteadyUiKey = isSettled ? uiKey : '';
      disposeSceneMeshes(bgPlgScene);
      topWhiteMesh.position.set(siroOffsetX, 0, 0);
      bgPlgScene.add(topWhiteMesh);
      if (itemPlgMesh) {
        bgPlgScene.add(itemPlgMesh);
        itemPlgMesh.position.set(ITEM_MEAS.titlePlg.x + (1 - siroT) * inDist, ITEM_MEAS.titlePlg.y, 0);
      }

      partyPortraitBatch.clear();
    partyBarBatch.clear();
      listSpriteBatch.clear();
      overlayBatch.clear();

      disposeSceneMeshes(partyBarScene);
      disposeSceneMeshes(partyTextScene);
      disposeSceneMeshes(listCursorScene);
      disposeSceneMeshes(listSpriteScene);
      disposeSceneMeshes(listTextScene);
      disposeSceneMeshes(overlayScene);
      disposeSceneMeshes(dialogScene);

      const selectedItem = renderItemList(frame, listOffsetX, subState);
      for (const entry of itemShardEntries) {
        listCursorScene.add(entry.mesh);
      }
      renderPartyPanel(subState, selectedItem);
      renderTabsHeader(tabOffsetX, subState !== 'item.list');
      renderInfoAndHelp(subState, selectedItem);

      if (subState === 'item.confirmDialog') {
        renderConfirmDialog(selectedItem);
      }

      // Batch groups are pooled across rebuilds, so their ids can sort before this frame's
      // bars at the same z and get painted under them. renderOrder keeps them on top.
      const partyBarGroup = partyBarBatch.buildMeshes(resolveUiTexture);
      partyBarGroup.renderOrder = 2;
      const portraitGroup = partyPortraitBatch.buildMeshes(resolveUiTexture);
      portraitGroup.renderOrder = 1;
      partyBarScene.add(portraitGroup, partyBarGroup);
      listSpriteScene.add(listSpriteBatch.buildMeshes(resolveUiTexture));
      overlayScene.add(overlayBatch.buildMeshes(resolveUiTexture));
    }

    // Keep unused tabSwitchFrame referenced for deterministic timing inspection
    void tabSwitchFrame;

    compositor.render(frame);
  }

  function dispose(): void {
    disposeSceneMeshes(bgPlgScene);
    disposeSceneMeshes(partyBarScene);
    disposeSceneMeshes(partyTextScene);
    disposeSceneMeshes(listCursorScene);
    disposeSceneMeshes(listSpriteScene);
    disposeSceneMeshes(listTextScene);
    disposeSceneMeshes(overlayScene);
    disposeSceneMeshes(dialogScene);
    partyPortraitBatch.clear();
    partyBarBatch.clear();
    listSpriteBatch.clear();
    overlayBatch.clear();
    topWhiteGeom.dispose();
    topWhiteMat.dispose();
    itemPlgMesh?.geometry.dispose();
    itemPlgMat.dispose();
    charaQuadGeom.dispose();
    charaBlitMat.dispose();
    for (const tex of uiTextures.values()) {
      tex.dispose();
    }
    uiTextures.clear();
    textCache.dispose();
    backdrop?.dispose();
    charaStage?.dispose();
    compositor?.dispose();
  }

  return {
    id: 'item',
    subStates: ['item.list', 'item.targetSelect', 'item.confirmDialog'],
    setContext,
    preload,
    reset,
    onAction,
    onPointer,
    enter,
    exit,
    render,
    getActiveTabIndex: () => activeTabIndex,
    getSelectedIndex: () => selectedIndex,
    getScrollOffset: () => scrollOffset,
    getVisibleItems: () => {
      const list = getActiveList();
      return list.slice(scrollOffset, scrollOffset + ITEM_MEAS.list.visibleRows);
    },
    isItemNew: (index: number) => Boolean(getActiveList()[index]?.isNew),
    isSelectedItemUsable: () => Boolean(getActiveList()[selectedIndex]?.usableInCamp),
    getTargetPartyIndex: () => validTargets[targetListPos] ?? 0,
    getConfirmChoice: () => confirmChoice,
    getPartyMember: (index: number) => partyMembers[index],
    setPartyMemberHpSp,
    dispose,
  } as ItemScreenModule & { dispose(): void };
}
