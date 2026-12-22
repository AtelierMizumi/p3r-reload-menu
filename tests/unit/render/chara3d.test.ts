import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { camera, characters, lookAdjust, materials, meta, assets } from '../../../src/generated';
import type { ScreenId } from '../../../src/engine/fsm';
import {
  buildPostChainConfig,
  campBaseShade,
  campLightVector,
  campToonBands,
  campSphereBoundsWorld,
  campSphereNormal,
  ueViewOffsetToThreeView,
  TOON_VERTEX_SHADER,
  classifyCampMaterial,
  TOON_FRAGMENT_SHADER,
  createCharaStage,
  getAnimTiming,
  getCampCharaAdjustForScreen,
  getCharacterDescriptor,
  getPersonaCameraConfig,
  getScreenCameraConfig,
  menuFrameToAnimTimeSec,
  createCaptureRenderTarget,
  projectWorldPointToCanvas,
  resolveCaptureMsaaSamples,
  sanitizeAndRetargetClip,
  SCREEN_TO_CAMERA_ROW,
} from '../../../src/render/chara3d';

const REPO_ROOT = resolve(__dirname, '../../..');
const ENV_PARSED = dotenv.parse(readFileSync(resolve(REPO_ROOT, '.env'), 'utf8'));
const EXTRACT_DIR = resolve(ENV_PARSED.P3R_EXTRACT_DIR ?? process.env.P3R_EXTRACT_DIR ?? '');

const ALL_SCREEN_IDS: readonly ScreenId[] = [
  'root',
  'skill',
  'item',
  'equip',
  'persona',
  'stats',
  'quest',
  'socialLink',
  'calendar',
  'system',
];

describe('chara3d', () => {
  it('maps every screenId camera config directly to generated.camera without invented values', () => {
    for (const screenId of ALL_SCREEN_IDS) {
      const cfg = getScreenCameraConfig(screenId);
      const rowKey = SCREEN_TO_CAMERA_ROW[screenId];
      const expectedRow = camera.rows[rowKey];
      expect(cfg.fov).toBe(camera.sceneCapture.fovAngle);
      expect(cfg.orthoWidth).toBe(camera.sceneCapture.orthoWidth);
      expect(cfg.cameraPos).toEqual(expectedRow.CameraPos);
      expect(cfg.cameraRot).toEqual(expectedRow.CameraRot);
      expect(cfg.charaPos).toEqual(expectedRow.CharaPos);
      expect(cfg.charaRot).toEqual(expectedRow.CharaRot);
      expect(cfg.postProcess.BloomIntensity).toBe(0);
      expect(cfg.postProcess.AmbientOcclusionIntensity).toBe(0);
      expect(cfg.postProcess.VignetteIntensity).toBe(0);
      expect(cfg.postProcess.MotionBlurAmount).toBe(0);
      expect(cfg.postProcess.ToneCurveAmount).toBe(0);
    }

    for (const psId of Object.keys(characters.personas) as Array<keyof typeof characters.personas>) {
      const idx = Number(psId.slice(2));
      const statusCfg = getPersonaCameraConfig(psId, 'status');
      const listCfg = getPersonaCameraConfig(psId, 'list');
      expect(statusCfg.fov).toBe(camera.personaCapture.status.Data[idx].Fov);
      expect(statusCfg.location).toEqual(camera.personaCapture.status.Data[idx].Location);
      expect(statusCfg.rotation).toEqual(camera.personaCapture.status.Data[idx].Rotation);
      expect(listCfg.fov).toBe(camera.personaCapture.list.Data[idx].Fov);
      expect(listCfg.location).toEqual(camera.personaCapture.list.Data[idx].Location);
    }
  });

  it('matches animation durations, frame counts, and 30fps-to-60fps timing against generated.characters', () => {
    const pc0051 = characters.players.PC0051;
    for (const [animId, animDef] of Object.entries(pc0051.anims)) {
      const timing = getAnimTiming(animDef);
      expect(timing.sourceFps).toBe(animDef.framesPerSecond);
      expect(timing.numFrames).toBe(animDef.numFrames);
      const expectedDuration =
        animDef.numFrames > 1 ? (animDef.numFrames - 1) / animDef.framesPerSecond : 0;
      expect(timing.durationSec).toBeCloseTo(animDef.durationSec, 5);
      expect(timing.durationSec).toBeCloseTo(expectedDuration, 5);

      // Menu runs at 60 fps while source animations are 30 fps (2 menu frames per 1 anim frame).
      const tAt60Frames = menuFrameToAnimTimeSec(60, 0, animDef, false);
      const expectedAtOneSec = Math.min(60 / meta.fps, animDef.durationSec);
      expect(tAt60Frames).toBeCloseTo(expectedAtOneSec, 5);

      // Looping wraps cleanly modulo durationSec
      if (animDef.durationSec > 0) {
        const loopFrame = Math.round(animDef.durationSec * meta.fps) + 30;
        const wrapped = menuFrameToAnimTimeSec(loopFrame, 0, animDef, true);
        expect(wrapped).toBeGreaterThanOrEqual(0);
        expect(wrapped).toBeLessThan(animDef.durationSec + 1e-6);
      }
      expect(animId.length).toBeGreaterThan(0);
    }
  });

  it('reports exact skeleton bone counts for PC0001-PC0010, PC0051, and all Personas', () => {
    const pc0051Desc = getCharacterDescriptor('PC0051');
    expect(pc0051Desc.kind).toBe('player');
    expect(pc0051Desc.masterMeshName).toBe('SK_PC0051_BaseSkelton');
    expect(pc0051Desc.skeletonBoneCount).toBe(
      characters.players.PC0051.meshes.SK_PC0051_BaseSkelton.boneCount,
    );
    expect(pc0051Desc.partMeshNames).toEqual([
      'SK_PC0051_C002',
      'SK_PC0051_F000',
      'SK_PC0051_H000',
    ]);

    for (const pid of Object.keys(characters.players) as Array<keyof typeof characters.players>) {
      const desc = getCharacterDescriptor(pid);
      const baseMeshKey = Object.keys(characters.players[pid].meshes).find((k) =>
        k.endsWith('_BaseSkelton'),
      )!;
      expect(desc.skeletonBoneCount).toBe(
        (characters.players[pid].meshes as Record<string, { boneCount: number }>)[baseMeshKey]
          .boneCount,
      );
    }

    for (const psId of Object.keys(characters.personas) as Array<keyof typeof characters.personas>) {
      const desc = getCharacterDescriptor(psId);
      expect(desc.kind).toBe('persona');
      const primaryMesh = Object.values(characters.personas[psId].meshes)[0];
      expect(desc.skeletonBoneCount).toBe(primaryMesh.boneCount);
    }
  });

  it('loads every player and Persona mesh/anim strictly from /@p3r/raw/ on disk (never AllModelXPS)', () => {
    const allIds = [
      ...(Object.keys(characters.players) as Array<keyof typeof characters.players>),
      ...(Object.keys(characters.personas) as Array<keyof typeof characters.personas>),
    ];
    expect(allIds.length).toBe(11 + 22);

    for (const id of allIds) {
      const desc = getCharacterDescriptor(id);
      const urls = [...desc.meshUrls, ...desc.animUrls];
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(url.startsWith('/@p3r/raw/')).toBe(true);
        expect(url).not.toMatch(/AllModelXPS/i);
        const diskPath = resolve(EXTRACT_DIR, url.replace(/^\/@p3r\//, ''));
        expect(existsSync(diskPath), `Missing GLB on disk: ${diskPath}`).toBe(true);
      }
    }
  });

  it('configures RT_UI_CampSceneCapture2D, HeroGaussMask, and HeroBlur offscreen pipeline and returns a THREE.Texture', () => {
    const post = buildPostChainConfig();
    expect(post.captureTarget.width).toBe(meta.logicalWidth);
    expect(post.captureTarget.height).toBe(meta.logicalHeight);
    expect(post.captureTarget.bgColorHex).toBe(lookAdjust.heroCapture.HeroCaptureBgColor.Hex);
    expect(post.gaussMask.type).toBe(lookAdjust.heroCapture.HeroGaussType);
    expect(post.gaussMask.horizontal).toBe(lookAdjust.heroCapture.HeroGaussHorizontal);
    expect(post.gaussMask.vertical).toBe(lookAdjust.heroCapture.HeroGaussVertical);
    expect(post.gaussMask.scale).toBe(lookAdjust.heroCapture.HeroGaussScale);
    expect(post.heroBlur.passes).toEqual([
      {
        offsetPx: lookAdjust.heroCapture.HeroBlurPrev1Offset,
        alphaByte: lookAdjust.heroCapture.HeroBlurPrev1Alpha,
      },
      {
        offsetPx: lookAdjust.heroCapture.HeroBlurPrev2Offset,
        alphaByte: lookAdjust.heroCapture.HeroBlurPrev2Alpha,
      },
    ]);

    const fakeRenderer = {
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      getClearColor: (target: THREE.Color) => target.setRGB(0, 0, 0),
      getClearAlpha: () => 0,
      setClearColor: () => {},
      clear: () => {},
      render: () => {},
    } as unknown as THREE.WebGLRenderer;

    const stage = createCharaStage(fakeRenderer, 'root');
    expect(stage.screenId).toBe('root');
    expect(stage.camera.fov).toBe(camera.sceneCapture.fovAngle);
    const tex = stage.render(0);
    expect(tex).toBeInstanceOf(THREE.Texture);
    expect(lookAdjust.campChara.Top).toBeDefined();
    expect(lookAdjust.campChara.Quest).toBeDefined();
    stage.setBackdropTexture(new THREE.Texture(), true);
    stage.setBackdropOffsetPx(1, 2);
    stage.setHeroBlurStrength(1);
    const blurredTex = stage.render(1);
    expect(blurredTex).toBeInstanceOf(THREE.Texture);
    stage.setHeroBlurStrength(0);
    stage.setRenderMode('itemSilhouette');
    stage.setScreen('system');
    stage.setLookAdjustKey('Config');
    expect(lookAdjust.campChara.Config).toBeDefined();
    expect(getCampCharaAdjustForScreen('system', 'Config')).toEqual(lookAdjust.campChara.Config);
    expect(getCampCharaAdjustForScreen('system', null)).toEqual(lookAdjust.campChara.System);
    expect(lookAdjust.campChara.Config).not.toEqual(lookAdjust.campChara.System);
    stage.setLookAdjustKey(null);
    stage.setScreen('skill');
    expect(stage.screenId).toBe('skill');
    const skillTex = stage.render(2);
    expect(skillTex).toBeInstanceOf(THREE.Texture);
    const handTex = stage.renderForegroundBones(2, ['Jnt_L_Hand', 'Jnt_L_Index']);
    expect(handTex).toBeInstanceOf(THREE.Texture);
    stage.setThemeOverride({ rimColor: [1, 0, 0], outlineColor: [0, 0, 0] });
    stage.setThemeOverride(null);
    stage.dispose();
  });

  it('supports PC0005 Kirijo Mitsuru meshes, E000/C351 textures & materials, and PC0051 camp anim fallback', () => {
    const pc0005Desc = getCharacterDescriptor('PC0005');
    expect(pc0005Desc.kind).toBe('player');
    expect(pc0005Desc.masterMeshName).toBe('SK_PC0005_BaseSkelton');
    expect(pc0005Desc.partMeshNames).toEqual([
      'SK_PC0005_C002',
      'SK_PC0005_F000',
      'SK_PC0005_H000',
    ]);
    expect(assets['textures/Xrd777/Characters/Player/PC0005/Models/T_PC0005_E000_00_Col.png']).toBeDefined();
    expect(assets['textures/Xrd777/Characters/Player/PC0005/Models/T_PC0005_C351_00_Col.png']).toBeDefined();
    expect(materials.MI_PC0005_E000_00_EyBaMk).toBeDefined();
    expect(materials.MI_PC0005_C351_00_FuBaMk).toBeDefined();
    expect(materials.MI_PC0005_C002_00_FuBaMk).toBeDefined();
    expect(materials.MI_PC0005_H000_00_FuHaMk).toBeDefined();
    // PC0051 default descriptor remains untouched
    const pc0051Desc = getCharacterDescriptor('PC0051');
    expect(pc0051Desc.masterMeshName).toBe('SK_PC0051_BaseSkelton');
    expect(pc0051Desc.partMeshNames).toEqual([
      'SK_PC0051_C002',
      'SK_PC0051_F000',
      'SK_PC0051_H000',
    ]);
  });

  it('classifies ADR 0008 Camp materials & Universal F_camp(PC000x) conversion modes and retargets clips cleanly', () => {
    const makotoHair = classifyCampMaterial('MI_PC0051_H000_00_CaRtOp', 'PC0051');
    expect(makotoHair.isSilhouette).toBe(true);
    expect(makotoHair.campConvertMode).toBe(0);

    const makotoCord = classifyCampMaterial('MI_PC0051_C002_02_CaFiOp', 'PC0051');
    expect(makotoCord.isFillOnly).toBe(true);

    // Outline submeshes in extracted UE4 GLBs have inward vertex normals and inverted winding;
    // MB_CH_OlOpCamp negates extrusion (-worldWidth * _UE_COLOR_0.r * 2) on FrontSide.
    const makotoOutline = classifyCampMaterial('MI_PC0051_OlOpCamp', 'PC0051');
    expect(makotoOutline.isOutline).toBe(true);
    expect(makotoOutline.outlineSign).toBe(-1);
    expect(makotoOutline.outlineSide).toBe(THREE.FrontSide);

    const mitsuruHair = classifyCampMaterial('MI_PC0005_H000_00_FuHaMk', 'PC0005');
    expect(mitsuruHair.campConvertMode).toBe(1);
    expect(mitsuruHair.isSilhouette).toBe(true);

    const mitsuruFace = classifyCampMaterial('MI_PC0005_F000_00_FuSkMk', 'PC0005');
    expect(mitsuruFace.campConvertMode).toBe(2);

    const mitsuruCostume = classifyCampMaterial('MI_PC0005_C002_00_FuBaMk', 'PC0005');
    expect(mitsuruCostume.campConvertMode).toBe(3);

    const mitsuruRibbon = classifyCampMaterial('MI_PC0005_C351_00_FuBaMk', 'PC0005');
    expect(mitsuruRibbon.campConvertMode).toBe(3);

    const mitsuruEyes = classifyCampMaterial('MI_PC0005_E000_00_EyBaMk', 'PC0005');
    expect(mitsuruEyes.isEye).toBe(true);

    const mitsuruOutline = classifyCampMaterial('MI_CH_OlMk', 'PC0005');
    expect(mitsuruOutline.isOutline).toBe(true);
    expect(mitsuruOutline.outlineSign).toBe(-1);
    expect(mitsuruOutline.outlineSide).toBe(THREE.FrontSide);

    const rawClip = new THREE.AnimationClip('test_camp', 1.0, [
      new THREE.VectorKeyframeTrack('Jnt_C_Head_00.position', [0, 1], [0.105, 0, 0, 0.105, 0, 0]),
      new THREE.QuaternionKeyframeTrack('Jnt_C_Head_00.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
      new THREE.VectorKeyframeTrack('Jnt_LF_HolsterA_00.position', [0, 1], [0, 0, 0, 0, 0, 0]),
      new THREE.QuaternionKeyframeTrack('Jnt_C_AttachRoot_00.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const validNodes = new Set(['Jnt_C_Head_00']);
    const srcRest = new Map([['Jnt_C_Head_00', new THREE.Vector3(0.105, 0, 0)]]);
    const dstRest = new Map([['Jnt_C_Head_00', new THREE.Vector3(0.078, 0, 0)]]);

    const retargeted = sanitizeAndRetargetClip(rawClip, validNodes, srcRest, dstRest);
    expect(retargeted.tracks.map((t) => t.name)).toEqual([
      'Jnt_C_Head_00.position',
      'Jnt_C_Head_00.quaternion',
    ]);
    const posTrack = retargeted.tracks[0];
    expect(posTrack.values[0]).toBeCloseTo(0.078, 5);
    expect(posTrack.values[3]).toBeCloseTo(0.078, 5);
  });

  it('resolves 4x MSAA sample count on WebGL2 and falls back to 0 when unsupported', () => {
    expect(resolveCaptureMsaaSamples(undefined)).toBe(0);
    expect(resolveCaptureMsaaSamples({ capabilities: { isWebGL2: false, maxSamples: 8 } } as never)).toBe(0);
    expect(resolveCaptureMsaaSamples({ capabilities: { isWebGL2: true, maxSamples: 2 } } as never)).toBe(2);
    expect(resolveCaptureMsaaSamples({ capabilities: { isWebGL2: true, maxSamples: 8 } } as never)).toBe(4);
  });

  it('creates MSAA capture targets that resolve colour only (depth is never sampled after capture)', () => {
    const msaa = createCaptureRenderTarget(meta.logicalWidth, meta.logicalHeight, 4);
    expect(msaa.samples).toBe(4);
    expect(msaa.depthBuffer).toBe(true);
    expect(msaa.resolveDepthBuffer).toBe(false);
    expect(msaa.resolveStencilBuffer).toBe(false);
    msaa.dispose();

    const plain = createCaptureRenderTarget(meta.logicalWidth, meta.logicalHeight, 0);
    expect(plain.samples).toBe(0);
    expect(plain.depthBuffer).toBe(true);
    plain.dispose();
  });

  it('projects 3D world coordinates into 1920x1080 Y-down canvas coordinates and rejects points behind camera', () => {
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const center = projectWorldPointToCanvas(new THREE.Vector3(0, 0, 0), cam, 1920, 1080, 12, -8);
    expect(center).not.toBeNull();
    expect(center!.x).toBeCloseTo(960 + 12, 3);
    expect(center!.y).toBeCloseTo(540 - 8, 3);

    const behind = projectWorldPointToCanvas(new THREE.Vector3(0, 0, 20), cam, 1920, 1080, 0, 0);
    expect(behind).toBeNull();
  });
});

describe('CaBaOp ColorTex alpha shade bias (decompiled MB_CH_CaBaOp Pixel_3664b4247a11)', () => {
  // The face ColorTex is greyscale; its alpha is a hand-painted shade map. Alpha 0 forces the
  // ShadowColor (#9BF6FF cyan on nose, lips, eye sockets), alpha 1 forces light, mid follows N.L.
  it('forces shadow at alpha 0 and light at alpha 1 regardless of light direction', () => {
    expect(campBaseShade(0, 1)).toBe(0);
    // ceil 1.01 leaves 1 - 0.02 = 0.98 at alpha 1 facing away: still far above the 0.4 toon threshold.
    expect(campBaseShade(1, 0)).toBeCloseTo(0.98, 5);
    expect(campBaseShade(1, 1)).toBe(1);
  });

  it('follows half-Lambert at mid alpha', () => {
    expect(campBaseShade(0.5, 0.75)).toBeCloseTo(0.75, 5);
    expect(campBaseShade(0.5, 0.25)).toBeCloseTo(0.25, 5);
  });

  it('dark painted alpha stays in shadow even when the face points at the light', () => {
    expect(campBaseShade(0.15, 1)).toBeLessThan(0.35);
  });

  it('the toon fragment shader drives the CaBaOp band from ColorTex alpha', () => {
    expect(TOON_FRAGMENT_SHADER).toMatch(/texSample\.a/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/uShadeAlphaCeil/);
  });
});

describe('CaBaOp camera-relative light and sphere normal (decompiled MB_CH_CaBaOp Pixel_3664b4247a11)', () => {
  // _184.._186: light = normalize(toCamera + ViewToWorld(LightVectorOffset)).
  // _241.._306: sphere normal from the primitive bounds, flattened per axis by sat((e_i/max e)^2 - 0.3),
  // lower hemisphere pushed up by DownwardVectorOffset_SpN, then mix(vertexNormal, sphereN, SphereNormal_Toon).
  const near = (v: THREE.Vector3, x: number, y: number, z: number) => {
    expect(v.x).toBeCloseTo(x, 5);
    expect(v.y).toBeCloseTo(y, 5);
    expect(v.z).toBeCloseTo(z, 5);
  };

  it('leaves the direction unchanged when bounds are a cube (every axis flattened equally)', () => {
    near(campSphereNormal(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 1, 1), 0), 0, 0, 1);
  });

  it('keeps the sign of an off-centre point on a short axis', () => {
    expect(campSphereNormal(new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 1, 2), 0).x).toBeGreaterThan(0);
  });

  it('flattens only the long axis of BaseSkelton bounds (0.433, 1.0, 0.375 with Y up)', () => {
    const n = campSphereNormal(new THREE.Vector3(1, 1, 0), new THREE.Vector3(0.433, 1, 0.375), 0);
    // x ratio 0.433^2 - 0.3 < 0 keeps x; y ratio 1 - 0.3 = 0.7 keeps 30% of y.
    expect(n.y / n.x).toBeCloseTo(0.3, 5);
  });

  it('pushes the lower hemisphere up by DownwardVectorOffset_SpN and leaves the upper one alone', () => {
    const below = campSphereNormal(new THREE.Vector3(1, -1, 0), new THREE.Vector3(1, 1, 1), 0.75);
    expect(below.y).toBeGreaterThan(0);
    const above = campSphereNormal(new THREE.Vector3(1, 1, 0), new THREE.Vector3(1, 1, 1), 0.75);
    near(above, Math.SQRT1_2, Math.SQRT1_2, 0);
  });

  it('lights from the camera when the offset is zero', () => {
    near(campLightVector(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), new THREE.Matrix3()), 0, 0, 1);
  });

  it('adds the view-space offset rotated into world space', () => {
    // Camera rolled 90 degrees: view +x is world +y, so the light leans up by 45 degrees.
    const viewToWorld = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
    const l = campLightVector(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), viewToWorld);
    near(l, 0, Math.SQRT1_2, Math.SQRT1_2);
  });

  it('maps UE view space (X right, Y up, Z forward) to three view space (z backward)', () => {
    near(ueViewOffsetToThreeView({ R: 0.019, G: 0.2, B: 0.8 }), 0.019, 0.2, -0.8);
  });

  it('places bounds at matrixWorld x (box centre + root bone delta) with the AABB of the rotated extent', () => {
    const box = new THREE.Box3(new THREE.Vector3(-0.1, 1, -0.2), new THREE.Vector3(0.1, 1.2, 0.2));
    const world = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(5, 0, 0);
    const { center, extent } = campSphereBoundsWorld(box, new THREE.Vector3(0, -1, 0), world);
    // local centre (0, 1.1, 0) + delta (0, -1, 0) = (0, 0.1, 0); rotated 90 deg about Z -> (-0.1, 0, 0); + (5, 0, 0).
    near(center, 4.9, 0, 0);
    // half sizes (0.1, 0.1, 0.2) rotated about Z swap x and y.
    near(extent, 0.1, 0.1, 0.2);
  });

  it('the toon shaders carry world position, camera position and the sphere-normal uniforms', () => {
    expect(TOON_VERTEX_SHADER).toMatch(/vWorldPos/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/cameraPosition/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/uSphereNormalToon/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/uSphereCenter/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/uDownwardOffset/);
  });
});

describe('CaBaOp toon bands from the MB_CH_CaBaOp preshader (uniform slots _23[10..13])', () => {
  // Preshader decode: 11.y = ToonThreshold, 11.z = -ToonDarkness, 12.x = max(ToonSoftness, 1e-4),
  // 12.z = ToonDarkness - BaseSoftness, 12.w = PaintIntensity, 13.y = ToonThreshold + Toon2Softness,
  // 13.z = max(Toon2Softness, 1e-4). Face MI: T -0.2, soft 0.1, T2 0.06; MB_CH_CaBaOp: darkness 0, paint 0.
  const face = {
    threshold: -0.2,
    softness: 0.1,
    toon2Softness: 0.06,
    darkness: 0,
    baseSoftness: 0.1,
    paintIntensity: 0,
  };

  it('ramps from ShadowColor to LightColor between shade 0.2 and 0.3', () => {
    expect(campToonBands(0.19, 0.5, face).lit).toBe(0);
    expect(campToonBands(0.25, 0.5, face).lit).toBeCloseTo(0.5, 5);
    expect(campToonBands(0.3, 0.5, face).lit).toBeCloseTo(1, 5);
  });

  it('drops to Shadow2Color below shade 0.14 and reaches ShadowColor at 0.2', () => {
    expect(campToonBands(0.1, 0.5, face).shadow2).toBe(0);
    expect(campToonBands(0.17, 0.5, face).shadow2).toBeCloseTo(0.5, 5);
    expect(campToonBands(0.2, 0.5, face).shadow2).toBeCloseTo(1, 5);
  });

  it('keeps a lit floor of shade + threshold and of darkness - baseSoftness', () => {
    const dark = { ...face, darkness: 0.3, paintIntensity: 0 };
    // ramp sat((0.1 - 0.2 - 0.3)/0.1) = 0; floor max(s + T = -0.1, 0.3 - 0.1 = 0.2) = 0.2
    expect(campToonBands(0.1, 0.5, dark).lit).toBeCloseTo(0.2, 5);
  });

  it('scales the lit term by PaintIntensity against ColorTex alpha', () => {
    const painted = { ...face, paintIntensity: 1 };
    // paint = 1 * (sat(2 * 0.25) - 1) + 1 = 0.5; lit = 0.5 * min(1, 0.5)
    expect(campToonBands(0.5, 0.25, painted).lit).toBeCloseTo(0.25, 5);
  });

  it('the native CaBaOp branch uses the preshader band uniforms and the Shadow2 tier', () => {
    expect(TOON_FRAGMENT_SHADER).toMatch(/uToonDarkness/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/uBaseSoftness/);
    expect(TOON_FRAGMENT_SHADER).toMatch(/toonShadow2/);
    expect(TOON_FRAGMENT_SHADER).not.toMatch(/float toonT = /);
  });
});
