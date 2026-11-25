"""Tests for deterministic generation, BMD/Input/DataTable decoding, and provenance schema."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import jsonschema
import pytest

from p3r import footage

REPO_ROOT = Path(__file__).resolve().parents[2]
PROVENANCE_SCHEMA = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "provenance.schema.json"


def _require_extracted_raw() -> Path:
    raw_dir = footage.resolve_extract_dir() / "raw"
    if not (raw_dir / "manifest.jsonl").is_file():
        pytest.skip(f"Extracted raw manifest not found: {raw_dir}")
    return raw_dir


def _tree_hashes(root: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for p in sorted(root.rglob("*")):
        if p.is_file():
            rel = str(p.relative_to(root)).replace("\\", "/")
            out[rel] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def test_gen_is_deterministic(tmp_path: Path) -> None:
    _require_extracted_raw()
    from p3r import gen

    dir_a = tmp_path / "run_a"
    dir_b = tmp_path / "run_b"

    gen.run(out_dir=dir_a)
    gen.run(out_dir=dir_b)

    hashes_a = _tree_hashes(dir_a)
    hashes_b = _tree_hashes(dir_b)

    assert "index.ts" in hashes_a
    assert "provenance.json" in hashes_a
    assert hashes_a == hashes_b


def test_gen_decodes_bmd_and_input_and_tables(tmp_path: Path) -> None:
    _require_extracted_raw()
    from p3r import gen

    out_dir = tmp_path / "gen"
    summary = gen.run(out_dir=out_dir)

    prov_path = out_dir / "provenance.json"
    assert prov_path.is_file()
    provenance = json.loads(prov_path.read_text(encoding="utf-8"))
    schema = json.loads(PROVENANCE_SCHEMA.read_text(encoding="utf-8"))
    jsonschema.validate(instance=provenance, schema=schema)

    assert summary["bmdFiles"] >= 237
    assert summary["bmdStrings"] > 5000
    assert summary["inputBindings"] > 40

    text_ts = (out_dir / "text.ts").read_text(encoding="utf-8")
    assert "BMD_CampSystem" in text_ts
    assert "SYS_PERSONA_DROP" in text_ts
    assert "Are you sure you want to release" in text_ts
    assert "Equip this Persona?" in text_ts
    assert "Prevent skill change" in text_ts
    assert "1GSM" not in text_ts

    input_ts = (out_dir / "input.ts").read_text(encoding="utf-8")
    assert "PM_RD" in input_ts
    assert "PM_RR" in input_ts
    assert "confirm" in input_ts
    assert "cancel" in input_ts
    assert "menuOpen" in input_ts

    sprites_ts = (out_dir / "sprites.ts").read_text(encoding="utf-8")
    assert "SPR_UI_Camp" in sprites_ts
    assert "SPR_UI_Keyhelp_Camp" in sprites_ts

    plg_ts = (out_dir / "plg.ts").read_text(encoding="utf-8")
    assert "PLG_UI_Camp" in plg_ts

    uim_ts = (out_dir / "uim.ts").read_text(encoding="utf-8")
    assert "UIM_UI_Camp_In" in uim_ts
    assert "UIM_UI_Camp_Cursor_In_Bounce" in uim_ts

    fixture_ts = (out_dir / "fixture.ts").read_text(encoding="utf-8")
    assert "PC0001" in fixture_ts
    assert "PS0119" in fixture_ts
    assert "SKL_0161" in fixture_ts
