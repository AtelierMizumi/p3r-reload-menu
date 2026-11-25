"""Tests for p3r.extract mode routing and full camp asset extraction coverage."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from typer.testing import CliRunner

from p3r import footage
from p3r.cli import app

REPO_ROOT = Path(__file__).resolve().parents[2]
REQUIREMENTS_PATH = REPO_ROOT / "data" / "asset-requirements.json"


def _collect_required_assets(req_path: Path) -> set[str]:
    doc = json.loads(req_path.read_text(encoding="utf-8"))
    assets: set[str] = set(doc.get("shared", []))
    for screen in doc.get("screens", []):
        for sub in screen.get("subStates", []):
            assets.update(sub.get("assets", []))
    return assets


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def test_every_requirement_in_manifest() -> None:
    """Every required assetPath in data/asset-requirements.json has >=1 verified manifest entry."""
    required = _collect_required_assets(REQUIREMENTS_PATH)
    assert len(required) == 2329

    manifest_path = footage.resolve_extract_dir() / "raw" / "manifest.jsonl"
    assert manifest_path.is_file(), f"Missing extraction manifest: {manifest_path}"

    by_asset: dict[str, list[dict[str, object]]] = {}
    for line_no, raw_line in enumerate(manifest_path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        entry = json.loads(line)
        for field in ("assetPath", "mode", "outPath", "sha256", "bytes"):
            assert field in entry, f"Manifest line {line_no} missing {field!r}"
        by_asset.setdefault(str(entry["assetPath"]), []).append(entry)

    missing_from_manifest: list[str] = []
    invalid_outputs: list[str] = []

    for asset_path in sorted(required):
        entries = by_asset.get(asset_path)
        if not entries:
            missing_from_manifest.append(asset_path)
            continue

        valid_count = 0
        for entry in entries:
            out_path = Path(str(entry["outPath"]))
            size = int(entry["bytes"])  # type: ignore[arg-type]
            expected_sha = str(entry["sha256"])
            if not out_path.is_file():
                invalid_outputs.append(f"{asset_path} ({entry['mode']}): missing {out_path}")
                continue
            actual_size = out_path.stat().st_size
            if size <= 0 or actual_size != size:
                invalid_outputs.append(
                    f"{asset_path} ({entry['mode']}): size mismatch manifest={size} disk={actual_size}"
                )
                continue
            actual_sha = _sha256_file(out_path)
            if actual_sha != expected_sha:
                invalid_outputs.append(
                    f"{asset_path} ({entry['mode']}): sha256 mismatch {actual_sha} != {expected_sha}"
                )
                continue
            valid_count += 1

        if valid_count == 0:
            missing_from_manifest.append(asset_path)

    assert not missing_from_manifest, (
        f"{len(missing_from_manifest)} required asset(s) missing from manifest: "
        + ", ".join(missing_from_manifest[:10])
    )
    assert not invalid_outputs, (
        f"{len(invalid_outputs)} manifest output(s) failed disk/sha256 check: "
        + "; ".join(invalid_outputs[:10])
    )


def test_extract_cli_batches_modes_correctly(tmp_path: Path, monkeypatch) -> None:
    """p3r extract run routes synthetic assets into the expected extractor mode batches."""
    from p3r import extract

    synthetic_req = tmp_path / "asset-requirements.json"
    synthetic_assets = [
        "P3R/Config/DefaultInput.ini",
        "P3R/Content/Xrd777/CriData/Stream/system.awb",
        "P3R/Content/Xrd777/CriData/CueSheet/system.uasset",
        "P3R/Content/Xrd777/Font/Amrys-Medium.ufont",
        "P3R/Content/Xrd777/Font/Amrys-Medium.uasset",
        "P3R/Content/Xrd777/Font/Font_Amrys-Medium.uasset",
        "P3R/Content/Xrd777/UI/Camp/Root/Texture/T_UI_Camp_00.uasset",
        "P3R/Content/Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.uasset",
        "P3R/Content/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.uasset",
        "P3R/Content/Xrd777/Characters/Player/PC0051/AnmUI/A_PC0051_UIA0001.uasset",
        "P3R/Content/Xrd777/Battle/Personas/PS0001/AM_BtlPs0001.uasset",
        "P3R/Content/Xrd777/UI/Camp/Root/Material/MM_UI_CampRoot_BG.uasset",
        "P3R/Content/Xrd777/Characters/Persona/Ps0012_050/Models/MI_Ps0012_050_00.uasset",
        "P3R/Content/Xrd777/Characters/Common/BaseMaterials/MB_CH_OlOpCamp.uasset",
        "P3R/Content/Xrd777/UI/Camp/Layout/DT_UILayout_CampRoot.uasset",
        "P3R/Content/L10N/en/Xrd777/UI/Camp/BMD_CampSystem.uasset",
    ]
    synthetic_req.write_text(
        json.dumps(
            {
                "screens": [
                    {
                        "screenId": "root",
                        "subStates": [
                            {
                                "subStateId": "root.idle",
                                "assets": synthetic_assets[:7],
                                "footage": [],
                                "status": "UNVERIFIED-VISUAL",
                            }
                        ],
                    }
                ],
                "shared": synthetic_assets[7:],
            }
        ),
        encoding="utf-8",
    )

    extract_dir = tmp_path / "extract"
    (extract_dir / "raw").mkdir(parents=True)
    recorded: dict[str, list[str]] = {}

    def fake_run_mode(mode: str, paths: list[str], *, out_dir: Path, paks_dir: Path, **_: object) -> None:
        assert out_dir == extract_dir / "raw"
        recorded[mode] = list(paths)

    monkeypatch.setattr(extract, "run_extractor_mode", fake_run_mode)
    monkeypatch.setattr(extract, "ensure_extractor_built", lambda **_: extract_dir / "Extractor.dll")

    runner = CliRunner()
    result = runner.invoke(
        app,
        [
            "extract",
            "run",
            "--requirements",
            str(synthetic_req),
            "--extract-dir",
            str(extract_dir),
            "--paks",
            str(tmp_path),
        ],
    )
    assert result.exit_code == 0, result.output

    assert set(recorded["raw"]) == {
        "P3R/Config/DefaultInput.ini",
        "P3R/Content/Xrd777/CriData/Stream/system.awb",
        "P3R/Content/Xrd777/CriData/CueSheet/system.uasset",
        "P3R/Content/Xrd777/Font/Amrys-Medium.ufont",
    }
    assert set(recorded["font"]) == {
        "P3R/Content/Xrd777/Font/Amrys-Medium.ufont",
        "P3R/Content/Xrd777/Font/Amrys-Medium.uasset",
        "P3R/Content/Xrd777/Font/Font_Amrys-Medium.uasset",
    }
    assert set(recorded["texture"]) == {
        "P3R/Content/Xrd777/UI/Camp/Root/Texture/T_UI_Camp_00.uasset",
        "P3R/Content/Xrd777/UI/Camp/Material/CA_UI_CampColorCurve.uasset",
    }
    assert set(recorded["mesh"]) == {
        "P3R/Content/Xrd777/Characters/Player/PC0051/Models/SK_PC0051_C002.uasset",
    }
    assert set(recorded["anim"]) == {
        "P3R/Content/Xrd777/Characters/Player/PC0051/AnmUI/A_PC0051_UIA0001.uasset",
        "P3R/Content/Xrd777/Battle/Personas/PS0001/AM_BtlPs0001.uasset",
    }
    assert set(recorded["shader"]) == {
        "P3R/Content/Xrd777/UI/Camp/Root/Material/MM_UI_CampRoot_BG.uasset",
        "P3R/Content/Xrd777/Characters/Persona/Ps0012_050/Models/MI_Ps0012_050_00.uasset",
        "P3R/Content/Xrd777/Characters/Common/BaseMaterials/MB_CH_OlOpCamp.uasset",
    }
    # All .uasset files get json metadata export (non-uasset .ini/.awb/.ufont do not).
    expected_json = {p for p in synthetic_assets if p.endswith(".uasset")}
    assert set(recorded["json"]) == expected_json
