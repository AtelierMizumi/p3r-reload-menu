"""Short-transient psychoacoustic DSP loudness verification for decoded P3R UI SFX cues.

Implements ITU-R BS.1770-4 Annex 1 K-weighting, IEC 61672-1 A-weighting,
4x oversampled True Peak, 2-5 kHz ear-canal resonance band energy, and
max sliding 50 ms / 100 ms short-window loudness to prevent silence-tail
dilution on sub-400 ms UI transients.
"""

from __future__ import annotations

import json
import math
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy import signal

from p3r import footage

SAMPLE_RATE = 48000

HOVER_CUE_NAMES = frozenset({
    "0000_Sys_Cursor",
    "0507_Sys_Mail_Cursor",
    "0601_Shop_Cursor_Weapon",
    "0607_Velvet_Tarot_Cursor",
    "0019_A_Event_Choices_Cursor",
})

ACTION_CUE_NAMES = frozenset({
    "0001_ok_1",
    "0014_ok_2",
    "0002_cancel",
    "0005_page",
    "0028_Sys_Configue_Switch",
    "0003_camp_open",
    "0004_camp_close",
})

HOVER_RANGE = (-27.0, -25.0)
HOVER_BAND_MAX_DB = -33.0
ACTION_RANGE = (-24.5, -21.5)
DEFAULT_RANGE = (-24.5, -20.5)
MAX_TRUE_PEAK_DBTP = -1.5


@dataclass(frozen=True)
class CueLoudnessResult:
    stem: str
    tier: str
    duration_ms: float
    raw_peak_dbfs: float
    raw_tp_dbtp: float
    raw_k50_lufs: float
    raw_a100_lufs: float
    raw_band_2_5k_db: float
    gain: float
    gain_db: float
    eff_k50_lufs: float
    eff_a100_lufs: float
    eff_band_2_5k_db: float
    eff_tp_dbtp: float
    passed: bool
    reasons: tuple[str, ...]


def _k_weighting_biquads(sr: int = SAMPLE_RATE) -> tuple[tuple[np.ndarray, np.ndarray], tuple[np.ndarray, np.ndarray]]:
    f0 = 1681.974450955533
    gain_db = 3.999843853973347
    q = 0.7071752369554196
    k = math.tan(math.pi * f0 / sr)
    vh = 10.0 ** (gain_db / 20.0)
    vb = vh ** 0.4996667741545416
    a0 = 1.0 + k / q + k * k
    b_hs = np.array([(vh + vb * k / q + k * k), 2.0 * (k * k - vh), (vh - vb * k / q + k * k)]) / a0
    a_hs = np.array([1.0, 2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0])

    f0_hp = 38.13547087602444
    q_hp = 0.5003270373238773
    k_hp = math.tan(math.pi * f0_hp / sr)
    a0_hp = 1.0 + k_hp / q_hp + k_hp * k_hp
    b_hp = np.array([1.0, -2.0, 1.0]) / a0_hp
    a_hp = np.array([1.0, 2.0 * (k_hp * k_hp - 1.0) / a0_hp, (1.0 - k_hp / q_hp + k_hp * k_hp) / a0_hp])
    return (b_hs, a_hs), (b_hp, a_hp)


def _a_weighting_biquad(sr: int = SAMPLE_RATE) -> tuple[np.ndarray, np.ndarray]:
    f1, f2, f3, f4, a1000 = 20.598997, 107.65265, 737.86223, 12194.217, 1.9997
    nums = [(2.0 * math.pi * f4) ** 2 * (10.0 ** (a1000 / 20.0)), 0.0, 0.0, 0.0, 0.0]
    dens = np.polymul(
        np.polymul(
            [1.0, 4.0 * math.pi * f4, (2.0 * math.pi * f4) ** 2],
            [1.0, 4.0 * math.pi * f1, (2.0 * math.pi * f1) ** 2],
        ),
        np.polymul([1.0, 2.0 * math.pi * f3], [1.0, 2.0 * math.pi * f2]),
    )
    return signal.bilinear(nums, dens, fs=sr)


def _max_window_db(pwr: np.ndarray, ms: float, sr: int = SAMPLE_RATE, offset: float = -0.691) -> float:
    n = len(pwr)
    w = min(n, max(1, int(ms / 1000.0 * sr)))
    csum = np.cumsum(np.insert(pwr, 0, 0.0))
    means = (csum[w:] - csum[:-w]) / w
    return offset + 10.0 * math.log10(max(float(np.max(means)), 1e-12))


def decode_audio_f32(path: Path, sr: int = SAMPLE_RATE) -> np.ndarray:
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ar", str(sr), "-ac", "2", "-f", "f32le", "-"]
    )
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)


def measure_cue_dsp(path: Path) -> dict[str, float]:
    audio = decode_audio_f32(path, SAMPLE_RATE)
    n = len(audio)
    if n == 0:
        raise RuntimeError(f"Empty audio file: {path}")
    dur_ms = n / SAMPLE_RATE * 1000.0
    peak_dbfs = 20.0 * math.log10(max(float(np.max(np.abs(audio))), 1e-12))
    up = signal.resample_poly(audio, 4, 1, axis=0)
    tp_dbtp = 20.0 * math.log10(max(float(np.max(np.abs(up))), 1e-12))

    (b1, a1), (b2, a2) = _k_weighting_biquads(SAMPLE_RATE)
    kw = signal.lfilter(b2, a2, signal.lfilter(b1, a1, audio, axis=0), axis=0)
    kw_pwr = np.sum(kw ** 2, axis=1)

    ba, aa = _a_weighting_biquad(SAMPLE_RATE)
    aw = signal.lfilter(ba, aa, audio, axis=0)
    aw_pwr = np.sum(aw ** 2, axis=1)

    sos_bp = signal.butter(4, [2000, 5000], btype="bandpass", fs=SAMPLE_RATE, output="sos")
    bp = signal.sosfilt(sos_bp, audio, axis=0)
    bp_pwr = np.sum(bp ** 2, axis=1)

    return {
        "durationMs": dur_ms,
        "peakDbfs": peak_dbfs,
        "truePeakDbtp": tp_dbtp,
        "k50Lufs": _max_window_db(kw_pwr, 50.0),
        "a100Lufs": _max_window_db(aw_pwr, 100.0),
        "band2_5kDb": _max_window_db(bp_pwr, 100.0, offset=0.0),
    }


def _cue_tier(stem: str) -> str:
    if stem in HOVER_CUE_NAMES:
        return "hover"
    if stem in ACTION_CUE_NAMES:
        return "action"
    return "heavy"


def _load_gains(gains_path: Path | None) -> dict[str, float]:
    path = gains_path or (footage.repo_root() / "data" / "measurements" / "audio-gains.json")
    if not path.is_file():
        return {}
    doc = json.loads(path.read_text(encoding="utf-8"))
    cues = doc.get("cues", {})
    out: dict[str, float] = {}
    for key, val in cues.items():
        if isinstance(val, dict) and isinstance(val.get("gain"), (int, float)):
            out[str(key)] = float(val["gain"])
    return out


def verify_audio_loudness(
    *,
    extract_dir: Path | None = None,
    gains_path: Path | None = None,
) -> dict[str, Any]:
    ed = footage.resolve_extract_dir(extract_dir)
    cues_dir = ed / "audio" / "cues"
    if not cues_dir.is_dir():
        raise FileNotFoundError(f"Decoded cues directory missing: {cues_dir}")

    ogg_files = sorted(cues_dir.glob("*.ogg"))
    if not ogg_files:
        raise FileNotFoundError(f"No .ogg cue files found in {cues_dir}")

    gains = _load_gains(gains_path)
    results: list[CueLoudnessResult] = []

    for ogg in ogg_files:
        stem = ogg.stem
        tier = _cue_tier(stem)
        m = measure_cue_dsp(ogg)
        cue_id = stem.split("_", 1)[0].lstrip("0") or "0"
        gain = gains.get(stem, gains.get(cue_id, 1.0))
        gain_db = 20.0 * math.log10(max(gain, 1e-12))

        eff_k50 = m["k50Lufs"] + gain_db
        eff_a100 = m["a100Lufs"] + gain_db
        eff_band = m["band2_5kDb"] + gain_db
        eff_tp = m["truePeakDbtp"] + gain_db

        reasons: list[str] = []
        lo, hi = (
            HOVER_RANGE if tier == "hover" else ACTION_RANGE if tier == "action" else DEFAULT_RANGE
        )
        if not (lo <= eff_k50 <= hi):
            reasons.append(f"eff_k50={eff_k50:.2f} outside [{lo}, {hi}]")
        if tier == "hover" and eff_band > HOVER_BAND_MAX_DB:
            reasons.append(f"eff_2_5k={eff_band:.2f} > {HOVER_BAND_MAX_DB}")
        if eff_tp > MAX_TRUE_PEAK_DBTP:
            reasons.append(f"eff_tp={eff_tp:.2f} > {MAX_TRUE_PEAK_DBTP}")

        results.append(
            CueLoudnessResult(
                stem=stem,
                tier=tier,
                duration_ms=m["durationMs"],
                raw_peak_dbfs=m["peakDbfs"],
                raw_tp_dbtp=m["truePeakDbtp"],
                raw_k50_lufs=m["k50Lufs"],
                raw_a100_lufs=m["a100Lufs"],
                raw_band_2_5k_db=m["band2_5kDb"],
                gain=gain,
                gain_db=gain_db,
                eff_k50_lufs=eff_k50,
                eff_a100_lufs=eff_a100,
                eff_band_2_5k_db=eff_band,
                eff_tp_dbtp=eff_tp,
                passed=len(reasons) == 0,
                reasons=tuple(reasons),
            )
        )

    failed = [r for r in results if not r.passed]
    report_dir = ed / "reports" / "audio"
    report_dir.mkdir(parents=True, exist_ok=True)
    report_path = report_dir / "loudness.json"
    report_doc = {
        "cueCount": len(results),
        "failedCount": len(failed),
        "passed": len(failed) == 0,
        "cues": [
            {
                "stem": r.stem,
                "tier": r.tier,
                "durationMs": round(r.duration_ms, 2),
                "rawK50Lufs": round(r.raw_k50_lufs, 3),
                "rawBand2_5kDb": round(r.raw_band_2_5k_db, 3),
                "rawTruePeakDbtp": round(r.raw_tp_dbtp, 3),
                "gain": round(r.gain, 6),
                "gainDb": round(r.gain_db, 3),
                "effK50Lufs": round(r.eff_k50_lufs, 3),
                "effA100Lufs": round(r.eff_a100_lufs, 3),
                "effBand2_5kDb": round(r.eff_band_2_5k_db, 3),
                "effTruePeakDbtp": round(r.eff_tp_dbtp, 3),
                "passed": r.passed,
                "reasons": list(r.reasons),
            }
            for r in results
        ],
    }
    report_path.write_text(f"{json.dumps(report_doc, indent=2)}\n", encoding="utf-8")

    return {
        "passed": len(failed) == 0,
        "cueCount": len(results),
        "passedCount": len(results) - len(failed),
        "failedCount": len(failed),
        "failures": failed,
        "results": results,
        "reportPath": str(report_path),
    }
