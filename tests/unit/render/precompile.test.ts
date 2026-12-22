import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { compileInsteadOfDraw, programsLinked } from '../../../src/render/precompile';

describe('shader warm-up', () => {
  it('compiles every pass without drawing and gives the renderer back afterwards', () => {
    const render = vi.fn();
    const compile = vi.fn();
    const renderer = { render, compile } as unknown as THREE.WebGLRenderer;
    expect(() =>
      compileInsteadOfDraw(renderer, () => {
        renderer.render({} as THREE.Scene, {} as THREE.Camera);
        throw new Error('screen failed');
      }),
    ).toThrow('screen failed');
    expect(compile).toHaveBeenCalledTimes(1);
    expect(render).not.toHaveBeenCalled();
    expect(renderer.render).toBe(render);
  });

  it('waits for programs the driver is still linking', async () => {
    let left = 3;
    const renderer = { info: { programs: [{ isReady: () => left <= 0 }, {}] } } as unknown as THREE.WebGLRenderer;
    await programsLinked(renderer, async () => {
      left -= 1;
    });
    expect(left).toBe(0);
  });
});
