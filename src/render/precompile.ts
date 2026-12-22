import type * as THREE from 'three';

/**
 * Shader programs without the pause.
 *
 * A program used for the first time makes the browser wait until the driver has linked it, 20 to 200 ms per screen.
 * Compiling only starts that work, and the driver does it on its own threads, so a screen is walked once with drawing
 * replaced by compiling, and drawn for real when every program reports ready.
 */
export function compileInsteadOfDraw(renderer: THREE.WebGLRenderer, draw: () => void): void {
  const original = renderer.render;
  renderer.render = (scene, camera) => {
    renderer.compile(scene, camera);
  };
  try {
    draw();
  } finally {
    renderer.render = original;
  }
}

interface CompiledProgram {
  isReady?(): boolean;
}

/** Resolves when the driver has linked every program, checking at each `tick`. */
export async function programsLinked(renderer: THREE.WebGLRenderer, tick: () => Promise<void>): Promise<void> {
  const pending = (): boolean =>
    ((renderer.info.programs ?? []) as CompiledProgram[]).some((p) => p.isReady?.() === false);
  while (pending()) await tick();
}
