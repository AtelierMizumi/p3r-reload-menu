"""Tests for p3r.timeline schema validation, segment coverage, events, and still checkpoints."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import jsonschema
import numpy as np
import pytest

from p3r import footage, timeline

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "timeline.schema.json"
TIMELINE_PATH = REPO_ROOT / "data" / "timeline" / "4d6x1CIgLSc.json"
THRESHOLD_PATH = REPO_ROOT / "data" / "measurements" / "still-threshold.json"
REQUIREMENTS_PATH = REPO_ROOT / "data" / "asset-requirements.json"
REGISTRY_PATH = REPO_ROOT / "data" / "footage-registry.json"


def _write_synthetic_frames(frames_dir: Path, count: int, moving_frames: set[int] | None = None) -> None:
    frames_dir.mkdir(parents=True, exist_ok=True)
    moving = moving_frames or set()
    base = np.full((32, 32, 3), 40, dtype=np.uint8)
    for idx in range(count):
        img = base.copy()
        if idx in moving:
            img[:, :16] = 220
        cv2.imwrite(str(frames_dir / f"{idx:06d}.png"), img)


def _valid_sample_timeline() -> dict:
    return {
        "footageId": "clip1",
        "fps": 60,
        "frameCount": 20,
        "segments": [
            {
                "start": 0,
                "end": 10,
                "screenId": "root",
                "subStateId": "root.idle",
                "preMenu": True,
                "checkpoints": [],
                "events": [],
            },
            {
                "start": 10,
                "end": 20,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [15],
                "events": [
                    {"frame": 10, "type": "anim-onset", "value": "root.enter"},
                    {"frame": 18, "type": "input", "value": "confirm"},
                ],
            },
        ],
    }


def test_timeline_validates_against_schema() -> None:
    assert SCHEMA_PATH.is_file(), f"Missing {SCHEMA_PATH}"
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    sample = _valid_sample_timeline()
    jsonschema.validate(instance=sample, schema=schema)

    invalid = _valid_sample_timeline()
    invalid["segments"][1]["events"][0]["type"] = "unknown-type"
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(instance=invalid, schema=schema)

    assert TIMELINE_PATH.is_file(), f"Missing {TIMELINE_PATH}"
    real_doc = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(instance=real_doc, schema=schema)


def test_segments_cover_every_frame_once(tmp_path: Path) -> None:
    sample = _valid_sample_timeline()
    timeline.validate_coverage(sample)

    # Gap between segments must fail
    gap_doc = _valid_sample_timeline()
    gap_doc["segments"][0]["end"] = 9
    with pytest.raises(timeline.TimelineError):
        timeline.validate_coverage(gap_doc)

    # Overlap between segments must fail
    overlap_doc = _valid_sample_timeline()
    overlap_doc["segments"][0]["end"] = 11
    with pytest.raises(timeline.TimelineError):
        timeline.validate_coverage(overlap_doc)

    # Real timeline vs footage-registry.json
    assert TIMELINE_PATH.is_file(), f"Missing {TIMELINE_PATH}"
    assert REGISTRY_PATH.is_file(), f"Missing {REGISTRY_PATH}"
    real_doc = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    reg = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    entry = next(item for item in reg["footage"] if item["id"] == real_doc["footageId"])
    assert real_doc["frameCount"] == entry["frameCount"]
    assert real_doc["fps"] == entry["fps"]

    timeline.validate_coverage(real_doc)
    segs = real_doc["segments"]
    assert segs[0]["start"] == 0
    for i in range(len(segs) - 1):
        assert segs[i]["start"] < segs[i]["end"]
        assert segs[i]["end"] == segs[i + 1]["start"]
    assert segs[-1]["end"] == real_doc["frameCount"]


def test_events_inside_segment() -> None:
    sample = _valid_sample_timeline()
    timeline.validate_events_and_checkpoints_bounds(sample)

    # Event at segment end (half-open [start, end)) must fail
    bad_event = _valid_sample_timeline()
    bad_event["segments"][1]["events"].append({"frame": 20, "type": "input", "value": "cancel"})
    with pytest.raises(timeline.TimelineError):
        timeline.validate_events_and_checkpoints_bounds(bad_event)

    # Checkpoint outside segment must fail
    bad_cp = _valid_sample_timeline()
    bad_cp["segments"][1]["checkpoints"].append(9)
    with pytest.raises(timeline.TimelineError):
        timeline.validate_events_and_checkpoints_bounds(bad_cp)

    assert TIMELINE_PATH.is_file(), f"Missing {TIMELINE_PATH}"
    real_doc = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    timeline.validate_events_and_checkpoints_bounds(real_doc)
    for seg in real_doc["segments"]:
        start, end = seg["start"], seg["end"]
        for cp in seg["checkpoints"]:
            assert start <= cp < end, f"Checkpoint {cp} outside [{start}, {end})"
        for ev in seg["events"]:
            assert start <= ev["frame"] < end, f"Event {ev} outside [{start}, {end})"


def test_checkpoints_are_still_frames(tmp_path: Path) -> None:
    # Synthetic frames test
    frames_dir = tmp_path / "frames"
    _write_synthetic_frames(frames_dir, 20, moving_frames={5})
    sample = {
        "footageId": "clip1",
        "fps": 60,
        "frameCount": 20,
        "segments": [
            {
                "start": 0,
                "end": 20,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [14],
                "events": [],
            }
        ],
    }
    timeline.validate_checkpoints_still(sample, frames_dir=frames_dir, threshold=1.0)

    bad_sample = {
        "footageId": "clip1",
        "fps": 60,
        "frameCount": 20,
        "segments": [
            {
                "start": 0,
                "end": 20,
                "screenId": "root",
                "subStateId": "root.idle",
                "checkpoints": [5],
                "events": [],
            }
        ],
    }
    with pytest.raises(timeline.TimelineError):
        timeline.validate_checkpoints_still(bad_sample, frames_dir=frames_dir, threshold=1.0)

    # Real threshold + primary footage checkpoints check
    assert THRESHOLD_PATH.is_file(), f"Missing {THRESHOLD_PATH}"
    threshold_doc = json.loads(THRESHOLD_PATH.read_text(encoding="utf-8"))
    assert threshold_doc["footageId"] == "4d6x1CIgLSc"
    assert threshold_doc["threshold"] > 0
    cal = threshold_doc["calibrationFrames"]
    assert len(cal["still"]) >= 3 and len(cal["motion"]) >= 3

    assert TIMELINE_PATH.is_file(), f"Missing {TIMELINE_PATH}"
    real_doc = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    real_frames_dir = footage.resolve_extract_dir() / "ground-truth" / real_doc["footageId"] / "frames"
    if not real_frames_dir.is_dir():
        pytest.skip(f"Frames directory not found: {real_frames_dir}")

    timeline.validate_checkpoints_still(
        real_doc,
        frames_dir=real_frames_dir,
        threshold=float(threshold_doc["threshold"]),
    )


def test_ids_exist_in_asset_requirements() -> None:
    assert TIMELINE_PATH.is_file(), f"Missing {TIMELINE_PATH}"
    assert REQUIREMENTS_PATH.is_file(), f"Missing {REQUIREMENTS_PATH}"

    real_doc = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    req_doc = json.loads(REQUIREMENTS_PATH.read_text(encoding="utf-8"))

    valid_pairs = {
        (screen["screenId"], sub["subStateId"])
        for screen in req_doc["screens"]
        for sub in screen["subStates"]
    }
    for seg in real_doc["segments"]:
        pair = (seg["screenId"], seg["subStateId"])
        assert pair in valid_pairs, f"Unknown (screenId, subStateId): {pair}"


def test_diffcurve_detects_motion_spike(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    _write_synthetic_frames(frames_dir, 10, moving_frames={4})
    curve = timeline.compute_diffcurve(frames_dir)
    assert len(curve) == 10
    assert curve[0]["mae"] == 0.0
    assert curve[4]["mae"] > 50.0
    assert curve[5]["mae"] > 50.0
    assert curve[8]["mae"] == 0.0
