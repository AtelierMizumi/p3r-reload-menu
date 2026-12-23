/**
 * Time inside the current menu frame while the menu runs live.
 *
 * Displays rarely refresh at a multiple of 60 Hz, so a pose taken at the whole frame lands unevenly on screen.
 * Everything that moves with Makoto adds this to its frame. Replays never set it, so they stay on whole frames.
 */
let subframe = 0;

export function setLiveSubframe(value: number): void {
  subframe = value;
}

export function liveFrame(frame: number): number {
  return frame + subframe;
}
