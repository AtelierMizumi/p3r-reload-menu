"""Tests for footage runtime easing measurement and EOneAnimType coverage."""

from __future__ import annotations

import json
import re
from pathlib import Path

import cv2
import jsonschema
import numpy as np
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "measurement.schema.json"
PARAMS_TS_PATH = REPO_ROOT / "src" / "generated" / "params.ts"
MEASUREMENTS_DIR = REPO_ROOT / "data" / "measurements"
BLOCKERS_PATH = REPO_ROOT / "docs" / "re" / "blockers.md"
REGISTRY_PATH = REPO_ROOT / "data" / "footage-registry.json"


def _make_sprite(size: int = 24) -> np.ndarray:
    """Create a textured non-uniform sprite suitable for subpixel template matching."""
    sprite = np.zeros((size, size, 3), dtype=np.uint8)
    for y in range(size):
        for x in range(size):
            r = int(40 + 180 * (x / max(size - 1, 1)))
            g = int(50 + 160 * (y / max(size - 1, 1)))
            b = 220 if (4 <= x < size - 4 and 4 <= y < size - 4) else 30
            if (x - size // 2) ** 2 + (y - size // 2) ** 2 <= (size // 4) ** 2:
                b = 255
                g = 240
            sprite[y, x] = (b, g, r)
    return sprite


def test_tracker_recovers_synthetic_cubic_ease(tmp_path: Path) -> None:
    """Synthetic 30-frame 60fps sprite moving along cubic ease-out is recovered within <= 0.5 px."""
    from p3r import measure

    frames_dir = tmp_path / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    sprite = _make_sprite(24)
    sprite_path = tmp_path / "sprite.png"
    cv2.imwrite(str(sprite_path), sprite)

    width, height = 240, 120
    num_frames = 30
    x0, y0 = 30.0, 48.0
    dx_total = 120.0

    # Background with subtle non-zero gradient, keeping sprite high-contrast
    bg = np.full((height, width, 3), 18, dtype=np.uint8)
    gt_xs: list[float] = []

    for frame_idx in range(num_frames):
        t = frame_idx / (num_frames - 1)
        ease = 1.0 - (1.0 - t) ** 3
        x_f = x0 + dx_total * ease
        gt_xs.append(x_f)

        canvas = bg.copy().astype(np.float32)
        # Render sprite at subpixel x_f using warpAffine for true subpixel motion
        mat = np.array([[1.0, 0.0, x_f], [0.0, 1.0, y0]], dtype=np.float32)
        warped = cv2.warpAffine(
            sprite.astype(np.float32),
            mat,
            (width, height),
            flags=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=(18.0, 18.0, 18.0),
        )
        mask = np.zeros((sprite.shape[0], sprite.shape[1]), dtype=np.float32)
        mask[:, :] = 1.0
        warped_mask = cv2.warpAffine(
            mask,
            mat,
            (width, height),
            flags=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=0.0,
        )[..., None]
        composed = canvas * (1.0 - warped_mask) + warped * warped_mask
        cv2.imwrite(str(frames_dir / f"{frame_idx:06d}.png"), np.clip(composed, 0, 255).astype(np.uint8))

    out_path = tmp_path / "anim-synthetic-cubic-out.json"
    result = measure.track(
        footage_id="synthetic",
        frames_dir=frames_dir,
        frame_range=(0, num_frames - 1),
        roi=(10, 30, 190, 60),
        template=sprite_path,
        anim_type="CurveUp2",
        measurement_id="anim-synthetic-cubic-out",
        out_path=out_path,
        axis="x",
    )

    assert out_path.is_file()
    assert SCHEMA_PATH.is_file()
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(instance=result, schema=schema)

    samples = result["samples"]
    assert len(samples) == num_frames
    # Compare recovered trajectory (displacement or position) against ground truth
    vals = [float(s["value"]) for s in samples]
    gt_rel = [x - gt_xs[0] for x in gt_xs]
    val_rel = [v - vals[0] for v in vals]
    max_traj_err = max(abs(a - b) for a, b in zip(val_rel, gt_rel, strict=True))
    assert max_traj_err <= 0.5, f"Recovered trajectory error {max_traj_err:.4f} px > 0.5 px"
    assert result["fit"]["model"] == "cubic-out"
    assert float(result["fit"]["maxErrorPx"]) <= 0.5


def test_every_param_anim_type_measured_or_blocked() -> None:
    """Every EOneAnimType::* in src/generated/params.ts has an anim-*.json (maxErrorPx <= 1.0) or is in docs/re/blockers.md."""
    if not PARAMS_TS_PATH.is_file():
        pytest.skip(f"Generated params not found: {PARAMS_TS_PATH}")

    assert SCHEMA_PATH.is_file(), f"Missing schema: {SCHEMA_PATH}"
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    frame_counts = {str(f["id"]): int(f["frameCount"]) for f in registry["footage"]}

    params_text = PARAMS_TS_PATH.read_text(encoding="utf-8")
    referenced = sorted(set(re.findall(r"EOneAnimType::([A-Za-z0-9_]+)", params_text)))
    assert len(referenced) > 0

    measured_by_type: dict[str, list[Path]] = {}
    for mpath in sorted(MEASUREMENTS_DIR.glob("anim-*.json")):
        doc = json.loads(mpath.read_text(encoding="utf-8"))
        jsonschema.validate(instance=doc, schema=schema)
        assert float(doc["fit"]["maxErrorPx"]) <= 1.0, (
            f"{mpath.name} fit.maxErrorPx={doc['fit']['maxErrorPx']} > 1.0"
        )
        fid = str(doc["footageId"])
        assert fid in frame_counts, f"{mpath.name} unknown footageId {fid}"
        a, b = int(doc["frames"][0]), int(doc["frames"][1])
        assert 0 <= a <= b < frame_counts[fid], (
            f"{mpath.name} frames [{a}, {b}] out of bounds for {fid} (frameCount={frame_counts[fid]})"
        )
        anim_type = str(doc["animType"]).replace("EOneAnimType::", "")
        measured_by_type.setdefault(anim_type, []).append(mpath)

    blockers_text = BLOCKERS_PATH.read_text(encoding="utf-8") if BLOCKERS_PATH.is_file() else ""

    missing: list[str] = []
    for enum_name in referenced:
        has_measurement = len(measured_by_type.get(enum_name, [])) > 0
        is_blocked = (
            f"EOneAnimType::{enum_name}" in blockers_text
            or f"`{enum_name}`" in blockers_text
        )
        if not (has_measurement or is_blocked):
            missing.append(enum_name)

    assert missing == [], (
        f"Unmeasured and unblocked EOneAnimType variants: {missing}"
    )
