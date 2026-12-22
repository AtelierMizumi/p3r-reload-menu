import { measurements, uim } from '../../generated';

/**
 * Root menu cursor, as the footage shows it when the selection moves (f564, f842, f2006):
 * both triangles glide from the old item to the new one without overshoot, the label pops once
 * (UIM_UI_Camp_Txt_Cursor_On) and the pink triangle breathes about its own centre (UIM_UI_Camp_Cursor_On).
 */

/** Three corners, x and y in turn. */
export type TriangleCorners = readonly number[];

interface CursorMotionMeasurement {
  /** Share of the distance still left after each frame. */
  readonly followRemaining: number;
  /** 60 fps frames each native animation frame is held. */
  readonly framesPerNativeFrame: number;
  readonly pulseDelayFrames: number;
  readonly openPulseDelayFrames: number;
}

interface UimWidths {
  readonly frameCount: number;
  scaleAt(nativeFrame: number): number;
}

const motion = (measurements['root-layout'] as { readonly cursorMotion: CursorMotionMeasurement }).cursorMotion;

export const cursorMotion = motion;

export function followTriangle(from: TriangleCorners, to: TriangleCorners, elapsed: number): TriangleCorners {
  const left = Math.pow(motion.followRemaining, Math.max(0, elapsed) + 1);
  return to.map((value, i) => value + (from[i] - value) * left);
}

export function scaleTriangle(corners: TriangleCorners, scale: number): TriangleCorners {
  const cx = (corners[0] + corners[2] + corners[4]) / 3;
  const cy = (corners[1] + corners[3] + corners[3 + 2]) / 3;
  return corners.map((value, i) => {
    const centre = i % 2 === 0 ? cx : cy;
    return centre + (value - centre) * scale;
  });
}

/** Label scale `elapsed` frames after the selection changed: one pop, then still. */
export function labelScale(anim: UimWidths, elapsed: number): number {
  const native = Math.floor(elapsed / motion.framesPerNativeFrame);
  return native < 0 || native >= anim.frameCount ? 1 : anim.scaleAt(native);
}

/** Pink triangle scale; the pulse repeats for as long as the item stays selected. */
export function pulseScale(anim: UimWidths, elapsed: number, opening: boolean): number {
  const since = elapsed - (opening ? motion.openPulseDelayFrames : motion.pulseDelayFrames);
  if (since < 0) return 1;
  return anim.scaleAt(Math.floor(since / motion.framesPerNativeFrame) % anim.frameCount);
}

export type { UimWidths };
export const cursorUim = { label: uim.UIM_UI_Camp_Txt_Cursor_On, pulse: uim.UIM_UI_Camp_Cursor_On } as const;
