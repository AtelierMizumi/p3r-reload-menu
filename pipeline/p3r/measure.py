"""Runtime animation tracking and easing curve fitting from 60fps reference footage."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import cv2
import jsonschema
import numpy as np

from p3r import footage, timeline


class MeasureError(RuntimeError):
    """Raised when measurement tracking, fitting, or schema validation fails."""


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def schema_path() -> Path:
    """Return the path to measurement.schema.json."""
    return Path(__file__).resolve().parent / "schemas" / "measurement.schema.json"


def default_measurements_dir() -> Path:
    """Return data/measurements directory."""
    return repo_root() / "data" / "measurements"


def validate_measurement(doc: dict[str, Any]) -> None:
    """Validate a measurement document against measurement.schema.json."""
    schema = json.loads(schema_path().read_text(encoding="utf-8"))
    jsonschema.validate(instance=doc, schema=schema)
    a, b = int(doc["frames"][0]), int(doc["frames"][1])
    if a > b:
        raise MeasureError(f"Invalid frame range [{a}, {b}]")


def resolve_template_path(template: Path | str, *, extract_dir: Path | None = None) -> Path:
    """Resolve a template path or extracted texture asset id/name to a file on disk."""
    cand = Path(template)
    if cand.is_file():
        return cand

    ex_dir = footage.resolve_extract_dir(extract_dir)
    tex_root = ex_dir / "raw" / "textures"
    raw_str = str(template).replace("\\", "/")

    # Direct relative path under raw/textures/
    for suffix in ("", ".png"):
        direct = tex_root / (raw_str.lstrip("/") + suffix)
        if direct.is_file():
            return direct

    # Unreal asset path like P3R/Content/Xrd777/... or /Game/Xrd777/...
    norm = raw_str
    for prefix in ("/Game/", "Game/", "P3R/Content/"):
        if norm.startswith(prefix):
            norm = norm[len(prefix) :]
            break
    if norm.endswith(".uasset"):
        norm = norm[:-7]
    for candidate in (
        tex_root / f"{norm}.png",
        tex_root / "P3R" / "Content" / f"{norm}.png",
    ):
        if candidate.is_file():
            return candidate

    # Filename match inside raw/textures/
    stem = Path(norm).stem
    if tex_root.is_dir():
        matches = sorted(tex_root.rglob(f"{stem}.png"))
        if matches:
            return matches[0]

    raise FileNotFoundError(f"Template image not found for '{template}' (searched {tex_root})")


def _subpixel_peak_1d(left: float, center: float, right: float, *, minimize: bool) -> float:
    denom = left - 2.0 * center + right
    if minimize:
        if denom <= 1e-12:
            return 0.0
    else:
        if denom >= -1e-12:
            return 0.0
    delta = 0.5 * (left - right) / denom
    return float(max(-0.5, min(0.5, delta)))


def _load_template(
    template_path: Path,
    *,
    template_scale: float = 1.0,
) -> tuple[np.ndarray, np.ndarray | None]:
    img = cv2.imread(str(template_path), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise MeasureError(f"Failed to read template image: {template_path}")

    mask: np.ndarray | None = None
    if img.ndim == 2:
        bgr = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    elif img.shape[2] == 4:
        bgr = img[:, :, :3]
        alpha = img[:, :, 3]
        if int(alpha.min()) < 250:
            mask = (alpha > 16).astype(np.uint8) * 255
    else:
        bgr = img[:, :, :3]

    if abs(template_scale - 1.0) > 1e-6:
        new_w = max(2, int(round(bgr.shape[1] * template_scale)))
        new_h = max(2, int(round(bgr.shape[0] * template_scale)))
        interp = cv2.INTER_AREA if template_scale < 1.0 else cv2.INTER_LINEAR
        bgr = cv2.resize(bgr, (new_w, new_h), interpolation=interp)
        if mask is not None:
            mask = cv2.resize(mask, (new_w, new_h), interpolation=cv2.INTER_NEAREST)

    return bgr, mask


def _match_template_subpixel(
    roi_bgr: np.ndarray,
    tmpl_bgr: np.ndarray,
    mask: np.ndarray | None,
) -> tuple[float, float, float, float]:
    """Return (x_local, y_local, score, alpha_est) inside roi_bgr."""
    th, tw = tmpl_bgr.shape[:2]
    rh, rw = roi_bgr.shape[:2]
    if th > rh or tw > rw:
        raise MeasureError(
            f"Template ({tw}x{th}) is larger than ROI ({rw}x{rh})"
        )

    use_sqdiff = mask is not None
    if use_sqdiff:
        res = cv2.matchTemplate(roi_bgr, tmpl_bgr, cv2.TM_SQDIFF_NORMED, mask=mask)
        min_val, _, min_loc, _ = cv2.minMaxLoc(res)
        ix, iy = int(min_loc[0]), int(min_loc[1])
        score = float(1.0 - min_val)
    else:
        res = cv2.matchTemplate(roi_bgr, tmpl_bgr, cv2.TM_CCOEFF_NORMED)
        _, max_val, _, max_loc = cv2.minMaxLoc(res)
        ix, iy = int(max_loc[0]), int(max_loc[1])
        score = float(max_val)

    dx_sub = 0.0
    dy_sub = 0.0
    if 0 < ix < res.shape[1] - 1:
        dx_sub = _subpixel_peak_1d(
            float(res[iy, ix - 1]),
            float(res[iy, ix]),
            float(res[iy, ix + 1]),
            minimize=use_sqdiff,
        )
    if 0 < iy < res.shape[0] - 1:
        dy_sub = _subpixel_peak_1d(
            float(res[iy - 1, ix]),
            float(res[iy, ix]),
            float(res[iy + 1, ix]),
            minimize=use_sqdiff,
        )

    x_local = float(ix) + dx_sub
    y_local = float(iy) + dy_sub

    # Estimate relative contrast/alpha at matched patch
    patch = roi_bgr[iy : iy + th, ix : ix + tw].astype(np.float32)
    t_f = tmpl_bgr.astype(np.float32)
    if mask is not None:
        m_bool = mask > 0
        p_vec = patch[m_bool] - float(patch[m_bool].mean())
        t_vec = t_f[m_bool] - float(t_f[m_bool].mean())
    else:
        p_vec = (patch - float(patch.mean())).ravel()
        t_vec = (t_f - float(t_f.mean())).ravel()
    denom = float(np.dot(t_vec.ravel(), t_vec.ravel()))
    alpha_est = float(np.clip(np.dot(p_vec.ravel(), t_vec.ravel()) / denom, 0.0, 2.0)) if denom > 1e-6 else 1.0
    return x_local, y_local, score, alpha_est


def _estimate_patch_scale_rotation(
    patch_bgr: np.ndarray,
    tmpl_bgr: np.ndarray,
) -> tuple[float, float]:
    """Estimate local scale and rotation (degrees) relative to tmpl_bgr via log-polar phase correlation."""
    g_patch = cv2.cvtColor(patch_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    g_tmpl = cv2.cvtColor(tmpl_bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    if g_patch.shape != g_tmpl.shape or min(g_tmpl.shape) < 8:
        return 1.0, 0.0

    h, w = g_tmpl.shape
    win = cv2.createHanningWindow((w, h), cv2.CV_32F)
    g1 = (g_tmpl - float(g_tmpl.mean())) * win
    g2 = (g_patch - float(g_patch.mean())) * win

    center = (w * 0.5, h * 0.5)
    max_r = min(w, h) * 0.5
    if max_r <= 2.0:
        return 1.0, 0.0
    m_param = w / math.log(max_r)
    flags = cv2.WARP_POLAR_LOG | cv2.WARP_FILL_OUTLIERS
    lp1 = cv2.warpPolar(g1, (w, h), center, max_r, flags)
    lp2 = cv2.warpPolar(g2, (w, h), center, max_r, flags)
    shift, response = cv2.phaseCorrelate(lp1, lp2)
    if response < 0.1:
        return 1.0, 0.0
    scale = float(math.exp(shift[0] / m_param))
    rot_deg = float(-shift[1] * 360.0 / h)
    # Wrap to [-180, 180]
    rot_deg = ((rot_deg + 180.0) % 360.0) - 180.0
    return float(np.clip(scale, 0.25, 4.0)), rot_deg


def _eval_easing_basis(model: str, t: np.ndarray, params: dict[str, Any] | None = None) -> np.ndarray:
    if model == "linear":
        return t
    if model == "cubic-out":
        return 1.0 - np.power(1.0 - t, 3.0)
    if model == "cubic-in":
        return np.power(t, 3.0)
    if model == "cubic-in-out":
        return np.where(t < 0.5, 4.0 * np.power(t, 3.0), 1.0 - np.power(-2.0 * t + 2.0, 3.0) / 2.0)
    if model == "sin-180":
        return np.sin(math.pi * t)
    if model == "power-k":
        assert params is not None
        k = float(params["k"])
        direction = str(params.get("direction", "out"))
        if direction == "in":
            return np.power(t, k)
        return 1.0 - np.power(1.0 - t, k)
    if model == "hermite":
        assert params is not None
        m0 = float(params["m0"])
        m1 = float(params["m1"])
        t2 = t * t
        t3 = t2 * t
        h10 = t3 - 2.0 * t2 + t
        h01 = -2.0 * t3 + 3.0 * t2
        h11 = t3 - t2
        return h10 * m0 + h01 + h11 * m1
    if model == "piecewise-bezier":
        assert params is not None
        p1 = float(params["p1"])
        p2 = float(params["p2"])
        omt = 1.0 - t
        return 3.0 * (omt * omt) * t * p1 + 3.0 * omt * (t * t) * p2 + np.power(t, 3.0)
    raise ValueError(f"Unsupported easing model: {model}")


def _solve_linear_affine(u: np.ndarray, y: np.ndarray) -> tuple[float, float, np.ndarray]:
    """Least-squares fit y ~= start + amp * u, returning (start, end_or_amp, y_pred)."""
    if np.allclose(u, u[0]):
        mean_y = float(np.mean(y))
        return mean_y, mean_y, np.full_like(y, mean_y, dtype=np.float64)
    a_mat = np.column_stack([np.ones_like(u), u])
    coef, _, _, _ = np.linalg.lstsq(a_mat, y, rcond=None)
    start = float(coef[0])
    amp = float(coef[1])
    y_pred = start + amp * u
    return start, amp, y_pred


def _fit_power_k(t: np.ndarray, y: np.ndarray) -> tuple[dict[str, Any], np.ndarray, float]:
    best_max_err = float("inf")
    best_rmse = float("inf")
    best_params: dict[str, Any] = {}
    best_pred = np.zeros_like(y)

    # Coarse grid then local refinement for k in [0.25, 10.0]
    k_grid = np.concatenate([np.linspace(0.3, 4.0, 75), np.linspace(4.2, 10.0, 30)])
    for direction in ("out", "in"):
        best_k_dir = 2.0
        best_rmse_dir = float("inf")
        for k in k_grid:
            u = 1.0 - np.power(1.0 - t, k) if direction == "out" else np.power(t, k)
            _, _, pred = _solve_linear_affine(u, y)
            rmse = float(np.sqrt(np.mean((pred - y) ** 2)))
            if rmse < best_rmse_dir:
                best_rmse_dir = rmse
                best_k_dir = float(k)

        # Fine search around best_k_dir
        fine_grid = np.linspace(max(0.2, best_k_dir - 0.15), best_k_dir + 0.15, 61)
        for k in fine_grid:
            u = 1.0 - np.power(1.0 - t, k) if direction == "out" else np.power(t, k)
            start, amp, pred = _solve_linear_affine(u, y)
            err = np.abs(pred - y)
            max_err = float(np.max(err))
            rmse = float(np.sqrt(np.mean(err ** 2)))
            if (rmse, max_err) < (best_rmse, best_max_err):
                best_rmse = rmse
                best_max_err = max_err
                best_pred = pred
                best_params = {
                    "direction": direction,
                    "k": round(float(k), 4),
                    "startValue": round(start, 4),
                    "endValue": round(start + amp, 4),
                }
    return best_params, best_pred, best_max_err


def _fit_hermite(t: np.ndarray, y: np.ndarray) -> tuple[dict[str, Any], np.ndarray, float]:
    # Fit y = start + amp * (h10*m0 + h01 + h11*m1) via grid over (m0, m1) or linear solve if endpoints fixed
    y0 = float(y[0])
    y1 = float(y[-1])
    amp = y1 - y0
    if abs(amp) < 1e-6:
        pred = np.full_like(y, y0)
        return {"startValue": round(y0, 4), "endValue": round(y1, 4), "m0": 0.0, "m1": 0.0}, pred, float(np.max(np.abs(pred - y)))

    t2 = t * t
    t3 = t2 * t
    h01 = -2.0 * t3 + 3.0 * t2
    h10 = t3 - 2.0 * t2 + t
    h11 = t3 - t2
    target = (y - y0) / amp - h01
    design = np.column_stack([h10, h11])
    coef, _, _, _ = np.linalg.lstsq(design, target, rcond=None)
    m0, m1 = float(coef[0]), float(coef[1])
    u = h10 * m0 + h01 + h11 * m1
    pred = y0 + amp * u
    max_err = float(np.max(np.abs(pred - y)))
    return {
        "startValue": round(y0, 4),
        "endValue": round(y1, 4),
        "m0": round(m0, 4),
        "m1": round(m1, 4),
    }, pred, max_err


def _fit_bezier(t: np.ndarray, y: np.ndarray) -> tuple[dict[str, Any], np.ndarray, float]:
    y0 = float(y[0])
    y1 = float(y[-1])
    amp = y1 - y0
    if abs(amp) < 1e-6:
        pred = np.full_like(y, y0)
        return {"startValue": round(y0, 4), "endValue": round(y1, 4), "p1": 0.0, "p2": 1.0}, pred, float(np.max(np.abs(pred - y)))

    omt = 1.0 - t
    b1 = 3.0 * (omt * omt) * t
    b2 = 3.0 * omt * (t * t)
    b3 = np.power(t, 3.0)
    target = (y - y0) / amp - b3
    design = np.column_stack([b1, b2])
    coef, _, _, _ = np.linalg.lstsq(design, target, rcond=None)
    p1, p2 = float(coef[0]), float(coef[1])
    u = b1 * p1 + b2 * p2 + b3
    pred = y0 + amp * u
    max_err = float(np.max(np.abs(pred - y)))
    return {
        "startValue": round(y0, 4),
        "endValue": round(y1, 4),
        "p1": round(p1, 4),
        "p2": round(p2, 4),
    }, pred, max_err


def fit_easing(
    frames: list[int],
    values: list[float],
    *,
    candidate_models: tuple[str, ...] | None = None,
) -> dict[str, Any]:
    """Fit candidate analytic easing models to (frames, values) and return the best fit."""
    if len(frames) < 2 or len(frames) != len(values):
        raise MeasureError("Need at least 2 matching frame/value samples to fit easing")

    a = int(frames[0])
    b = int(frames[-1])
    span = max(b - a, 1)
    t = np.array([(int(f) - a) / span for f in frames], dtype=np.float64)
    y = np.array(values, dtype=np.float64)

    models_order = candidate_models or (
        "linear",
        "cubic-out",
        "cubic-in",
        "cubic-in-out",
        "sin-180",
        "power-k",
        "hermite",
        "piecewise-bezier",
    )

    candidates: list[tuple[str, dict[str, Any], float, float, int]] = []
    # Complexity rank favors canonical closed-form models when tie-breaking within 0.05 px
    complexity_rank = {
        "linear": 0,
        "cubic-out": 1,
        "cubic-in": 1,
        "cubic-in-out": 1,
        "sin-180": 1,
        "power-k": 2,
        "hermite": 3,
        "piecewise-bezier": 3,
    }

    for model in models_order:
        if model in ("linear", "cubic-out", "cubic-in", "cubic-in-out", "sin-180"):
            u = _eval_easing_basis(model, t)
            start, amp, pred = _solve_linear_affine(u, y)
            err = np.abs(pred - y)
            max_err = float(np.max(err))
            rmse = float(np.sqrt(np.mean(err ** 2)))
            params: dict[str, Any] = {
                "startFrame": a,
                "endFrame": b,
                "durationFrames": b - a,
                "startValue": round(start, 4),
            }
            if model == "sin-180":
                params["amplitude"] = round(amp, 4)
            else:
                params["endValue"] = round(start + amp, 4)
            candidates.append((model, params, max_err, rmse, complexity_rank[model]))
        elif model == "power-k":
            p_params, pred, max_err = _fit_power_k(t, y)
            rmse = float(np.sqrt(np.mean((pred - y) ** 2)))
            p_params["startFrame"] = a
            p_params["endFrame"] = b
            p_params["durationFrames"] = b - a
            candidates.append((model, p_params, max_err, rmse, complexity_rank[model]))
        elif model == "hermite":
            h_params, pred, max_err = _fit_hermite(t, y)
            rmse = float(np.sqrt(np.mean((pred - y) ** 2)))
            h_params["startFrame"] = a
            h_params["endFrame"] = b
            h_params["durationFrames"] = b - a
            candidates.append((model, h_params, max_err, rmse, complexity_rank[model]))
        elif model == "piecewise-bezier":
            b_params, pred, max_err = _fit_bezier(t, y)
            rmse = float(np.sqrt(np.mean((pred - y) ** 2)))
            b_params["startFrame"] = a
            b_params["endFrame"] = b
            b_params["durationFrames"] = b - a
            candidates.append((model, b_params, max_err, rmse, complexity_rank[model]))
        else:
            raise MeasureError(f"Unknown candidate model: {model}")

    # Pick lowest max_err; allow simpler model to win if within 0.05 px of minimum max_err
    min_max_err = min(c[2] for c in candidates)
    close = [c for c in candidates if c[2] <= min_max_err + 0.05]
    best = min(close, key=lambda c: (c[4], c[3], c[2]))
    return {
        "model": best[0],
        "params": best[1],
        "maxErrorPx": round(float(best[2]), 4),
        "rmsePx": round(float(best[3]), 4),
    }


def _select_primary_axis(xs: list[float], ys: list[float], axis: str) -> tuple[list[float], str]:
    if axis == "x":
        return [x - xs[0] for x in xs], "position-x"
    if axis == "y":
        return [y - ys[0] for y in ys], "position-y"
    if axis == "norm":
        return [math.hypot(x - xs[0], y - ys[0]) for x, y in zip(xs, ys, strict=True)], "position-norm"

    span_x = max(xs) - min(xs)
    span_y = max(ys) - min(ys)
    if span_x >= span_y and span_x >= 0.5:
        # Preserve sign of primary direction
        sign = 1.0 if (xs[-1] - xs[0]) >= 0 else -1.0
        return [sign * (x - xs[0]) for x in xs], "position-x"
    if span_y >= 0.5:
        sign = 1.0 if (ys[-1] - ys[0]) >= 0 else -1.0
        return [sign * (y - ys[0]) for y in ys], "position-y"
    return [math.hypot(x - xs[0], y - ys[0]) for x, y in zip(xs, ys, strict=True)], "position-norm"


def _track_edge_1d(
    frames_bgr: list[np.ndarray],
    roi: tuple[int, int, int, int],
    axis: str,
) -> tuple[list[float], list[float], list[float]]:
    """Track dominant edge position inside ROI along x or y using gradient peak + parabolic subpixel fit."""
    rx, ry, rw, rh = roi
    xs: list[float] = []
    ys: list[float] = []
    scores: list[float] = []
    use_x = axis != "y"

    for bgr in frames_bgr:
        crop = bgr[ry : ry + rh, rx : rx + rw]
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY).astype(np.float64)
        profile = gray.mean(axis=0) if use_x else gray.mean(axis=1)
        grad = np.abs(np.diff(profile))
        if len(grad) < 3:
            xs.append(float(rx))
            ys.append(float(ry))
            scores.append(0.0)
            continue
        idx = int(np.argmax(grad))
        sub = 0.0
        if 0 < idx < len(grad) - 1:
            sub = _subpixel_peak_1d(float(grad[idx - 1]), float(grad[idx]), float(grad[idx + 1]), minimize=False)
        pos = float(idx) + 0.5 + sub
        if use_x:
            xs.append(float(rx) + pos)
            ys.append(float(ry))
        else:
            xs.append(float(rx))
            ys.append(float(ry) + pos)
        scores.append(float(grad[idx]) / 255.0)
    return xs, ys, scores


def _track_ridge_1d(
    frames_bgr: list[np.ndarray],
    roi: tuple[int, int, int, int],
    axis: str,
) -> tuple[list[float], list[float], list[float]]:
    """Track brightest 1D line/ridge peak inside ROI along x or y with parabolic subpixel fit."""
    rx, ry, rw, rh = roi
    xs: list[float] = []
    ys: list[float] = []
    scores: list[float] = []
    use_x = axis != "y"

    for bgr in frames_bgr:
        crop = bgr[ry : ry + rh, rx : rx + rw]
        # Use red channel or luminance (red is minimal on deep blue P3R backgrounds, crisp on white/cyan lines)
        luma = crop[:, :, 2].astype(np.float64)
        profile = luma.mean(axis=0) if use_x else luma.mean(axis=1)
        if len(profile) < 3:
            xs.append(float(rx))
            ys.append(float(ry))
            scores.append(0.0)
            continue
        idx = int(np.argmax(profile))
        sub = 0.0
        if 0 < idx < len(profile) - 1:
            sub = _subpixel_peak_1d(
                float(profile[idx - 1]),
                float(profile[idx]),
                float(profile[idx + 1]),
                minimize=False,
            )
        pos = float(idx) + sub
        if use_x:
            xs.append(float(rx) + pos)
            ys.append(float(ry))
        else:
            xs.append(float(rx))
            ys.append(float(ry) + pos)
        scores.append(float(profile[idx]) / 255.0)
    return xs, ys, scores


def track(
    *,
    footage_id: str,
    frame_range: tuple[int, int],
    roi: tuple[int, int, int, int],
    template: Path | str | None = None,
    frames_dir: Path | None = None,
    anim_type: str = "unknown",
    measurement_id: str | None = None,
    out_path: Path | None = None,
    axis: str = "auto",
    method: str = "auto",
    template_scale: float = 1.0,
    fit_models: tuple[str, ...] | None = None,
    param_refs: list[str] | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    """Track a UI element across frames [a, b] inside ROI and fit an analytic easing curve."""
    a, b = int(frame_range[0]), int(frame_range[1])
    if a < 0 or b <= a:
        raise MeasureError(f"Frame range must satisfy 0 <= a < b, got [{a}, {b}]")

    rx, ry, rw, rh = (int(v) for v in roi)
    if rw <= 0 or rh <= 0:
        raise MeasureError(f"ROI width and height must be positive, got {roi}")

    fdir = frames_dir or timeline.default_frames_dir(footage_id)
    if not fdir.is_dir():
        raise FileNotFoundError(f"Frames directory not found: {fdir}")

    frame_indices = list(range(a, b + 1))
    frames_bgr: list[np.ndarray] = []
    for fidx in frame_indices:
        fpath = fdir / f"{fidx:06d}.png"
        if not fpath.is_file():
            raise FileNotFoundError(f"Missing frame PNG: {fpath}")
        img = cv2.imread(str(fpath), cv2.IMREAD_COLOR)
        if img is None:
            raise MeasureError(f"Failed to decode frame PNG: {fpath}")
        frames_bgr.append(img)

    img_h, img_w = frames_bgr[0].shape[:2]
    x0 = max(0, rx)
    y0 = max(0, ry)
    x1 = min(img_w, rx + rw)
    y1 = min(img_h, ry + rh)
    if x1 <= x0 or y1 <= y0:
        raise MeasureError(f"ROI {roi} is outside frame dimensions {img_w}x{img_h}")
    clamped_roi = (x0, y0, x1 - x0, y1 - y0)

    tmpl_label = str(template) if template is not None else f"{method}-profile"
    use_template = method in ("auto", "template") and template is not None
    if method in ("edge", "ridge"):
        use_template = False

    xs: list[float] = []
    ys: list[float] = []
    alphas: list[float] = []
    scales: list[float] = []
    rotations: list[float] = []
    scores: list[float] = []

    if use_template:
        assert template is not None
        tmpl_path = resolve_template_path(template)
        tmpl_bgr, tmpl_mask = _load_template(tmpl_path, template_scale=template_scale)
        th, tw = tmpl_bgr.shape[:2]
        for bgr in frames_bgr:
            roi_bgr = bgr[y0:y1, x0:x1]
            xl, yl, sc, al = _match_template_subpixel(roi_bgr, tmpl_bgr, tmpl_mask)
            ix = int(round(xl))
            iy = int(round(yl))
            ix = max(0, min(roi_bgr.shape[1] - tw, ix))
            iy = max(0, min(roi_bgr.shape[0] - th, iy))
            patch = roi_bgr[iy : iy + th, ix : ix + tw]
            scl, rot = _estimate_patch_scale_rotation(patch, tmpl_bgr)
            xs.append(float(x0) + xl)
            ys.append(float(y0) + yl)
            alphas.append(al)
            scales.append(scl)
            rotations.append(rot)
            scores.append(sc)
        used_method = "template-subpixel"
    elif method == "ridge":
        xs, ys, scores = _track_ridge_1d(frames_bgr, clamped_roi, axis)
        alphas = [1.0] * len(frame_indices)
        scales = [1.0] * len(frame_indices)
        rotations = [0.0] * len(frame_indices)
        used_method = "ridge-subpixel"
    else:
        xs, ys, scores = _track_edge_1d(frames_bgr, clamped_roi, axis)
        alphas = [1.0] * len(frame_indices)
        scales = [1.0] * len(frame_indices)
        rotations = [0.0] * len(frame_indices)
        used_method = "edge-gradient-subpixel"

    if axis == "alpha":
        values = alphas
        signal = "alpha"
    elif axis == "scale":
        values = scales
        signal = "scale"
    elif axis == "rotation":
        values = rotations
        signal = "rotation"
    else:
        values, signal = _select_primary_axis(xs, ys, axis)

    fit = fit_easing(frame_indices, values, candidate_models=fit_models)

    v_min = min(values)
    v_max = max(values)
    v_span = v_max - v_min
    samples: list[dict[str, Any]] = []
    for idx, fidx in enumerate(frame_indices):
        u_norm = (values[idx] - values[0]) / (values[-1] - values[0]) if abs(values[-1] - values[0]) > 1e-6 else (
            (values[idx] - v_min) / v_span if v_span > 1e-6 else 0.0
        )
        samples.append(
            {
                "frame": int(fidx),
                "value": round(float(values[idx]), 4),
                "x": round(float(xs[idx]), 4),
                "y": round(float(ys[idx]), 4),
                "dx": round(float(xs[idx] - xs[0]), 4),
                "dy": round(float(ys[idx] - ys[0]), 4),
                "alpha": round(float(alphas[idx]), 4),
                "scale": round(float(scales[idx]), 4),
                "rotationDeg": round(float(rotations[idx]), 4),
                "score": round(float(scores[idx]), 4),
                "u": round(float(u_norm), 4),
            }
        )

    mid = measurement_id or f"anim-{anim_type.lower()}"
    doc: dict[str, Any] = {
        "id": mid,
        "animType": anim_type,
        "footageId": footage_id,
        "frames": [a, b],
        "roi": list(clamped_roi),
        "template": tmpl_label,
        "method": used_method,
        "signal": signal,
        "samples": samples,
        "fit": fit,
    }
    if param_refs:
        doc["paramRefs"] = list(param_refs)
    if notes:
        doc["notes"] = notes

    validate_measurement(doc)

    target = out_path or (default_measurements_dir() / f"{mid}.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return doc
