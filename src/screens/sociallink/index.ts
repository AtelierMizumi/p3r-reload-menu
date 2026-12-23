import * as THREE from 'three';
import { liveFrame } from '../../render/liveTime';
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
import { rgbTupleToStyle } from '../../render/color';
import { cssFontFamily } from '../../render/fontCss';
import { buildPlgMesh, createPlgMaterial } from '../../render/plg';
import { buildTextRun, renderGlyphRunToTexture, type FontId, type GlyphRun } from '../../render/text';
import { createSpriteBatch, drawSprite, type SpriteBatch, type SpriteDef } from '../../render/spr';
import { BACKDROP_FINAL_TARGET, createCampBackdrop, type CampBackdrop } from '../shared/backdrop';
import { CAMP_COMMON, toLinearTuple, type CampTextStyle } from '../shared/campCommon';
import { evaluateEasing } from '../shared/easing';
import { createGuidePrompt } from '../shared/guidePrompt';
import {
  clearKeyHelpHitRegions,
  drawKeyHelpBar,
  getPlatformButtonSprite,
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
  type TarotTone,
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
  const n = toLinearTuple(normalizeColor(rgba));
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

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return loadTextureImage(url).catch(() => null);
}

function getCampSprite(index: number): SpriteDef | undefined {
  return sprites.SPR_UI_Camp.frames['0']?.[index];
}

function applyTarotTone(material: THREE.MeshBasicMaterial, tone: TarotTone): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTonePower = { value: tone.power };
    shader.uniforms.uToneTint = { value: new THREE.Vector3(...tone.tint) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTonePower;\nuniform vec3 uToneTint;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(uTonePower)) * uToneTint;',
      );
  };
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
  let cardFallStartFrame: number | null = null;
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
  let charaShadowListMesh: THREE.Mesh | null = null;
  let charaShadowDetailMesh: THREE.Mesh | null = null;
  let charaHeroMat: THREE.MeshBasicMaterial | null = null;
  let charaHeroMesh: THREE.Mesh | null = null;

  const spriteBatch: SpriteBatch = createSpriteBatch();
  const textures = new Map<string, THREE.Texture>();
  const imagesByUrl = new Map<string, HTMLImageElement>();
  const spriteMatCache = new Map<string, THREE.Material>();
  const textTexCache = new Map<string, { tex: THREE.Texture; w: number; h: number }>();
  let listWedgeTexture: THREE.Texture | null = null;
  const fontFaces = fonts.faces as Record<string, { family?: string } | undefined>;
  const baseFontFamilyName = resolveSocialLinkFontFamily();
  const fontId: FontId = SL_MEAS.fonts?.primary ?? baseFontFamilyName;
  const guidePrompt = createGuidePrompt();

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

  function flatMaterial(params: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial {
    return trackMat(
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        ...params,
      }),
    );
  }

  /** Filled polygon from flat x,y pairs in logical pixels; `radius` rounds the corners. */
  function addPolygon(
    scene: THREE.Scene,
    verts: readonly number[],
    rgba: RgbaTuple,
    options: { readonly dx?: number; readonly dy?: number; readonly radius?: number } = {},
  ): void {
    const points: THREE.Vector2[] = [];
    for (let i = ZERO; i < verts.length; i += 2) {
      points.push(new THREE.Vector2(verts[i] + (options.dx ?? ZERO), verts[i + ONE] + (options.dy ?? ZERO)));
    }
    const shape = new THREE.Shape();
    const radius = options.radius ?? ZERO;
    if (radius > ZERO) {
      points.forEach((corner, i) => {
        const prev = points[(i + points.length - ONE) % points.length];
        const next = points[(i + ONE) % points.length];
        const from = corner.clone().add(prev.clone().sub(corner).setLength(radius));
        const to = corner.clone().add(next.clone().sub(corner).setLength(radius));
        if (i === ZERO) shape.moveTo(from.x, from.y);
        else shape.lineTo(from.x, from.y);
        shape.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
      });
      shape.closePath();
    } else {
      shape.setFromPoints(points);
    }
    const color = normalizeColor(rgba);
    const mat = flatMaterial({ opacity: color[3] });
    mat.color.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    scene.add(new THREE.Mesh(trackGeom(new THREE.ShapeGeometry(shape)), mat));
  }

  function rectVerts(x: number, y: number, w: number, h: number, slantDx = ZERO): number[] {
    return [x, y, x + w, y, x + w + slantDx, y + h, x + slantDx, y + h];
  }

  function wrapToWidth(text: string, style: CampTextStyle, maxWidth: number): string {
    const widthOf = (line: string): number => buildTextRun(line, fontId, style).width;
    return text
      .split('\n')
      .map((paragraph) => {
        const lines: string[] = [];
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          const last = lines[lines.length - ONE];
          if (last !== undefined && widthOf(`${last} ${word}`) <= maxWidth) {
            lines[lines.length - ONE] = `${last} ${word}`;
          } else {
            lines.push(word);
          }
        }
        return lines.join('\n');
      })
      .join('\n');
  }

  /** Draw text in one of the shared Camp styles; `centred` puts the line's middle at `x`. */
  function addText(opts: {
    readonly text: string;
    readonly style: CampTextStyle;
    readonly x: number;
    readonly y: number;
    readonly color: RgbaTuple;
    readonly centred?: boolean;
    readonly italic?: boolean;
    readonly maxWidth?: number;
    readonly lineHeight?: number;
  }): void {
    if (typeof document === 'undefined' || !textScene || !opts.text) return;
    const key = JSON.stringify([opts.text, opts.style, opts.color, opts.italic, opts.maxWidth, opts.lineHeight]);
    let entry = textTexCache.get(key);
    if (!entry) {
      const text = opts.maxWidth ? wrapToWidth(opts.text, opts.style, opts.maxWidth) : opts.text;
      const run: GlyphRun = buildTextRun(text, fontId, {
        ...opts.style,
        italic: opts.italic,
        rowOffset: opts.lineHeight ? opts.lineHeight - opts.style.fontSize : ZERO,
      });
      const tex = renderGlyphRunToTexture(run, { color: toLinearTuple(normalizeColor(opts.color)), flipY: false });
      tex.colorSpace = THREE.SRGBColorSpace;
      const canvas = tex.image as HTMLCanvasElement;
      entry = { tex, w: canvas.width, h: canvas.height };
      textTexCache.set(key, entry);
    }
    const x = opts.centred ? opts.x - entry.w * SL_MEAS.screen.half : opts.x;
    const geom = trackGeom(makeQuadGeometry([x, opts.y, x + entry.w, opts.y, x + entry.w, opts.y + entry.h, x, opts.y + entry.h], SL_MEAS.colors.white));
    textScene.add(new THREE.Mesh(geom, flatMaterial({ map: entry.tex })));
  }

  function putSprite(
    index: number,
    x: number,
    y: number,
    rgba: RgbaTuple,
    options: { readonly scale?: number; readonly mirrored?: boolean; readonly centred?: boolean; readonly angleDeg?: number } = {},
  ): void {
    const spr = getCampSprite(index);
    if (!spr) return;
    const scale = options.scale ?? ONE;
    const origin = options.centred ? SL_MEAS.screen.half : ZERO;
    drawSprite(spriteBatch, spr, {
      x,
      y,
      originX: origin,
      originY: origin,
      scaleX: options.mirrored ? -scale : scale,
      scaleY: scale,
      angleDeg: options.angleDeg,
      color: toLinearTuple(normalizeColor(rgba)),
    });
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
    for (const polygon of [wl.leftPolygon, wl.rightPolygon]) {
      ctx.beginPath();
      for (let i = ZERO; i < polygon.length; i += 2) ctx.lineTo(polygon[i], polygon[i + ONE]);
      ctx.closePath();
      ctx.fill();
    }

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
      ctx.fillStyle = rgbTupleToStyle(toLinearTuple(normalizeColor(SL_MEAS.colors.commuGray)));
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

  /**
   * The arcana art already holds the whole face in RGB; its alpha is the holo mask, not opacity, so it
   * must reach the GPU untouched (a 2D canvas would drop the RGB wherever alpha is 0).
   */
  function getOrBuildTarotFrontTexture(texKey: string): THREE.Texture | null {
    const url = resolveAssetUrl(texKey);
    return url ? textures.get(url) ?? null : null;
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
    const elapsedSec = Math.max(ZERO, liveFrame(frame) - startFrame) / fps;
    const repeats = animKey === SL_MEAS.tarot3d.animListLoop || animKey === SL_MEAS.tarot3d.animCommuLoop;
    const lastSec = Math.max(ZERO, dur - 1 / (fps * fps));
    const animTime = repeats && dur > ZERO ? elapsedSec % dur : Math.min(elapsedSec, lastSec);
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

      applyTarotTone(pp2001FrontMat, tCfg.faceTone);
      applyTarotTone(pp2001BackMat, tCfg.backTone);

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
    charaShadowListMesh = new THREE.Mesh(shadowGeom, charaShadowMat);
    // On the detail view the shadow only falls on the white wedge, never on the water.
    const wd = SL_MEAS.wedgeDetail;
    const wedgeShape = new THREE.Shape([
      new THREE.Vector2(wd.topLeftX, wd.topLeftY),
      new THREE.Vector2(wd.rightX, wd.topLeftY),
      new THREE.Vector2(wd.rightX, wd.bottomLeftY),
      new THREE.Vector2(wd.bottomLeftX, wd.bottomLeftY),
    ]);
    const wedgeShadowGeom = new THREE.ShapeGeometry(wedgeShape);
    const wedgePos = wedgeShadowGeom.getAttribute('position');
    const wedgeUv = wedgeShadowGeom.getAttribute('uv');
    for (let i = ZERO; i < wedgePos.count; i += ONE) {
      wedgeUv.setXY(i, wedgePos.getX(i) / w, ONE - wedgePos.getY(i) / h);
    }
    charaShadowDetailMesh = new THREE.Mesh(wedgeShadowGeom, charaShadowMat);
    charaShadowScene.add(charaShadowListMesh, charaShadowDetailMesh);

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
          charaStage.camera.position.set(
            sCfg.cameraPos.X / cm,
            sCfg.cameraPos.Z / cm,
            -sCfg.cameraPos.Y / cm,
          );
          charaStage.camera.updateProjectionMatrix();
          charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET));
          charaStage.setBackdropOffsetPx(ZERO, ZERO);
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
      // MB_UI_P_Hologram shards: hard light over the scene; the game never shows them on the portraits or panels.
      ...backdrop.buildHologramLayers(cam),
      { id: 'sociallink-bustup', target: null, scene: bustupScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-list-ui', target: null, scene: listUiScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-detail-ui', target: null, scene: detailUiScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-sprites', target: null, scene: spriteOverlayScene, camera: cam, blendMode: 'normal' },
      { id: 'sociallink-text', target: null, scene: textScene, camera: cam, blendMode: 'normal' },
    ];
    compositor = createCompositor(appRef.renderer, layers);
  }

  /** Repeatable value in 0..1 for one property of one card on one lap. */
  function cardRandom(card: number, lap: number, property: number): number {
    const fc = SL_MEAS.floatingCards;
    const v = Math.sin((card + ONE) * fc.hashSeed + lap * fc.waitMax + property * fc.waitMin) * fc.hashScale;
    return v - Math.floor(v);
  }

  /** Blue tarot backs tumbling down behind Makoto. The game starts them when a link is first opened. */
  function renderFloatingCards(frame: number): void {
    if (!bgDecoScene) return;
    bgDecoScene.clear();
    floatingPolyPool.beginFrame();
    if (cardFallStartFrame === null) return;
    const fc = SL_MEAS.floatingCards;
    const color = toLinearTuple(normalizeColor(SL_MEAS.colors.floatingCardColor));
    const lapFrames = fc.maxFrames + fc.waitMax;
    for (let i = ZERO; i < fc.count; i += ONE) {
      const age = frame - cardFallStartFrame - fc.firstDelayMax * cardRandom(i, ZERO, ZERO);
      if (age < ZERO) continue;
      const lap = Math.floor(age / lapFrames);
      const pick = (property: number, min: number, max: number): number =>
        min + (max - min) * cardRandom(i, lap, property);
      const life = pick(ONE, fc.minFrames, fc.maxFrames);
      const t = age - lap * lapFrames;
      if (t > life) continue;
      const scale = pick(2, fc.minScale, fc.maxScale) * SL_MEAS.screen.half;
      const drift = pick(3, fc.accelXMin, fc.accelXMax) * (i % 2 === ZERO ? ONE : -ONE);
      const cx = pick(4, fc.minX, fc.maxX) + drift * t * t * SL_MEAS.screen.half;
      const cy = -fc.marginY + (SL_MEAS.screen.height + fc.marginY * 2) * (t / life);
      const spinX = degToRad(pick(3 + 2, fc.rotAxisMin, fc.rotAxisMax) * t);
      const spinZ = degToRad(pick(3 + 3, fc.rotAxisMin, fc.rotAxisMax) * t);
      const hw = fc.width * scale;
      const hh = fc.height * scale * Math.cos(spinX);
      const cos = Math.cos(spinZ);
      const sin = Math.sin(spinZ);
      const corner = (sx: number, sy: number): [number, number] => [
        cx + sx * hw * cos - sy * hh * sin,
        cy + sx * hw * sin + sy * hh * cos,
      ];
      bgDecoScene.add(
        floatingPolyPool.acquirePolygon(
          [...corner(-ONE, -ONE), ...corner(ONE, -ONE), ...corner(ONE, ONE), ...corner(-ONE, ONE)],
          color,
        ),
      );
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

    putSprite(s.listTitle, l.titleX + slideOffsetX, l.titleY, c.white);

    const visCount = Math.min(SL_MEAS.screen.listVisibleRows, entries.length);
    for (let slot = ZERO; slot < visCount; slot += ONE) {
      const idx = scrollOffset + slot;
      const item = entries[idx];
      if (!item) continue;
      const isSelected = idx === selectedIndex;
      const rx = l.baseX + slot * l.rowPitchX + slideOffsetX;
      const ry = l.baseY + slot * l.rowPitchY;
      const panel = rectVerts(rx, ry, l.rowWidth, l.rowHeight, l.rowSlantDx);
      const ink = isSelected ? c.rowSelectedText : c.rowUnselectedText;
      const paper = isSelected ? c.white : c.rowNavy;

      if (isSelected) addPolygon(listUiScene, panel, c.redCursor, { dx: l.redOffsetX, dy: l.redOffsetY });
      addPolygon(listUiScene, panel, paper);
      addPolygon(
        listUiScene,
        rectVerts(rx + l.barOffsetX, ry + l.barOffsetY, l.barWidth, l.barHeight),
        ink,
        { radius: l.barRadius },
      );

      // Selected: white card edge around a black face. Unselected: cyan edge around a navy face.
      const edge = isSelected ? c.white : c.rowCyan;
      const card = { scale: l.cardScale, centred: true };
      putSprite(s.cardFill, rx + l.cardCentreX, ry + l.cardCentreY, edge, card);
      putSprite(s.cardOutline, rx + l.cardCentreX, ry + l.cardCentreY, isSelected ? c.black : c.rowNavy, card);
      putSprite(item.romanSprite, rx + l.romanCentreX, ry + l.romanCentreY, edge, { scale: l.romanScale, centred: true });
      putSprite(item.nameSprite, rx + l.arcanaNameOffsetX, ry + l.arcanaNameOffsetY, ink, { scale: l.arcanaNameScale });
      putSprite(s.rankLabel, rx + l.rankLabelOffsetX, ry + l.rankLabelOffsetY, ink, { scale: l.rankLabelScale });
      putSprite(
        s.rankDigitBase + Math.max(ZERO, item.rank - ONE),
        rx + l.rankDigitOffsetX,
        ry + l.rankDigitOffsetY,
        ink,
        { scale: l.rankDigitScale },
      );
      if (item.isMax) {
        putSprite(s.maxBadge, rx + l.maxBadgeOffsetX, ry + l.maxBadgeOffsetY, c.white, { scale: l.maxBadgeScale });
      }
      addText({
        text: item.communityName,
        style: CAMP_COMMON.textStyles.body,
        x: rx + l.communityNameCentreX,
        y: ry + l.communityNameY,
        color: paper,
        centred: true,
      });
    }

    const sbX = l.scrollbarX + slideOffsetX;
    addPolygon(
      listUiScene,
      rectVerts(sbX, l.scrollbarY, l.scrollbarWidth, l.scrollbarHeight, l.scrollbarSlantDx),
      c.scrollbarTrack,
    );
    if (entries.length > SL_MEAS.screen.listVisibleRows) {
      const pad = l.scrollbarThumbPad;
      const travel = l.scrollbarHeight - pad * 2;
      const thumbH = (travel * SL_MEAS.screen.listVisibleRows) / entries.length;
      const maxOff = Math.max(ONE, entries.length - SL_MEAS.screen.listVisibleRows);
      const thumbDy = pad + (travel - thumbH) * (scrollOffset / maxOff);
      const slant = l.scrollbarSlantDx / l.scrollbarHeight;
      addPolygon(
        listUiScene,
        rectVerts(sbX + pad + thumbDy * slant, l.scrollbarY + thumbDy, l.scrollbarWidth - pad * 2, thumbH, thumbH * slant),
        c.scrollbarThumb,
      );
    }

    const kh = SL_MEAS.keyHelp;
    spriteOverlayScene?.add(guidePrompt.build(s.promptText, kh.promptX, kh.promptY, (url) => textures.get(url) ?? null));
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

    addPolygon(detailUiScene, wd.cornerPolygon, c.detailCorner);

    // SOCIAL LINK title straight on the water, then the white panel with its shadow over the title's feet.
    const commuShape = plg.PLG_UI_Camp.shapes.find((sh) => sh.name === SL_MEAS.plg.commuTitle);
    if (commuShape) {
      const plgMat = trackMat(createPlgMaterial(ONE));
      const wn = normalizeColor(c.white);
      plgMat.color.setRGB(wn[0], wn[1], wn[2], THREE.SRGBColorSpace);
      const plgMesh = createMesh2D(trackGeom(buildPlgMesh(commuShape)), plgMat, d.commuPlgX, d.commuPlgY, ZERO);
      plgMesh.scale.set(d.commuPlgScale, d.commuPlgScale, ONE);
      plgMesh.rotation.z = degToRad(d.commuPlgAngleDeg);
      detailUiScene.add(plgMesh);
    }
    addPolygon(detailUiScene, d.panelShadow, c.panelShadow);
    addPolygon(detailUiScene, d.panelWhite, c.white);
    addPolygon(detailUiScene, d.panelBlack, c.black);
    addPolygon(detailUiScene, d.arcanaFlag, c.black);

    // L / R bumpers and oscillating < > chevrons
    const oscPhase = ((frame - detailEnterFrame) % (d.chevronHalfCycleFrames * 2)) / (d.chevronHalfCycleFrames * 2);
    const osc = Math.sin(oscPhase * Math.PI * 2) * SL_MEAS.screen.half + SL_MEAS.screen.half;
    const chevOffset = d.chevronOscAmpPx * osc;
    for (const mirrored of [false, true]) {
      const side = mirrored ? ONE : -ONE;
      const x = (mirrored ? d.chevronRightX : d.chevronLeftX) + side * chevOffset;
      putSprite(s.chevronFilled, x, d.chevronY, c.redCursor, { scale: d.chevronScale, mirrored, centred: true });
      putSprite(s.chevronOutline, x - side * d.chevronOutlineDx, d.chevronY, c.white, {
        scale: d.chevronOutlineScale,
        mirrored,
        centred: true,
      });
      const bumper = getPlatformButtonSprite(mirrored ? s.bumperRight : s.bumperLeft);
      if (bumper) {
        drawSprite(spriteBatch, bumper, {
          x: mirrored ? d.bumperRightX : d.bumperLeftX,
          y: d.bumperY,
          originX: SL_MEAS.screen.half,
          originY: SL_MEAS.screen.half,
          scaleX: d.bumperScale,
          scaleY: d.bumperScale,
          color: normalizeColor(c.white),
        });
      }
    }

    addText({
      text: item.communityName,
      style: CAMP_COMMON.textStyles.list,
      x: d.communityNameCentreX,
      y: d.communityNameY,
      color: c.white,
      centred: true,
      italic: true,
    });

    putSprite(s.arcanaLabel, d.arcanaLabelCentreX, d.arcanaLabelCentreY, c.white, {
      centred: true,
      angleDeg: d.arcanaLabelAngleDeg,
    });
    putSprite(item.nameSprite, d.arcanaNameX, d.arcanaNameY, c.black, { scale: d.arcanaNameScale });
    putSprite(s.rankLabel, d.rankLabelX, d.rankLabelY, c.black);
    const digitOffset = Math.max(ZERO, item.rank - ONE);
    putSprite(s.rankBackingBase + digitOffset, d.rankDigitX, d.rankDigitY, c.white);
    putSprite(s.rankDigitBase + digitOffset, d.rankDigitX, d.rankDigitY, c.black);
    if (item.isMax) putSprite(s.maxBadge, d.maxBadgeX, d.maxBadgeY, c.white, { scale: d.maxBadgeScale });
    for (let i = ZERO; i < SL_MEAS.screen.maxStars; i += ONE) {
      putSprite(s.starIcon, d.starX + i * d.starStepX, d.starY, i < item.rank ? c.starFilled : c.starEmpty);
    }

    if (item.outlineText) {
      addText({
        text: item.outlineText,
        style: CAMP_COMMON.textStyles.body,
        x: d.outlineX,
        y: d.outlineY,
        color: c.white,
        maxWidth: d.outlineMaxWidth,
        lineHeight: d.textLineHeight,
      });
    }

    // Multi-member LIST box (hidden for single-member links)
    if (item.members.length > ONE) {
      putSprite(s.memberListLabel, d.memberListLabelX, d.memberListLabelY, c.white);
      const visMem = Math.min(SL_MEAS.screen.memberVisibleRows, item.members.length);
      for (let slot = ZERO; slot < visMem; slot += ONE) {
        const mIdx = memberScrollOffset + slot;
        const mItem = item.members[mIdx];
        if (!mItem) continue;
        const isSel = mIdx === selectedMemberIndex;
        const rowY = d.memberBoxY + slot * d.memberBoxRowPitch;
        const row = rectVerts(d.memberBoxX, rowY, d.memberBoxWidth, d.memberBoxRowHeight);
        const radius = d.memberBoxRadius;
        if (isSel) addPolygon(detailUiScene, row, c.redCursor, { dx: d.memberRedDx, dy: d.memberRedDy, radius });
        addPolygon(detailUiScene, row, isSel ? c.white : c.memberBoxBg, { radius });
        addText({
          text: mItem.name,
          style: CAMP_COMMON.textStyles.body,
          x: d.memberBoxX + d.memberBoxWidth * SL_MEAS.screen.half,
          y: rowY + d.memberTextY,
          color: isSel ? c.memberSelectedText : c.memberUnselectedText,
          centred: true,
        });
      }

      if (item.members.length > SL_MEAS.screen.memberVisibleRows) {
        const pad = d.memberScrollbarPad;
        const travel = d.memberScrollbarHeight - pad * 2;
        const thumbH = (travel * SL_MEAS.screen.memberVisibleRows) / item.members.length;
        const maxMOff = Math.max(ONE, item.members.length - SL_MEAS.screen.memberVisibleRows);
        const thumbY = d.memberScrollbarY + pad + (travel - thumbH) * (memberScrollOffset / maxMOff);
        addPolygon(
          detailUiScene,
          rectVerts(d.memberScrollbarX, d.memberScrollbarY, d.memberScrollbarWidth, d.memberScrollbarHeight),
          c.scrollbarTrack,
        );
        addPolygon(
          detailUiScene,
          rectVerts(d.memberScrollbarX + pad, thumbY, d.memberScrollbarWidth - pad * 2, thumbH),
          c.scrollbarThumb,
        );
      }
    }

    // Profile box (bottom-right)
    addPolygon(detailUiScene, d.profileBox, c.profileBoxBg);
    addPolygon(detailUiScene, d.profileAccent, c.profileNameAccentBlue);
    const profNameSpr = getCampSprite(member.listSprite);
    if (profNameSpr) {
      putSprite(member.listSprite, d.profileNameX, d.profileNameY, c.profileNameCyan, {
        scale: Math.min(d.profileNameScale, d.profileNameMaxWidth / Math.max(ONE, profNameSpr.width)),
      });
    } else if (member.name) {
      addText({
        text: member.name,
        style: CAMP_COMMON.textStyles.list,
        x: d.profileNameX,
        y: d.profileNameY,
        color: c.profileNameCyan,
      });
    }
    if (member.description) {
      addText({
        text: member.description,
        style: CAMP_COMMON.textStyles.body,
        x: d.profileDescX,
        y: d.profileDescY,
        color: c.white,
        maxWidth: d.profileDescMaxWidth,
        lineHeight: d.textLineHeight,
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

    const isList = currentSubState === 'socialLink.list';
    const enterFrame = isList ? listEnterFrame : detailEnterFrame;
    const cardStart = isList ? tCfg.animListStart : tCfg.animCommuStart;
    const startFrames = Math.round((pp2001Clips.get(cardStart)?.duration ?? ZERO) * SL_MEAS.screen.fps);
    if (frame - enterFrame < startFrames) {
      wantCharaAnim = isList ? tCfg.charaAnimListStart : tCfg.charaAnimDetailStart;
      wantCardAnim = cardStart;
      wantCharaStart = enterFrame;
    } else {
      wantCharaAnim = isList ? tCfg.charaAnimListLoop : tCfg.charaAnimDetailLoop;
      wantCardAnim = isList ? tCfg.animListLoop : tCfg.animCommuLoop;
      wantCharaStart = enterFrame + startFrames;
    }
    wantCardStart = wantCharaStart;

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
      const bumperHitTopY = d.bumperY - d.bumperHitSize * SL_MEAS.screen.half;
      hitRegions.addRect(
        'sl-detail-prev',
        d.chevronLeftX - d.chevronOscAmpPx,
        bumperHitTopY,
        d.bumperLeftX - d.chevronLeftX + d.bumperHitSize + d.chevronOscAmpPx,
        d.bumperHitSize,
        {
          onClick: () => {
            triggerScreenAction(appRef, selfApi.onAction, 'prevTab', frame);
            return true;
          },
        },
      );
      hitRegions.addRect(
        'sl-detail-next',
        d.bumperRightX - d.bumperHitSize * SL_MEAS.screen.half,
        bumperHitTopY,
        d.chevronRightX - d.bumperRightX + d.bumperHitSize + d.chevronOscAmpPx,
        d.bumperHitSize,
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
        const ry = d.memberBoxY + slot * d.memberBoxRowPitch;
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
            textures.set(url, createImageTexture(img, undefined, { colorSpace: THREE.SRGBColorSpace }));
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
        cardFallStartFrame ??= frame;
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
      cardFallStartFrame = null;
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
        cardFallStartFrame ??= frame;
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
      const isDetailView = currentSubState === 'socialLink.detail';
      if (charaShadowListMesh) charaShadowListMesh.visible = !isDetailView;
      if (charaShadowDetailMesh) charaShadowDetailMesh.visible = isDetailView;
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
      for (const m of spriteMatCache.values()) m.dispose();
      pp2001FrontMat?.dispose();
      pp2001BackMat?.dispose();
      charaShadowDetailMesh?.geometry.dispose();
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
