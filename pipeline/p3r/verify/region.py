"""Per-region colour parity between rendered checkpoints and reference footage.

Whole-frame SSIM hides the defects that matter (a flat face is a few hundred pixels of a
1280x720 frame). Each region in data/parity-regions.json names one crop box on one footage
frame, one metric and a pass band, so a shader change is judged on the exact pixels it targets.

Metrics:
- hueShare: among bright pixels (V >= valueMin) that are either near-white (S < sat[0]) or
  inside the hue band with sat[0] <= S <= sat[1], the fraction that is inside the hue band.
  Used for the cyan shadow wash on the face. The pass band is compared to the render; the
  footage value is reported alongside so the band can be audited.
- maskIoU: intersection over union of the pixels inside the hue band (S >= satMin, V >= valueMin)
  in footage and render. Used for the Camp hologram shards, whose colour depends on what lies
  under them but whose shape and placement come straight from T_UI_HologramMask_A..D.
- meanLabDelta: CIE76 distance between the mean CIELAB colour of the box in footage and render.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from p3r import footage
from p3r.verify.visual import default_renders_dir, resize_to_match

METRICS = ("hueShare", "maskIoU", "meanLabDelta", "darkShare", "brightShare")
DEFAULT_REF_SIZE = (1280, 720)

Box = tuple[int, int, int, int]


@dataclass(frozen=True)
class RegionSpec:
    footage_id: str
    ref_size: tuple[int, int]
    regions: list[dict[str, Any]]


@dataclass(frozen=True)
class RegionResult:
    id: str
    frame: int
    metric: str
    footage: float | None
    render: float
    target: dict[str, float]
    passed: bool


def default_regions_path() -> Path:
    """Return <repo>/data/parity-regions.json."""
    return footage.repo_root() / "data" / "parity-regions.json"


def load_regions(path: Path, *, screen_id: str | None = None) -> RegionSpec:
    """Load a parity-regions document, optionally keeping only one screen's regions."""
    doc = json.loads(path.read_text(encoding="utf-8"))
    ref_w, ref_h = (int(v) for v in doc.get("refSize", DEFAULT_REF_SIZE))
    regions = [r for r in doc["regions"] if screen_id is None or r["screen"] == screen_id]
    return RegionSpec(footage_id=str(doc["footageId"]), ref_size=(ref_w, ref_h), regions=regions)


def _crop(img_bgr: np.ndarray, box: Box) -> np.ndarray:
    x0, y0, x1, y1 = box
    return img_bgr[y0:y1, x0:x1]


def _hsv(img_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Float HSV (hue in degrees, S and V in [0, 1]) without OpenCV's 2-degree hue quantisation."""
    rgb = img_bgr[..., ::-1].astype(np.float64) / 255.0
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    chroma = mx - mn
    sat = np.divide(chroma, mx, out=np.zeros_like(mx), where=mx > 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    safe = np.where(chroma > 0, chroma, 1.0)
    hue = np.where(
        mx == r,
        ((g - b) / safe) % 6.0,
        np.where(mx == g, (b - r) / safe + 2.0, (r - g) / safe + 4.0),
    )
    hue = np.where(chroma > 0, hue * 60.0, 0.0)
    return hue, sat, mx


def hue_share(
    img_bgr: np.ndarray,
    box: Box,
    hue_deg: tuple[float, float],
    sat: tuple[float, float],
    value_min: float,
) -> float:
    """Fraction of bright near-white-or-tinted pixels in ``box`` whose hue lies in ``hue_deg``."""
    hue, s, v = _hsv(_crop(img_bgr, box))
    bright = v >= value_min
    white = bright & (s < sat[0])
    tinted = bright & (s >= sat[0]) & (s <= sat[1]) & (hue >= hue_deg[0]) & (hue <= hue_deg[1])
    n_white = int(white.sum())
    n_tinted = int(tinted.sum())
    total = n_white + n_tinted
    return n_tinted / total if total else 0.0


def _hue_mask(
    img_bgr: np.ndarray, box: Box, hue_deg: tuple[float, float], sat_min: float, value_min: float
) -> np.ndarray:
    hue, s, v = _hsv(_crop(img_bgr, box))
    return (hue >= hue_deg[0]) & (hue <= hue_deg[1]) & (s >= sat_min) & (v >= value_min)


def mask_iou(
    a_bgr: np.ndarray,
    b_bgr: np.ndarray,
    box: Box,
    hue_deg: tuple[float, float],
    sat_min: float,
    value_min: float,
) -> float:
    """IoU of the in-band pixel masks of ``box`` in the two images (0 when both are empty)."""
    ma = _hue_mask(a_bgr, box, hue_deg, sat_min, value_min)
    mb = _hue_mask(b_bgr, box, hue_deg, sat_min, value_min)
    union = int((ma | mb).sum())
    return int((ma & mb).sum()) / union if union else 0.0


def _mean_lab(img_bgr: np.ndarray, box: Box) -> np.ndarray:
    crop = _crop(img_bgr, box).astype(np.float32) / 255.0
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2Lab)
    return lab.reshape(-1, 3).mean(axis=0)


def mean_lab_delta(a_bgr: np.ndarray, b_bgr: np.ndarray, box: Box) -> float:
    """CIE76 distance between the mean CIELAB colours of ``box`` in the two images."""
    return float(np.linalg.norm(_mean_lab(a_bgr, box) - _mean_lab(b_bgr, box)))


def dark_share(img_bgr: np.ndarray, box: Box, max_gray: float) -> float:
    """Fraction of pixels in ``box`` whose luminance is <= ``max_gray`` (0..255)."""
    gray = cv2.cvtColor(_crop(img_bgr, box), cv2.COLOR_BGR2GRAY)
    return float((gray <= max_gray).mean())


def bright_share(img_bgr: np.ndarray, box: Box, min_gray: float) -> float:
    """Fraction of pixels in ``box`` whose luminance is >= ``min_gray`` (0..255)."""
    gray = cv2.cvtColor(_crop(img_bgr, box), cv2.COLOR_BGR2GRAY)
    return float((gray >= min_gray).mean())


def _within(value: float, target: dict[str, float]) -> bool:
    if "min" in target and value < float(target["min"]):
        return False
    if "max" in target and value > float(target["max"]):
        return False
    return True


def _read(path: Path, label: str) -> np.ndarray:
    if not path.is_file():
        raise FileNotFoundError(f"{label} not found: {path}")
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise RuntimeError(f"Failed to decode {label}: {path}")
    return img


def evaluate_regions(
    footage_id: str,
    regions: list[dict[str, Any]],
    *,
    ref_size: tuple[int, int] = DEFAULT_REF_SIZE,
    frames_dir: Path | None = None,
    renders_dir: Path | None = None,
    extract_dir: Path | None = None,
) -> list[RegionResult]:
    """Measure every region on footage and render frames resized to ``ref_size`` (w, h)."""
    fdir = frames_dir or (
        footage.resolve_extract_dir(extract_dir) / "ground-truth" / footage_id / "frames"
    )
    rdir = renders_dir or default_renders_dir(footage_id, extract_dir=extract_dir)
    target_hw = (ref_size[1], ref_size[0])

    results: list[RegionResult] = []
    for reg in regions:
        metric = str(reg["metric"])
        if metric not in METRICS:
            raise ValueError(f"Region {reg['id']!r}: unknown metric {metric!r} (expected {METRICS})")
        frame = int(reg["frame"])
        box: Box = tuple(int(v) for v in reg["box"])  # type: ignore[assignment]
        name = f"{frame:06d}.png"
        gt = resize_to_match(_read(fdir / name, "Ground-truth frame"), target_hw)
        rd = resize_to_match(_read(rdir / name, "Rendered frame"), target_hw)
        target = {k: float(v) for k, v in reg["target"].items()}

        if metric == "hueShare":
            args = (
                (float(reg["hueDeg"][0]), float(reg["hueDeg"][1])),
                (float(reg["sat"][0]), float(reg["sat"][1])),
                float(reg["valueMin"]),
            )
            fval: float | None = hue_share(gt, box, *args)
            rval = hue_share(rd, box, *args)
        elif metric == "maskIoU":
            fval = None
            rval = mask_iou(
                gt,
                rd,
                box,
                (float(reg["hueDeg"][0]), float(reg["hueDeg"][1])),
                float(reg["satMin"]),
                float(reg["valueMin"]),
            )
        elif metric == "darkShare":
            max_g = float(reg["maxGray"])
            fval = dark_share(gt, box, max_g)
            rval = dark_share(rd, box, max_g)
        elif metric == "brightShare":
            min_g = float(reg["minGray"])
            fval = bright_share(gt, box, min_g)
            rval = bright_share(rd, box, min_g)
        else:
            fval = None
            rval = mean_lab_delta(gt, rd, box)

        results.append(
            RegionResult(
                id=str(reg["id"]),
                frame=frame,
                metric=metric,
                footage=fval,
                render=rval,
                target=target,
                passed=_within(rval, target),
            )
        )
    return results
