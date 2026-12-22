"""Tests for p3r.verify.motion (per-frame lag of rendered motion against footage)."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import pytest

from p3r.verify import motion


def _bar(position: int) -> np.ndarray:
    img = np.full((90, 160, 3), 20, dtype=np.uint8)
    img[:, : max(0, position)] = 230
    return img


def _sequence(shift: int = 0, *, start: int = 0, end: int = 40) -> dict[int, np.ndarray]:
    """A bar that grows 6 px per frame from frame 10 to 30, `shift` frames late."""
    return {f: _bar(6 * min(max(f - shift - 10, 0), 20)) for f in range(start, end + 1)}


def test_identical_motion_has_no_lag() -> None:
    result = motion.compare_motion(_sequence(), _sequence(), 5, 35)
    assert result["movingFrames"] >= 18
    assert result["medianLag"] == 0
    assert result["maxAbsLag"] == 0
    assert result["passed"] is True


@pytest.mark.parametrize("shift", [3, -3])
def test_shifted_motion_reports_signed_lag_and_fails(shift: int) -> None:
    result = motion.compare_motion(_sequence(), _sequence(shift), 5, 35)
    assert result["medianLag"] == shift
    assert result["passed"] is False


def test_one_frame_shift_is_within_tolerance() -> None:
    assert motion.compare_motion(_sequence(), _sequence(1), 5, 35)["passed"] is True


def test_repeated_footage_frames_are_skipped_not_counted_as_lag() -> None:
    footage = _sequence()
    footage[17] = footage[16].copy()
    footage[18] = footage[16].copy()
    result = motion.compare_motion(footage, _sequence(), 5, 35)
    assert result["heldFrames"] == [17, 18]
    assert all(row["frame"] not in (17, 18) for row in result["frames"])
    assert result["maxAbsLag"] == 0


def test_wrong_speed_fails_even_when_start_matches() -> None:
    fast = {f: _bar(6 * min(max(2 * (f - 10), 0), 20)) for f in range(0, 41)}
    result = motion.compare_motion(_sequence(), fast, 5, 35)
    assert result["maxAbsLag"] > 1
    assert result["passed"] is False


def test_still_footage_is_an_error_not_a_pass() -> None:
    still = {f: _bar(40) for f in range(0, 41)}
    result = motion.compare_motion(still, still, 5, 35)
    assert result["movingFrames"] == 0
    assert result["passed"] is False


def test_different_pictures_are_unmatched_and_fail() -> None:
    noise = {f: np.full((90, 160, 3), 128, dtype=np.uint8) for f in range(0, 41)}
    result = motion.compare_motion(_sequence(), noise, 5, 35)
    assert result["unmatchedFrames"]
    assert result["passed"] is False


def test_verify_motion_reads_windows_and_writes_report(tmp_path: Path) -> None:
    gt, rd = tmp_path / "gt", tmp_path / "rd"
    for folder, seq in ((gt, _sequence()), (rd, _sequence(4))):
        folder.mkdir()
        for f, img in seq.items():
            cv2.imwrite(str(folder / f"{f:06d}.png"), img)
    windows = tmp_path / "windows.json"
    windows.write_text(
        json.dumps({"footageId": "clip", "windows": [{"id": "w", "change": 10, "from": 5, "to": 35}]}),
        encoding="utf-8",
    )
    report = tmp_path / "out" / "motion.json"
    summary = motion.verify_motion(windows_path=windows, frames_dir=gt, renders_dir=rd, report_path=report)
    assert summary["passed"] is False
    assert summary["windows"]["w"]["medianLag"] == 4
    assert json.loads(report.read_text(encoding="utf-8")) == summary


def test_missing_render_is_reported(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        motion.load_frames(tmp_path, 0, 1)
