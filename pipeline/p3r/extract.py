"""Bulk asset extraction orchestration over the .NET CUE4Parse Extractor."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from p3r import footage, inventory

MODE_ORDER: tuple[str, ...] = ("raw", "font", "texture", "mesh", "anim", "shader", "json")

_RAW_EXTENSIONS = {".ini", ".awb", ".acb", ".uexp", ".ubulk", ".uptnl"}
_FONT_EXACT_STEMS = {"Amrys-Medium", "FOT-SkipPro-E"}


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def _read_dotenv_var(name: str) -> str:
    env_val = os.environ.get(name, "").strip()
    if env_val:
        return env_val
    dotenv_path = repo_root() / ".env"
    if dotenv_path.is_file():
        for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            if key.strip() == name:
                return value.strip().strip('"').strip("'")
    return ""


def resolve_paks_dir(paks_dir: Path | None = None) -> Path:
    """Resolve $P3R_PAKS_DIR from argument, environment, or .env file."""
    if paks_dir is not None:
        return Path(paks_dir)
    val = _read_dotenv_var("P3R_PAKS_DIR")
    if not val:
        raise RuntimeError("P3R_PAKS_DIR is not set in environment or .env")
    return Path(val)


def resolve_dotnet() -> str:
    """Locate the .NET 10 SDK binary."""
    env_dotnet = os.environ.get("P3R_DOTNET", "").strip()
    if env_dotnet and Path(env_dotnet).is_file():
        return env_dotnet

    legacy_dir = _read_dotenv_var("P3R_LEGACY_RE_DIR")
    if legacy_dir:
        candidate = Path(legacy_dir) / "tools" / "dotnet" / "dotnet"
        if candidate.is_file():
            return str(candidate)

    found = shutil.which("dotnet")
    if found:
        return found
    raise RuntimeError("dotnet executable not found (checked P3R_DOTNET, P3R_LEGACY_RE_DIR/tools/dotnet/dotnet, PATH)")


def ensure_extractor_built(*, configuration: str = "Release") -> Path:
    """Build extractor/Extractor.csproj once and return the path to Extractor.dll."""
    csproj = repo_root() / "extractor" / "Extractor.csproj"
    if not csproj.is_file():
        raise FileNotFoundError(f"Extractor project not found: {csproj}")

    dotnet = resolve_dotnet()
    subprocess.run(
        [dotnet, "build", str(csproj), "-c", configuration, "--nologo"],
        check=True,
    )
    dll = repo_root() / "extractor" / "bin" / configuration / "net10.0" / "Extractor.dll"
    if not dll.is_file():
        raise FileNotFoundError(f"Expected built Extractor.dll at {dll}")
    return dll


def classify_asset_modes(asset_path: str) -> list[str]:
    """Return ordered extractor modes required to capture an asset path."""
    norm = asset_path.replace("\\", "/").strip()
    filename = norm.rsplit("/", 1)[-1]
    if "." in filename:
        stem, raw_ext = filename.rsplit(".", 1)
        ext = "." + raw_ext.lower()
    else:
        stem, ext = filename, ""

    if ext == ".ufont":
        return ["raw", "font"]
    if ext in _RAW_EXTENSIONS:
        return ["raw"]
    if ext == ".ushaderbytecode":
        return ["shader"]

    modes: list[str] = []
    if ext == ".uasset":
        if "/CriData/CueSheet/" in norm:
            modes.append("raw")

        is_font_asset = (
            stem in _FONT_EXACT_STEMS
            or stem.startswith("Font_")
            or ("/Font/" in norm and not stem.startswith("FSA_"))
        )
        if is_font_asset:
            modes.append("font")

        if stem.startswith("T_") or stem.startswith("CA_"):
            modes.append("texture")

        if stem.startswith("SK_") or stem.startswith("SM_"):
            modes.append("mesh")

        if stem.startswith("A_") or stem.startswith("AM_"):
            modes.append("anim")

        if stem.startswith(("MM_", "MI_", "MB_", "M_")):
            modes.append("shader")

        modes.append("json")
        return modes

    return ["raw"]


def collect_required_assets(
    requirements_path: Path | None = None,
    *,
    screen_id: str | None = None,
) -> list[str]:
    """Load unique sorted asset paths from data/asset-requirements.json."""
    req_file = requirements_path or inventory.default_requirements_path()
    doc = json.loads(req_file.read_text(encoding="utf-8"))

    if screen_id is not None:
        matched = [s for s in doc.get("screens", []) if s["screenId"] == screen_id]
        if not matched:
            raise KeyError(f"Screen id not found in requirements: {screen_id!r}")
        assets: set[str] = set()
        for sub in matched[0].get("subStates", []):
            assets.update(sub.get("assets", []))
        return sorted(assets)

    assets = set(doc.get("shared", []))
    for screen in doc.get("screens", []):
        for sub in screen.get("subStates", []):
            assets.update(sub.get("assets", []))
    return sorted(assets)


def build_mode_batches(asset_paths: Iterable[str]) -> dict[str, list[str]]:
    """Group deduplicated asset paths into ordered extractor mode batches."""
    buckets: dict[str, list[str]] = {mode: [] for mode in MODE_ORDER}
    for asset_path in sorted(set(asset_paths)):
        for mode in classify_asset_modes(asset_path):
            buckets[mode].append(asset_path)
    return {mode: paths for mode, paths in buckets.items() if paths}


def run_extractor_mode(
    mode: str,
    paths: list[str],
    *,
    out_dir: Path,
    paks_dir: Path,
    dll_path: Path | None = None,
    mappings_path: Path | None = None,
) -> None:
    """Invoke the compiled Extractor.dll for a single mode batch."""
    if not paths:
        return
    resolved_dll = dll_path or ensure_extractor_built()
    dotnet = resolve_dotnet()

    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        suffix=f"_{mode}.txt",
        delete=False,
    ) as tmp:
        tmp.write("\n".join(paths) + "\n")
        list_path = Path(tmp.name)

    try:
        cmd = [
            dotnet,
            str(resolved_dll),
            mode,
            "--paks",
            str(paks_dir),
            "--in",
            str(list_path),
            "--out",
            str(out_dir),
        ]
        if mappings_path is not None and mappings_path.is_file():
            cmd.extend(["--mappings", str(mappings_path)])
        subprocess.run(cmd, check=True)
    finally:
        list_path.unlink(missing_ok=True)


def deduplicate_manifest(manifest_path: Path) -> int:
    """Deduplicate manifest.jsonl by (assetPath, mode, outPath), keeping the latest entry."""
    if not manifest_path.is_file():
        return 0
    latest: dict[tuple[str, str, str], str] = {}
    order: list[tuple[str, str, str]] = []
    for raw_line in manifest_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        rec = json.loads(line)
        key = (str(rec["assetPath"]), str(rec["mode"]), str(rec["outPath"]))
        if key not in latest:
            order.append(key)
        latest[key] = json.dumps(rec, separators=(",", ":"))
    manifest_path.write_text(
        "\n".join(latest[k] for k in order) + ("\n" if order else ""),
        encoding="utf-8",
    )
    return len(order)


def run(
    *,
    requirements_path: Path | None = None,
    extract_dir: Path | None = None,
    paks_dir: Path | None = None,
    mappings_path: Path | None = None,
    screen_id: str | None = None,
    only_mode: str | None = None,
    clean_manifest: bool = True,
) -> dict[str, Any]:
    """Run bulk extraction for all required assets (or a filtered screen/mode)."""
    root_extract = footage.resolve_extract_dir(extract_dir)
    out_dir = root_extract / "raw"
    out_dir.mkdir(parents=True, exist_ok=True)
    resolved_paks = resolve_paks_dir(paks_dir)

    assets = collect_required_assets(requirements_path, screen_id=screen_id)
    batches = build_mode_batches(assets)

    if only_mode is not None:
        if only_mode not in MODE_ORDER:
            raise ValueError(f"Unsupported extractor mode {only_mode!r}; expected one of {MODE_ORDER}")
        batches = {only_mode: batches[only_mode]} if only_mode in batches else {}

    manifest_path = out_dir / "manifest.jsonl"
    if clean_manifest and screen_id is None and only_mode is None and manifest_path.exists():
        manifest_path.unlink()

    dll_path = ensure_extractor_built()
    counts: dict[str, int] = {}
    for mode, paths in batches.items():
        run_extractor_mode(
            mode,
            paths,
            out_dir=out_dir,
            paks_dir=resolved_paks,
            dll_path=dll_path,
            mappings_path=mappings_path,
        )
        counts[mode] = len(paths)

    manifest_lines = deduplicate_manifest(manifest_path)
    return {
        "uniqueAssets": len(assets),
        "modes": counts,
        "manifestPath": str(manifest_path),
        "manifestLines": manifest_lines,
    }
