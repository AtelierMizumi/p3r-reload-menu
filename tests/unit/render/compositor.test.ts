import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { meta, params } from '../../../src/generated';
import {
  applyBlendState,
  createCompositor,
  resolveBlendState,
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

    applyBlendState(mat, resolveBlendState('opaque'));
    expect(mat.version).toBeGreaterThan(vAfterFirst);
    const vAfterOpaque = mat.version;
    applyBlendState(mat, resolveBlendState('opaque'));
    expect(mat.version).toBe(vAfterOpaque);
    mat.dispose();
  });
});
