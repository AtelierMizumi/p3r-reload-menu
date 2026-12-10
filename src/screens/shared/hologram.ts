import * as THREE from 'three';
import { evaluateAnimFrames } from './easing';

/**
 * Camp hologram shards (MB_UI_P_Hologram, Pixel_3784b7e0ddd9). Uniform slots were decoded from the
 * material preshader (pipeline/p3r/preshader.py): vec4 1..8 = AppendVector(Tex*_EndUV / _StartUV),
 * 11.w = TransitionRate_Holo, 12.x/.y = EndRot/StartRot, 12.z = Scale, 12.w = 0.5 / Scale.
 */
export interface HologramLayer {
  readonly startU: number;
  readonly startV: number;
  readonly endU: number;
  readonly endV: number;
  readonly startRot: number;
  readonly endRot: number;
  readonly scale: number;
}

const HALF = 1 / 2;
const TURN = Math.PI * 2;
const SCALE_FLOOR = Number.EPSILON;

/** Mask UV for one layer at a centred screen position (x in [-16/18, 16/18], y in [-0.5, 0.5]). */
export function hologramLayerUv(
  centered: readonly [number, number],
  layer: HologramLayer,
  rate: number,
): [number, number] {
  const px = centered[0] + layer.startU + (layer.endU - layer.startU) * rate;
  const py = centered[1] + layer.startV + (layer.endV - layer.startV) * rate;
  const ang = (layer.startRot + (layer.endRot - layer.startRot) * rate) * TURN;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const scale = Math.abs(layer.scale) > SCALE_FLOOR ? layer.scale : SCALE_FLOOR;
  const offset = HALF / scale;
  return [
    (px * c - py * s + HALF) / scale + HALF - offset,
    (px * s + py * c + HALF) / scale + HALF - offset,
  ];
}

export interface HologTiming {
  readonly HologAnimType: string;
  readonly HologTransWait: number;
  readonly HologTransFrame: number;
}

/**
 * TransitionRate_Holo after Camp-in, from DT_CampParamHolog.NewRow: wait HologTransWait frames, ease
 * with HologAnimType over HologTransFrame, then hold at End (rate 1, 99% shard hit at f200 and f250).
 */
export function hologramRate(elapsedCamp: number, timing: HologTiming): number {
  return evaluateAnimFrames(
    timing.HologAnimType,
    elapsedCamp,
    timing.HologTransWait,
    timing.HologTransFrame,
  );
}

/** MaskTexA..D_Holo are SSM_Clamp_WorldGroupSettings; the CA_UI_CampColorCurve sampler is SSM_Wrap. */
export const HOLOGRAM_MASK_WRAP: THREE.Wrapping = THREE.ClampToEdgeWrapping;
export const HOLOGRAM_CURVE_WRAP: THREE.Wrapping = THREE.RepeatWrapping;

/**
 * Hard light (MB_UI_P_Hologram `_394.._396`) written as out = base * k + c, so it can be applied over
 * the finished frame with a multiply pass (k) and an additive pass (c). blend = 0.5 leaves the frame.
 */
export function hardLightTerms(blend: number): { k: number; c: number } {
  if (blend >= HALF) {
    return { k: 2 - blend * 2, c: blend * 2 - 1 };
  }
  return { k: blend * 2, c: 0 };
}
