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
    build(promptIndex, x, y, resolveTexture) {
      const g = CAMP_COMMON.guide;
      const frames = sprites.SPR_UI_Camp.frames['0'];
      shadowBatch.clear();
      textBatch.clear();
      const parts: ReadonlyArray<readonly [number, number, number]> = [
        [g.lineSpriteIndex, x + g.lineDx, y + g.lineDy],
        [promptIndex, x, y],
        [g.labelSpriteIndex, x + g.labelDx, y + g.labelDy],
      ];
      for (const [index, px, py] of parts) {
        if (frames[index + 1]) drawSprite(shadowBatch, frames[index + 1], { x: px, y: py, color: white });
      }
      for (const [index, px, py] of parts) {
        if (frames[index]) drawSprite(textBatch, frames[index], { x: px, y: py, color: white });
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
