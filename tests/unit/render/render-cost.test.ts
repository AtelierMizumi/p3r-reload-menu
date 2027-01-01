import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { applyBlendState, createCompositor, resolveBlendState, type LayerDef } from '../../../src/render/compositor';
import { slicePixelsFor, sliceRows } from '../../../src/render/textureUpload';
import { createCampBackdrop } from '../../../src/screens/shared/backdrop';

function fakeRenderer() {
  return {
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render: vi.fn(),
    getSize: (v: THREE.Vector2) => v.set(1920, 1080),
  };
}

describe('per-frame render cost', () => {
  it('does not rebuild the program when one material alternates between blend modes', () => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true });
    applyBlendState(mat, resolveBlendState('AddBlend'));
    const version = mat.version;
    for (let i = 0; i < 3; i++) {
      applyBlendState(mat, resolveBlendState('normal'));
      applyBlendState(mat, resolveBlendState('AddBlend'));
    }
    expect(mat.version).toBe(version);
    expect(mat.blending).toBe(THREE.AdditiveBlending);
  });

  it('draws flat double-sided layers in one pass', () => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
    applyBlendState(mat, resolveBlendState('normal'));
    expect(mat.forceSinglePass).toBe(true);
  });

  it('draws a keyed layer again only when its key changes', () => {
    const renderer = fakeRenderer();
    let key = 'a';
    const layer: LayerDef = {
      id: 'still',
      target: 'RT',
      clear: true,
      contentKey: () => key,
      scene: new THREE.Scene(),
      camera: new THREE.OrthographicCamera(),
    };
    const comp = createCompositor(renderer as never, [layer]);
    comp.render(0);
    comp.render(1);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(renderer.clear).toHaveBeenCalledTimes(1);
    key = 'b';
    comp.render(2);
    expect(renderer.render).toHaveBeenCalledTimes(2);
  });

  it('keeps the classroom, gradients and ripples between ripple changes', () => {
    const backdrop = createCampBackdrop({
      screenKey: 'Top',
      waterLightPrefix: 'UIM_UI_Camp_Top_WaterLight',
      hologramRowKey: 'Top',
    });
    const keyed = backdrop.buildLayers(new THREE.OrthographicCamera()).filter((l) => l.contentKey);
    expect(keyed.map((l) => l.id)).toEqual([
      'backdrop-monochrome',
      'backdrop-grad-b',
      'backdrop-grad-a',
      'backdrop-water-b',
      'backdrop-water-a',
      'backdrop-water-blur-h',
      'backdrop-water-blur-v',
    ]);
    const keys: string[] = [];
    for (let f = 0; f < 60; f++) {
      backdrop.update(f, 0);
      keys.push(keyed[0].contentKey!());
    }
    // NamiOneFrame 5 in 30 fps units: a new ripple every 10 frames.
    expect(new Set(keys).size).toBeLessThanOrEqual(7);
    expect(new Set(keys).size).toBeGreaterThanOrEqual(6);
    backdrop.dispose();
  });

  it('cuts an atlas into slices that cover every row once', () => {
    for (const [w, h] of [[4096, 4096], [2048, 2048], [60, 7], [4096, 1000]]) {
      const slices = sliceRows(w, h);
      let next = 0;
      for (const [y, rows] of slices) {
        expect(y).toBe(next);
        expect(rows * w).toBeLessThanOrEqual(Math.max(w, 1 << 20));
        next += rows;
      }
      expect(next).toBe(h);
    }
  });

  it('sends the whole image at once in Firefox, which converts all of it again for every slice', () => {
    const firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0';
    expect(sliceRows(4096, 4096, slicePixelsFor(firefox))).toEqual([[0, 4096]]);
  });

  it('keeps slicing in Chromium and Safari', () => {
    const chromium = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36';
    const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
    for (const agent of [chromium, safari, '']) {
      expect(sliceRows(4096, 4096, slicePixelsFor(agent))).toHaveLength(16);
    }
  });
});
