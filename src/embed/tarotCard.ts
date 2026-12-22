import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { liveFrame } from '../render/liveTime';
import { meta } from '../generated';
import {
  characterAssetPool,
  getScreenCameraConfig,
  sanitizeAndRetargetClip,
  type CharaStage,
} from '../render/chara3d';
import { colorTupleToCss, resolveAssetUrl, SL_MEAS } from '../screens/sociallink/data';

export interface TarotRootTransform {
  readonly position: readonly [number, number, number];
  readonly rotation: readonly [number, number, number];
}

/** list: Makoto holds the card while the social link list is open; detail: while one link is open. */
export type TarotPose = 'list' | 'detail';

export interface TarotAnimKeys {
  readonly start: string;
  readonly loop: string;
}

export interface TarotCardHandle {
  /** Switch the face to another arcana; the index is clamped to the measured card list. */
  setArcana(index: number): void;
  setVisible(visible: boolean): void;
  /** Drive the card clip from the scene timeline, the same way the character's start/loop is driven. */
  update(frame: number, sceneEnterFrame: number, startFrames: number, pose: TarotPose): void;
  dispose(): void;
}

/** The card clips the game plays for each pose (sociallink syncCharaAndTarot3D). */
export function resolveTarotAnimKeys(pose: TarotPose): TarotAnimKeys {
  const cfg = SL_MEAS.tarot3d;
  return pose === 'detail'
    ? { start: cfg.animCommuStart, loop: cfg.animCommuLoop }
    : { start: cfg.animListStart, loop: cfg.animListLoop };
}

/** Clamp a host-supplied arcana index into the measured range; anything unusable maps to the first card. */
export function clampArcanaIndex(value: unknown, count: number): number {
  const whole = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(Math.max(whole, 0), Math.max(count - 1, 0));
}

/** Front-face texture key for an arcana, built from the tarot mapping measured on the social link screen. */
export function resolveTarotFrontTexKey(index: number): string {
  const entries = SL_MEAS.arcanaEntries;
  const entry = entries[clampArcanaIndex(index, entries.length)];
  return `${SL_MEAS.tarot3d.frontTexPrefix}${entry.tarotIndex}${SL_MEAS.tarot3d.frontTexExt}`;
}

/** The start clip plays while the character's own start clip is still running, then the loop takes over. */
export function resolveTarotClipKey(
  elapsedFrames: number,
  startFrames: number,
  startKey: string,
  loopKey: string,
): string {
  return elapsedFrames < startFrames ? startKey : loopKey;
}

/** Seconds into a clip that began at animStartFrame, at the game frame rate. */
export function resolveTarotClipTime(frame: number, animStartFrame: number, fps: number): number {
  return Math.max(0, frame - animStartFrame) / fps;
}

/** Same root transform the game gives the character and the card on the social link screen. */
export function resolveTarotRootTransform(): TarotRootTransform {
  const cfg = getScreenCameraConfig('socialLink');
  const cm = SL_MEAS.screen.cmPerMeter;
  return {
    position: [cfg.charaPos.X / cm, cfg.charaPos.Z / cm, -cfg.charaPos.Y / cm],
    rotation: [
      THREE.MathUtils.degToRad(cfg.charaRot.Pitch),
      THREE.MathUtils.degToRad(-cfg.charaRot.Yaw),
      THREE.MathUtils.degToRad(cfg.charaRot.Roll),
    ],
  };
}

async function loadImageSource(key: string): Promise<CanvasImageSource | null> {
  const url = resolveAssetUrl(key);
  if (!url) return null;
  const tex = await characterAssetPool.loadTexture(url);
  return tex.image as CanvasImageSource;
}

/** Compose the card face the way the game does: back art, inner fill, then the arcana art on top. */
async function composeFrontCanvas(index: number): Promise<HTMLCanvasElement | null> {
  const cfg = SL_MEAS.tarot3d;
  const [back, front] = await Promise.all([
    loadImageSource(cfg.backsideTexKey),
    loadImageSource(resolveTarotFrontTexKey(index)),
  ]);
  if (!front) return null;
  const canvas = document.createElement('canvas');
  canvas.width = cfg.texSize;
  canvas.height = cfg.texSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (back) ctx.drawImage(back, 0, 0, cfg.texSize, cfg.texSize);
  ctx.fillStyle = colorTupleToCss(cfg.cardFillColor);
  ctx.fillRect(
    cfg.innerMarginX,
    cfg.innerMarginY,
    cfg.texSize - cfg.innerMarginX * 2,
    cfg.texSize - cfg.innerMarginY * 2,
  );
  ctx.drawImage(front, 0, 0, cfg.texSize, cfg.texSize);
  return canvas;
}

function makeCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mount the Pp2001 tarot card into the character stage. Every asset comes from the extracted game
 * package; if the card mesh is missing the handle stays hidden and nothing is drawn in its place.
 */
export async function mountTarotCard(stage: CharaStage): Promise<TarotCardHandle> {
  const cfg = SL_MEAS.tarot3d;
  const meshUrl = resolveAssetUrl(cfg.meshKey);
  const root = new THREE.Group();
  root.name = 'Pp2001_TarotCard';
  root.visible = false;

  const noop: TarotCardHandle = {
    setArcana: () => undefined,
    setVisible: () => undefined,
    update: () => undefined,
    dispose: () => undefined,
  };
  if (!meshUrl) return noop;

  const gltf = await characterAssetPool.loadGltf(meshUrl);
  const clone = SkeletonUtils.clone(gltf.scene);
  const backTexUrl = resolveAssetUrl(cfg.backsideTexKey);
  const backTex = backTexUrl ? await characterAssetPool.loadTexture(backTexUrl) : null;

  const frontMat = new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide });
  const backMat = new THREE.MeshBasicMaterial({
    map: backTex,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

  const validNodes = new Set<string>();
  clone.traverse((node) => {
    if (node.name) validNodes.add(node.name);
    if (!(node instanceof THREE.Mesh)) return;
    node.frustumCulled = false;
    const isBack = (m: THREE.Material): boolean => m.name.includes('Backside');
    if (Array.isArray(node.material)) {
      // Same slot rule as the social link screen: slot 0 is the face unless it is the backside art.
      node.material = node.material.map((m, idx) => (idx === 0 && !isBack(m) ? frontMat : backMat));
    } else if (node.material) {
      node.material = isBack(node.material) ? backMat : frontMat;
    }
  });

  root.add(clone);
  stage.scene.add(root);
  const transform = resolveTarotRootTransform();
  root.position.set(...transform.position);
  root.rotation.set(...transform.rotation);

  const mixer = new THREE.AnimationMixer(clone);
  const clips = new Map<string, THREE.AnimationClip>();
  const clipKeys = [cfg.animListStart, cfg.animListLoop, cfg.animCommuStart, cfg.animCommuLoop];
  await Promise.all(
    clipKeys.map(async (key) => {
      const url = resolveAssetUrl(key);
      if (!url) return;
      const anim = await characterAssetPool.loadGltf(url);
      const first = anim.animations[0];
      if (first) clips.set(key, sanitizeAndRetargetClip(first, validNodes));
    }),
  );

  const frontCache = new Map<number, THREE.CanvasTexture>();
  let wantedArcana = 0;
  let frontReady = false;
  let wantVisible = false;
  let disposed = false;
  const syncVisible = (): void => {
    root.visible = wantVisible && frontReady;
  };

  const applyFront = async (index: number): Promise<void> => {
    const cached = frontCache.get(index);
    if (cached) {
      frontMat.map = cached;
      frontMat.needsUpdate = true;
      frontReady = true;
      syncVisible();
      return;
    }
    const canvas = await composeFrontCanvas(index);
    if (!canvas || disposed) return;
    const tex = makeCanvasTexture(canvas);
    frontCache.set(index, tex);
    if (index === wantedArcana) {
      frontMat.map = tex;
      frontMat.needsUpdate = true;
      frontReady = true;
      syncVisible();
    }
  };
  void applyFront(0);

  let currentKey = '';
  let currentAction: THREE.AnimationAction | null = null;

  return {
    setArcana(index: number): void {
      wantedArcana = clampArcanaIndex(index, SL_MEAS.arcanaEntries.length);
      void applyFront(wantedArcana);
    },
    setVisible(visible: boolean): void {
      wantVisible = visible;
      syncVisible();
    },
    update(frame: number, sceneEnterFrame: number, startFrames: number, pose: TarotPose): void {
      if (!root.visible || disposed) return;
      const keys = resolveTarotAnimKeys(pose);
      const elapsed = Math.max(0, frame - sceneEnterFrame);
      const key = resolveTarotClipKey(elapsed, startFrames, keys.start, keys.loop);
      const clip = clips.get(key);
      if (!clip) return;
      if (currentKey !== key) {
        currentKey = key;
        currentAction?.stop();
        currentAction = mixer.clipAction(clip);
        currentAction.play();
      }
      const animStart = key === keys.start ? sceneEnterFrame : sceneEnterFrame + startFrames;
      const clipSec = resolveTarotClipTime(liveFrame(frame), animStart, meta.fps);
      // The entry clip ends with Makoto's; it must not wrap to its first pose within that last frame.
      const lastSec = clip.duration - 1 / (meta.fps * meta.fps);
      mixer.setTime(key === keys.start ? Math.min(clipSec, lastSec) : clipSec);
      root.updateMatrixWorld(true);
    },
    dispose(): void {
      disposed = true;
      mixer.stopAllAction();
      stage.scene.remove(root);
      for (const tex of frontCache.values()) tex.dispose();
      frontMat.dispose();
      backMat.dispose();
    },
  };
}
