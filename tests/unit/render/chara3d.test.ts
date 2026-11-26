import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { camera, characters, lookAdjust, materials, meta, assets } from '../../../src/generated';
import type { ScreenId } from '../../../src/engine/fsm';
import {
  buildPostChainConfig,
  classifyCampMaterial,
  createCharaStage,
  getAnimTiming,
  getCampCharaAdjustForScreen,
  getCharacterDescriptor,
  getPersonaCameraConfig,
  getScreenCameraConfig,
  menuFrameToAnimTimeSec,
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

    const makotoOutline = classifyCampMaterial('MI_PC0051_OlOpCamp', 'PC0051');
    expect(makotoOutline.isOutline).toBe(true);
    expect(makotoOutline.outlineSign).toBe(1);
    expect(makotoOutline.outlineSide).toBe(THREE.BackSide);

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
    expect(mitsuruOutline.outlineSign).toBe(1);
    expect(mitsuruOutline.outlineSide).toBe(THREE.BackSide);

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
});
