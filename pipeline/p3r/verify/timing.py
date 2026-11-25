"""Animation onset timing verification (+-1 frame at 60 fps) against reference footage."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from p3r import footage, timeline
from p3r.verify import visual


def default_calibration_path() -> Path:
    """Return the default path to data/measurements/onset-calibration.json."""
    return timeline.repo_root() / "data" / "measurements" / "onset-calibration.json"


def default_timing_report_path(footage_id: str, *, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/visual/<footage_id>-timing.json."""
    return visual.default_visual_reports_dir(extract_dir=extract_dir) / f"{footage_id}-timing.json"


def _crop_roi(img: np.ndarray, roi: tuple[int, int, int, int] | None) -> np.ndarray:
    if roi is None:
        return img
    x, y, w, h = roi
    return img[y : y + h, x : x + w]


def detect_onset_frame(
    frames: list[tuple[int, np.ndarray]],
    threshold: float,
    roi: tuple[int, int, int, int] | None = None,
) -> int | None:
    """Return the first frame index in sorted frames where frame-to-frame ROI MAE >= threshold."""
    if len(frames) < 2:
        return None
    ordered = sorted(frames, key=lambda pair: pair[0])
    prev_crop = _crop_roi(ordered[0][1], roi)
    for frame_idx, img in ordered[1:]:
        curr_crop = _crop_roi(img, roi)
        mae = float(cv2.absdiff(curr_crop, prev_crop).mean())
        if mae >= threshold:
            return int(frame_idx)
        prev_crop = curr_crop
    return None


def _load_window_frames(
    frames_dir: Path,
    start_frame: int,
    end_frame: int,
    *,
    label_name: str,
    target_hw: tuple[int, int] | None = None,
) -> list[tuple[int, np.ndarray]]:
    loaded: list[tuple[int, np.ndarray]] = []
    for f in range(start_frame, end_frame + 1):
        path = frames_dir / f"{f:06d}.png"
        if not path.is_file():
            raise FileNotFoundError(f"{label_name} PNG not found: {path}")
        img = cv2.imread(str(path), cv2.IMREAD_COLOR)
        if img is None:
            raise RuntimeError(f"Failed to decode {label_name} PNG: {path}")
        if target_hw is not None:
            img = visual.resize_to_match(img, target_hw)
        loaded.append((f, img))
    return loaded


def verify_timing(
    footage_id: str | None = None,
    *,
    screen_id: str | None = None,
    timeline_path: Path | None = None,
    calibration_path: Path | None = None,
    frames_dir: Path | None = None,
    renders_dir: Path | None = None,
    report_path: Path | None = None,
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Verify anim-onset events in timeline against rendered frame windows."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or str(reg.get("primary") or "4d6x1CIgLSc")

    tl_file = timeline_path or timeline.default_timeline_path(target_id)
    if not tl_file.is_file():
        raise FileNotFoundError(f"Timeline file not found: {tl_file}")
    tl_doc = json.loads(tl_file.read_text(encoding="utf-8"))
    frame_count = int(tl_doc["frameCount"])

    cal_file = calibration_path or default_calibration_path()
    if not cal_file.is_file():
        raise FileNotFoundError(f"Onset calibration file not found: {cal_file}")
    cal_doc = json.loads(cal_file.read_text(encoding="utf-8"))

    threshold = float(cal_doc["threshold"])
    radius = int(cal_doc.get("windowRadius", 3))
    max_delta = int(cal_doc.get("maxAllowedDeltaFrames", 1))
    raw_default_roi = cal_doc.get("defaultRoi")
    default_roi = (
        (int(raw_default_roi[0]), int(raw_default_roi[1]), int(raw_default_roi[2]), int(raw_default_roi[3]))
        if raw_default_roi is not None
        else None
    )
    event_rois: dict[str, Any] = cal_doc.get("eventRois", {})

    fdir = frames_dir or (
        footage.resolve_extract_dir(extract_dir) / "ground-truth" / target_id / "frames"
    )
    rdir = renders_dir or visual.default_renders_dir(target_id, extract_dir=extract_dir)
    out_report = report_path or default_timing_report_path(target_id, extract_dir=extract_dir)

    segments = [
        seg
        for seg in tl_doc["segments"]
        if not seg.get("preMenu") and (screen_id is None or seg["screenId"] == screen_id)
    ]
    if screen_id is not None and not segments:
        raise ValueError(f"Screen {screen_id!r} not found in timeline {tl_file}")

    per_screen_events: dict[str, list[dict[str, Any]]] = {}
    for seg in segments:
        sid = str(seg["screenId"])
        sub_id = str(seg["subStateId"])
        per_screen_events.setdefault(sid, [])
        for ev in seg["events"]:
            if ev["type"] != "anim-onset":
                continue
            target_frame = int(ev["frame"])
            ev_name = str(ev["value"])
            win_start = max(0, target_frame - radius)
            win_end = min(frame_count - 1, target_frame + radius)

            gt_frames = _load_window_frames(
                fdir, win_start, win_end, label_name="Ground-truth frame"
            )
            gt_hw = (gt_frames[0][1].shape[0], gt_frames[0][1].shape[1])
            render_frames = _load_window_frames(
                rdir,
                win_start,
                win_end,
                label_name="Rendered frame",
                target_hw=gt_hw,
            )

            raw_roi = event_rois.get(ev_name)
            roi = (
                (int(raw_roi[0]), int(raw_roi[1]), int(raw_roi[2]), int(raw_roi[3]))
                if raw_roi is not None
                else default_roi
            )

            footage_onset = detect_onset_frame(gt_frames, threshold, roi=roi)
            render_onset = detect_onset_frame(render_frames, threshold, roi=roi)
            delta = (
                abs(render_onset - footage_onset)
                if (footage_onset is not None and render_onset is not None)
                else None
            )
            ev_passed = bool(delta is not None and delta <= max_delta)

            per_screen_events[sid].append(
                {
                    "frame": target_frame,
                    "event": ev_name,
                    "screenId": sid,
                    "subStateId": sub_id,
                    "window": [win_start, win_end],
                    "footageOnset": footage_onset,
                    "renderOnset": render_onset,
                    "deltaFrames": delta,
                    "passed": ev_passed,
                }
            )

    evaluated_screens: dict[str, dict[str, Any]] = {}
    for sid, events in per_screen_events.items():
        events.sort(key=lambda item: (int(item["frame"]), str(item["event"])))
        screen_passed = all(item["passed"] for item in events)
        deltas = [int(item["deltaFrames"]) for item in events if item["deltaFrames"] is not None]
        evaluated_screens[sid] = {
            "screenId": sid,
            "passed": screen_passed,
            "eventCount": len(events),
            "maxDeltaFrames": max(deltas, default=0),
            "events": events,
        }

    merged_screens: dict[str, dict[str, Any]] = {}
    if screen_id is not None and out_report.is_file():
        existing = json.loads(out_report.read_text(encoding="utf-8"))
        if existing.get("footageId") == target_id and isinstance(existing.get("screens"), dict):
            merged_screens.update(existing["screens"])
    merged_screens.update(evaluated_screens)

    overall_passed = all(bool(scr.get("passed")) for scr in merged_screens.values())
    scope_passed = all(bool(scr.get("passed")) for scr in evaluated_screens.values())

    report_doc = {
        "footageId": target_id,
        "threshold": threshold,
        "windowRadius": radius,
        "maxAllowedDeltaFrames": max_delta,
        "passed": overall_passed,
        "screens": merged_screens,
    }
    out_report.parent.mkdir(parents=True, exist_ok=True)
    out_report.write_text(json.dumps(report_doc, indent=2) + "\n", encoding="utf-8")

    return {
        "footageId": target_id,
        "screenFilter": screen_id,
        "passed": scope_passed,
        "overallPassed": overall_passed,
        "eventCount": sum(s["eventCount"] for s in evaluated_screens.values()),
        "screens": evaluated_screens,
        "reportPath": str(out_report),
    }
