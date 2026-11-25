"""Tests for p3r.inventory asset requirements, index validation, and screen inventory docs."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest

from p3r import footage, inventory

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "asset-requirements.schema.json"
ASSET_REQUIREMENTS_PATH = REPO_ROOT / "data" / "asset-requirements.json"
REGISTRY_PATH = REPO_ROOT / "data" / "footage-registry.json"
SCREEN_INVENTORY_MD = REPO_ROOT / "docs" / "re" / "screen-inventory.md"


def _write_synthetic_index(path: Path, paths: list[str]) -> Path:
    data = {
        "totalMountedFiles": len(paths),
        "totalUniqueFiles": len(paths),
        "totalLogicalFiles": len(paths),
        "packages": [{"path": p, "size": 128, "companions": None} for p in paths],
    }
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return path


def _write_synthetic_registry(path: Path, entries: list[tuple[str, int]]) -> Path:
    data = {
        "primary": entries[0][0] if entries else "",
        "footage": [
            {
                "id": fid,
                "file": f"footage/{fid}.mp4",
                "sha256": "0" * 64,
                "fps": 60,
                "width": 1280,
                "height": 720,
                "frameCount": count,
                "durationSec": round(count / 60.0, 3),
                "audioCodec": "aac",
                "source": "synthetic://test",
                "addedBy": "pytest",
                "notes": "synthetic",
            }
            for fid, count in entries
        ],
    }
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return path


def test_every_asset_exists_in_index(tmp_path: Path) -> None:
    index_path = _write_synthetic_index(
        tmp_path / "index.json",
        [
            "P3R/Content/Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.uasset",
            "P3R/Content/Xrd777/UI/Camp/Spr/SPR_CampMain.uasset",
        ],
    )
    reg_path = _write_synthetic_registry(tmp_path / "footage-registry.json", [("clip1", 100)])
    req_path = tmp_path / "asset-requirements.json"
    req_path.write_text(
        json.dumps(
            {
                "screens": [
                    {
                        "screenId": "root",
                        "subStates": [
                            {
                                "subStateId": "root.idle",
                                "assets": [
                                    "P3R/Content/Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.uasset"
                                ],
                                "footage": [{"footageId": "clip1", "frames": [0, 50]}],
                                "status": "VERIFIED-PENDING",
                            }
                        ],
                    }
                ],
                "shared": ["P3R/Content/Xrd777/UI/Camp/Spr/SPR_CampMain.uasset"],
            }
        ),
        encoding="utf-8",
    )

    result = inventory.check(
        requirements_path=req_path,
        index_path=index_path,
        registry_path=reg_path,
    )
    assert result["missingAssets"] == []

    # Missing asset in shared or subState must raise/fail validation
    req_bad = tmp_path / "asset-requirements-bad.json"
    req_bad.write_text(
        json.dumps(
            {
                "screens": [
                    {
                        "screenId": "root",
                        "subStates": [
                            {
                                "subStateId": "root.idle",
                                "assets": ["P3R/Content/Xrd777/UI/Camp/Missing.uasset"],
                                "footage": [{"footageId": "clip1", "frames": [0, 50]}],
                                "status": "VERIFIED-PENDING",
                            }
                        ],
                    }
                ],
                "shared": [],
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(inventory.InventoryError, match="Missing.uasset"):
        inventory.check(
            requirements_path=req_bad,
            index_path=index_path,
            registry_path=reg_path,
        )

    # Real data check
    assert ASSET_REQUIREMENTS_PATH.is_file(), f"Missing {ASSET_REQUIREMENTS_PATH}"
    real_index = footage.resolve_extract_dir() / "raw" / "index.json"
    if not real_index.is_file():
        pytest.skip(f"Real raw/index.json not present at {real_index}")

    real_result = inventory.check(
        requirements_path=ASSET_REQUIREMENTS_PATH,
        index_path=real_index,
        registry_path=REGISTRY_PATH,
    )
    assert real_result["missingAssets"] == []


def test_every_substate_has_status(tmp_path: Path) -> None:
    assert SCHEMA_PATH.is_file(), f"Missing {SCHEMA_PATH}"
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    invalid_doc = {
        "screens": [
            {
                "screenId": "root",
                "subStates": [
                    {
                        "subStateId": "root.idle",
                        "assets": ["P3R/Content/Xrd777/UI/Camp/A.uasset"],
                        "footage": [],
                        "status": "INVALID-STATUS",
                    }
                ],
            }
        ],
        "shared": [],
    }
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(instance=invalid_doc, schema=schema)

    assert ASSET_REQUIREMENTS_PATH.is_file(), f"Missing {ASSET_REQUIREMENTS_PATH}"
    real_doc = json.loads(ASSET_REQUIREMENTS_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(instance=real_doc, schema=schema)

    seen_screens: set[str] = set()
    seen_substates: set[str] = set()
    for screen in real_doc["screens"]:
        sid = screen["screenId"]
        assert sid not in seen_screens, f"Duplicate screenId: {sid}"
        seen_screens.add(sid)
        for sub in screen["subStates"]:
            sub_id = sub["subStateId"]
            assert sub_id not in seen_substates, f"Duplicate subStateId: {sub_id}"
            seen_substates.add(sub_id)
            assert sub["status"] in {"VERIFIED-PENDING", "UNVERIFIED-VISUAL"}


def test_verified_pending_has_footage_range(tmp_path: Path) -> None:
    index_path = _write_synthetic_index(
        tmp_path / "index.json",
        ["P3R/Content/Xrd777/UI/Camp/A.uasset"],
    )
    reg_path = _write_synthetic_registry(tmp_path / "footage-registry.json", [("clip1", 60)])

    # VERIFIED-PENDING without footage fails
    no_footage = tmp_path / "no-footage.json"
    no_footage.write_text(
        json.dumps(
            {
                "screens": [
                    {
                        "screenId": "root",
                        "subStates": [
                            {
                                "subStateId": "root.idle",
                                "assets": ["P3R/Content/Xrd777/UI/Camp/A.uasset"],
                                "footage": [],
                                "status": "VERIFIED-PENDING",
                            }
                        ],
                    }
                ],
                "shared": [],
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(inventory.InventoryError):
        inventory.check(
            requirements_path=no_footage,
            index_path=index_path,
            registry_path=reg_path,
        )

    # Empty assets fails
    no_assets = tmp_path / "no-assets.json"
    no_assets.write_text(
        json.dumps(
            {
                "screens": [
                    {
                        "screenId": "root",
                        "subStates": [
                            {
                                "subStateId": "root.idle",
                                "assets": [],
                                "footage": [],
                                "status": "UNVERIFIED-VISUAL",
                            }
                        ],
                    }
                ],
                "shared": [],
            }
        ),
        encoding="utf-8",
    )
    with pytest.raises(inventory.InventoryError):
        inventory.check(
            requirements_path=no_assets,
            index_path=index_path,
            registry_path=reg_path,
        )

    # Real asset-requirements check
    assert ASSET_REQUIREMENTS_PATH.is_file(), f"Missing {ASSET_REQUIREMENTS_PATH}"
    assert REGISTRY_PATH.is_file(), f"Missing {REGISTRY_PATH}"
    real_doc = json.loads(ASSET_REQUIREMENTS_PATH.read_text(encoding="utf-8"))
    real_reg = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    frame_counts = {item["id"]: item["frameCount"] for item in real_reg["footage"]}

    for screen in real_doc["screens"]:
        for sub in screen["subStates"]:
            assert len(sub["assets"]) > 0, f"{sub['subStateId']} has empty assets"
            if sub["status"] == "VERIFIED-PENDING":
                assert len(sub["footage"]) > 0, (
                    f"{sub['subStateId']} is VERIFIED-PENDING but has no footage ranges"
                )
            for span in sub["footage"]:
                fid = span["footageId"]
                assert fid in frame_counts, f"Unknown footageId {fid!r} in {sub['subStateId']}"
                a, b = span["frames"]
                assert 0 <= a <= b < frame_counts[fid], (
                    f"Invalid frame range [{a}, {b}] for {fid} (frameCount={frame_counts[fid]})"
                )


def test_markdown_lists_every_substate() -> None:
    assert ASSET_REQUIREMENTS_PATH.is_file(), f"Missing {ASSET_REQUIREMENTS_PATH}"
    assert SCREEN_INVENTORY_MD.is_file(), f"Missing {SCREEN_INVENTORY_MD}"

    real_doc = json.loads(ASSET_REQUIREMENTS_PATH.read_text(encoding="utf-8"))
    md_text = SCREEN_INVENTORY_MD.read_text(encoding="utf-8")

    for screen in real_doc["screens"]:
        assert screen["screenId"] in md_text, f"Missing screenId {screen['screenId']} in {SCREEN_INVENTORY_MD}"
        for sub in screen["subStates"]:
            assert sub["subStateId"] in md_text, (
                f"Missing subStateId {sub['subStateId']} in {SCREEN_INVENTORY_MD}"
            )
