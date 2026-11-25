"""Screen inventory and asset requirements validation against raw/index.json."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import jsonschema

from p3r import footage


class InventoryError(RuntimeError):
    """Raised when asset requirements fail structural, index, or footage validation."""


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def schema_path() -> Path:
    """Return the path to the asset-requirements JSON schema."""
    return Path(__file__).resolve().parent / "schemas" / "asset-requirements.schema.json"


def default_requirements_path() -> Path:
    """Return the default path to data/asset-requirements.json."""
    return repo_root() / "data" / "asset-requirements.json"


def default_index_path() -> Path:
    """Return the default path to $P3R_EXTRACT_DIR/raw/index.json."""
    return footage.resolve_extract_dir() / "raw" / "index.json"


def load_index_paths(index_path: Path | None = None) -> set[str]:
    """Load all logical package paths from raw/index.json."""
    target = index_path or default_index_path()
    if not target.is_file():
        raise FileNotFoundError(f"Extractor package index not found: {target}")
    data = json.loads(target.read_text(encoding="utf-8"))
    return {pkg["path"] for pkg in data.get("packages", [])}


def validate_requirements(doc: dict[str, Any]) -> None:
    """Validate asset-requirements document against its JSON schema."""
    schema = json.loads(schema_path().read_text(encoding="utf-8"))
    jsonschema.validate(instance=doc, schema=schema)


def check(
    *,
    requirements_path: Path | None = None,
    index_path: Path | None = None,
    registry_path: Path | None = None,
) -> dict[str, Any]:
    """Validate data/asset-requirements.json against schema, index.json, and footage-registry.json."""
    req_file = requirements_path or default_requirements_path()
    if not req_file.is_file():
        raise FileNotFoundError(f"Asset requirements file not found: {req_file}")

    doc = json.loads(req_file.read_text(encoding="utf-8"))
    try:
        validate_requirements(doc)
    except jsonschema.ValidationError as exc:
        raise InventoryError(f"Schema validation failed: {exc.message}") from exc

    index_paths = load_index_paths(index_path)
    reg = footage.load_registry(registry_path)
    frame_counts = {item["id"]: int(item["frameCount"]) for item in reg.get("footage", [])}

    seen_screens: set[str] = set()
    seen_substates: set[str] = set()
    missing_assets: list[str] = []
    unique_assets: set[str] = set()
    verified_pending_count = 0
    unverified_visual_count = 0

    for asset in doc["shared"]:
        unique_assets.add(asset)
        if asset not in index_paths:
            missing_assets.append(asset)

    for screen in doc["screens"]:
        screen_id = screen["screenId"]
        if screen_id in seen_screens:
            raise InventoryError(f"Duplicate screenId: {screen_id}")
        seen_screens.add(screen_id)

        for sub in screen["subStates"]:
            sub_id = sub["subStateId"]
            if sub_id in seen_substates:
                raise InventoryError(f"Duplicate subStateId: {sub_id}")
            seen_substates.add(sub_id)

            assets = sub["assets"]
            if not assets:
                raise InventoryError(f"Sub-state {sub_id} has empty assets list")

            for asset in assets:
                unique_assets.add(asset)
                if asset not in index_paths:
                    missing_assets.append(asset)

            status = sub["status"]
            spans = sub["footage"]
            if status == "VERIFIED-PENDING":
                verified_pending_count += 1
                if not spans:
                    raise InventoryError(
                        f"Sub-state {sub_id} is VERIFIED-PENDING but has no footage ranges"
                    )
            else:
                unverified_visual_count += 1

            for span in spans:
                fid = span["footageId"]
                if fid not in frame_counts:
                    raise InventoryError(
                        f"Sub-state {sub_id} references unknown footageId {fid!r}"
                    )
                a, b = span["frames"]
                fc = frame_counts[fid]
                if not (0 <= a <= b < fc):
                    raise InventoryError(
                        f"Sub-state {sub_id} has out-of-range frames [{a}, {b}] for {fid} (frameCount={fc})"
                    )

    if missing_assets:
        preview = ", ".join(sorted(set(missing_assets))[:10])
        raise InventoryError(
            f"{len(missing_assets)} asset path(s) missing from raw/index.json: {preview}"
        )

    return {
        "screenCount": len(seen_screens),
        "subStateCount": len(seen_substates),
        "verifiedPendingCount": verified_pending_count,
        "unverifiedVisualCount": unverified_visual_count,
        "uniqueAssetCount": len(unique_assets),
        "missingAssets": [],
    }
