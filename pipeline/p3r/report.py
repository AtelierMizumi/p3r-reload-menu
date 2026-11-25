"""HTML verification gallery generator (`p3r report gallery`)."""

from __future__ import annotations

import html
import json
import os
from pathlib import Path
from typing import Any

from p3r import footage, inventory, timeline
from p3r.verify import timing, visual


def default_gallery_path(*, extract_dir: Path | None = None) -> Path:
    """Return $P3R_EXTRACT_DIR/reports/visual/index.html."""
    return visual.default_visual_reports_dir(extract_dir=extract_dir) / "index.html"


def _rel_href(target: Path, base_dir: Path) -> str:
    return os.path.relpath(target, start=base_dir).replace("\\", "/")


def _badge(passed: bool | None, label_pass: str = "PASS", label_fail: str = "FAIL") -> str:
    if passed is None:
        return '<span class="badge badge-pending">PENDING</span>'
    if passed:
        return f'<span class="badge badge-pass">{html.escape(label_pass)}</span>'
    return f'<span class="badge badge-fail">{html.escape(label_fail)}</span>'


def build_gallery(
    footage_id: str | None = None,
    *,
    visual_report_path: Path | None = None,
    timing_report_path: Path | None = None,
    requirements_path: Path | None = None,
    timeline_path: Path | None = None,
    out_path: Path | None = None,
    registry_path: Path | None = None,
    extract_dir: Path | None = None,
) -> dict[str, Any]:
    """Generate $P3R_EXTRACT_DIR/reports/visual/index.html from visual + timing reports."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or str(reg.get("primary") or "4d6x1CIgLSc")

    vis_file = visual_report_path or visual.default_report_path(target_id, extract_dir=extract_dir)
    tim_file = timing_report_path or timing.default_timing_report_path(
        target_id, extract_dir=extract_dir
    )
    req_file = requirements_path or inventory.default_requirements_path()
    tl_file = timeline_path or timeline.default_timeline_path(target_id)
    gallery_file = out_path or default_gallery_path(extract_dir=extract_dir)
    gallery_dir = gallery_file.parent

    vis_doc: dict[str, Any] = (
        json.loads(vis_file.read_text(encoding="utf-8")) if vis_file.is_file() else {}
    )
    tim_doc: dict[str, Any] = (
        json.loads(tim_file.read_text(encoding="utf-8")) if tim_file.is_file() else {}
    )
    req_doc: dict[str, Any] = (
        json.loads(req_file.read_text(encoding="utf-8")) if req_file.is_file() else {"screens": []}
    )
    tl_doc: dict[str, Any] = (
        json.loads(tl_file.read_text(encoding="utf-8")) if tl_file.is_file() else {"segments": []}
    )

    vis_screens: dict[str, Any] = vis_doc.get("screens", {})
    tim_screens: dict[str, Any] = tim_doc.get("screens", {})

    # Determine canonical screen order from timeline + asset-requirements
    screen_order: list[str] = []
    for scr in req_doc.get("screens", []):
        sid = str(scr["screenId"])
        if sid not in screen_order:
            screen_order.append(sid)
    for seg in tl_doc.get("segments", []):
        sid = str(seg["screenId"])
        if sid not in screen_order:
            screen_order.append(sid)
    for sid in (*vis_screens.keys(), *tim_screens.keys()):
        if sid not in screen_order:
            screen_order.append(sid)

    # Collect UNVERIFIED-VISUAL sub-states from asset-requirements.json
    unverified_rows: list[dict[str, Any]] = []
    for scr in req_doc.get("screens", []):
        sid = str(scr["screenId"])
        for sub in scr.get("subStates", []):
            if sub.get("status") == "UNVERIFIED-VISUAL":
                unverified_rows.append(
                    {
                        "screenId": sid,
                        "subStateId": str(sub["subStateId"]),
                        "status": str(sub["status"]),
                        "assetCount": len(sub.get("assets", [])),
                    }
                )

    total_checkpoints = sum(
        int(s.get("checkpointCount", 0)) for s in vis_screens.values()
    )
    passed_checkpoints = sum(
        sum(1 for cp in s.get("checkpoints", []) if cp.get("passed"))
        for s in vis_screens.values()
    )
    total_events = sum(int(s.get("eventCount", 0)) for s in tim_screens.values())
    passed_events = sum(
        sum(1 for ev in s.get("events", []) if ev.get("passed"))
        for s in tim_screens.values()
    )

    sections_html: list[str] = []
    for sid in screen_order:
        v_scr = vis_screens.get(sid)
        t_scr = tim_screens.get(sid)
        if v_scr is None and t_scr is None:
            continue

        v_badge = _badge(v_scr["passed"] if v_scr else None, "VISUAL PASS", "VISUAL FAIL")
        t_badge = _badge(t_scr["passed"] if t_scr else None, "TIMING PASS", "TIMING FAIL")

        rows_html: list[str] = []
        if v_scr:
            for cp in v_scr.get("checkpoints", []):
                gt_rel = _rel_href(Path(cp["groundTruthPath"]), gallery_dir)
                ren_rel = _rel_href(Path(cp["renderPath"]), gallery_dir)
                hm_rel = _rel_href(Path(cp["heatmapPath"]), gallery_dir)
                bad_pct = float(cp["maxBadRegionFrac"]) * 100.0
                rows_html.append(
                    "<tr>"
                    f"<td><code>{int(cp['frame']):06d}</code></td>"
                    f"<td><code>{html.escape(str(cp['subStateId']))}</code></td>"
                    f"<td><a href=\"{html.escape(gt_rel)}\"><img src=\"{html.escape(gt_rel)}\" loading=\"lazy\" alt=\"gt {int(cp['frame'])}\"></a></td>"
                    f"<td><a href=\"{html.escape(ren_rel)}\"><img src=\"{html.escape(ren_rel)}\" loading=\"lazy\" alt=\"render {int(cp['frame'])}\"></a></td>"
                    f"<td><a href=\"{html.escape(hm_rel)}\"><img src=\"{html.escape(hm_rel)}\" loading=\"lazy\" alt=\"heatmap {int(cp['frame'])}\"></a></td>"
                    f"<td>{float(cp['meanSsim']):.4f}</td>"
                    f"<td>{bad_pct:.3f}%</td>"
                    f"<td>{_badge(bool(cp['passed']))}</td>"
                    "</tr>"
                )
        else:
            rows_html.append('<tr><td colspan="8">No visual checkpoints rendered yet.</td></tr>')

        timing_rows_html: list[str] = []
        if t_scr and t_scr.get("events"):
            for ev in t_scr["events"]:
                timing_rows_html.append(
                    "<tr>"
                    f"<td><code>{int(ev['frame']):06d}</code></td>"
                    f"<td><code>{html.escape(str(ev['event']))}</code></td>"
                    f"<td>{ev['footageOnset'] if ev['footageOnset'] is not None else 'none'}</td>"
                    f"<td>{ev['renderOnset'] if ev['renderOnset'] is not None else 'none'}</td>"
                    f"<td>{ev['deltaFrames'] if ev['deltaFrames'] is not None else 'n/a'}</td>"
                    f"<td>{_badge(bool(ev['passed']))}</td>"
                    "</tr>"
                )

        timing_block = ""
        if timing_rows_html:
            timing_block = (
                "<h4>Animation Onset Timing</h4>"
                '<table class="timing-table">'
                "<thead><tr><th>Expected Frame</th><th>Event</th><th>Footage Onset</th><th>Render Onset</th><th>Delta (frames)</th><th>Status</th></tr></thead>"
                f"<tbody>{''.join(timing_rows_html)}</tbody>"
                "</table>"
            )

        sections_html.append(
            f'<section class="screen-section" id="screen-{html.escape(sid)}">'
            f"<h3>Screen: <code>{html.escape(sid)}</code> {v_badge} {t_badge}</h3>"
            '<table class="visual-table">'
            "<thead><tr><th>Frame</th><th>Sub-state</th><th>Footage</th><th>Render</th><th>Diff Heatmap</th><th>SSIM</th><th>Max Bad Region %</th><th>Status</th></tr></thead>"
            f"<tbody>{''.join(rows_html)}</tbody>"
            "</table>"
            f"{timing_block}"
            "</section>"
        )

    unverified_rows_html = "\n".join(
        "<tr>"
        f"<td><code>{html.escape(row['screenId'])}</code></td>"
        f"<td><code>{html.escape(row['subStateId'])}</code></td>"
        f"<td><span class=\"badge badge-unverified\">{html.escape(row['status'])}</span></td>"
        f"<td>{row['assetCount']}</td>"
        "</tr>"
        for row in unverified_rows
    )

    doc_html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>P3R Camp Menu Verification Gallery — {html.escape(target_id)}</title>
<style>
  :root {{
    color-scheme: dark;
    --bg: #0c1220;
    --panel: #141d31;
    --border: #253352;
    --text: #e6edf7;
    --muted: #93a4c3;
    --pass: #22c55e;
    --fail: #ef4444;
    --warn: #f59e0b;
  }}
  body {{ font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 24px; }}
  h1, h2, h3, h4 {{ margin: 0 0 12px 0; }}
  .summary {{ background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; }}
  .summary p {{ margin: 6px 0; color: var(--muted); }}
  .screen-section {{ background: var(--panel); border: 1px solid var(--border); border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 16px; }}
  th, td {{ border: 1px solid var(--border); padding: 8px 10px; text-align: left; vertical-align: middle; font-size: 13px; }}
  th {{ background: #1a2640; }}
  .visual-table img {{ width: 240px; height: auto; display: block; border-radius: 4px; background: #000; }}
  .badge {{ display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; }}
  .badge-pass {{ background: rgba(34, 197, 94, 0.18); color: var(--pass); border: 1px solid var(--pass); }}
  .badge-fail {{ background: rgba(239, 68, 68, 0.18); color: var(--fail); border: 1px solid var(--fail); }}
  .badge-pending, .badge-unverified {{ background: rgba(245, 158, 11, 0.18); color: var(--warn); border: 1px solid var(--warn); }}
</style>
</head>
<body>
  <header class="summary">
    <h1>P3R Camp Menu Verification Gallery</h1>
    <p>Footage: <code>{html.escape(target_id)}</code> · Gate thresholds: Mean SSIM &ge; {visual.SSIM_THRESHOLD:.2f}, 8-connected local SSIM &lt; {visual.LOCAL_SSIM_THRESHOLD:.2f} region &le; {visual.MAX_BAD_REGION_FRAC * 100:.1f}%, animation onset &le; &plusmn;1 frame @ 60 fps.</p>
    <p>Checkpoints passed: <strong>{passed_checkpoints}/{total_checkpoints}</strong> · Timing events passed: <strong>{passed_events}/{total_events}</strong> · Unverified-Visual sub-states: <strong>{len(unverified_rows)}</strong></p>
  </header>

  {''.join(sections_html) if sections_html else '<section class="screen-section"><p>No verified screens recorded yet.</p></section>'}

  <section class="screen-section" id="unverified-visual">
    <h2>UNVERIFIED-VISUAL Sub-states ({len(unverified_rows)})</h2>
    <p style="color: var(--muted);">Built strictly from Extracted Data (R10); no Reference Footage span exists for visual SSIM comparison.</p>
    <table>
      <thead><tr><th>Screen</th><th>Sub-state</th><th>Status</th><th>Required Assets</th></tr></thead>
      <tbody>{unverified_rows_html}</tbody>
    </table>
  </section>
</body>
</html>
"""

    gallery_dir.mkdir(parents=True, exist_ok=True)
    gallery_file.write_text(doc_html, encoding="utf-8")

    return {
        "footageId": target_id,
        "galleryPath": str(gallery_file),
        "screenCount": len(sections_html),
        "checkpointCount": total_checkpoints,
        "eventCount": total_events,
        "unverifiedVisualCount": len(unverified_rows),
    }
