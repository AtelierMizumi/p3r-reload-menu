"""Frame-by-frame motion check of a rendered transition against reference footage.

`verify timing` only sees when motion starts. This module asks, for every footage frame of a transition, which rendered
frame looks most like it. The offset is the lag in frames (positive: the render is late). Footage repeats frames when
the capture stutters; repeated frames carry no timing and are skipped.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from p3r import footage, timeline
from p3r.verify import visual

WORK_SIZE = (320, 180)
MAX_LAG = 8
#: Mean abs change (0..255) at or below which a footage frame repeats the one before it.
HELD_CHANGE = 0.15
#: A frame can only be placed in time when the footage around it changes by at least this much.
MOVING_CHANGE = 2.0
TOLERANCE_FRAMES = 1
#: Lags whose difference is within this factor of the best one look the same; the smallest of them is reported.
SAME_LOOK = 1.05
#: Best difference above which the two pictures differ too much, at any lag, to be placed in time.
UNMATCHED_DIFF = 25.0
#: Largest share of moving frames that may stay unplaced.
MAX_UNMATCHED_SHARE = 0.25
#: Share of moving frames that must be within tolerance.
REQUIRED_SHARE = 0.9


def default_windows_path() -> Path:
    """Return data/motion-windows.json."""
    return timeline.repo_root() / "data" / "motion-windows.json"


def load_frames(
    folder: Path, start: int, end: int, size: tuple[int, int] = WORK_SIZE
) -> dict[int, np.ndarray]:
    """Load frames start..end (inclusive) resized to `size`."""
    frames: dict[int, np.ndarray] = {}
    for f in range(start, end + 1):
        path = folder / f"{f:06d}.png"
        img = cv2.imread(str(path), cv2.IMREAD_COLOR) if path.is_file() else None
        if img is None:
            raise FileNotFoundError(f"Frame not found or unreadable: {path}")
        frames[f] = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
    return frames


def _diff(a: np.ndarray, b: np.ndarray) -> float:
    return float(cv2.absdiff(a, b).mean())


def compare_motion(
    reference: dict[int, np.ndarray],
    render: dict[int, np.ndarray],
    start: int,
    end: int,
) -> dict[str, Any]:
    """Place every moving, non-repeated reference frame on the render's time axis."""
    changes = {f: _diff(reference[f], reference[f - 1]) for f in range(start + 1, end + 1)}

    def moves(frames: range) -> bool:
        return any(changes.get(g, 0.0) > HELD_CHANGE for g in frames)

    held: list[int] = []
    unmatched: list[int] = []
    rows: list[dict[str, Any]] = []
    for f in range(start + 1, end + 1):
        if changes[f] <= HELD_CHANGE:
            if moves(range(f - 3, f)) and moves(range(f + 1, f + 4)):
                held.append(f)
            continue
        around = [
            _diff(reference[f], reference[g]) for g in (f - 2, f + 2) if start <= g <= end
        ]
        if min(around) < MOVING_CHANGE:
            continue
        costs = {
            k: _diff(reference[f], render[f + k])
            for k in range(-MAX_LAG, MAX_LAG + 1)
            if f + k in render
        }
        best = min(costs.values())
        if best > UNMATCHED_DIFF:
            unmatched.append(f)
            continue
        lag = min((k for k in costs if costs[k] <= best * SAME_LOOK), key=lambda k: (abs(k), costs[k]))
        rows.append(
            {
                "frame": f,
                "lag": lag,
                "diffAtFrame": round(costs[0], 3),
                "diffAtLag": round(costs[lag], 3),
            }
        )
    lags = [int(r["lag"]) for r in rows]
    within = sum(abs(lag) <= TOLERANCE_FRAMES for lag in lags)
    share = within / len(lags) if lags else 0.0
    return {
        "movingFrames": len(lags) + len(unmatched),
        "unmatchedFrames": unmatched,
        "heldFrames": held,
        "medianLag": float(np.median(lags)) if lags else None,
        "maxAbsLag": max((abs(lag) for lag in lags), default=None),
        "shareWithinTolerance": round(share, 3),
        "passed": bool(lags)
        and share >= REQUIRED_SHARE
        and len(unmatched) <= MAX_UNMATCHED_SHARE * (len(lags) + len(unmatched)),
        "frames": rows,
    }


def write_video(
    frames_dir: Path, renders_dir: Path, start: int, end: int, out_path: Path, *, slow: int = 8
) -> None:
    """Write footage (left) next to the render (right): twice at 60 fps, then once `slow` times slower."""
    size = (960, 540)
    left, right = load_frames(frames_dir, start, end, size), load_frames(renders_dir, start, end, size)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "1920x540"]
    cmd += ["-r", "60", "-i", "-", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p"]
    cmd += ["-movflags", "+faststart", str(out_path)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin is not None
    for repeat in (1, 1, slow):
        for f in range(start, end + 1):
            pair = np.hstack([left[f], right[f]])
            for x, label in ((12, f"GAME {f}"), (972, "MENU")):
                cv2.putText(pair, label, (x, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 5)
                cv2.putText(pair, label, (x, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
            for _ in range(repeat + (30 if f == end else 0)):
                proc.stdin.write(pair.tobytes())
    proc.stdin.close()
    if proc.wait() != 0:
        raise RuntimeError(f"ffmpeg failed for {out_path}")


def verify_motion(
    *,
    window_id: str | None = None,
    windows_path: Path | None = None,
    frames_dir: Path | None = None,
    renders_dir: Path | None = None,
    report_path: Path | None = None,
    video_dir: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Compare every configured window and write a JSON report."""
    doc = json.loads((windows_path or default_windows_path()).read_text(encoding="utf-8"))
    footage_id = str(doc["footageId"])
    if frames_dir is None:
        frames_dir = (
            footage.resolve_extract_dir(extract_dir) / "ground-truth" / footage_id / "frames"
        )
    if renders_dir is None:
        renders_dir = visual.default_renders_dir(f"{footage_id}-motion", extract_dir=extract_dir)
    if report_path is None:
        report_path = (
            visual.default_visual_reports_dir(extract_dir=extract_dir) / f"{footage_id}-motion.json"
        )
    windows = [w for w in doc["windows"] if window_id is None or w["id"] == window_id]
    if not windows:
        raise ValueError(f"No motion window {window_id!r}")
    results: dict[str, Any] = {}
    for win in windows:
        start, end = int(win["from"]), int(win["to"])
        results[win["id"]] = compare_motion(
            load_frames(frames_dir, start, end), load_frames(renders_dir, start, end), start, end
        )
        if video_dir is not None:
            write_video(frames_dir, renders_dir, start, end, video_dir / f"{win['id']}.mp4")
    summary = {
        "footageId": footage_id,
        "toleranceFrames": TOLERANCE_FRAMES,
        "requiredShare": REQUIRED_SHARE,
        "passed": all(r["passed"] for r in results.values()),
        "windows": results,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return summary
