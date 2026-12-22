import { evaluateAnimFrames } from './easing';

/** DT_CampParam frame counts are 30 fps units; the clock runs at 60 fps. */
export const FRAMES_PER_NATIVE_FRAME = 2;

/**
 * Offset of the flat grey character shadow (`<Screen>Silhouette*` in DT_CampParam<Screen>) from the character, in
 * logical pixels. The shadow is a second copy of the character's outline that slides out from behind it; the character
 * itself never takes this offset. Null while the shadow is still fully hidden.
 */
export function charaShadowOffset(
  row: Readonly<Record<string, unknown>>,
  screen: string,
  elapsedFrames: number,
): { x: number; y: number } | null {
  const get = (key: string): unknown => row[`${screen}Silhouette${key}`];
  const t = evaluateAnimFrames(
    String(get('AnimType')),
    elapsedFrames,
    Number(get('Wait')) * FRAMES_PER_NATIVE_FRAME,
    Number(get('Frame')) * FRAMES_PER_NATIVE_FRAME,
  );
  if (t <= 0) return null;
  const from = get('Original') as { X: number; Y: number };
  const to = get('Target') as { X: number; Y: number };
  return { x: from.X + (to.X - from.X) * t, y: from.Y + (to.Y - from.Y) * t };
}
