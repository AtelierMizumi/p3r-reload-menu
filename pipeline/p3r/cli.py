"""CLI entry point for the p3r pipeline."""

import json
from pathlib import Path
from typing import Annotated

import typer

from p3r import audio, extract, fixture, footage, gen, inventory, measure, report, shaders, timeline
from p3r.verify import audio_loudness as verify_audio_loudness_mod
from p3r.verify import motion as verify_motion_mod
from p3r.verify import region as verify_region_mod
from p3r.verify import timing as verify_timing_mod
from p3r.verify import visual as verify_visual_mod

app = typer.Typer(
    name="p3r",
    help="Persona 3 Reload Camp Menu pipeline CLI.",
    no_args_is_help=True,
)

footage_app = typer.Typer(help="Manage reference footage and extract frames.", no_args_is_help=True)
inventory_app = typer.Typer(help="Inspect and validate screen asset inventory.", no_args_is_help=True)
timeline_app = typer.Typer(help="Analyze and validate footage timelines.", no_args_is_help=True)
fixture_app = typer.Typer(help="Validate footage fixture state JSON.", no_args_is_help=True)
extract_app = typer.Typer(help="Run bulk asset extraction.", no_args_is_help=True)
gen_app = typer.Typer(help="Generate TypeScript modules and provenance.", invoke_without_command=True)
shaders_app = typer.Typer(help="Decompile game shader bytecode.", no_args_is_help=True)
measure_app = typer.Typer(help="Calibrate and compute footage measurements.", no_args_is_help=True)
verify_app = typer.Typer(help="Verify rendered frames and animation timing.", no_args_is_help=True)
audio_app = typer.Typer(help="Decode and verify game audio cues.", no_args_is_help=True)
report_app = typer.Typer(help="Build visual and verification reports.", no_args_is_help=True)


@footage_app.command("add")
def footage_add(
    path: Annotated[Path, typer.Argument(help="Local path to footage video file.")],
    footage_id: Annotated[str, typer.Option("--id", help="Unique footage identifier.")],
    source: Annotated[str, typer.Option("--source", help="Origin URL or file path.")],
    added_by: Annotated[str, typer.Option("--added-by", help="Author or agent name.")] = "cli",
    notes: Annotated[str, typer.Option("--notes", help="Optional notes.")] = "",
) -> None:
    """Copy local footage into $P3R_EXTRACT_DIR/footage/ and register its probe metadata."""
    entry = footage.add(
        path,
        footage_id=footage_id,
        source=source,
        added_by=added_by,
        notes=notes,
    )
    typer.echo(
        f"Registered {entry['id']}: {entry['width']}x{entry['height']} @ {entry['fps']} fps, "
        f"{entry['frameCount']} frames, sha256={entry['sha256']}"
    )


@footage_app.command("fetch")
def footage_fetch(
    url: Annotated[str, typer.Argument(help="YouTube or media URL to download.")],
    footage_id: Annotated[str, typer.Option("--id", help="Unique footage identifier.")],
    added_by: Annotated[str, typer.Option("--added-by", help="Author or agent name.")] = "cli",
    notes: Annotated[str, typer.Option("--notes", help="Optional notes.")] = "",
) -> None:
    """Download <=1080p60 footage via yt-dlp into $P3R_EXTRACT_DIR/footage/ and register it."""
    entry = footage.fetch(
        url,
        footage_id=footage_id,
        added_by=added_by,
        notes=notes,
    )
    typer.echo(
        f"Fetched & registered {entry['id']}: {entry['width']}x{entry['height']} @ {entry['fps']} fps, "
        f"{entry['frameCount']} frames, sha256={entry['sha256']}"
    )


@footage_app.command("frames")
def footage_frames(
    footage_id: Annotated[str, typer.Argument(help="Registered footage identifier.")],
) -> None:
    """Extract 0-indexed lossless PNG frames and 48 kHz audio.wav."""
    result = footage.frames(footage_id)
    typer.echo(
        f"Extracted {result['frameCount']} frames to {result['framesDir']}"
        + (f" and audio to {result['audioWav']}" if result["audioWav"] else "")
    )


@footage_app.command("set-primary")
def footage_set_primary(
    footage_id: Annotated[str, typer.Argument(help="Registered footage identifier.")],
) -> None:
    """Set the primary footage identifier in data/footage-registry.json."""
    footage.set_primary(footage_id)
    typer.echo(f"Primary footage set to {footage_id}")


@inventory_app.command("check")
def inventory_check(
    requirements: Annotated[
        Path | None,
        typer.Option("--requirements", help="Path to asset-requirements.json."),
    ] = None,
    index: Annotated[
        Path | None,
        typer.Option("--index", help="Path to raw/index.json."),
    ] = None,
    registry: Annotated[
        Path | None,
        typer.Option("--registry", help="Path to footage-registry.json."),
    ] = None,
) -> None:
    """Validate data/asset-requirements.json against raw/index.json and footage-registry.json."""
    try:
        summary = inventory.check(
            requirements_path=requirements,
            index_path=index,
            registry_path=registry,
        )
    except (inventory.InventoryError, FileNotFoundError) as exc:
        typer.echo(f"Inventory check failed: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    typer.echo(
        f"Inventory OK: {summary['screenCount']} screens, "
        f"{summary['subStateCount']} sub-states "
        f"({summary['verifiedPendingCount']} VERIFIED-PENDING, "
        f"{summary['unverifiedVisualCount']} UNVERIFIED-VISUAL), "
        f"{summary['uniqueAssetCount']} unique assets"
    )


@extract_app.command("run")
def extract_run(
    requirements: Annotated[
        Path | None,
        typer.Option("--requirements", help="Path to asset-requirements.json."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR output root."),
    ] = None,
    paks: Annotated[
        Path | None,
        typer.Option("--paks", help="Override $P3R_PAKS_DIR pak directory."),
    ] = None,
    mappings: Annotated[
        Path | None,
        typer.Option("--mappings", help="Optional JSON type mappings file."),
    ] = None,
    screen: Annotated[
        str | None,
        typer.Option("--screen", help="Extract assets for a single screenId only."),
    ] = None,
    mode: Annotated[
        str | None,
        typer.Option("--mode", help="Run only one extractor mode batch."),
    ] = None,
    append: Annotated[
        bool,
        typer.Option("--append", help="Append to existing manifest.jsonl instead of resetting."),
    ] = False,
) -> None:
    """Batch-extract all required assets in data/asset-requirements.json into $P3R_EXTRACT_DIR/raw."""
    summary = extract.run(
        requirements_path=requirements,
        extract_dir=extract_dir,
        paks_dir=paks,
        mappings_path=mappings,
        screen_id=screen,
        only_mode=mode,
        clean_manifest=not append,
    )
    mode_summary = ", ".join(f"{k}={v}" for k, v in summary["modes"].items())
    typer.echo(
        f"Extraction complete: {summary['uniqueAssets']} unique assets "
        f"({mode_summary}); manifest={summary['manifestLines']} lines at {summary['manifestPath']}"
    )


@timeline_app.command("diffcurve")
def timeline_diffcurve(
    footage_id: Annotated[str, typer.Argument(help="Registered footage identifier.")],
    out: Annotated[
        Path | None,
        typer.Option("--out", help="Optional output JSON path for the diffcurve."),
    ] = None,
    top: Annotated[
        int,
        typer.Option("--top", help="Print the top N highest-MAE frames."),
    ] = 20,
) -> None:
    """Compute per-frame MAE/MSE difference curve across extracted frames."""
    frames_dir = timeline.default_frames_dir(footage_id)
    curve = timeline.compute_diffcurve(frames_dir)
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(curve), encoding="utf-8")
        typer.echo(f"Wrote {len(curve)} diffcurve entries to {out}")
    ranked = sorted(curve, key=lambda item: float(item["mae"]), reverse=True)[:top]
    for item in ranked:
        typer.echo(
            f"frame={item['frame']:06d} mae={item['mae']:.4f} mse={item['mse']:.3f} "
            f"changed={item['changedFrac']:.4f}"
        )


@timeline_app.command("check")
def timeline_check(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    timeline_path: Annotated[
        Path | None,
        typer.Option("--timeline", help="Path to timeline JSON."),
    ] = None,
    threshold_path: Annotated[
        Path | None,
        typer.Option("--threshold", help="Path to still-threshold.json."),
    ] = None,
    requirements_path: Annotated[
        Path | None,
        typer.Option("--requirements", help="Path to asset-requirements.json."),
    ] = None,
) -> None:
    """Validate timeline schema, coverage, events, asset IDs, and still checkpoints."""
    try:
        summary = timeline.check(
            footage_id,
            timeline_path=timeline_path,
            threshold_path=threshold_path,
            requirements_path=requirements_path,
        )
    except (timeline.TimelineError, FileNotFoundError) as exc:
        typer.echo(f"Timeline check failed: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    ev = summary["eventCounts"]
    typer.echo(
        f"Timeline OK ({summary['footageId']}): {summary['segmentCount']} segments covering "
        f"{summary['frameCount']} frames @ {summary['fps']} fps; "
        f"{summary['checkpointCount']} checkpoints (maxMAE={summary['maxCheckpointMae']} <= "
        f"{summary['threshold']}); events input={ev['input']}, anim-onset={ev['anim-onset']}, "
        f"cue={ev['cue']}"
    )


@fixture_app.command("check")
def fixture_check(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    fixture_path: Annotated[
        Path | None,
        typer.Option("--fixture", help="Path to fixture JSON."),
    ] = None,
) -> None:
    """Validate fixture schema, citations, derived pointers, DataTable IDs, and string rules."""
    try:
        summary = fixture.check(footage_id, fixture_path=fixture_path)
    except (fixture.FixtureError, FileNotFoundError) as exc:
        typer.echo(f"Fixture check failed: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    typer.echo(
        f"Fixture OK ({summary['footageId']}): {summary['totalLeaves']} leaves "
        f"({summary['citedLeaves']} cited, {summary['derivedLeaves']} derived), "
        f"{summary['resolvedIds']} DataTable IDs resolved"
    )


@gen_app.callback()
def gen_callback(
    ctx: typer.Context,
    out_dir: Annotated[
        Path | None,
        typer.Option("--out", help="Output directory (defaults to src/generated)."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Generate TypeScript data modules under src/generated/."""
    if ctx.invoked_subcommand is None:
        summary = gen.run(out_dir=out_dir, extract_dir=extract_dir)
        by_kind = summary["provenanceByKind"]
        typer.echo(
            f"Generated {summary['outDir']}: "
            f"{summary['provenanceRecords']} provenance records "
            f"(pak={by_kind['pak']}, footage={by_kind['footage']}, derived={by_kind['derived']}), "
            f"{summary['bmdFiles']} BMDs ({summary['bmdStrings']} strings), "
            f"{summary['inputBindings']} input bindings, "
            f"{summary['assets']} assets"
        )


@shaders_app.command("decompile")
def shaders_decompile(
    target: Annotated[
        str,
        typer.Argument(help="Material name, assetPath, 'camp', or 'all'."),
    ] = "camp",
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
    include_compute: Annotated[
        bool,
        typer.Option("--include-compute", help="Also decompile SF_Compute shaders."),
    ] = False,
) -> None:
    """Decompile DXIL shader bytecode into SPIR-V and GLSL under $P3R_EXTRACT_DIR/shaders/."""
    summary = shaders.decompile(
        target,
        extract_dir=extract_dir,
        include_compute=include_compute,
    )
    typer.echo(
        f"Decompiled {summary['shadersDecompiled']} shaders across "
        f"{summary['materialsDecompiled']}/{summary['materialsMatched']} materials "
        f"(total={summary['totalManifestShaders']}, errors={summary['errors']}) -> {summary['manifestPath']}"
    )


@verify_app.command("visual")
def verify_visual_cmd(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    screen: Annotated[
        str | None,
        typer.Option("--screen", help="Filter verification to a single screenId."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Verify rendered checkpoints against footage using SSIM and 8-connected region rules."""
    try:
        summary = verify_visual_mod.verify_visual(
            footage_id,
            screen_id=screen,
            extract_dir=extract_dir,
        )
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Visual verification error: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    status = "PASS" if summary["passed"] else "FAIL"
    typer.echo(
        f"Visual {status} ({summary['footageId']}"
        + (f", screen={summary['screenFilter']}" if summary["screenFilter"] else "")
        + f"): {summary['checkpointCount']} checkpoints -> {summary['reportPath']}"
    )
    if not summary["passed"]:
        raise typer.Exit(code=1)


@verify_app.command("region")
def verify_region_cmd(
    screen: Annotated[
        str | None,
        typer.Option("--screen", help="Only regions of this screenId."),
    ] = None,
    regions_path: Annotated[
        Path | None,
        typer.Option("--regions", help="Override data/parity-regions.json."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Measure per-region colour parity (hue share, mean Lab delta) of renders against footage."""
    try:
        spec = verify_region_mod.load_regions(
            regions_path or verify_region_mod.default_regions_path(), screen_id=screen
        )
        if not spec.regions:
            raise ValueError(f"No regions for screen {screen!r}")
        results = verify_region_mod.evaluate_regions(
            spec.footage_id, spec.regions, ref_size=spec.ref_size, extract_dir=extract_dir
        )
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Region verification error: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    def fmt_target(target: dict[str, float]) -> str:
        lo = f"{target['min']:.3f}" if "min" in target else ""
        hi = f"{target['max']:.3f}" if "max" in target else ""
        return f"[{lo}, {hi}]"

    typer.echo(f"{'region':<22} {'frame':>6} {'metric':<13} {'footage':>8} {'render':>8} {'target':<18} result")
    for res in results:
        fval = "-" if res.footage is None else f"{res.footage:.3f}"
        typer.echo(
            f"{res.id:<22} {res.frame:>6} {res.metric:<13} {fval:>8} {res.render:>8.3f} "
            f"{fmt_target(res.target):<18} {'PASS' if res.passed else 'FAIL'}"
        )
    failed = [r.id for r in results if not r.passed]
    typer.echo(f"Region {'FAIL' if failed else 'PASS'}: {len(results) - len(failed)}/{len(results)} regions pass")
    if failed:
        raise typer.Exit(code=1)


@verify_app.command("timing")
def verify_timing_cmd(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    screen: Annotated[
        str | None,
        typer.Option("--screen", help="Filter verification to a single screenId."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Verify anim-onset timing (+-1 frame @ 60 fps) against footage."""
    try:
        summary = verify_timing_mod.verify_timing(
            footage_id,
            screen_id=screen,
            extract_dir=extract_dir,
        )
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Timing verification error: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    status = "PASS" if summary["passed"] else "FAIL"
    typer.echo(
        f"Timing {status} ({summary['footageId']}"
        + (f", screen={summary['screenFilter']}" if summary["screenFilter"] else "")
        + f"): {summary['eventCount']} events -> {summary['reportPath']}"
    )
    if not summary["passed"]:
        raise typer.Exit(code=1)


@verify_app.command("motion")
def verify_motion_cmd(
    window: Annotated[str | None, typer.Option("--window", help="Only this window id.")] = None,
    renders_dir: Annotated[Path | None, typer.Option("--renders-dir")] = None,
    video_dir: Annotated[
        Path | None, typer.Option("--video-dir", help="Also write side-by-side videos here.")
    ] = None,
) -> None:
    """Compare rendered transitions with the footage frame by frame (lag in frames)."""
    try:
        summary = verify_motion_mod.verify_motion(
            window_id=window, renders_dir=renders_dir, video_dir=video_dir
        )
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Error: {exc}", err=True)
        raise typer.Exit(code=1) from exc
    for name, res in summary["windows"].items():
        typer.echo(
            f"{'PASS' if res['passed'] else 'FAIL'} {name}: moving={res['movingFrames']} "
            f"held={len(res['heldFrames'])} unmatched={len(res['unmatchedFrames'])} medianLag={res['medianLag']} maxAbsLag={res['maxAbsLag']} "
            f"within1f={res['shareWithinTolerance']:.0%}"
        )
    if not summary["passed"]:
        raise typer.Exit(code=1)


@verify_app.command("audio")
def verify_audio_cmd(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Verify UI cue onsets (+-1 frame) and BGM identity against ground-truth audio.wav."""
    try:
        summary = audio.verify_audio(footage_id, extract_dir=extract_dir)
    except (audio.AudioError, FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Audio verification error: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    status = "PASS" if summary["passed"] else "FAIL"
    bgm = summary["bgm"]
    typer.echo(
        f"Audio {status} ({summary['footageId']}): "
        f"{summary['passedCueCount']}/{summary['cueCount']} cues "
        f"(maxDelta={summary['maxDeltaFrames']}f), "
        f"BGM={bgm['bestTrackId']} ({bgm['bestTrackName']}, ncc={bgm['bestScore']:.4f}, lag={bgm['lagSamples']} samples) "
        f"-> {summary['reportPath']}"
    )
    if not summary["passed"]:
        raise typer.Exit(code=1)


@verify_app.command("audio-loudness")
def verify_audio_loudness_cmd(
    gains_path: Annotated[
        Path | None,
        typer.Option("--gains", help="Override data/measurements/audio-gains.json."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Verify short-transient psychoacoustic loudness (K_50ms, 2-5 kHz, True Peak) of all cues."""
    try:
        summary = verify_audio_loudness_mod.verify_audio_loudness(
            extract_dir=extract_dir,
            gains_path=gains_path,
        )
    except (FileNotFoundError, ValueError, RuntimeError) as exc:
        typer.echo(f"Audio loudness verification error: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    status = "PASS" if summary["passed"] else "FAIL"
    typer.echo(
        f"Audio Loudness {status}: {summary['passedCount']}/{summary['cueCount']} cues pass -> {summary['reportPath']}"
    )
    for r in summary["failures"][:15]:
        typer.echo(
            f"  FAIL {r.stem} ({r.tier}): raw_k50={r.raw_k50_lufs:.2f}, gain_db={r.gain_db:+.2f}, "
            f"eff_k50={r.eff_k50_lufs:.2f}, eff_tp={r.eff_tp_dbtp:.2f} ({'; '.join(r.reasons)})"
        )
    if len(summary["failures"]) > 15:
        typer.echo(f"  ... and {len(summary['failures']) - 15} more failures")
    if not summary["passed"]:
        raise typer.Exit(code=1)


@audio_app.command("decode")
def audio_decode_cmd(
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
    force: Annotated[
        bool,
        typer.Option("--force", help="Re-decode WAV/OGG files even if already present."),
    ] = False,
) -> None:
    """Decode CriWare system cues and BGM tracks to 48 kHz WAV/OGG under $P3R_EXTRACT_DIR/audio/."""
    summary = audio.decode(extract_dir=extract_dir, force=force)
    typer.echo(
        f"Decoded {summary['cueCount']} cues, {summary['bgmCount']} BGM tracks "
        f"({summary['timelineMappedCount']} timeline cues mapped) -> {summary['manifestPath']}"
    )


@report_app.command("gallery")
def report_gallery_cmd(
    footage_id: Annotated[
        str | None,
        typer.Option("--footage", help="Footage ID (defaults to primary in registry)."),
    ] = None,
    extract_dir: Annotated[
        Path | None,
        typer.Option("--extract-dir", help="Override $P3R_EXTRACT_DIR root."),
    ] = None,
) -> None:
    """Build $P3R_EXTRACT_DIR/reports/visual/index.html verification gallery."""
    summary = report.build_gallery(footage_id, extract_dir=extract_dir)
    typer.echo(
        f"Gallery written ({summary['footageId']}): {summary['screenCount']} screens, "
        f"{summary['checkpointCount']} checkpoints, {summary['unverifiedVisualCount']} "
        f"UNVERIFIED-VISUAL sub-states -> {summary['galleryPath']}"
    )


def _parse_frame_range(spec: str) -> tuple[int, int]:
    parts = spec.split(":", 1)
    if len(parts) != 2:
        raise typer.BadParameter(f"Expected a:b frame range, got '{spec}'")
    return int(parts[0]), int(parts[1])


def _parse_roi(spec: str) -> tuple[int, int, int, int]:
    parts = [p.strip() for p in spec.split(",")]
    if len(parts) != 4:
        raise typer.BadParameter(f"Expected x,y,w,h ROI, got '{spec}'")
    return int(parts[0]), int(parts[1]), int(parts[2]), int(parts[3])


@measure_app.command("track")
def measure_track(
    footage_id: Annotated[str, typer.Option("--footage", help="Registered footage ID.")],
    frames_spec: Annotated[str, typer.Option("--frames", help="Inclusive frame range a:b.")],
    roi_spec: Annotated[str, typer.Option("--roi", help="ROI x,y,w,h in pixels.")],
    template: Annotated[
        str | None,
        typer.Option("--template", help="Template PNG path or extracted texture asset id."),
    ] = None,
    anim_type: Annotated[
        str,
        typer.Option("--anim-type", help="EOneAnimType name or 'unknown'."),
    ] = "unknown",
    measurement_id: Annotated[
        str | None,
        typer.Option("--id", help="Measurement ID (defaults to anim-<anim_type>)."),
    ] = None,
    out_path: Annotated[
        Path | None,
        typer.Option("--out", help="Output JSON path (defaults to data/measurements/<id>.json)."),
    ] = None,
    axis: Annotated[
        str,
        typer.Option("--axis", help="Tracked signal axis: auto, x, y, norm, alpha, scale, rotation."),
    ] = "auto",
    method: Annotated[
        str,
        typer.Option("--method", help="Tracking method: auto, template, edge, ridge."),
    ] = "auto",
    template_scale: Annotated[
        float,
        typer.Option("--template-scale", help="Scale multiplier applied to template image."),
    ] = 1.0,
    param_ref: Annotated[
        list[str] | None,
        typer.Option("--param-ref", help="Optional DT_CampParam* property path cited by this measurement."),
    ] = None,
    notes: Annotated[
        str | None,
        typer.Option("--notes", help="Optional measurement notes."),
    ] = None,
) -> None:
    """Track a UI element across frames and fit an analytic easing curve."""
    a, b = _parse_frame_range(frames_spec)
    roi = _parse_roi(roi_spec)
    doc = measure.track(
        footage_id=footage_id,
        frame_range=(a, b),
        roi=roi,
        template=template,
        anim_type=anim_type,
        measurement_id=measurement_id,
        out_path=out_path,
        axis=axis,
        method=method,
        template_scale=template_scale,
        param_refs=param_ref,
        notes=notes,
    )
    fit = doc["fit"]
    typer.echo(
        f"Measured {doc['id']} ({doc['animType']}): {len(doc['samples'])} samples "
        f"[{a}, {b}] -> model={fit['model']}, maxErrorPx={fit['maxErrorPx']}"
    )


app.add_typer(footage_app, name="footage")
app.add_typer(inventory_app, name="inventory")
app.add_typer(timeline_app, name="timeline")
app.add_typer(fixture_app, name="fixture")
app.add_typer(extract_app, name="extract")
app.add_typer(gen_app, name="gen")
app.add_typer(shaders_app, name="shaders")
app.add_typer(measure_app, name="measure")
app.add_typer(verify_app, name="verify")
app.add_typer(audio_app, name="audio")
app.add_typer(report_app, name="report")
