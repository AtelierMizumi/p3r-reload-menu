"""Footage timeline schema validation, diffcurve computation, and still-checkpoint checks."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import cv2
import jsonschema
import numpy as np

from p3r import footage

_NEIGHBOR_OFFSETS = (-2, -1, 1, 2)


class TimelineError(RuntimeError):
    """Raised when a footage timeline fails schema, coverage, bounds, or still-frame checks."""


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def schema_path() -> Path:
    """Return the path to the timeline JSON schema."""
    return Path(__file__).resolve().parent / "schemas" / "timeline.schema.json"


def default_timeline_path(footage_id: str) -> Path:
    """Return the default path to data/timeline/<footage_id>.json."""
    return repo_root() / "data" / "timeline" / f"{footage_id}.json"


def default_threshold_path() -> Path:
    """Return the default path to data/measurements/still-threshold.json."""
    return repo_root() / "data" / "measurements" / "still-threshold.json"


def default_requirements_path() -> Path:
    """Return the default path to data/asset-requirements.json."""
    return repo_root() / "data" / "asset-requirements.json"


def default_frames_dir(footage_id: str) -> Path:
    """Return the default path to $P3R_EXTRACT_DIR/ground-truth/<footage_id>/frames."""
    return footage.resolve_extract_dir() / "ground-truth" / footage_id / "frames"


def validate_schema(doc: dict[str, Any]) -> None:
    """Validate a timeline document against timeline.schema.json."""
    schema = json.loads(schema_path().read_text(encoding="utf-8"))
    jsonschema.validate(instance=doc, schema=schema)


def validate_coverage(doc: dict[str, Any]) -> None:
    """Ensure half-open [start, end) segments partition [0, frameCount) without gaps or overlaps."""
    frame_count = int(doc["frameCount"])
    segments = doc.get("segments", [])
    if not segments:
        raise TimelineError("Timeline contains no segments")

    expected_start = 0
    for idx, seg in enumerate(segments):
        start = int(seg["start"])
        end = int(seg["end"])
        if start >= end:
            raise TimelineError(f"Segment {idx} has non-positive span [{start}, {end})")
        if start != expected_start:
            raise TimelineError(
                f"Segment {idx} starts at {start}, expected {expected_start} (gap or overlap)"
            )
        expected_start = end

    if expected_start != frame_count:
        raise TimelineError(
            f"Segments end at {expected_start}, expected frameCount={frame_count}"
        )


def validate_events_and_checkpoints_bounds(doc: dict[str, Any]) -> None:
    """Ensure every checkpoint and event frame falls within its parent segment [start, end)."""
    for idx, seg in enumerate(doc["segments"]):
        start = int(seg["start"])
        end = int(seg["end"])
        for cp in seg["checkpoints"]:
            if not (start <= int(cp) < end):
                raise TimelineError(
                    f"Segment {idx} ({seg['subStateId']}) checkpoint {cp} outside [{start}, {end})"
                )
        for ev in seg["events"]:
            frame = int(ev["frame"])
            if not (start <= frame < end):
                raise TimelineError(
                    f"Segment {idx} ({seg['subStateId']}) event {ev['type']}:{ev['value']} "
                    f"at frame {frame} outside [{start}, {end})"
                )


def validate_asset_ids(
    doc: dict[str, Any],
    *,
    requirements_path: Path | None = None,
) -> None:
    """Ensure every (screenId, subStateId) pair exists in data/asset-requirements.json."""
    req_file = requirements_path or default_requirements_path()
    if not req_file.is_file():
        raise FileNotFoundError(f"Asset requirements file not found: {req_file}")
    req_doc = json.loads(req_file.read_text(encoding="utf-8"))
    valid_pairs = {
        (screen["screenId"], sub["subStateId"])
        for screen in req_doc["screens"]
        for sub in screen["subStates"]
    }
    for idx, seg in enumerate(doc["segments"]):
        pair = (seg["screenId"], seg["subStateId"])
        if pair not in valid_pairs:
            raise TimelineError(
                f"Segment {idx} references unknown (screenId, subStateId): {pair}"
            )


def _read_frame_rgb(frames_dir: Path, frame: int) -> np.ndarray:
    path = frames_dir / f"{frame:06d}.png"
    if not path.is_file():
        raise FileNotFoundError(f"Frame PNG not found: {path}")
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError(f"Failed to decode frame PNG: {path}")
    return img


def checkpoint_neighbor_mae(
    frames_dir: Path,
    frame: int,
    *,
    frame_count: int | None = None,
    offsets: tuple[int, ...] = _NEIGHBOR_OFFSETS,
) -> tuple[float, dict[int, float]]:
    """Compute RGB uint8 [0..255] MAE between a checkpoint frame and its neighbor offsets."""
    center = _read_frame_rgb(frames_dir, frame)
    diffs: dict[int, float] = {}
    for offset in offsets:
        neighbor_idx = frame + offset
        if neighbor_idx < 0 or (frame_count is not None and neighbor_idx >= frame_count):
            continue
        neighbor_path = frames_dir / f"{neighbor_idx:06d}.png"
        if not neighbor_path.is_file():
            continue
        neighbor = _read_frame_rgb(frames_dir, neighbor_idx)
        mae = float(cv2.absdiff(center, neighbor).mean())
        diffs[offset] = mae
    if not diffs:
        raise TimelineError(f"No neighbor frames found around checkpoint {frame} in {frames_dir}")
    return max(diffs.values()), diffs


def validate_checkpoints_still(
    doc: dict[str, Any],
    *,
    frames_dir: Path,
    threshold: float,
) -> float:
    """Verify every checkpoint has max neighbor RGB MAE <= threshold; return overall max MAE."""
    if not frames_dir.is_dir():
        raise FileNotFoundError(f"Frames directory not found: {frames_dir}")
    frame_count = int(doc["frameCount"])
    worst_mae = 0.0
    failures: list[str] = []

    for seg in doc["segments"]:
        for cp in seg["checkpoints"]:
            cp_int = int(cp)
            max_mae, per_offset = checkpoint_neighbor_mae(
                frames_dir, cp_int, frame_count=frame_count
            )
            if max_mae > worst_mae:
                worst_mae = max_mae
            if max_mae > threshold:
                detail = ", ".join(f"{k:+d}:{v:.4f}" for k, v in sorted(per_offset.items()))
                failures.append(
                    f"frame {cp_int} ({seg['subStateId']}) maxMAE={max_mae:.4f} > {threshold:.4f} [{detail}]"
                )

    if failures:
        raise TimelineError(
            f"{len(failures)} checkpoint(s) exceed still threshold {threshold}: "
            + "; ".join(failures[:10])
        )
    return worst_mae


def compute_diffcurve(
    frames_dir: Path,
    *,
    max_frames: int | None = None,
) -> list[dict[str, float | int]]:
    """Compute per-frame MAE, MSE, and changed-pixel fraction against the previous frame."""
    if not frames_dir.is_dir():
        raise FileNotFoundError(f"Frames directory not found: {frames_dir}")
    pngs = sorted(frames_dir.glob("*.png"))
    if max_frames is not None:
        pngs = pngs[:max_frames]
    if not pngs:
        raise FileNotFoundError(f"No PNG frames found in {frames_dir}")

    results: list[dict[str, float | int]] = []
    prev_img: np.ndarray | None = None

    for idx, png_path in enumerate(pngs):
        img = cv2.imread(str(png_path), cv2.IMREAD_COLOR)
        if img is None:
            raise RuntimeError(f"Failed to decode PNG frame: {png_path}")
        if prev_img is None:
            results.append({"frame": idx, "mae": 0.0, "mse": 0.0, "changedFrac": 0.0})
        else:
            diff = cv2.absdiff(img, prev_img)
            mae = float(diff.mean())
            diff_f = diff.astype(np.float32)
            mse = float(np.mean(diff_f * diff_f))
            max_ch = diff.max(axis=2)
            changed_frac = float((max_ch > 10).mean())
            results.append(
                {
                    "frame": idx,
                    "mae": round(mae, 5),
                    "mse": round(mse, 5),
                    "changedFrac": round(changed_frac, 6),
                }
            )
        prev_img = img

    return results


def check(
    footage_id: str | None = None,
    *,
    timeline_path: Path | None = None,
    threshold_path: Path | None = None,
    requirements_path: Path | None = None,
    registry_path: Path | None = None,
    frames_dir: Path | None = None,
) -> dict[str, Any]:
    """Run all timeline validations and return summary statistics."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or reg.get("primary") or "4d6x1CIgLSc"
    tl_file = timeline_path or default_timeline_path(target_id)
    if not tl_file.is_file():
        raise FileNotFoundError(f"Timeline file not found: {tl_file}")

    doc = json.loads(tl_file.read_text(encoding="utf-8"))
    try:
        validate_schema(doc)
    except jsonschema.ValidationError as exc:
        raise TimelineError(f"Schema validation failed: {exc.message}") from exc

    reg_entry = next((item for item in reg.get("footage", []) if item["id"] == doc["footageId"]), None)
    if reg_entry is None:
        raise TimelineError(f"Timeline footageId {doc['footageId']!r} not found in footage registry")
    if int(doc["frameCount"]) != int(reg_entry["frameCount"]):
        raise TimelineError(
            f"Timeline frameCount={doc['frameCount']} != registry frameCount={reg_entry['frameCount']}"
        )
    if float(doc["fps"]) != float(reg_entry["fps"]):
        raise TimelineError(
            f"Timeline fps={doc['fps']} != registry fps={reg_entry['fps']}"
        )

    validate_coverage(doc)
    validate_events_and_checkpoints_bounds(doc)
    validate_asset_ids(doc, requirements_path=requirements_path)

    thresh_file = threshold_path or default_threshold_path()
    if not thresh_file.is_file():
        raise FileNotFoundError(f"Still threshold measurement not found: {thresh_file}")
    thresh_doc = json.loads(thresh_file.read_text(encoding="utf-8"))
    threshold = float(thresh_doc["threshold"])

    fdir = frames_dir or default_frames_dir(doc["footageId"])
    worst_mae = validate_checkpoints_still(doc, frames_dir=fdir, threshold=threshold)

    checkpoint_count = sum(len(seg["checkpoints"]) for seg in doc["segments"])
    event_counts = {"input": 0, "anim-onset": 0, "cue": 0}
    for seg in doc["segments"]:
        for ev in seg["events"]:
            event_counts[ev["type"]] += 1

    return {
        "footageId": doc["footageId"],
        "frameCount": doc["frameCount"],
        "fps": doc["fps"],
        "segmentCount": len(doc["segments"]),
        "checkpointCount": checkpoint_count,
        "eventCounts": event_counts,
        "maxCheckpointMae": round(worst_mae, 5),
        "threshold": threshold,
    }
