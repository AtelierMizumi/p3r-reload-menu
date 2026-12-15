import * as THREE from 'three';
import { SkeletonUtils } from 'three/examples/jsm/Addons.js';
import type { P3RApp, ScreenModule } from '../../app';
import { loadBootFonts, loadTextureImage } from '../../engine/assets';
import type { MenuState, SubStateId } from '../../engine/fsm';
import { createHitRegionRegistry, notifyHoverSelectionChange, notifyRealtimeCue, triggerScreenAction } from '../../engine/hitTest';
import type { Action, PointerInput } from '../../engine/input';
import { fonts, meta, plg, sprites } from '../../generated';
import {
  characterAssetPool,
  createCharaStage,
  getScreenCameraConfig,
  sanitizeAndRetargetClip,
  type CharaStage,
} from '../../render/chara3d';
import {
  create2DCamera,
  create2DScene,
  createCompositor,
  createFramePolyPool,
  createFullscreenQuadGeometry,
  createImageTexture,
  createMesh2D,
  type Compositor,
  type LayerDef,
} from '../../render/compositor';
import { cssFontFamily } from '../../render/fontCss';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { evaluateEasing } from '../shared/easing';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  getKeyHelpGlyphPlatform,
  getKeyHelpTextureUrls,
} from '../shared/keyhelp';
import {
  clampScrollOffset,
  colorTupleToCss,
  normalizeColor,
  resolveAssetUrl,
  resolveSocialLinkEntries,
  resolveSocialLinkFontFamily,
  SL_MEAS,
  type RgbaTuple,
  type SocialLinkEntry,
} from './data';

const SUBSTATES: readonly SubStateId[] = ['socialLink.list', 'socialLink.detail'];
const QUAD_VERTEX_COUNT = 4;
const ONE = 1;
const ZERO = 0;

export interface SocialLinkStateSnapshot {
  readonly subState: SubStateId;
  readonly selectedIndex: number;
  readonly scrollOffset: number;
  readonly selectedMemberIndex: number;
  readonly memberScrollOffset: number;
  readonly totalLinks: number;
}

export interface SocialLinkScreenModule extends ScreenModule {
  getState(): SocialLinkStateSnapshot;
  dispose(): void;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / SL_MEAS.screen.degHalfCircle;
}

function makeQuadGeometry(
  corners: readonly [number, number, number, number, number, number, number, number],
  rgba: RgbaTuple,
): THREE.BufferGeometry {
  const n = normalizeColor(rgba);
  const [x0, y0, x1, y1, x2, y2, x3, y3] = corners;
  const positions = new Float32Array([
    x0, y0, ZERO,
    x1, y1, ZERO,
    x2, y2, ZERO,
    x3, y3, ZERO,
  ]);
  const colors = new Float32Array([
    n[0], n[1], n[2], n[3],
    n[0], n[1], n[2], n[3],
    n[0], n[1], n[2], n[3],
    n[0], n[1], n[2], n[3],
  ]);
  const uvs = new Float32Array([
    ZERO, ZERO,
    ONE, ZERO,
    ONE, ONE,
    ZERO, ONE,
  ]);
  const indices = [ZERO, ONE, 2, ZERO, 2, 3];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, QUAD_VERTEX_COUNT));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function makeSlantedBoxCorners(
  x: number,
  y: number,
  w: number,
  h: number,
  skewX: number,
): readonly [number, number, number, number, number, number, number, number] {
  const dx = skewX * h;
  return [x, y, x + w, y, x + w + dx, y + h, x + dx, y + h];
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return loadTextureImage(url).catch(() => null);
}

function getCampSprite(index: number): SpriteDef | undefined {
  return sprites.SPR_UI_Camp.frames['0']?.[index];
}

function wrapLines(ctx: CanvasRenderingContext2D, str: string, maxWidth: number): string[] {
  const paragraphs = str.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === ZERO) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = ONE; i < words.length; i += ONE) {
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

export function createSocialLinkScreen(): SocialLinkScreenModule {
  let appRef: P3RApp | null = null;
  let preloaded = false;
  let disposed = false;

  const entries: SocialLinkEntry[] = resolveSocialLinkEntries();

  let currentSubState: SubStateId = 'socialLink.list';
  let selectedIndex = ZERO;
  let scrollOffset = ZERO;
  let selectedMemberIndex = ZERO;
  let memberScrollOffset = ZERO;

  let listEnterFrame = ZERO;
  let detailEnterFrame = ZERO;
  let cursorAnimFrame = ZERO;
  let tabChangeFrame = ZERO;
  let memberChangeFrame = ZERO;

  let backdrop: CampBackdrop | null = null;
  let charaStage: CharaStage | null = null;
  let compositor: Compositor | null = null;

  let backdropBaseLayers: LayerDef[] = [];
  let bgDecoScene: THREE.Scene | null = null;
  let charaShadowScene: THREE.Scene | null = null;
  let charaHeroScene: THREE.Scene | null = null;
  let wedgeScene: THREE.Scene | null = null;
  let listUiScene: THREE.Scene | null = null;
  let bustupScene: THREE.Scene | null = null;
  let detailUiScene: THREE.Scene | null = null;
  let textScene: THREE.Scene | null = null;
  let spriteOverlayScene: THREE.Scene | null = null;

  let charaShadowMat: THREE.ShaderMaterial | null = null;
  let charaHeroMat: THREE.MeshBasicMaterial | null = null;
  let charaHeroMesh: THREE.Mesh | null = null;

  const spriteBatch: SpriteBatch = createSpriteBatch();
  const textures = new Map<string, THREE.Texture>();
  const imagesByUrl = new Map<string, HTMLImageElement>();
  const spriteMatCache = new Map<string, THREE.Material>();
  const textTexCache = new Map<string, { tex: THREE.Texture; w: number; h: number }>();
  const tarotFrontTexCache = new Map<string, THREE.Texture>();
  let listWedgeTexture: THREE.Texture | null = null;
  const fontFaces = fonts.faces as Record<string, { family?: string } | undefined>;
  const baseFontFamilyName = resolveSocialLinkFontFamily();
  const fontFamily = cssFontFamily(baseFontFamilyName);
  const bumperFontFamily = cssFontFamily(
    fontFaces[SL_MEAS.fonts?.bumper ?? 'Amrys-Medium']?.family ?? baseFontFamilyName,
  );

  // 3D Tarot Card (Pp2001) attached inside charaStage.scene
  const polyPool = createFramePolyPool();
  const floatingPolyPool = createFramePolyPool();
  let lastSteadyUiKey = '';
  let pp2001Root: THREE.Group | null = null;
  let pp2001Mixer: THREE.AnimationMixer | null = null;
  let pp2001FrontMat: THREE.MeshBasicMaterial | null = null;
  let pp2001BackMat: THREE.MeshBasicMaterial | null = null;
  const pp2001Clips = new Map<string, THREE.AnimationClip>();
  let currentPp2001Action: THREE.AnimationAction | null = null;
  let currentPp2001AnimKey = '';
  let currentPp2001StartFrame = ZERO;
  let currentCharaAnimId = '';
  let currentCharaAnimStartFrame = ZERO;

  const transientGeoms: THREE.BufferGeometry[] = [];
  const transientMats: THREE.Material[] = [];

  function trackGeom<T extends THREE.BufferGeometry>(g: T): T {
    transientGeoms.push(g);
    return g;
  }

  function trackMat<T extends THREE.Material>(m: T): T {
    transientMats.push(m);
    return m;
  }

  function clearTransientScenes(): void {
    for (const s of [
      bgDecoScene,
      wedgeScene,
      listUiScene,
      bustupScene,
      detailUiScene,
      textScene,
      spriteOverlayScene,
    ]) {
      if (!s) continue;
      while (s.children.length > ZERO) {
        s.remove(s.children[0]);
      }
    }
    while (transientGeoms.length > ZERO) {
      transientGeoms.pop()?.dispose();
    }
    while (transientMats.length > ZERO) {
      transientMats.pop()?.dispose();
    }
  }

  function buildTextTexture(opts: {
    text: string;
    fontSize: number;
    lineHeight?: number;
    maxWidth?: number;
    color: RgbaTuple;
    align?: CanvasTextAlign;
    shadowOffsetX?: number;
    shadowOffsetY?: number;
    outlinePx?: number;
    bold?: boolean;
    italic?: boolean;
    family?: string;
  }): { tex: THREE.Texture; w: number; h: number } | null {
    if (typeof document === 'undefined' || !opts.text) return null;
    const key = JSON.stringify([
      opts.text,
      opts.fontSize,
      opts.lineHeight ?? ZERO,
      opts.maxWidth ?? ZERO,
      opts.color,
      opts.align ?? 'left',
      opts.shadowOffsetX ?? ZERO,
      opts.shadowOffsetY ?? ZERO,
      opts.outlinePx ?? ZERO,
      opts.bold ?? false,
      opts.italic ?? false,
      opts.family ?? fontFamily,
    ]);
    const cached = textTexCache.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const stylePrefix = `${opts.italic ? 'italic ' : ''}${opts.bold ? 'bold ' : ''}`;
    const fontDecl = `${stylePrefix}${opts.fontSize}px ${opts.family ?? fontFamily}`;
    ctx.font = fontDecl;

    const pad = Math.max(opts.outlinePx ?? ZERO, QUAD_VERTEX_COUNT) * 2;
    const lineH = opts.lineHeight ?? Math.ceil(opts.fontSize * (ONE + SL_MEAS.screen.half * SL_MEAS.screen.half));
    const lines = opts.maxWidth
      ? wrapLines(ctx, opts.text, opts.maxWidth)
      : opts.text.split('\n');

    let measuredMaxW = ONE;
    for (const line of lines) {
      measuredMaxW = Math.max(measuredMaxW, Math.ceil(ctx.measureText(line).width));
    }
    const contentW = opts.maxWidth ? Math.max(opts.maxWidth, measuredMaxW) : measuredMaxW;
    const w = Math.max(ONE, contentW + pad * 2);
    const h = Math.max(ONE, Math.ceil(lines.length * lineH + pad * 2));

    canvas.width = w;
    canvas.height = h;
    ctx.font = fontDecl;
    ctx.textBaseline = 'top';
    ctx.textAlign = opts.align ?? 'left';

    const drawX =
      opts.align === 'center'
        ? w * SL_MEAS.screen.half
        : opts.align === 'right'
          ? w - pad
          : pad;

    for (let i = ZERO; i < lines.length; i += ONE) {
      const y = pad + i * lineH;
      const line = lines[i];
      if (opts.shadowOffsetX || opts.shadowOffsetY) {
        ctx.save();
        ctx.shadowColor = colorTupleToCss(SL_MEAS.colors.outlineShadow);
        ctx.shadowOffsetX = opts.shadowOffsetX ?? ZERO;
        ctx.shadowOffsetY = opts.shadowOffsetY ?? ZERO;
        ctx.shadowBlur = SL_MEAS.detail.outlineShadowBlur;
        ctx.fillStyle = colorTupleToCss(opts.color);
        ctx.fillText(line, drawX, y);
        ctx.restore();
        continue;
      }
      if (opts.outlinePx && opts.outlinePx > ZERO) {
        ctx.lineWidth = opts.outlinePx;
        ctx.strokeStyle = colorTupleToCss(SL_MEAS.colors.black);
        ctx.lineJoin = 'round';
        ctx.strokeText(line, drawX, y);
      }
      ctx.fillStyle = colorTupleToCss(opts.color);
      ctx.fillText(line, drawX, y);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    const entry = { tex, w, h };
    textTexCache.set(key, entry);
    return entry;
  }

  function addTextQuad(
    targetScene: THREE.Scene,
    opts: Parameters<typeof buildTextTexture>[0] & { x: number; y: number },
  ): void {
    const built = buildTextTexture(opts);
    if (!built) return;
    const pad = Math.max(opts.outlinePx ?? ZERO, QUAD_VERTEX_COUNT) * 2;
    const drawX =
      opts.align === 'center'
        ? opts.x - built.w * SL_MEAS.screen.half
        : opts.align === 'right'
          ? opts.x - built.w + pad
          : opts.x - pad;
    const drawY = opts.y - pad;
    const geom = trackGeom(
      makeQuadGeometry(
        [
          drawX, drawY,
          drawX + built.w, drawY,
          drawX + built.w, drawY + built.h,
          drawX, drawY + built.h,
        ],
        SL_MEAS.colors.white,
      ),
    );
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: built.tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    targetScene.add(new THREE.Mesh(geom, mat));
  }

  function buildListWedgeTexture(): THREE.Texture | null {
    if (listWedgeTexture) return listWedgeTexture;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    canvas.width = SL_MEAS.screen.width;
    canvas.height = SL_MEAS.screen.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const wl = SL_MEAS.wedgeList;
    ctx.fillStyle = colorTupleToCss(SL_MEAS.colors.white);
    ctx.beginPath();
    ctx.moveTo(wl.topLeftX, wl.topLeftY);
    ctx.lineTo(wl.rightX, wl.topLeftY);
    ctx.lineTo(wl.rightX, wl.rightBottomY);
    ctx.lineTo(wl.bottomLeftX, wl.bottomLeftY);
    ctx.lineTo(wl.midLeftX, wl.midLeftY);
    ctx.closePath();
    ctx.fill();

    const commuShape = plg.PLG_UI_Camp.shapes.find((s) => s.name === SL_MEAS.plg.commuTitle);
    if (commuShape) {
      ctx.save();
      ctx.translate(wl.commuCutoutX, wl.commuCutoutY);
      ctx.rotate(degToRad(wl.commuCutoutAngleDeg));
      ctx.scale(wl.commuCutoutScale, wl.commuCutoutScale);

      const v = commuShape.vertices;
      const idx = commuShape.indices;
      const stride = 3;
      ctx.beginPath();
      for (let t = ZERO; t < idx.length; t += stride) {
        const i0 = idx[t] * stride;
        const i1 = idx[t + ONE] * stride;
        const i2 = idx[t + 2] * stride;
        ctx.moveTo(v[i0], v[i0 + ONE]);
        ctx.lineTo(v[i1], v[i1 + ONE]);
        ctx.lineTo(v[i2], v[i2 + ONE]);
        ctx.closePath();
      }
      ctx.fillStyle = colorTupleToCss(SL_MEAS.colors.commuGray);
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    listWedgeTexture = tex;
    return tex;
  }

  function getOrBuildTarotFrontTexture(texKey: string): THREE.Texture | null {
    const cached = tarotFrontTexCache.get(texKey);
    if (cached) return cached;
    const url = resolveAssetUrl(texKey);
    const img = url ? imagesByUrl.get(url) : undefined;
    if (!img || typeof document === 'undefined') return null;

    const tCfg = SL_MEAS.tarot3d;
    const size = tCfg.texSize;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const backUrl = resolveAssetUrl(tCfg.backsideTexKey);
    const backImg = backUrl ? imagesByUrl.get(backUrl) : undefined;
    if (backImg) {
      ctx.drawImage(backImg, ZERO, ZERO, size, size);
    }
    ctx.fillStyle = colorTupleToCss(tCfg.cardFillColor);
    ctx.fillRect(
      tCfg.innerMarginX,
      tCfg.innerMarginY,
      size - tCfg.innerMarginX * 2,
      size - tCfg.innerMarginY * 2,
    );
    ctx.drawImage(img, ZERO, ZERO, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    tarotFrontTexCache.set(texKey, tex);
    return tex;
  }

  function applyCharaStageTransformToPp2001(): void {
    if (!pp2001Root) return;
    const sCfg = getScreenCameraConfig('socialLink');
    const cm = SL_MEAS.screen.cmPerMeter;
    pp2001Root.position.set(sCfg.charaPos.X / cm, sCfg.charaPos.Z / cm, -sCfg.charaPos.Y / cm);
    pp2001Root.rotation.set(
      THREE.MathUtils.degToRad(sCfg.charaRot.Pitch),
      THREE.MathUtils.degToRad(-sCfg.charaRot.Yaw),
      THREE.MathUtils.degToRad(sCfg.charaRot.Roll),
    );
  }

  function playPp2001Anim(animKey: string, startFrame: number, frame: number): void {
    if (!pp2001Mixer || !pp2001Root) return;
    const clip = pp2001Clips.get(animKey);
    if (!clip) return;
    if (currentPp2001AnimKey !== animKey || currentPp2001StartFrame !== startFrame) {
      currentPp2001AnimKey = animKey;
      currentPp2001StartFrame = startFrame;
      if (currentPp2001Action) {
        currentPp2001Action.stop();
      }
      currentPp2001Action = pp2001Mixer.clipAction(clip);
      currentPp2001Action.reset();
      currentPp2001Action.play();
    }
    const fps = SL_MEAS.screen.fps;
    const dur = clip.duration;
    const elapsedSec = Math.max(ZERO, frame - startFrame) / fps;
    const animTime = dur > ZERO ? elapsedSec % dur : ZERO;
    pp2001Mixer.setTime(animTime);
    pp2001Root.updateMatrixWorld(true);
  }

  function initTarot3D(): Promise<void> {
    if (!charaStage) return Promise.resolve();
    const tCfg = SL_MEAS.tarot3d;
    const meshUrl = resolveAssetUrl(tCfg.meshKey);
    if (!meshUrl) return Promise.resolve();

    const loadGltf = (url: string) => characterAssetPool.loadGltf(url);
    return (async () => {
      const gltf = await loadGltf(meshUrl);
      const clone = SkeletonUtils.clone(gltf.scene);
      const root = new THREE.Group();
      root.name = 'Pp2001_TarotCard';

      const backUrl = resolveAssetUrl(tCfg.backsideTexKey);
      const backTex = backUrl ? textures.get(backUrl) ?? null : null;
      const frontTex = entries[0] ? getOrBuildTarotFrontTexture(entries[0].tarotTexKey) : null;

      pp2001FrontMat = new THREE.MeshBasicMaterial({
        map: frontTex ?? backTex,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      pp2001BackMat = new THREE.MeshBasicMaterial({
        map: backTex,
        toneMapped: false,
        side: THREE.DoubleSide,
      });

      const pp2001ValidNodes = new Set<string>();
      clone.traverse((node) => {
        if (node.name) {
          pp2001ValidNodes.add(node.name);
        }
        if (!(node instanceof THREE.Mesh)) return;
        node.frustumCulled = false;
        if (Array.isArray(node.material)) {
          node.material = node.material.map((m, idx) =>
            idx === ZERO && !m.name.includes('Backside') ? pp2001FrontMat! : pp2001BackMat!,
          );
        } else if (node.material) {
          node.material = node.material.name.includes('Backside')
            ? pp2001BackMat!
            : pp2001FrontMat!;
        }
      });

      root.add(clone);
      pp2001Root = root;
      pp2001Mixer = new THREE.AnimationMixer(clone);
      charaStage.scene.add(root);
      applyCharaStageTransformToPp2001();

      const animKeys = [
        tCfg.animCommuStart,
        tCfg.animCommuLoop,
        tCfg.animListStart,
        tCfg.animListLoop,
        tCfg.animListCancel,
      ];
      await Promise.all(
        animKeys.map(async (k) => {
          const url = resolveAssetUrl(k);
          if (!url) return;
          try {
            const ag = await loadGltf(url);
            if (ag.animations[0]) {
              pp2001Clips.set(k, sanitizeAndRetargetClip(ag.animations[0], pp2001ValidNodes));
            }
          } catch {
            // Optional anim clip
          }
        }),
      );
    })().catch(() => {
      // Optional 3D tarot card in headless unit tests
    });
  }

  function setupRenderObjects(): void {
    if (!appRef || compositor) return;
    const cam = create2DCamera();
    bgDecoScene = create2DScene('sociallink-bg-deco');
    charaShadowScene = create2DScene('sociallink-chara-shadow');
    charaHeroScene = create2DScene('sociallink-chara-hero');
    wedgeScene = create2DScene('sociallink-wedge');
    listUiScene = create2DScene('sociallink-list-ui');
    bustupScene = create2DScene('sociallink-bustup');
    detailUiScene = create2DScene('sociallink-detail-ui');
    textScene = create2DScene('sociallink-text');
    spriteOverlayScene = create2DScene('sociallink-sprites');

    if (!backdrop) {
      backdrop = createCampBackdrop({
        screenKey: 'Commu',
        waterLightPrefix: 'UIM_UI_Camp_Commu_WaterLight',
        hologramRowKey: 'Commu',
      });
    }
    backdropBaseLayers = backdrop.buildLayers(cam);

    const w = meta.logicalWidth;
    const h = meta.logicalHeight;
    const wl = SL_MEAS.wedgeList;
    const shadowGeom = createFullscreenQuadGeometry(w, h);
    const sc = normalizeColor(SL_MEAS.colors.charaShadowTint);
    charaShadowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: null },
        uColor: { value: new THREE.Vector4(sc[0], sc[1], sc[2], sc[3]) },
        uUvOffset: { value: new THREE.Vector2(-wl.charaShadowOffsetX / w, wl.charaShadowOffsetY / h) },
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
        'uniform vec2 uUvOffset;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 suv = vUv + uUvOffset;',
        '  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) discard;',
        '  float a = step(0.5, texture2D(uTex, suv).a);',
        '  gl_FragColor = vec4(uColor.rgb, uColor.a * a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    charaShadowScene.add(new THREE.Mesh(shadowGeom, charaShadowMat));

    const heroGeom = createFullscreenQuadGeometry(w, h);
    charaHeroMat = new THREE.MeshBasicMaterial({
      map: null,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    charaHeroMesh = new THREE.Mesh(heroGeom, charaHeroMat);
    charaHeroScene.add(charaHeroMesh);

    const layers: LayerDef[] = [
      ...backdropBaseLayers,
      { id: 'sociallink-bg-deco', target: null, scene: bgDecoScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-wedge', target: null, scene: wedgeScene, camera: cam, blendMode: 'normal' },
      {
        id: 'sociallink-chara-shadow',
        target: null,
        scene: charaShadowScene,
        camera: cam,
        blendMode: 'normal',
        render: (ctx) => {
          if (!charaStage) return;
          const sCfg = getScreenCameraConfig('socialLink');
          const cm = SL_MEAS.screen.cmPerMeter;
          const d = SL_MEAS.detail;
          const isDetail = currentSubState === 'socialLink.detail';
          const camOffsetY = isDetail ? d.heroCameraOffsetY : ZERO;
          const camOffsetZ = isDetail ? d.heroCameraOffsetZ : ZERO;
          const heroOffX = isDetail ? d.heroOffsetX : ZERO;
          const heroOffY = isDetail ? d.heroOffsetY : ZERO;
          charaStage.camera.position.set(
            sCfg.cameraPos.X / cm,
            sCfg.cameraPos.Z / cm + camOffsetY,
            -sCfg.cameraPos.Y / cm + camOffsetZ,
          );
          charaStage.camera.updateProjectionMatrix();
          if (charaHeroMesh) {
            charaHeroMesh.position.set(heroOffX, heroOffY, ZERO);
          }
          charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
          charaStage.setBackdropOffsetPx(heroOffX, heroOffY);
          const charaTex = charaStage.render(ctx.frame);
          if (charaShadowMat) {
            charaShadowMat.uniforms.uTex.value = charaTex;
          }
          if (charaHeroMat && charaHeroMat.map !== charaTex) {
            charaHeroMat.map = charaTex;
            charaHeroMat.needsUpdate = true;
          }
        },
      },
      { id: 'sociallink-chara-hero', target: null, scene: charaHeroScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-bustup', target: null, scene: bustupScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-list-ui', target: null, scene: listUiScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-detail-ui', target: null, scene: detailUiScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-sprites', target: null, scene: spriteOverlayScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-text', target: null, scene: textScene, camera: cam, blendMode: 'normal' },
    ];
    // MB_UI_P_Hologram shards: hard light over the finished frame (all screen layers below).
    layers.push(...backdrop.buildHologramLayers(cam));
    compositor = createCompositor(appRef.renderer, layers);
  }

  function renderFloatingCards(frame: number): void {
    if (!bgDecoScene) return;
    while (bgDecoScene.children.length > ZERO) {
      bgDecoScene.remove(bgDecoScene.children[0]);
    }
    floatingPolyPool.beginFrame();
    const fc = SL_MEAS.floatingCards;
    const cardCol = normalizeColor(SL_MEAS.colors.floatingCardColor);
    const spanX = fc.maxX - fc.minX;
    for (let i = ZERO; i < fc.count; i += ONE) {
      const frac = i / Math.max(ONE, fc.count - ONE);
      const dur = fc.minFrames + (fc.maxFrames - fc.minFrames) * frac;
      const t = ((frame + i * fc.waitMin) % dur) / dur;
      const scale = fc.minScale + (fc.maxScale - fc.minScale) * frac;
      const cx = fc.minX + ((i * SL_MEAS.detail.starStepX * SL_MEAS.screen.listVisibleRows + spanX * frac) % spanX) + fc.driftX * t;
      const cy = fc.baseY + fc.driftY * t;
      const angle = degToRad(fc.rotAxisMin * t * SL_MEAS.screen.degHalfCircle * SL_MEAS.screen.half);
      const hw = fc.width * scale * SL_MEAS.screen.half;
      const hh = fc.height * scale * SL_MEAS.screen.half;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const pts: [number, number, number, number, number, number, number, number] = [
        cx + (-hw * cos + hh * sin), cy + (-hw * sin - hh * cos),
        cx + (hw * cos + hh * sin), cy + (hw * sin - hh * cos),
        cx + (hw * cos - hh * sin), cy + (hw * sin + hh * cos),
        cx + (-hw * cos - hh * sin), cy + (-hw * sin + hh * cos),
      ];
      bgDecoScene.add(floatingPolyPool.acquirePolygon(pts, cardCol));
    }
  }

  function renderListView(frame: number): void {
    if (!wedgeScene || !listUiScene || !textScene) return;
    const l = SL_MEAS.list;
    const s = SL_MEAS.sprites;
    const c = SL_MEAS.colors;
    const wl = SL_MEAS.wedgeList;

    // Wedge cutout on the right
    const wedgeTex = buildListWedgeTexture();
    if (wedgeTex) {
      const wGeom = trackGeom(
        makeQuadGeometry(
          [
            ZERO, ZERO,
            SL_MEAS.screen.width, ZERO,
            SL_MEAS.screen.width, SL_MEAS.screen.height,
            ZERO, SL_MEAS.screen.height,
          ],
          c.white,
        ),
      );
      const wMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: wedgeTex,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      wedgeScene.add(new THREE.Mesh(wGeom, wMat));
    }

    const enterT =
      l.enterSlideFrames > ZERO
        ? evaluateEasing('CurveUp2', Math.min(ONE, Math.max(ZERO, (frame - listEnterFrame) / l.enterSlideFrames)))
        : ONE;
    const slideOffsetX = l.enterOffsetX * (ONE - enterT);

    // LIST Title
    const listTitleSpr = getCampSprite(s.listTitle);
    if (listTitleSpr) {
      drawSprite(spriteBatch, listTitleSpr, {
        x: l.titleX + slideOffsetX,
        y: l.titleY,
        scaleX: l.titleScale,
        scaleY: l.titleScale,
        angleDeg: l.titleAngleDeg,
        color: normalizeColor(c.white),
      });
    }

    const visCount = Math.min(SL_MEAS.screen.listVisibleRows, entries.length);
    for (let slot = ZERO; slot < visCount; slot += ONE) {
      const idx = scrollOffset + slot;
      const item = entries[idx];
      if (!item) continue;
      const isSelected = idx === selectedIndex;

      const rx = l.baseX + slot * l.rowPitchX + (isSelected ? l.selectedShiftX : ZERO) + slideOffsetX;
      const ry = l.baseY + slot * l.rowPitchY;

      if (isSelected) {
        const redGeom = trackGeom(
          makeQuadGeometry(
            makeSlantedBoxCorners(
              rx + l.redShadowOffsetX,
              ry - l.redTopPad,
              l.rowWidth + l.redShadowOffsetX,
              l.topBarHeight + l.bottomBarHeight + l.redShadowOffsetY,
              l.rowSkewX,
            ),
            c.redCursor,
          ),
        );
        listUiScene.add(
          new THREE.Mesh(
            redGeom,
            trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
          ),
        );
      }

      // Top bar (white when selected, navy when unselected)
      const topGeom = trackGeom(
        makeQuadGeometry(
          makeSlantedBoxCorners(rx, ry, l.rowWidth, l.topBarHeight, l.rowSkewX),
          isSelected ? c.white : c.rowNavy,
        ),
      );
      listUiScene.add(
        new THREE.Mesh(
          topGeom,
          trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
        ),
      );

      // Bottom bar (black when selected, cyan when unselected)
      const botGeom = trackGeom(
        makeQuadGeometry(
          makeSlantedBoxCorners(
            rx + l.bottomBarOffsetX,
            ry + l.bottomBarOffsetY,
            l.rowWidth - l.bottomBarOffsetX,
            l.bottomBarHeight,
            l.rowSkewX,
          ),
          isSelected ? c.pureBlack : c.rowCyan,
        ),
      );
      listUiScene.add(
        new THREE.Mesh(
          botGeom,
          trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
        ),
      );

      const fgColor = normalizeColor(isSelected ? c.rowSelectedText : c.rowUnselectedText);
      const cardFillSpr = getCampSprite(s.cardFill);
      const cardInnerSpr = getCampSprite(s.cardOutline);
      if (cardFillSpr) {
        drawSprite(spriteBatch, cardFillSpr, {
          x: rx + l.cardIconOffsetX,
          y: ry + l.cardIconOffsetY,
          originX: SL_MEAS.screen.half,
          originY: SL_MEAS.screen.half,
          scaleX: l.cardIconScale,
          scaleY: l.cardIconScale,
          angleDeg: l.cardIconAngleDeg,
          color: normalizeColor(isSelected ? c.rowSelectedText : c.rowCyan),
        });
      }
      if (!isSelected && cardInnerSpr) {
        drawSprite(spriteBatch, cardInnerSpr, {
          x: rx + l.cardIconOffsetX,
          y: ry + l.cardIconOffsetY,
          originX: SL_MEAS.screen.half,
          originY: SL_MEAS.screen.half,
          scaleX: l.cardIconScale,
          scaleY: l.cardIconScale,
          angleDeg: l.cardIconAngleDeg,
          color: normalizeColor(c.rowNavy),
        });
      }

      const romanSpr = getCampSprite(item.romanSprite);
      if (romanSpr) {
        drawSprite(spriteBatch, romanSpr, {
          x: rx + l.romanOffsetX,
          y: ry + l.romanOffsetY,
          originX: SL_MEAS.screen.half,
          originY: SL_MEAS.screen.half,
          scaleX: l.romanScale,
          scaleY: l.romanScale,
          angleDeg: l.romanAngleDeg,
          color: normalizeColor(isSelected ? c.white : c.rowUnselectedText),
        });
      }

      const arcanaSpr = getCampSprite(item.nameSprite);
      if (arcanaSpr) {
        drawSprite(spriteBatch, arcanaSpr, {
          x: rx + l.arcanaNameOffsetX,
          y: ry + l.arcanaNameOffsetY,
          scaleX: l.arcanaNameScale,
          scaleY: l.arcanaNameScale,
          color: fgColor,
        });
      }

      const rankLblSpr = getCampSprite(s.rankLabel);
      if (rankLblSpr) {
        drawSprite(spriteBatch, rankLblSpr, {
          x: rx + l.rankLabelOffsetX,
          y: ry + l.rankLabelOffsetY,
          scaleX: l.rankLabelScale,
          scaleY: l.rankLabelScale,
          color: fgColor,
        });
      }

      const digitSpr = getCampSprite(s.rankDigitBase + Math.max(ZERO, item.rank - ONE));
      if (digitSpr) {
        drawSprite(spriteBatch, digitSpr, {
          x: rx + l.rankDigitOffsetX,
          y: ry + l.rankDigitOffsetY,
          scaleX: l.rankDigitScale,
          scaleY: l.rankDigitScale,
          color: fgColor,
        });
      }

      if (item.isMax) {
        const maxSpr = getCampSprite(s.maxBadge);
        if (maxSpr) {
          drawSprite(spriteBatch, maxSpr, {
            x: rx + l.maxBadgeOffsetX,
            y: ry + l.maxBadgeOffsetY,
            scaleX: l.maxBadgeScale,
            scaleY: l.maxBadgeScale,
            color: fgColor,
          });
        }
      }

      addTextQuad(textScene, {
        text: item.communityName,
        x: rx + l.communityNameOffsetX,
        y: ry + l.communityNameOffsetY - l.communityNameFontSize * SL_MEAS.screen.half,
        fontSize: l.communityNameFontSize,
        maxWidth: l.communityNameMaxWidth,
        color: isSelected ? c.white : c.rowSelectedText,
        align: 'center',
        bold: true,
      });
    }

    // Scrollbar
    const sbSkew = l.scrollbarSlantDx / Math.max(ONE, l.scrollbarHeight);
    const sbTrackGeom = trackGeom(
      makeQuadGeometry(
        makeSlantedBoxCorners(
          l.scrollbarX + slideOffsetX,
          l.scrollbarY,
          l.scrollbarWidth,
          l.scrollbarHeight,
          sbSkew,
        ),
        c.scrollbarTrack,
      ),
    );
    listUiScene.add(
      new THREE.Mesh(
        sbTrackGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    if (entries.length > SL_MEAS.screen.listVisibleRows) {
      const thumbRatio = SL_MEAS.screen.listVisibleRows / entries.length;
      const thumbH = Math.max(l.scrollbarWidth, l.scrollbarHeight * thumbRatio);
      const maxOff = Math.max(ONE, entries.length - SL_MEAS.screen.listVisibleRows);
      const thumbY = l.scrollbarY + (l.scrollbarHeight - thumbH) * (scrollOffset / maxOff);
      const thumbX = l.scrollbarX + slideOffsetX + (thumbY - l.scrollbarY) * sbSkew + l.scrollbarThumbPad;
      const thumbGeom = trackGeom(
        makeQuadGeometry(
          makeSlantedBoxCorners(
            thumbX,
            thumbY + l.scrollbarThumbPad,
            l.scrollbarWidth - l.scrollbarThumbPad * 2,
            thumbH - l.scrollbarThumbPad * 2,
            sbSkew,
          ),
          c.scrollbarThumb,
        ),
      );
      listUiScene.add(
        new THREE.Mesh(
          thumbGeom,
          trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
        ),
      );
    }

    // Bottom-right prompt & KeyHelp
    const kh = SL_MEAS.keyHelp;
    const promptShadow = getCampSprite(s.promptShadow);
    if (promptShadow) {
      drawSprite(spriteBatch, promptShadow, {
        x: kh.promptX + kh.promptShadowOffsetX,
        y: kh.promptY + kh.promptShadowOffsetY,
        scaleX: kh.promptScale,
        scaleY: kh.promptScale,
        color: normalizeColor(c.guideShadowTint),
      });
    }
    const promptSpr = getCampSprite(s.promptText);
    if (promptSpr) {
      drawSprite(spriteBatch, promptSpr, {
        x: kh.promptX,
        y: kh.promptY,
        scaleX: kh.promptScale,
        scaleY: kh.promptScale,
        color: normalizeColor(c.white),
      });
    }
    const guideLbl = getCampSprite(s.guideLabel);
    if (guideLbl) {
      drawSprite(spriteBatch, guideLbl, {
        x: kh.guideLabelX,
        y: kh.guideLabelY,
        scaleX: kh.guideLabelScale,
        scaleY: kh.guideLabelScale,
        color: normalizeColor(c.white),
      });
    }
    const guideLineSpr = getCampSprite(s.guideLine);
    if (guideLineSpr) {
      drawSprite(spriteBatch, guideLineSpr, {
        x: kh.guideLineX,
        y: kh.guideLineY,
        scaleX: kh.guideLineScaleX,
        scaleY: kh.guideLineScaleY,
        color: normalizeColor(c.white),
      });
    }
    drawKeyHelpBar(spriteBatch, kh.listEntries);
  }

  function renderDetailView(frame: number): void {
    if (!wedgeScene || !bustupScene || !detailUiScene || !textScene) return;
    const item = entries[selectedIndex];
    if (!item) return;

    const d = SL_MEAS.detail;
    const s = SL_MEAS.sprites;
    const c = SL_MEAS.colors;
    const wd = SL_MEAS.wedgeDetail;
    const member = item.members[selectedMemberIndex] ?? item.members[0];

    // Right white wedge behind Bustup
    const wedgeGeom = trackGeom(
      makeQuadGeometry(
        [
          wd.topLeftX, wd.topLeftY,
          wd.rightX, wd.topLeftY,
          wd.rightX, wd.bottomLeftY,
          wd.bottomLeftX, wd.bottomLeftY,
        ],
        c.white,
      ),
    );
    wedgeScene.add(
      new THREE.Mesh(
        wedgeGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    // Bustup portrait on right
    const bustupKey = item.members.length > ONE ? member.bustupTexKey : item.bustupTexKey;
    const bustupUrl = resolveAssetUrl(bustupKey);
    const bustupTex = bustupUrl ? textures.get(bustupUrl) ?? null : null;
    if (bustupTex) {
      const bGeom = trackGeom(
        makeQuadGeometry(
          [
            d.bustupX, d.bustupY,
            d.bustupX + d.bustupSize, d.bustupY,
            d.bustupX + d.bustupSize, d.bustupY + d.bustupSize,
            d.bustupX, d.bustupY + d.bustupSize,
          ],
          c.white,
        ),
      );
      bustupScene.add(
        new THREE.Mesh(
          bGeom,
          trackMat(new THREE.MeshBasicMaterial({ map: bustupTex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
        ),
      );
    }

    // Top-left blue banner + COMMU PLG
    const bannerGeom = trackGeom(
      makeQuadGeometry(
        [
          d.bannerBgX, d.bannerBgY,
          d.bannerBgWidth, d.bannerBgY,
          d.bannerBgWidth + d.bannerSlantDx, d.bannerBgHeight,
          d.bannerBgX, d.bannerBgHeight,
        ],
        c.bannerBlue,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        bannerGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const commuShape = plg.PLG_UI_Camp.shapes.find((sh) => sh.name === SL_MEAS.plg.commuTitle);
    if (commuShape) {
      const plgMat = trackMat(createPlgMaterial(ONE));
      const wn = normalizeColor(c.white);
      plgMat.color.setRGB(wn[0], wn[1], wn[2], THREE.SRGBColorSpace);
      const plgMesh = createMesh2D(trackGeom(buildPlgMesh(commuShape)), plgMat, d.commuPlgX, d.commuPlgY, ZERO);
      plgMesh.scale.set(d.commuPlgScaleX, d.commuPlgScaleY, ONE);
      plgMesh.rotation.z = degToRad(d.commuPlgAngleDeg);
      detailUiScene.add(plgMesh);
    }

    // Black bar + White Arcana card + Cyan shadow
    const blackBarGeom = trackGeom(
      makeQuadGeometry(
        [
          d.blackBarLeftX, d.blackBarTopY,
          d.blackBarRightTopX, d.blackBarTopY,
          d.blackBarRightBottomX, d.blackBarBottomY,
          d.blackBarLeftX, d.blackBarBottomY,
        ],
        c.bannerBlack,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        blackBarGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const cardShadowGeom = trackGeom(
      makeQuadGeometry(
        [
          d.blackBarLeftX, d.whiteCardBottomY,
          d.whiteCardRightBottomX, d.whiteCardBottomY,
          d.whiteCardRightBottomX, d.whiteCardBottomY + d.whiteCardShadowHeight,
          d.blackBarLeftX, d.whiteCardBottomY + d.whiteCardShadowHeight,
        ],
        c.arcanaShadowCyan,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        cardShadowGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const whiteCardGeom = trackGeom(
      makeQuadGeometry(
        [
          d.blackBarLeftX, d.whiteCardTopY,
          d.whiteCardRightTopX, d.whiteCardTopY,
          d.whiteCardRightBottomX, d.whiteCardBottomY,
          d.blackBarLeftX, d.whiteCardBottomY,
        ],
        c.white,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        whiteCardGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    // L / R bumpers and oscillating < > chevrons
    const oscPhase = ((frame - detailEnterFrame) % (d.chevronHalfCycleFrames * 2)) / (d.chevronHalfCycleFrames * 2);
    const osc = Math.sin(oscPhase * Math.PI * 2) * SL_MEAS.screen.half + SL_MEAS.screen.half;
    const chevOffset = d.chevronOscAmpPx * osc;

    const chevFill = getCampSprite(s.chevronFilled);
    const chevOutline = getCampSprite(s.chevronOutline);
    if (chevFill) {
      drawSprite(spriteBatch, chevFill, {
        x: d.chevronLeftX - chevOffset,
        y: d.chevronY,
        originX: SL_MEAS.screen.half,
        originY: SL_MEAS.screen.half,
        scaleX: d.chevronScale,
        scaleY: d.chevronScale,
        color: normalizeColor(c.redCursor),
      });
      drawSprite(spriteBatch, chevFill, {
        x: d.chevronRightX + chevOffset,
        y: d.chevronY,
        originX: SL_MEAS.screen.half,
        originY: SL_MEAS.screen.half,
        scaleX: -d.chevronScale,
        scaleY: d.chevronScale,
        color: normalizeColor(c.redCursor),
      });
    }
    if (chevOutline) {
      drawSprite(spriteBatch, chevOutline, {
        x: d.chevronLeftX - chevOffset,
        y: d.chevronY,
        originX: SL_MEAS.screen.half,
        originY: SL_MEAS.screen.half,
        scaleX: d.chevronScale,
        scaleY: d.chevronScale,
        color: normalizeColor(c.white),
      });
      drawSprite(spriteBatch, chevOutline, {
        x: d.chevronRightX + chevOffset,
        y: d.chevronY,
        originX: SL_MEAS.screen.half,
        originY: SL_MEAS.screen.half,
        scaleX: -d.chevronScale,
        scaleY: d.chevronScale,
        color: normalizeColor(c.white),
      });
    }

    addTextQuad(textScene, {
      text: 'L',
      x: d.bumperLeftX,
      y: d.bumperY - d.bumperFontSize * SL_MEAS.screen.half,
      fontSize: d.bumperFontSize,
      color: c.white,
      outlinePx: d.bumperOutlinePx,
      align: 'center',
      bold: true,
      italic: true,
      family: bumperFontFamily,
    });
    addTextQuad(textScene, {
      text: 'R',
      x: d.bumperRightX,
      y: d.bumperY - d.bumperFontSize * SL_MEAS.screen.half,
      fontSize: d.bumperFontSize,
      color: c.white,
      outlinePx: d.bumperOutlinePx,
      align: 'center',
      bold: true,
      italic: true,
      family: bumperFontFamily,
    });

    // Community Name in black bar
    addTextQuad(textScene, {
      text: item.communityName,
      x: d.communityNameX,
      y: d.communityNameY - d.communityNameFontSize * SL_MEAS.screen.half,
      fontSize: d.communityNameFontSize,
      maxWidth: d.communityNameMaxWidth,
      color: c.white,
      align: 'center',
      bold: true,
      italic: true,
    });

    // ARCANA tilted black chip
    const chipRad = degToRad(d.arcanaChipAngleDeg);
    const chw = d.arcanaChipWidth * SL_MEAS.screen.half;
    const chh = d.arcanaChipHeight * SL_MEAS.screen.half;
    const cc = Math.cos(chipRad);
    const cs = Math.sin(chipRad);
    const chipGeom = trackGeom(
      makeQuadGeometry(
        [
          d.arcanaChipCenterX + (-chw * cc + chh * cs), d.arcanaChipCenterY + (-chw * cs - chh * cc),
          d.arcanaChipCenterX + (chw * cc + chh * cs), d.arcanaChipCenterY + (chw * cs - chh * cc),
          d.arcanaChipCenterX + (chw * cc - chh * cs), d.arcanaChipCenterY + (chw * cs + chh * cc),
          d.arcanaChipCenterX + (-chw * cc - chh * cs), d.arcanaChipCenterY + (-chw * cs + chh * cc),
        ],
        c.arcanaChipBg,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        chipGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const arcanaLblSpr = getCampSprite(s.arcanaLabel);
    if (arcanaLblSpr) {
      drawSprite(spriteBatch, arcanaLblSpr, {
        x: d.arcanaChipCenterX,
        y: d.arcanaChipCenterY,
        originX: SL_MEAS.screen.half,
        originY: SL_MEAS.screen.half,
        scaleX: d.arcanaLabelScale,
        scaleY: d.arcanaLabelScale,
        angleDeg: d.arcanaChipAngleDeg,
        color: normalizeColor(c.white),
      });
    }

    const arcNameSpr = getCampSprite(item.nameSprite);
    if (arcNameSpr) {
      drawSprite(spriteBatch, arcNameSpr, {
        x: d.arcanaNameX,
        y: d.arcanaNameY,
        scaleX: d.arcanaNameScale,
        scaleY: d.arcanaNameScale,
        color: normalizeColor(c.black),
      });
    }

    const rankLblSpr = getCampSprite(s.rankLabel);
    if (rankLblSpr) {
      drawSprite(spriteBatch, rankLblSpr, {
        x: d.rankLabelX,
        y: d.rankLabelY,
        scaleX: d.rankLabelScale,
        scaleY: d.rankLabelScale,
        color: normalizeColor(c.black),
      });
    }

    const digitSpr = getCampSprite(s.rankDigitBase + Math.max(ZERO, item.rank - ONE));
    if (digitSpr) {
      drawSprite(spriteBatch, digitSpr, {
        x: d.rankDigitX,
        y: d.rankDigitY,
        scaleX: d.rankDigitScale,
        scaleY: d.rankDigitScale,
        color: normalizeColor(c.black),
      });
    }

    if (item.isMax) {
      const maxBadgeSpr = getCampSprite(s.maxBadge);
      if (maxBadgeSpr) {
        drawSprite(spriteBatch, maxBadgeSpr, {
          x: d.maxBadgeX,
          y: d.maxBadgeY,
          scaleX: d.maxBadgeScale,
          scaleY: d.maxBadgeScale,
          color: normalizeColor(c.white),
        });
      }
    }

    // 10 Rank stars
    const starSpr = getCampSprite(s.starIcon);
    if (starSpr) {
      for (let i = ZERO; i < SL_MEAS.screen.maxStars; i += ONE) {
        const filled = i < item.rank;
        const sc = filled ? d.starFilledScale : d.starEmptyScale;
        drawSprite(spriteBatch, starSpr, {
          x: d.starStartX + i * d.starStepX,
          y: d.starY,
          originX: SL_MEAS.screen.half,
          originY: SL_MEAS.screen.half,
          scaleX: sc,
          scaleY: sc,
          color: normalizeColor(filled ? c.starFilled : c.starEmpty),
        });
      }
    }

    // Outline description
    if (item.outlineText) {
      addTextQuad(textScene, {
        text: item.outlineText,
        x: d.outlineX,
        y: d.outlineY,
        fontSize: d.outlineFontSize,
        lineHeight: d.outlineLineHeight,
        maxWidth: d.outlineMaxWidth,
        color: c.white,
        shadowOffsetX: d.outlineShadowOffsetX,
        shadowOffsetY: d.outlineShadowOffsetY,
      });
    }

    // Multi-member LIST box (hidden for single-member links)
    if (item.members.length > ONE) {
      const memLblSpr = getCampSprite(s.memberListLabel);
      if (memLblSpr) {
        drawSprite(spriteBatch, memLblSpr, {
          x: d.memberListLabelX,
          y: d.memberListLabelY,
          scaleX: d.memberListLabelScale,
          scaleY: d.memberListLabelScale,
          color: normalizeColor(c.memberHeaderBlue),
        });
      }

      const visMem = Math.min(SL_MEAS.screen.memberVisibleRows, item.members.length);
      const boxH = visMem * d.memberBoxRowHeight + d.memberBoxPadY * 2;
      const mBoxGeom = trackGeom(
        makeQuadGeometry(
          [
            d.memberBoxX, d.memberBoxY,
            d.memberBoxX + d.memberBoxWidth, d.memberBoxY,
            d.memberBoxX + d.memberBoxWidth + d.memberBoxSlantDx, d.memberBoxY + boxH,
            d.memberBoxX + d.memberBoxSlantDx, d.memberBoxY + boxH,
          ],
          c.memberBoxBg,
        ),
      );
      detailUiScene.add(
        new THREE.Mesh(
          mBoxGeom,
          trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
        ),
      );

      for (let slot = ZERO; slot < visMem; slot += ONE) {
        const mIdx = memberScrollOffset + slot;
        const mItem = item.members[mIdx];
        if (!mItem) continue;
        const isSel = mIdx === selectedMemberIndex;
        const rowY = d.memberBoxY + d.memberBoxPadY + slot * d.memberBoxRowHeight;
        const slantFrac = (slot * d.memberBoxRowHeight) / Math.max(ONE, boxH);
        const rowX = d.memberBoxX + d.memberBoxSlantDx * slantFrac;

        if (isSel) {
          const redMemGeom = trackGeom(
            makeQuadGeometry(
              [
                rowX + d.memberRedBorderPad, rowY + d.memberRedBorderPad,
                rowX + d.memberBoxWidth + d.memberRedBorderPad, rowY + d.memberRedBorderPad,
                rowX + d.memberBoxWidth + d.memberRedBorderPad, rowY + d.memberBoxRowHeight + d.memberRedBorderPad,
                rowX + d.memberRedBorderPad, rowY + d.memberBoxRowHeight + d.memberRedBorderPad,
              ],
              c.redCursor,
            ),
          );
          detailUiScene.add(
            new THREE.Mesh(
              redMemGeom,
              trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
            ),
          );
          const whiteMemGeom = trackGeom(
            makeQuadGeometry(
              [
                rowX, rowY,
                rowX + d.memberBoxWidth, rowY,
                rowX + d.memberBoxWidth, rowY + d.memberBoxRowHeight,
                rowX, rowY + d.memberBoxRowHeight,
              ],
              c.white,
            ),
          );
          detailUiScene.add(
            new THREE.Mesh(
              whiteMemGeom,
              trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
            ),
          );
        } else {
          const borderGeom = trackGeom(
            makeQuadGeometry(
              [
                rowX, rowY + d.memberBoxRowHeight - d.memberBorderThickness,
                rowX + d.memberBoxWidth, rowY + d.memberBoxRowHeight - d.memberBorderThickness,
                rowX + d.memberBoxWidth, rowY + d.memberBoxRowHeight,
                rowX, rowY + d.memberBoxRowHeight,
              ],
              c.memberRowBorder,
            ),
          );
          detailUiScene.add(
            new THREE.Mesh(
              borderGeom,
              trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
            ),
          );
        }

        addTextQuad(textScene, {
          text: mItem.name,
          x: d.memberTextX + d.memberBoxSlantDx * slantFrac,
          y: rowY + (d.memberBoxRowHeight - d.memberTextFontSize) * SL_MEAS.screen.half,
          fontSize: d.memberTextFontSize,
          color: isSel ? c.memberSelectedText : c.memberUnselectedText,
          align: 'center',
          bold: isSel,
        });
      }

      if (item.members.length > SL_MEAS.screen.memberVisibleRows) {
        const sbGeom = trackGeom(
          makeQuadGeometry(
            [
              d.memberScrollbarX, d.memberBoxY,
              d.memberScrollbarX + d.memberScrollbarWidth, d.memberBoxY,
              d.memberScrollbarX + d.memberScrollbarWidth + d.memberBoxSlantDx, d.memberBoxY + boxH,
              d.memberScrollbarX + d.memberBoxSlantDx, d.memberBoxY + boxH,
            ],
            c.scrollbarTrack,
          ),
        );
        detailUiScene.add(
          new THREE.Mesh(
            sbGeom,
            trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
          ),
        );
        const thumbRatio = SL_MEAS.screen.memberVisibleRows / item.members.length;
        const thumbH = boxH * thumbRatio;
        const maxMOff = Math.max(ONE, item.members.length - SL_MEAS.screen.memberVisibleRows);
        const thumbY = d.memberBoxY + (boxH - thumbH) * (memberScrollOffset / maxMOff);
        const mThumbGeom = trackGeom(
          makeQuadGeometry(
            [
              d.memberScrollbarX, thumbY,
              d.memberScrollbarX + d.memberScrollbarWidth, thumbY,
              d.memberScrollbarX + d.memberScrollbarWidth, thumbY + thumbH,
              d.memberScrollbarX, thumbY + thumbH,
            ],
            c.scrollbarThumb,
          ),
        );
        detailUiScene.add(
          new THREE.Mesh(
            mThumbGeom,
            trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
          ),
        );
      }
    }

    // Profile box (bottom-right)
    const accentGeom = trackGeom(
      makeQuadGeometry(
        [
          d.profileAccentX + d.profileAccentWidth * SL_MEAS.screen.half, d.profileAccentY,
          d.profileAccentX + d.profileAccentWidth, d.profileAccentY,
          d.profileAccentX + d.profileAccentWidth * SL_MEAS.screen.half, d.profileAccentY + d.profileAccentHeight,
          d.profileAccentX, d.profileAccentY + d.profileAccentHeight,
        ],
        c.profileNameAccentBlue,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        accentGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const pBoxGeom = trackGeom(
      makeQuadGeometry(
        [
          d.profileBoxTopLeftX, d.profileBoxTopY,
          d.profileBoxTopRightX, d.profileBoxTopY,
          d.profileBoxBottomRightX, d.profileBoxBottomY,
          d.profileBoxBottomLeftX, d.profileBoxBottomY,
        ],
        c.profileBoxBg,
      ),
    );
    detailUiScene.add(
      new THREE.Mesh(
        pBoxGeom,
        trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })),
      ),
    );

    const profNameSpr = getCampSprite(member.listSprite);
    if (profNameSpr) {
      const effScale = Math.min(
        d.profileNameScale,
        d.profileNameMaxWidth / Math.max(ONE, profNameSpr.width),
      );
      drawSprite(spriteBatch, profNameSpr, {
        x: d.profileNameX,
        y: d.profileNameY,
        scaleX: effScale,
        scaleY: effScale,
        color: normalizeColor(c.profileNameCyan),
      });
    } else if (member.name) {
      addTextQuad(textScene, {
        text: member.name,
        x: d.profileNameX,
        y: d.profileNameY,
        fontSize: d.profileNameFontSize,
        maxWidth: d.profileNameMaxWidth,
        color: c.profileNameCyan,
        bold: true,
      });
    }

    if (member.description) {
      addTextQuad(textScene, {
        text: member.description,
        x: d.profileDescX,
        y: d.profileDescY,
        fontSize: d.profileDescFontSize,
        lineHeight: d.profileDescLineHeight,
        maxWidth: d.profileDescMaxWidth,
        color: c.white,
      });
    }

    drawKeyHelpBar(spriteBatch, SL_MEAS.keyHelp.detailEntries);
  }

  function syncCharaAndTarot3D(frame: number): void {
    if (!charaStage) return;
    const tCfg = SL_MEAS.tarot3d;

    let wantCharaAnim = tCfg.charaAnimListLoop;
    let wantCharaStart = listEnterFrame;
    let wantCardAnim = tCfg.animListLoop;
    let wantCardStart = listEnterFrame;

    if (currentSubState === 'socialLink.list') {
      const startDur = SL_MEAS.list.enterSlideFrames * 3;
      if (frame - listEnterFrame < startDur) {
        wantCharaAnim = tCfg.charaAnimListStart;
        wantCardAnim = tCfg.animListStart;
      } else {
        wantCharaAnim = tCfg.charaAnimListLoop;
        wantCardAnim = tCfg.animListLoop;
      }
      wantCharaStart = listEnterFrame;
      wantCardStart = listEnterFrame;
    } else {
      const startDur = SL_MEAS.detail.enterDetailFrames * 3;
      if (frame - detailEnterFrame < startDur) {
        wantCharaAnim = tCfg.charaAnimDetailStart;
        wantCardAnim = tCfg.animCommuStart;
      } else {
        wantCharaAnim = tCfg.charaAnimDetailLoop;
        wantCardAnim = tCfg.animCommuLoop;
      }
      wantCharaStart = detailEnterFrame;
      wantCardStart = detailEnterFrame;
    }

    if (currentCharaAnimId !== wantCharaAnim || currentCharaAnimStartFrame !== wantCharaStart) {
      currentCharaAnimId = wantCharaAnim;
      currentCharaAnimStartFrame = wantCharaStart;
      void charaStage.play(wantCharaAnim, wantCharaStart);
    }

    if (pp2001FrontMat && entries[selectedIndex]) {
      const tex = getOrBuildTarotFrontTexture(entries[selectedIndex].tarotTexKey);
      if (tex && pp2001FrontMat.map !== tex) {
        pp2001FrontMat.map = tex;
        pp2001FrontMat.needsUpdate = true;
      }
    }

    playPp2001Anim(wantCardAnim, wantCardStart, frame);
  }

  const hitRegions = createHitRegionRegistry();

  function syncHitRegions(frame: number): void {
    hitRegions.clear();
    const sub = appRef?.fsm.state().subStateId ?? currentSubState;
    const isDetail = sub === 'socialLink.detail' || currentSubState === 'socialLink.detail';

    if (isDetail) {
      const d = SL_MEAS.detail;
      const bumperHitTopY = d.bumperY - d.bumperFontSize * SL_MEAS.screen.half;
      hitRegions.addRect(
        'sl-detail-prev',
        d.chevronLeftX - d.chevronOscAmpPx,
        bumperHitTopY,
        d.bumperLeftX - d.chevronLeftX + d.bumperFontSize + d.chevronOscAmpPx,
        d.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'sl-detail-next',
        d.bumperRightX - d.bumperFontSize * SL_MEAS.screen.half,
        bumperHitTopY,
        d.chevronRightX - d.bumperRightX + d.bumperFontSize + d.chevronOscAmpPx,
        d.bumperFontSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'nextTab', frame);
            return true;
          },
        },
      );
      const item = entries[selectedIndex];
      const members = item?.members ?? [];
      const visMembers = Math.min(SL_MEAS.screen.memberVisibleRows, Math.max(ZERO, members.length - memberScrollOffset));
      for (let slot = ZERO; slot < visMembers; slot += ONE) {
        const mIdx = memberScrollOffset + slot;
        const ry = d.memberBoxY + slot * d.memberBoxRowHeight;
        hitRegions.addRect(`sl-member-${slot}`, d.memberBoxX, ry, d.memberBoxWidth, d.memberBoxRowHeight, {
          onHover: () => {
            if (selectedMemberIndex !== mIdx) {
              selectedMemberIndex = mIdx;
              memberChangeFrame = frame;
              notifyHoverSelectionChange(appRef, frame);
            }
            return true;
          },
          onClick: () => {
            selectedMemberIndex = mIdx;
            memberChangeFrame = frame;
            notifyRealtimeCue(appRef, 'cue.confirm', frame);
            return true;
          },
        });
      }
      return;
    }

    const l = SL_MEAS.list;
    const visCount = Math.min(SL_MEAS.screen.listVisibleRows, Math.max(ZERO, entries.length - scrollOffset));
    for (let slot = ZERO; slot < visCount; slot += ONE) {
      const idx = scrollOffset + slot;
      const rx = l.baseX + slot * l.rowPitchX;
      const ry = l.baseY + slot * l.rowPitchY;
      hitRegions.addRect(`sl-row-${slot}`, rx, ry, l.rowWidth, l.rowPitchY, {
        onHover: () => {
          if (selectedIndex !== idx) {
            selectedIndex = idx;
            cursorAnimFrame = frame;
            notifyHoverSelectionChange(appRef, frame);
          }
          return true;
        },
        onClick: () => {
          selectedIndex = idx;
          cursorAnimFrame = frame;
          triggerScreenAction(appRef, selfApi.onAction, 'confirm', frame);
          return true;
        },
      });
    }
  }

  const selfApi = {
    id: 'socialLink',
    subStates: SUBSTATES,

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

      const urls = new Set<string>();
      for (const tex of sprites.SPR_UI_Camp.textures) {
        urls.add(tex);
      }
      for (const khUrl of getKeyHelpTextureUrls()) {
        urls.add(khUrl);
      }
      const backUrl = resolveAssetUrl(SL_MEAS.tarot3d.backsideTexKey);
      if (backUrl) urls.add(backUrl);

      for (const item of entries) {
        const tUrl = resolveAssetUrl(item.tarotTexKey);
        if (tUrl) urls.add(tUrl);
        const bUrl = resolveAssetUrl(item.bustupTexKey);
        if (bUrl) urls.add(bUrl);
        for (const m of item.members) {
          const mbUrl = resolveAssetUrl(m.bustupTexKey);
          if (mbUrl) urls.add(mbUrl);
        }
      }

      await Promise.all([
        loadBootFonts(),
        ...[...urls].map(async (url) => {
          const img = await loadImage(url);
          if (img) {
            imagesByUrl.set(url, img);
            textures.set(url, createImageTexture(img));
          }
        }),
      ]);

      charaStage = createCharaStage(appRef.renderer, 'socialLink');
      await charaStage.setCharacter('PC0051');
      await initTarot3D();
      const tCfg = SL_MEAS.tarot3d;
      for (const animId of [
        tCfg.charaAnimDetailStart,
        tCfg.charaAnimDetailLoop,
        tCfg.charaAnimListStart,
        tCfg.charaAnimListCancel,
        tCfg.charaAnimListLoop,
      ]) {
        await charaStage.play(animId, ZERO);
      }
      currentCharaAnimId = tCfg.charaAnimListLoop;
      currentCharaAnimStartFrame = listEnterFrame;
      playPp2001Anim(tCfg.animListLoop, listEnterFrame, listEnterFrame);
    },

    enter(from: MenuState, frame: number): void {
      const fsmSub = appRef?.fsm.state().subStateId;
      if (
        fsmSub === 'socialLink.detail' ||
        (from.screenId === 'socialLink' && from.subStateId === 'socialLink.list')
      ) {
        currentSubState = 'socialLink.detail';
        detailEnterFrame = frame;
        tabChangeFrame = frame;
        memberChangeFrame = frame;
        selectedMemberIndex = ZERO;
        memberScrollOffset = ZERO;
        if (charaStage) {
          currentCharaAnimId = SL_MEAS.tarot3d.charaAnimDetailLoop;
          currentCharaAnimStartFrame = frame;
          void charaStage.play(currentCharaAnimId, frame);
        }
        return;
      }

      currentSubState = 'socialLink.list';
      listEnterFrame = frame;
      cursorAnimFrame = frame;
      if (from.screenId === 'root') {
        selectedIndex = ZERO;
        scrollOffset = ZERO;
        selectedMemberIndex = ZERO;
        memberScrollOffset = ZERO;
      }
      if (charaStage) {
        currentCharaAnimId = SL_MEAS.tarot3d.charaAnimListLoop;
        currentCharaAnimStartFrame = frame;
        void charaStage.play(currentCharaAnimId, frame);
      }
    },

    exit(_to: MenuState, _frame: number): void {
      // State retained while inside socialLink transitions
    },

    reset(): void {
      currentSubState = 'socialLink.list';
      selectedIndex = ZERO;
      scrollOffset = ZERO;
      selectedMemberIndex = ZERO;
      memberScrollOffset = ZERO;
      listEnterFrame = ZERO;
      detailEnterFrame = ZERO;
      cursorAnimFrame = ZERO;
      tabChangeFrame = ZERO;
      memberChangeFrame = ZERO;
    },

    onAction(action: Action, frame: number): boolean {
      const sub = appRef?.fsm.state().subStateId ?? currentSubState;
      currentSubState = sub === 'socialLink.detail' ? 'socialLink.detail' : 'socialLink.list';

      if (currentSubState === 'socialLink.list') {
        if (action === 'down' || action === 'up') {
          if (entries.length === ZERO) return true;
          const delta = action === 'down' ? ONE : -ONE;
          selectedIndex = ((selectedIndex + delta) % entries.length + entries.length) % entries.length;
          scrollOffset = clampScrollOffset(
            selectedIndex,
            scrollOffset,
            entries.length,
            SL_MEAS.screen.listVisibleRows,
          );
          cursorAnimFrame = frame;
          return true;
        }
        if (action === 'confirm') {
          currentSubState = 'socialLink.detail';
          detailEnterFrame = frame;
          tabChangeFrame = frame;
          memberChangeFrame = frame;
          selectedMemberIndex = ZERO;
          memberScrollOffset = ZERO;
          if (charaStage) {
            currentCharaAnimId = SL_MEAS.tarot3d.charaAnimDetailLoop;
            currentCharaAnimStartFrame = frame;
            void charaStage.play(currentCharaAnimId, frame);
          }
          return false;
        }
        if (action === 'cancel') {
          return false;
        }
        return false;
      }

      // socialLink.detail
      if (action === 'nextTab' || action === 'prevTab') {
        if (entries.length === ZERO) return true;
        const delta = action === 'nextTab' ? ONE : -ONE;
        selectedIndex = ((selectedIndex + delta) % entries.length + entries.length) % entries.length;
        scrollOffset = clampScrollOffset(
          selectedIndex,
          scrollOffset,
          entries.length,
          SL_MEAS.screen.listVisibleRows,
        );
        selectedMemberIndex = ZERO;
        memberScrollOffset = ZERO;
        tabChangeFrame = frame;
        memberChangeFrame = frame;
        return true;
      }

      if (action === 'down' || action === 'up') {
        const item = entries[selectedIndex];
        if (!item || item.members.length <= ONE) return true;
        const delta = action === 'down' ? ONE : -ONE;
        const count = item.members.length;
        selectedMemberIndex = ((selectedMemberIndex + delta) % count + count) % count;
        memberScrollOffset = clampScrollOffset(
          selectedMemberIndex,
          memberScrollOffset,
          count,
          SL_MEAS.screen.memberVisibleRows,
        );
        memberChangeFrame = frame;
        return true;
      }

      if (action === 'cancel') {
        currentSubState = 'socialLink.list';
        listEnterFrame = frame;
        if (charaStage) {
          currentCharaAnimId = SL_MEAS.tarot3d.charaAnimListLoop;
          currentCharaAnimStartFrame = frame;
          void charaStage.play(currentCharaAnimId, frame);
        }
        return false;
      }

      return false;
    },

    render(frame: number): void {
      if (disposed || !appRef) return;
      const fsmSub = appRef.fsm.state().subStateId;
      if (fsmSub === 'socialLink.list' || fsmSub === 'socialLink.detail') {
        currentSubState = fsmSub;
      }

      setupRenderObjects();
      renderFloatingCards(frame);
      if (charaShadowScene) {
        charaShadowScene.visible = currentSubState === 'socialLink.list';
      }
      syncCharaAndTarot3D(frame);

      const settleFrames = SL_MEAS.list.enterSlideFrames * 3;
      const isSettled =
        frame - listEnterFrame > settleFrames &&
        frame - detailEnterFrame > settleFrames &&
        frame - cursorAnimFrame > settleFrames &&
        frame - tabChangeFrame > settleFrames &&
        frame - memberChangeFrame > settleFrames;
      const uiKey = `${currentSubState}|${selectedIndex}|${scrollOffset}|${selectedMemberIndex}|${memberScrollOffset}|${getKeyHelpGlyphPlatform()}`;
      if (!isSettled || uiKey !== lastSteadyUiKey) {
        lastSteadyUiKey = isSettled ? uiKey : '';
        clearTransientScenes();
        polyPool.beginFrame();
        spriteBatch.clear();
        clearKeyHelpHitRegions();

        if (currentSubState === 'socialLink.detail') {
          renderDetailView(frame);
        } else {
          renderListView(frame);
        }

        if (spriteOverlayScene) {
          const group = spriteBatch.buildMeshes(
            (url) => textures.get(url) ?? null,
            (tex, url) => {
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
            },
          );
          spriteOverlayScene.add(group);
        }
      }

      backdrop?.update(frame, currentSubState === 'socialLink.detail' ? detailEnterFrame : listEnterFrame);
      compositor?.render(frame);
    },

    dispose(): void {
      hitRegions.clear();
      if (disposed) return;
      disposed = true;
      lastSteadyUiKey = '';
      clearTransientScenes();
      polyPool.dispose();
      floatingPolyPool.dispose();
      spriteBatch.dispose?.();
      charaStage?.dispose();
      backdrop?.dispose();
      compositor?.dispose();
      listWedgeTexture?.dispose();
      for (const tex of textures.values()) tex.dispose();
      for (const e of textTexCache.values()) e.tex.dispose();
      for (const tex of tarotFrontTexCache.values()) tex.dispose();
      for (const m of spriteMatCache.values()) m.dispose();
      pp2001FrontMat?.dispose();
      pp2001BackMat?.dispose();
      charaShadowMat?.dispose();
      charaHeroMat?.dispose();
    },

    getState(): SocialLinkStateSnapshot {
      return {
        subState: currentSubState,
        selectedIndex,
        scrollOffset,
        selectedMemberIndex,
        memberScrollOffset,
        totalLinks: entries.length,
      };
    },
  } as SocialLinkScreenModule;
  return selfApi;
}
