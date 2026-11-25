import { measurements } from '../../generated';

export type EOneAnimType =
  | 'Linear'
  | 'CurveUp1'
  | 'CurveUp2'
  | 'CurveUp3'
  | 'CurveDown1'
  | 'CurveDown2'
  | 'CurveDown3'
  | 'EaseInOut'
  | 'EaseOut1'
  | 'EaseOut2'
  | 'EaseOut3'
  | 'Sin180';

interface MeasurementFit {
  readonly model: string;
  readonly params: Record<string, unknown>;
}

interface MeasurementEntry {
  readonly animType: string;
  readonly fit: MeasurementFit;
}

const ANIM_MEASUREMENT_ID: Record<EOneAnimType, string> = {
  Linear: 'anim-linear',
  CurveUp1: 'anim-curveup1',
  CurveUp2: 'anim-curveup2',
  CurveUp3: 'anim-curveup3',
  CurveDown1: 'anim-curvedown1',
  CurveDown2: 'anim-curvedown2',
  CurveDown3: 'anim-curvedown2',
  EaseInOut: 'anim-easeinout',
  EaseOut1: 'anim-easeout1',
  EaseOut2: 'anim-easeout1',
  EaseOut3: 'anim-easeout1',
  Sin180: 'anim-sin180',
};

function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

function evalPowerK(t: number, k: number, direction: string): number {
  if (direction === 'in') {
    return Math.pow(t, k);
  }
  return 1 - Math.pow(1 - t, k);
}

function evalPiecewiseBezier(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

function evalHermite(t: number, m0: number, m1: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  const h10 = t3 - 2 * t2 + t;
  const h01 = 3 * t2 - 2 * t3;
  const h11 = t3 - t2;
  return clamp01(h01 + h10 * m0 + h11 * m1);
}

/** Normalize a UE enum string like 'EOneAnimType::CurveUp2' to 'CurveUp2'. */
export function normalizeAnimType(raw: string): EOneAnimType {
  const clean = raw.startsWith('EOneAnimType::') ? raw.slice('EOneAnimType::'.length) : raw;
  if (clean in ANIM_MEASUREMENT_ID) {
    return clean as EOneAnimType;
  }
  return 'Linear';
}

/** Evaluate a measured EOneAnimType curve at normalized progress t in [0, 1]. */
export function evaluateEasing(animTypeRaw: string, progress: number): number {
  const t = clamp01(progress);
  const animType = normalizeAnimType(animTypeRaw);
  const measId = ANIM_MEASUREMENT_ID[animType];
  const entry = measurements[measId] as MeasurementEntry | undefined;
  if (!entry?.fit) {
    return t;
  }

  const { model, params } = entry.fit;
  switch (model) {
    case 'linear':
      return t;
    case 'power-k': {
      const k = typeof params.k === 'number' ? params.k : 1;
      const dir = typeof params.direction === 'string' ? params.direction : 'out';
      return clamp01(evalPowerK(t, k, dir));
    }
    case 'piecewise-bezier': {
      const p1 = typeof params.p1 === 'number' ? params.p1 : 0;
      const p2 = typeof params.p2 === 'number' ? params.p2 : 1;
      return clamp01(evalPiecewiseBezier(t, p1, p2));
    }
    case 'hermite': {
      const m0 = typeof params.m0 === 'number' ? params.m0 : 1;
      const m1 = typeof params.m1 === 'number' ? params.m1 : 1;
      return evalHermite(t, m0, m1);
    }
    case 'sin-180':
      return Math.max(0, Math.sin(Math.PI * t));
    case 'cubic-out':
      return 1 - Math.pow(1 - t, 3);
    case 'cubic-in':
      return Math.pow(t, 3);
    default:
      return t;
  }
}

/** Evaluate an animation curve given elapsed frames, delay wait frames, and duration frames. */
export function evaluateAnimFrames(
  animTypeRaw: string,
  elapsedFrames: number,
  waitFrames: number,
  durationFrames: number,
): number {
  const active = elapsedFrames - waitFrames;
  if (active <= 0) return 0;
  if (durationFrames <= 0 || active >= durationFrames) return 1;
  return evaluateEasing(animTypeRaw, active / durationFrames);
}
