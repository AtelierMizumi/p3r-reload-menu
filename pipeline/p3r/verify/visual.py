"""Visual SSIM and 8-connected local-SSIM region verification against reference footage."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from skimage.measure import label, regionprops
from skimage.metrics import structural_similarity

from p3r import footage, timeline

SSIM_THRESHOLD = 0.97
LOCAL_SSIM_THRESHOLD = 0.80
MAX_BAD_REGION_FRAC = 0.005


def default_renders_dir(footage_id: str, *, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/renders/<footage_id>."""
    root = footage.resolve_extract_dir(extract_dir)
    return root / "renders" / footage_id


def default_visual_reports_dir(*, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/visual."""
    root = footage.resolve_extract_dir(extract_dir)
    return root / "reports" / "visual"


def default_report_path(footage_id: str, *, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/visual/<footage_id>.json."""
    return default_visual_reports_dir(extract_dir=extract_dir) / f"{footage_id}.json"


def default_heatmaps_dir(footage_id: str, *, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/visual/heatmaps/<footage_id>."""
    return default_visual_reports_dir(extract_dir=extract_dir) / "heatmaps" / footage_id


def resize_to_match(render_bgr: np.ndarray, target_hw: tuple[int, int]) -> np.ndarray:
    """Resize a rendered BGR frame down/up to footage (height, width) using OpenCV INTER_AREA."""
    target_h, target_w = target_hw
    if render_bgr.shape[0] == target_h and render_bgr.shape[1] == target_w:
        return render_bgr
    return cv2.resize(render_bgr, (target_w, target_h), interpolation=cv2.INTER_AREA)


def _write_heatmap(local_ssim: np.ndarray, out_path: Path) -> None:
    """Render local SSIM error (1 - local_ssim) as an INFERNO PNG heatmap."""
    # Scale error [0.0 .. 0.35+] to [0 .. 255] so local_ssim < 0.80 is vivid orange/yellow.
    err = np.clip((1.0 - local_ssim) / 0.35, 0.0, 1.0)
    err_u8 = (err * 255.0).round().astype(np.uint8)
    heatmap_bgr = cv2.applyColorMap(err_u8, cv2.COLORMAP_INFERNO)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(out_path), heatmap_bgr):
        raise RuntimeError(f"Failed to write diff heatmap PNG: {out_path}")


def evaluate_frame_pair(
    gt_bgr: np.ndarray,
    render_bgr: np.ndarray,
    *,
    heatmap_out: Path | None = None,
) -> dict[str, Any]:
    """Compute RGB SSIM and max 8-connected local-SSIM < 0.80 region fraction."""
    resized = resize_to_match(render_bgr, (gt_bgr.shape[0], gt_bgr.shape[1]))
    gt_rgb = cv2.cvtColor(gt_bgr, cv2.COLOR_BGR2RGB)
    render_rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)

    score, ssim_map = structural_similarity(
        gt_rgb,
        render_rgb,
        channel_axis=2,
        gaussian_weights=True,
        sigma=1.5,
        data_range=255,
        full=True,
    )
    mean_ssim = float(score)
    local_ssim = ssim_map.mean(axis=2)
    bad_mask = local_ssim < LOCAL_SSIM_THRESHOLD

    labeled = label(bad_mask, connectivity=2)
    max_area = max((int(prop.area) for prop in regionprops(labeled)), default=0)
    total_pixels = int(gt_rgb.shape[0] * gt_rgb.shape[1])
    max_bad_region_frac = float(max_area) / float(total_pixels) if total_pixels > 0 else 0.0

    if heatmap_out is not None:
        _write_heatmap(local_ssim, heatmap_out)

    passed = bool(mean_ssim >= SSIM_THRESHOLD and max_bad_region_frac <= MAX_BAD_REGION_FRAC)
    return {
        "meanSsim": mean_ssim,
        "maxBadRegionFrac": max_bad_region_frac,
        "passed": passed,
        "width": int(gt_rgb.shape[1]),
        "height": int(gt_rgb.shape[0]),
    }


def _read_png_bgr(path: Path, label_name: str) -> np.ndarray:
    if not path.is_file():
        raise FileNotFoundError(f"{label_name} PNG not found: {path}")
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError(f"Failed to decode {label_name} PNG: {path}")
    return img


def verify_visual(
    footage_id: str | None = None,
    *,
    screen_id: str | None = None,
    timeline_path: Path | None = None,
    frames_dir: Path | None = None,
    renders_dir: Path | None = None,
    report_path: Path | None = None,
    heatmaps_dir: Path | None = None,
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Verify rendered checkpoints against ground-truth frames and write JSON + heatmaps."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or str(reg.get("primary") or "4d6x1CIgLSc")

    tl_file = timeline_path or timeline.default_timeline_path(target_id)
    if not tl_file.is_file():
        raise FileNotFoundError(f"Timeline file not found: {tl_file}")
    tl_doc = json.loads(tl_file.read_text(encoding="utf-8"))

    fdir = frames_dir or (
        footage.resolve_extract_dir(extract_dir) / "ground-truth" / target_id / "frames"
    )
    rdir = renders_dir or default_renders_dir(target_id, extract_dir=extract_dir)
    out_report = report_path or default_report_path(target_id, extract_dir=extract_dir)
    hdir = heatmaps_dir or default_heatmaps_dir(target_id, extract_dir=extract_dir)

    segments = [
        seg
        for seg in tl_doc["segments"]
        if not seg.get("preMenu") and (screen_id is None or seg["screenId"] == screen_id)
    ]
    if screen_id is not None and not segments:
        raise ValueError(f"Screen {screen_id!r} not found in timeline {tl_file}")

    per_screen_records: dict[str, list[dict[str, Any]]] = {}
    for seg in segments:
        sid = str(seg["screenId"])
        sub_id = str(seg["subStateId"])
        per_screen_records.setdefault(sid, [])
        for cp in seg["checkpoints"]:
            frame = int(cp)
            gt_path = fdir / f"{frame:06d}.png"
            render_path = rdir / f"{frame:06d}.png"
            heatmap_path = hdir / f"{frame:06d}.png"

            gt_bgr = _read_png_bgr(gt_path, "Ground-truth frame")
            render_bgr = _read_png_bgr(render_path, "Rendered frame")
            metrics = evaluate_frame_pair(gt_bgr, render_bgr, heatmap_out=heatmap_path)

            per_screen_records[sid].append(
                {
                    "frame": frame,
                    "screenId": sid,
                    "subStateId": sub_id,
                    "meanSsim": round(metrics["meanSsim"], 6),
                    "maxBadRegionFrac": round(metrics["maxBadRegionFrac"], 6),
                    "passed": metrics["passed"],
                    "groundTruthPath": str(gt_path),
                    "renderPath": str(render_path),
                    "heatmapPath": str(heatmap_path),
                }
            )

    evaluated_screens: dict[str, dict[str, Any]] = {}
    for sid, records in per_screen_records.items():
        records.sort(key=lambda r: int(r["frame"]))
        screen_passed = all(r["passed"] for r in records)
        min_ssim = min((r["meanSsim"] for r in records), default=1.0)
        max_frac = max((r["maxBadRegionFrac"] for r in records), default=0.0)
        evaluated_screens[sid] = {
            "screenId": sid,
            "passed": screen_passed,
            "checkpointCount": len(records),
            "minMeanSsim": round(min_ssim, 6),
            "maxBadRegionFrac": round(max_frac, 6),
            "checkpoints": records,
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
        "thresholds": {
            "meanSsim": SSIM_THRESHOLD,
            "localSsim": LOCAL_SSIM_THRESHOLD,
            "maxBadRegionFrac": MAX_BAD_REGION_FRAC,
        },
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
        "checkpointCount": sum(s["checkpointCount"] for s in evaluated_screens.values()),
        "screens": evaluated_screens,
        "reportPath": str(out_report),
    }
