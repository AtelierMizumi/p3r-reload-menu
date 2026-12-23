import * as THREE from 'three';
import { sprites } from '../../generated';
import { createSpriteBatch, drawSprite } from '../../render/spr';
import { CAMP_COMMON } from './campCommon';

export interface GuidePrompt {
  /** Prompt question, "Guide" label and rule. x, y is the top-left of the prompt sprite. */
  build(
    promptIndex: number,
    x: number,
    y: number,
    resolveTexture: (url: string) => THREE.Texture | null,
    /** Sheet the question comes from, when it is not the Camp one. */
    promptFrames?: typeof sprites.SPR_UI_Camp.frames['0'],
  ): THREE.Group;
  dispose(): void;
}

/**
 * SPR_UI_Camp stores each guide string as an even/odd pair: the white glyphs, then a white card with a soft grey
 * silhouette. The game multiplies the card over the screen, which darkens only a halo around the text.
 */
export function createGuidePrompt(): GuidePrompt {
  const shadowBatch = createSpriteBatch();
  const textBatch = createSpriteBatch();
  const materials = new Map<string, THREE.MeshBasicMaterial>();
  const { white } = CAMP_COMMON.colors;

  function multiplyMaterial(tex: THREE.Texture | null, url: string): THREE.Material {
    let mat = materials.get(url);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      });
      mat.userData.ownBlend = true;
      materials.set(url, mat);
    }
    mat.map = tex;
    return mat;
  }

  return {
    build(promptIndex, x, y, resolveTexture, promptFrames) {
      const g = CAMP_COMMON.guide;
      const frames = sprites.SPR_UI_Camp.frames['0'];
      shadowBatch.clear();
      textBatch.clear();
      const parts = [
        [frames, g.lineSpriteIndex, x + g.lineDx, y + g.lineDy],
        [promptFrames ?? frames, promptIndex, x, y],
        [frames, g.labelSpriteIndex, x + g.labelDx, y + g.labelDy],
      ] as const;
      for (const [sheet, index, px, py] of parts) {
        if (sheet[index + 1]) drawSprite(shadowBatch, sheet[index + 1], { x: px, y: py, color: white });
      }
      for (const [sheet, index, px, py] of parts) {
        if (sheet[index]) drawSprite(textBatch, sheet[index], { x: px, y: py, color: white });
      }
      const group = new THREE.Group();
      const text = textBatch.buildMeshes(resolveTexture);
      text.renderOrder = 1;
      group.add(shadowBatch.buildMeshes(resolveTexture, multiplyMaterial), text);
      return group;
    },
    dispose() {
      shadowBatch.dispose?.();
      textBatch.dispose?.();
      for (const mat of materials.values()) mat.dispose();
      materials.clear();
    },
  };
}
