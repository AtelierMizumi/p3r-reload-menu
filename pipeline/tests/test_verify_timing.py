"""Tests for p3r.verify.timing (animation onset detection within +-1 frame tolerance)."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np

from p3r.verify import timing


def _write_onset_sequence(
    out_dir: Path,
    *,
    start: int,
    end: int,
    onset_frame: int,
    roi: tuple[int, int, int, int] = (20, 20, 40, 40),
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    x, y, w, h = roi
    for f in range(start, end + 1):
        img = np.full((100, 100, 3), 25, dtype=np.uint8)
        if f >= onset_frame:
            img[y : y + h, x : x + w] = 220
        cv2.imwrite(str(out_dir / f"{f:06d}.png"), img)


def _setup_timing_case(
    tmp_path: Path,
    *,
    footage_onset: int,
    render_onset: int,
) -> dict:
    frames_dir = tmp_path / "ground-truth" / "clip1" / "frames"
    renders_dir = tmp_path / "renders" / "clip1"
    timeline_path = tmp_path / "timeline.json"
    cal_path = tmp_path / "onset-calibration.json"
    report_path = tmp_path / "reports" / "visual" / "clip1-timing.json"

    roi = (20, 20, 40, 40)
    _write_onset_sequence(frames_dir, start=7, end=15, onset_frame=footage_onset, roi=roi)
    _write_onset_sequence(renders_dir, start=7, end=15, onset_frame=render_onset, roi=roi)

    timeline_doc = {
        "footageId": "clip1",
        "fps": 60,
        "frameCount": 20,
        "segments": [
            {
                "start": 0,
                "end": 20,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [15],
                "events": [{"frame": 10, "type": "anim-onset", "value": "root.enter"}],
            }
        ],
    }
    timeline_path.write_text(json.dumps(timeline_doc), encoding="utf-8")

    cal_doc = {
        "id": "onset-calibration",
        "footageId": "clip1",
        "frames": [7, 15],
        "windowRadius": 3,
        "threshold": 2.0,
        "defaultRoi": list(roi),
    }
    cal_path.write_text(json.dumps(cal_doc), encoding="utf-8")

    return timing.verify_timing(
        "clip1",
        timeline_path=timeline_path,
        calibration_path=cal_path,
        frames_dir=frames_dir,
        renders_dir=renders_dir,
        report_path=report_path,
    )


def test_onset_shifted_by_two_frames_fails(tmp_path: Path) -> None:
    res = _setup_timing_case(tmp_path, footage_onset=10, render_onset=12)
    assert res["passed"] is False
    ev = res["screens"]["root"]["events"][0]
    assert ev["footageOnset"] == 10
    assert ev["renderOnset"] == 12
    assert ev["deltaFrames"] == 2
    assert ev["passed"] is False


def test_onset_shifted_by_one_frame_passes(tmp_path: Path) -> None:
    res = _setup_timing_case(tmp_path, footage_onset=10, render_onset=11)
    assert res["passed"] is True
    ev = res["screens"]["root"]["events"][0]
    assert ev["footageOnset"] == 10
    assert ev["renderOnset"] == 11
    assert ev["deltaFrames"] == 1
    assert ev["passed"] is True
