import * as THREE from 'three';

export function toPoints(flat: readonly number[]): THREE.Vector2[] {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < flat.length; i += 2) points.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return points;
}

/** Convex polygon cut along a line; keeps the side where (p - origin) . normal >= 0. */
function cut(points: readonly THREE.Vector2[], origin: THREE.Vector2, normal: THREE.Vector2): THREE.Vector2[] {
  const side = (p: THREE.Vector2): number => p.clone().sub(origin).dot(normal);
  const out: THREE.Vector2[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const a = side(p);
    const b = side(q);
    if (a >= 0) out.push(p);
    if (a * b < 0) out.push(p.clone().lerp(q, a / (a - b)));
  });
  return out;
}

/**
 * What is left of a convex sheet around a convex window, as convex pieces; the window may cross the sheet's edge.
 * Window corners run clockwise on screen; an empty window leaves the sheet whole.
 */
export function outsideWindow(sheet: readonly THREE.Vector2[], corners: readonly THREE.Vector2[]): THREE.Vector2[][] {
  if (corners.length === 0) return [[...sheet]];
  const pieces: THREE.Vector2[][] = [];
  let rest = [...sheet];
  corners.forEach((corner, i) => {
    const edge = corners[(i + 1) % corners.length].clone().sub(corner);
    const outward = new THREE.Vector2(edge.y, -edge.x);
    const piece = cut(rest, corner, outward);
    if (piece.length > 2) pieces.push(piece);
    rest = cut(rest, corner, outward.negate());
  });
  return pieces;
}
