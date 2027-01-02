import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { meta, params } from '../../../src/generated';
import {
  applyBlendState,
  createCompositor,
  createImageTexture,
  parseHiddenLayerIds,
  pendingTextureUploadSnapshot,
  queueTextureUpload,
  takePendingTextureUploads,
  takeScreenTextureUploads,
  resolveBlendState,
  setScreenOutputTarget,
  type CompositorRenderer,
  type LayerDef,
} from '../../../src/render/compositor';

describe('2D layer compositor', () => {
  it('maps normal, additive (AddBlend), multiply, subtract, opaque, and mask/stencil blend modes', () => {
    const common = params.DT_CampParamCommon.NewRow as Record<string, unknown>;
    expect(common.NamiTopAAddBlend).toBe(true);

    expect(resolveBlendState('normal').blending).toBe(THREE.NormalBlending);
    expect(resolveBlendState('AddBlend').blending).toBe(THREE.AdditiveBlending);
    expect(resolveBlendState('additive').blending).toBe(THREE.AdditiveBlending);
    expect(resolveBlendState('multiply').blending).toBe(THREE.MultiplyBlending);
    expect(resolveBlendState('subtract').blending).toBe(THREE.SubtractiveBlending);
    expect(resolveBlendState('opaque').blending).toBe(THREE.NoBlending);

    const maskWrite = resolveBlendState('mask');
    expect(maskWrite.stencilWrite).toBe(true);
    expect(maskWrite.stencilFunc).toBe(THREE.AlwaysStencilFunc);
    expect(maskWrite.stencilZPass).toBe(THREE.ReplaceStencilOp);
    expect(maskWrite.colorWrite).toBe(false);

    const stencilTest = resolveBlendState('stencil');
    expect(stencilTest.stencilWrite).toBe(true);
    expect(stencilTest.stencilFunc).toBe(THREE.EqualStencilFunc);
    expect(stencilTest.colorWrite).toBe(true);

    const stencilNotEqual = resolveBlendState('stencil-not-equal', 1);
    expect(stencilNotEqual.stencilWrite).toBe(true);
    expect(stencilNotEqual.stencilFunc).toBe(THREE.NotEqualStencilFunc);
    expect(stencilNotEqual.stencilRef).toBe(1);
    expect(stencilNotEqual.stencilZPass).toBe(THREE.KeepStencilOp);
    expect(stencilNotEqual.colorWrite).toBe(true);
  });

  it('preserves exact layer order and executes render-target chain', () => {
    const trace: string[] = [];
    let currentTarget: THREE.WebGLRenderTarget | null = null;

    const renderer: CompositorRenderer = {
      setRenderTarget(target: THREE.WebGLRenderTarget | null) {
        currentTarget = target;
        trace.push(`target:${target ? 'offscreen' : 'screen'}`);
      },
      getRenderTarget() {
        return currentTarget;
      },
      clear() {
        trace.push('clear');
      },
      render(scene: THREE.Scene, camera: THREE.Camera) {
        trace.push(`render:${scene.name}:${camera.type}`);
      },
      getSize(out: THREE.Vector2) {
        return out.set(meta.logicalWidth, meta.logicalHeight);
      },
    };

    const bgScene = new THREE.Scene();
    bgScene.name = 'bg';
    const maskScene = new THREE.Scene();
    maskScene.name = 'mask';
    const cam = new THREE.OrthographicCamera(0, meta.logicalWidth, meta.logicalHeight, 0, -1, 1);

    let capturedTex: THREE.Texture | null = null;

    const layers: LayerDef[] = [
      {
        id: 'chara-capture',
        target: 'RT_UI_CampSceneCapture2D',
        clear: true,
        blendMode: 'normal',
        scene: bgScene,
        camera: cam,
      },
      {
        id: 'hidden-layer',
        visible: false,
        blendMode: 'normal',
        render: () => {
          trace.push('should-not-run');
        },
      },
      {
        id: 'wave-add',
        target: 'RT_UI_Camp_Temp0',
        clear: true,
        blendMode: params.DT_CampParamCommon.NewRow.NamiTopAAddBlend ? 'AddBlend' : 'normal',
        render: (ctx) => {
          capturedTex = ctx.getTargetTexture('RT_UI_CampSceneCapture2D');
          trace.push(`layer:wave-add:frame=${ctx.frame}:hasTex=${capturedTex !== null}`);
        },
      },
      {
        id: 'wipe-mask',
        target: null,
        blendMode: 'mask',
        scene: maskScene,
        camera: cam,
      },
      {
        id: 'final-composite',
        target: null,
        blendMode: 'stencil',
        render: (ctx) => {
          const temp0Tex = ctx.getTargetTexture('RT_UI_Camp_Temp0');
          trace.push(`layer:final:hasTemp0=${temp0Tex !== null}`);
        },
      },
    ];

    const compositor = createCompositor(renderer, layers);
    expect(compositor.getLayerOrder()).toEqual([
      'chara-capture',
      'hidden-layer',
      'wave-add',
      'wipe-mask',
      'final-composite',
    ]);

    compositor.render(42);

    expect(trace).toEqual([
      'target:offscreen',
      'clear',
      'render:bg:OrthographicCamera',
      'target:offscreen',
      'clear',
      'layer:wave-add:frame=42:hasTex=true',
      'target:screen',
      'render:mask:OrthographicCamera',
      'target:screen',
      'layer:final:hasTemp0=true',
      'target:screen',
    ]);
    expect(capturedTex).toBeInstanceOf(THREE.Texture);
    expect(compositor.getTarget('RT_UI_CampSceneCapture2D')?.width).toBe(meta.logicalWidth);
    expect(compositor.getTarget('RT_UI_CampSceneCapture2D')?.height).toBe(meta.logicalHeight);
    expect(compositor.getTarget('RT_UI_CampSceneCapture2D')?.stencilBuffer).toBe(true);

    compositor.dispose();
  });

  it('does not increment material.version on repeated identical applyBlendState calls (BUG-PERF-01)', () => {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.NormalBlending });
    const spec = resolveBlendState('normal');
    applyBlendState(mat, spec);
    const vAfterFirst = mat.version;
    applyBlendState(mat, spec);
    applyBlendState(mat, resolveBlendState('mask'));
    expect(mat.version).toBe(vAfterFirst);

    // three.js r170 WebGLPrograms: `opaque` = not transparent AND NormalBlending. NoBlending is plain GL state.
    applyBlendState(mat, resolveBlendState('opaque'));
    expect(mat.version).toBe(vAfterFirst);
    mat.dispose();

    const solid = new THREE.MeshBasicMaterial();
    const vSolid = solid.version;
    applyBlendState(solid, spec);
    expect(solid.version).toBeGreaterThan(vSolid);
    solid.dispose();
  });
  it('shares one GPU texture per image and sampler settings across screens (no per-screen re-upload)', () => {
    const img = { width: 4, height: 4 } as unknown as HTMLImageElement;
    const a = createImageTexture(img, false);
    const b = createImageTexture(img, false);
    expect(b).toBe(a);
    expect(a.flipY).toBe(false);
    expect(a.minFilter).toBe(THREE.LinearFilter);

    const flipped = createImageTexture(img, true);
    expect(flipped).not.toBe(a);
    expect(flipped.flipY).toBe(true);

    const wrapped = createImageTexture(img, false, {
      colorSpace: THREE.SRGBColorSpace,
      wrap: THREE.RepeatWrapping,
    });
    expect(wrapped).not.toBe(a);
    expect(wrapped.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(wrapped.wrapS).toBe(THREE.RepeatWrapping);
    expect(wrapped.wrapT).toBe(THREE.RepeatWrapping);
    expect(createImageTexture(img, false, { colorSpace: THREE.SRGBColorSpace, wrap: THREE.RepeatWrapping })).toBe(wrapped);
    expect(a.colorSpace).toBe(THREE.NoColorSpace);
    expect(a.wrapS).toBe(THREE.ClampToEdgeWrapping);

    const other = { width: 4, height: 4 } as unknown as HTMLImageElement;
    expect(createImageTexture(other, false)).not.toBe(a);
  });
  it('queues each newly created image texture once for an ahead-of-time GPU upload', () => {
    takePendingTextureUploads();
    const img = { width: 4, height: 4 } as unknown as HTMLImageElement;
    const tex = createImageTexture(img, false);
    createImageTexture(img, false);
    expect(takePendingTextureUploads()).toEqual([tex]);
    expect(takePendingTextureUploads()).toEqual([]);
  });
});

describe('debug layer isolation (?hideLayers=)', () => {
  function traceRenderer(trace: string[]): CompositorRenderer {
    let current: THREE.WebGLRenderTarget | null = null;
    return {
      setRenderTarget(target: THREE.WebGLRenderTarget | null) {
        current = target;
        trace.push(`target:${target ? 'offscreen' : 'screen'}`);
      },
      getRenderTarget() {
        return current;
      },
      clear() {
        trace.push('clear');
      },
      render(scene: THREE.Scene) {
        trace.push(`render:${scene.name}`);
      },
      getSize(out: THREE.Vector2) {
        return out.set(meta.logicalWidth, meta.logicalHeight);
      },
    };
  }

  it('parses comma-separated layer ids from the query string', () => {
    expect([...parseHiddenLayerIds('?replay=abc&hideLayers=backdrop-grad-b,%20backdrop-wave,,')]).toEqual([
      'backdrop-grad-b',
      'backdrop-wave',
    ]);
    expect(parseHiddenLayerIds('?replay=abc').size).toBe(0);
    expect(parseHiddenLayerIds('').size).toBe(0);
  });

  it('skips a hidden layer draw and render callback but still clears its target', () => {
    const trace: string[] = [];
    const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const a = new THREE.Scene();
    a.name = 'a';
    const b = new THREE.Scene();
    b.name = 'b';
    const c = new THREE.Scene();
    c.name = 'c';
    const layers: LayerDef[] = [
      { id: 'layer-a', target: 'RT', clear: true, scene: a, camera: cam },
      {
        id: 'layer-b',
        target: 'RT2',
        clear: true,
        scene: b,
        camera: cam,
        render: () => trace.push('callback:b'),
      },
      { id: 'layer-c', target: null, scene: c, camera: cam },
    ];
    const compositor = createCompositor(traceRenderer(trace), layers, {
      hiddenLayerIds: new Set(['layer-b']),
    });
    compositor.render(0);
    expect(trace).toEqual([
      'target:offscreen',
      'clear',
      'render:a',
      'target:offscreen',
      'clear',
      'target:screen',
      'render:c',
      'target:screen',
    ]);
    expect(compositor.getLayerOrder()).toEqual(['layer-a', 'layer-b', 'layer-c']);
  });
});

describe('screen output target override (camp wipe transitions render a screen offscreen)', () => {
  it('sends untargeted layers and the final restore to the override target instead of the canvas', () => {
    const seen: Array<THREE.WebGLRenderTarget | null> = [];
    let current: THREE.WebGLRenderTarget | null = null;
    const renderer: CompositorRenderer = {
      setRenderTarget(target: THREE.WebGLRenderTarget | null) {
        current = target;
        seen.push(target);
      },
      getRenderTarget() {
        return current;
      },
      clear() {},
      render() {},
      getSize(out: THREE.Vector2) {
        return out.set(meta.logicalWidth, meta.logicalHeight);
      },
    };
    const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const layers: LayerDef[] = [
      { id: 'offscreen', target: 'RT', scene: new THREE.Scene(), camera: cam },
      { id: 'final', target: null, scene: new THREE.Scene(), camera: cam },
    ];
    const compositor = createCompositor(renderer, layers);
    const override = new THREE.WebGLRenderTarget(4, 4);
    setScreenOutputTarget(override);
    try {
      compositor.render(0);
      expect(seen[1]).toBe(override);
      expect(seen[seen.length - 1]).toBe(override);
    } finally {
      setScreenOutputTarget(null);
    }
    seen.length = 0;
    compositor.render(1);
    expect(seen[1]).toBeNull();
    expect(seen[seen.length - 1]).toBeNull();
    override.dispose();
  });
});

describe('textures a screen waits for when it opens', () => {
  it('leaves textures of other screens in the queue when the screen was drawn before', () => {
    takePendingTextureUploads();
    const other = new THREE.Texture();
    queueTextureUpload(other);
    const before = pendingTextureUploadSnapshot();
    const own = new THREE.Texture();
    queueTextureUpload(own);
    expect(takeScreenTextureUploads(true, before)).toEqual([own]);
    expect(takePendingTextureUploads()).toEqual([other]);
  });

  it('takes everything for a screen that was never drawn, whose textures may have been queued in advance', () => {
    takePendingTextureUploads();
    const early = new THREE.Texture();
    queueTextureUpload(early);
    const before = pendingTextureUploadSnapshot();
    const late = new THREE.Texture();
    queueTextureUpload(late);
    expect(takeScreenTextureUploads(false, before)).toEqual([early, late]);
    expect(takePendingTextureUploads()).toEqual([]);
  });

  it('also takes the textures the background is still uploading, unless the screen was drawn before', () => {
    takePendingTextureUploads();
    const halfway = new THREE.Texture();
    const queued = new THREE.Texture();
    queueTextureUpload(queued);
    expect(takeScreenTextureUploads(true, pendingTextureUploadSnapshot(), new Set([halfway]))).toEqual([]);
    expect(takeScreenTextureUploads(false, pendingTextureUploadSnapshot(), new Set([halfway]))).toEqual([halfway, queued]);
  });
});
