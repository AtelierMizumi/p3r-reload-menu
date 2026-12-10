"""Tests for p3r.verify.region (per-region colour parity against reference footage)."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest

from p3r.verify import region

WHITE_BGR = (255, 255, 255)
# ShadowColor of MI_PC0051_F000_00_CaBaOp (#9BF6FF), stored as BGR.
FACE_CYAN_BGR = (0xFF, 0xF6, 0x9B)
FACE_HUE = (165.0, 205.0)
FACE_SAT = (0.1, 0.7)
FACE_VALUE_MIN = 0.75


def _two_tone(height: int, width: int, cyan_rows: int) -> np.ndarray:
    img = np.empty((height, width, 3), dtype=np.uint8)
    img[:] = WHITE_BGR
    img[:cyan_rows] = FACE_CYAN_BGR
    return img


def test_hue_share_counts_only_bright_cyan() -> None:
    img = _two_tone(100, 100, cyan_rows=50)
    share = region.hue_share(img, (0, 0, 100, 100), FACE_HUE, FACE_SAT, FACE_VALUE_MIN)
    assert share == pytest.approx(0.5, abs=0.01)


def test_hue_share_ignores_dark_and_saturated_pixels() -> None:
    img = _two_tone(100, 100, cyan_rows=50)
    img[50:75] = (40, 40, 40)  # dark hair: below value_min, not counted at all
    img[:25] = (255, 200, 0)  # saturated blue (s = 1.0): outside sat band, not counted
    share = region.hue_share(img, (0, 0, 100, 100), FACE_HUE, FACE_SAT, FACE_VALUE_MIN)
    # 25 rows cyan, 25 rows white remain in the denominator.
    assert share == pytest.approx(0.5, abs=0.01)


def test_hue_share_is_zero_without_bright_pixels() -> None:
    img = np.zeros((10, 10, 3), dtype=np.uint8)
    assert region.hue_share(img, (0, 0, 10, 10), FACE_HUE, FACE_SAT, FACE_VALUE_MIN) == 0.0


def test_mean_lab_delta_zero_for_identical() -> None:
    img = _two_tone(40, 40, cyan_rows=10)
    assert region.mean_lab_delta(img, img.copy(), (0, 0, 40, 40)) == pytest.approx(0.0, abs=1e-6)


def test_mean_lab_delta_grows_with_colour_difference() -> None:
    white = _two_tone(40, 40, cyan_rows=0)
    cyan = _two_tone(40, 40, cyan_rows=40)
    assert region.mean_lab_delta(white, cyan, (0, 0, 40, 40)) > 10.0


def _write(path: Path, img: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    assert cv2.imwrite(str(path), img)


def test_evaluate_regions_flags_fail_below_target(tmp_path: Path) -> None:
    frames_dir = tmp_path / "ground-truth" / "clip1" / "frames"
    renders_dir = tmp_path / "renders" / "clip1"
    # Footage at reference size (200x100); render at 1.5x, as the 1080p harness renders vs 720p footage.
    _write(frames_dir / "000250.png", _two_tone(100, 200, cyan_rows=13))
    _write(renders_dir / "000250.png", _two_tone(150, 300, cyan_rows=3))
    regions = [
        {
            "id": "face",
            "screen": "root",
            "frame": 250,
            "box": [0, 0, 200, 100],
            "metric": "hueShare",
            "hueDeg": list(FACE_HUE),
            "sat": list(FACE_SAT),
            "valueMin": FACE_VALUE_MIN,
            "target": {"min": 0.108, "max": 0.146},
        }
    ]
    results = region.evaluate_regions(
        "clip1",
        regions,
        ref_size=(200, 100),
        frames_dir=frames_dir,
        renders_dir=renders_dir,
    )
    assert len(results) == 1
    res = results[0]
    assert res.id == "face"
    assert res.frame == 250
    assert res.metric == "hueShare"
    assert res.footage == pytest.approx(0.13, abs=0.01)
    assert res.render == pytest.approx(0.02, abs=0.01)
    assert res.passed is False


def test_evaluate_regions_mean_lab_delta_passes_within_max(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    renders_dir = tmp_path / "renders"
    _write(frames_dir / "000200.png", _two_tone(100, 200, cyan_rows=0))
    _write(renders_dir / "000200.png", _two_tone(100, 200, cyan_rows=0))
    regions = [
        {
            "id": "bg",
            "screen": "root",
            "frame": 200,
            "box": [0, 0, 200, 100],
            "metric": "meanLabDelta",
            "target": {"max": 8},
        }
    ]
    (res,) = region.evaluate_regions(
        "clip1", regions, ref_size=(200, 100), frames_dir=frames_dir, renders_dir=renders_dir
    )
    assert res.footage is None
    assert res.render == pytest.approx(0.0, abs=1e-6)
    assert res.passed is True


def test_evaluate_regions_rejects_unknown_metric(tmp_path: Path) -> None:
    _write(tmp_path / "f" / "000001.png", _two_tone(10, 10, 0))
    _write(tmp_path / "r" / "000001.png", _two_tone(10, 10, 0))
    bad = [{"id": "x", "screen": "root", "frame": 1, "box": [0, 0, 10, 10], "metric": "ssim", "target": {}}]
    with pytest.raises(ValueError, match="ssim"):
        region.evaluate_regions(
            "clip1", bad, ref_size=(10, 10), frames_dir=tmp_path / "f", renders_dir=tmp_path / "r"
        )


def test_load_regions_filters_by_screen(tmp_path: Path) -> None:
    doc = tmp_path / "regions.json"
    doc.write_text(
        '{"footageId":"clip1","refSize":[200,100],"regions":['
        '{"id":"a","screen":"root","frame":1,"box":[0,0,1,1],"metric":"meanLabDelta","target":{"max":1}},'
        '{"id":"b","screen":"skill","frame":2,"box":[0,0,1,1],"metric":"meanLabDelta","target":{"max":1}}]}',
        encoding="utf-8",
    )
    spec = region.load_regions(doc, screen_id="skill")
    assert spec.footage_id == "clip1"
    assert spec.ref_size == (200, 100)
    assert [r["id"] for r in spec.regions] == ["b"]


def test_repo_parity_regions_file_is_valid() -> None:
    spec = region.load_regions(region.default_regions_path())
    ids = [r["id"] for r in spec.regions]
    assert {"root-face-f250", "root-face-f200", "root-backdrop-f250"} <= set(ids)
    assert len(ids) == len(set(ids))
    for r in spec.regions:
        x0, y0, x1, y1 = r["box"]
        assert 0 <= x0 < x1 <= spec.ref_size[0]
        assert 0 <= y0 < y1 <= spec.ref_size[1]
        assert r["metric"] in region.METRICS


def test_cli_region_prints_table_and_exits_1_on_fail(tmp_path: Path) -> None:
    from typer.testing import CliRunner

    from p3r.cli import app

    _write(tmp_path / "ground-truth" / "clip1" / "frames" / "000250.png", _two_tone(100, 200, 13))
    _write(tmp_path / "renders" / "clip1" / "000250.png", _two_tone(100, 200, 3))
    doc = tmp_path / "regions.json"
    doc.write_text(
        '{"footageId":"clip1","refSize":[200,100],"regions":[{"id":"face","screen":"root","frame":250,'
        '"box":[0,0,200,100],"metric":"hueShare","hueDeg":[165,205],"sat":[0.1,0.7],"valueMin":0.75,'
        '"target":{"min":0.108,"max":0.146}}]}',
        encoding="utf-8",
    )
    result = CliRunner().invoke(
        app,
        ["verify", "region", "--screen", "root", "--regions", str(doc), "--extract-dir", str(tmp_path)],
    )
    assert result.exit_code == 1, result.output
    assert "face" in result.output
    assert "FAIL" in result.output
    assert "0.130" in result.output  # footage value is reported next to the render value


SHARD_BGR = (125, 6, 82)  # purple hologram shard over black type, footage f250
SHARD_HUE = (260.0, 345.0)


def _shards(height: int, width: int, x0: int, x1: int) -> np.ndarray:
    img = np.zeros((height, width, 3), dtype=np.uint8)
    img[20:40, x0:x1] = SHARD_BGR
    return img


def test_mask_iou_is_one_for_identical_shards() -> None:
    img = _shards(60, 100, 10, 30)
    box = (0, 0, 100, 60)
    assert region.mask_iou(img, img, box, SHARD_HUE, 0.3, 0.15) == pytest.approx(1.0)


def test_mask_iou_halves_when_shard_moves_half_its_width() -> None:
    a = _shards(60, 100, 10, 30)
    b = _shards(60, 100, 20, 40)
    box = (0, 0, 100, 60)
    # intersection 10 cols, union 30 cols
    assert region.mask_iou(a, b, box, SHARD_HUE, 0.3, 0.15) == pytest.approx(1 / 3)


def test_mask_iou_is_zero_when_render_has_no_shards() -> None:
    a = _shards(60, 100, 10, 30)
    b = np.zeros_like(a)
    assert region.mask_iou(a, b, (0, 0, 100, 60), SHARD_HUE, 0.3, 0.15) == 0.0


def test_evaluate_regions_mask_iou(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    renders_dir = tmp_path / "renders"
    _write(frames_dir / "000250.png", _shards(60, 100, 10, 30))
    _write(renders_dir / "000250.png", np.zeros((60, 100, 3), dtype=np.uint8))
    regions = [
        {
            "id": "shards",
            "screen": "root",
            "frame": 250,
            "box": [0, 0, 100, 60],
            "metric": "maskIoU",
            "hueDeg": [260, 345],
            "satMin": 0.3,
            "valueMin": 0.15,
            "target": {"min": 0.5},
        }
    ]
    (res,) = region.evaluate_regions(
        "clip1", regions, ref_size=(100, 60), frames_dir=frames_dir, renders_dir=renders_dir
    )
    assert res.footage is None
    assert res.render == 0.0
    assert res.passed is False
