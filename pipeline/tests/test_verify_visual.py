"""Tests for p3r.verify.visual (SSIM, 8-connected local SSIM region rule, INTER_AREA resize)."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
import pytest

from p3r.verify import visual


def _make_patterned_image(height: int = 120, width: int = 160) -> np.ndarray:
    """Create a deterministic patterned BGR image for SSIM testing."""
    yy, xx = np.mgrid[0:height, 0:width]
    b = ((xx * 3 + yy * 2) % 200 + 20).astype(np.uint8)
    g = ((xx * 2 + yy * 5) % 200 + 20).astype(np.uint8)
    r = ((xx * 5 + yy * 3) % 200 + 20).astype(np.uint8)
    return np.stack([b, g, r], axis=2)


def test_identical_images_pass_with_perfect_ssim() -> None:
    img = _make_patterned_image()
    res = visual.evaluate_frame_pair(img, img.copy())
    assert res["passed"] is True
    assert res["meanSsim"] == pytest.approx(1.0)
    assert res["maxBadRegionFrac"] == 0.0


def test_five_percent_noise_patch_fails_region_rule_even_when_mean_ssim_passes() -> None:
    # Flat-ish smooth gradient background so small noise patch drops local SSIM < 0.80
    # across a 5% connected patch while global mean SSIM stays >= 0.97.
    height, width = 200, 200
    gt = np.full((height, width, 3), 128, dtype=np.uint8)
    render = gt.copy()

    # 5% of 200x200 = 2000 pixels (e.g. 40x50 block)
    rng = np.random.default_rng(42)
    noise = rng.integers(-10, 11, size=(40, 50, 3), dtype=np.int16)
    render[80:120, 75:125] = np.clip(render[80:120, 75:125].astype(np.int16) + noise, 0, 255).astype(
        np.uint8
    )

    res = visual.evaluate_frame_pair(gt, render)
    assert res["meanSsim"] >= visual.SSIM_THRESHOLD
    assert res["maxBadRegionFrac"] > visual.MAX_BAD_REGION_FRAC
    assert res["passed"] is False


def test_low_mean_ssim_fails() -> None:
    gt = _make_patterned_image()
    render = np.full_like(gt, 10)
    res = visual.evaluate_frame_pair(gt, render)
    assert res["meanSsim"] < visual.SSIM_THRESHOLD
    assert res["passed"] is False


def test_area_resize_from_1080p_to_720p_matches_cv2_inter_area() -> None:
    rng = np.random.default_rng(7)
    render_1080p = rng.integers(0, 256, size=(1080, 1920, 3), dtype=np.uint8)
    expected_720p = cv2.resize(render_1080p, (1280, 720), interpolation=cv2.INTER_AREA)

    resized = visual.resize_to_match(render_1080p, (720, 1280))
    assert resized.shape == (720, 1280, 3)
    assert np.array_equal(resized, expected_720p)

    # Comparing 1080p render against exact INTER_AREA 720p ground truth must yield SSIM == 1.0
    res = visual.evaluate_frame_pair(expected_720p, render_1080p)
    assert res["meanSsim"] == pytest.approx(1.0)
    assert res["maxBadRegionFrac"] == 0.0
    assert res["passed"] is True


def test_verify_visual_preserves_other_screens_when_filtered(tmp_path: Path) -> None:
    frames_dir = tmp_path / "ground-truth" / "clip1" / "frames"
    renders_dir = tmp_path / "renders" / "clip1"
    report_path = tmp_path / "reports" / "visual" / "clip1.json"
    heatmaps_dir = tmp_path / "reports" / "visual" / "heatmaps" / "clip1"
    timeline_path = tmp_path / "timeline.json"

    frames_dir.mkdir(parents=True)
    renders_dir.mkdir(parents=True)

    img_root = _make_patterned_image(64, 64)
    img_skill = _make_patterned_image(64, 64)
    cv2.imwrite(str(frames_dir / "000005.png"), img_root)
    cv2.imwrite(str(renders_dir / "000005.png"), img_root)
    cv2.imwrite(str(frames_dir / "000015.png"), img_skill)
    cv2.imwrite(str(renders_dir / "000015.png"), np.zeros_like(img_skill))

    timeline_doc = {
        "footageId": "clip1",
        "fps": 60,
        "frameCount": 20,
        "segments": [
            {
                "start": 0,
                "end": 10,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [5],
                "events": [],
            },
            {
                "start": 10,
                "end": 20,
                "screenId": "skill",
                "subStateId": "skill.partySelect",
                "checkpoints": [15],
                "events": [],
            },
        ],
    }
    timeline_path.write_text(json.dumps(timeline_doc), encoding="utf-8")

    # Seed existing report with skill failure, then verify only root
    res_all = visual.verify_visual(
        "clip1",
        timeline_path=timeline_path,
        frames_dir=frames_dir,
        renders_dir=renders_dir,
        report_path=report_path,
        heatmaps_dir=heatmaps_dir,
    )
    assert res_all["passed"] is False
    assert (heatmaps_dir / "000005.png").is_file()
    assert (heatmaps_dir / "000015.png").is_file()

    res_root = visual.verify_visual(
        "clip1",
        screen_id="root",
        timeline_path=timeline_path,
        frames_dir=frames_dir,
        renders_dir=renders_dir,
        report_path=report_path,
        heatmaps_dir=heatmaps_dir,
    )
    assert res_root["passed"] is True
    saved = json.loads(report_path.read_text(encoding="utf-8"))
    assert "root" in saved["screens"]
    assert "skill" in saved["screens"]
    assert saved["screens"]["root"]["passed"] is True
    assert saved["screens"]["skill"]["passed"] is False
