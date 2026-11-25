"""Tests for p3r.fixture schema validation, citation/derivation rules, ID resolution, and EN string exclusion."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest

from p3r import fixture, footage

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "pipeline" / "p3r" / "schemas" / "fixture.schema.json"
FIXTURE_PATH = REPO_ROOT / "data" / "fixtures" / "4d6x1CIgLSc.json"
REGISTRY_PATH = REPO_ROOT / "data" / "footage-registry.json"


def _sample_valid_fixture() -> dict:
    return {
        "footageId": "4d6x1CIgLSc",
        "date": {
            "month": {"value": 9, "cite": {"footageId": "4d6x1CIgLSc", "frame": 250}},
            "day": {"value": 16, "cite": {"footageId": "4d6x1CIgLSc", "frame": 250}},
        },
        "money": {"value": 47407, "cite": {"footageId": "4d6x1CIgLSc", "frame": 250}},
        "party": [
            {
                "characterId": {"value": "PC0001", "cite": {"footageId": "4d6x1CIgLSc", "frame": 310}},
                "level": {"value": 45, "cite": {"footageId": "4d6x1CIgLSc", "frame": 310}},
                "hp": {"value": 340, "cite": {"footageId": "4d6x1CIgLSc", "frame": 310}},
                "maxHp": {
                    "value": 340,
                    "derived": {
                        "from": ["/party/0/characterId", "/party/0/level"],
                        "formula": "DatPlayerMaxHPSPDataAsset[level - 1].EachPlayerData[playerId].maxHP",
                    },
                },
            }
        ],
    }


def test_every_leaf_cited_or_derived() -> None:
    sample = _sample_valid_fixture()
    stats = fixture.validate_leaf_provenance(sample)
    assert stats["totalLeaves"] == 7
    assert stats["citedLeaves"] == 6
    assert stats["derivedLeaves"] == 1

    # Leaf missing both cite and derived must fail
    bad_uncited = _sample_valid_fixture()
    bad_uncited["money"] = {"value": 47407}
    with pytest.raises(fixture.FixtureError):
        fixture.validate_leaf_provenance(bad_uncited)

    # Leaf with both cite and derived must fail
    bad_both = _sample_valid_fixture()
    bad_both["money"] = {
        "value": 47407,
        "cite": {"footageId": "4d6x1CIgLSc", "frame": 250},
        "derived": {"from": ["/date/month"], "formula": "identity"},
    }
    with pytest.raises(fixture.FixtureError):
        fixture.validate_leaf_provenance(bad_both)

    # Derived pointer that does not resolve inside fixture must fail
    bad_ptr = _sample_valid_fixture()
    bad_ptr["party"][0]["maxHp"]["derived"]["from"] = ["/party/0/nonExistent"]
    with pytest.raises(fixture.FixtureError):
        fixture.validate_leaf_provenance(bad_ptr)

    assert FIXTURE_PATH.is_file(), f"Missing {FIXTURE_PATH}"
    real_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    real_stats = fixture.validate_leaf_provenance(real_doc)
    assert real_stats["totalLeaves"] > 0
    assert real_stats["citedLeaves"] > 0


def test_cited_frames_exist() -> None:
    sample = _sample_valid_fixture()
    fixture.validate_citations(sample, registry_path=REGISTRY_PATH)

    bad_footage = _sample_valid_fixture()
    bad_footage["money"]["cite"]["footageId"] = "nonexistent_clip"
    with pytest.raises(fixture.FixtureError):
        fixture.validate_citations(bad_footage, registry_path=REGISTRY_PATH)

    bad_frame = _sample_valid_fixture()
    bad_frame["money"]["cite"]["frame"] = 999999
    with pytest.raises(fixture.FixtureError):
        fixture.validate_citations(bad_frame, registry_path=REGISTRY_PATH)

    assert FIXTURE_PATH.is_file(), f"Missing {FIXTURE_PATH}"
    real_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    fixture.validate_citations(real_doc, registry_path=REGISTRY_PATH)


def test_row_ids_resolve() -> None:
    raw_json_dir = footage.resolve_extract_dir() / "raw" / "json"
    if not raw_json_dir.is_dir():
        pytest.skip(f"Extracted raw JSON dir not found: {raw_json_dir}")

    sample = _sample_valid_fixture()
    fixture.validate_row_ids(sample, raw_json_dir=raw_json_dir)

    bad_id = _sample_valid_fixture()
    bad_id["party"][0]["characterId"]["value"] = "PC9999"
    with pytest.raises(fixture.FixtureError):
        fixture.validate_row_ids(bad_id, raw_json_dir=raw_json_dir)

    assert FIXTURE_PATH.is_file(), f"Missing {FIXTURE_PATH}"
    real_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    counts = fixture.validate_row_ids(real_doc, raw_json_dir=raw_json_dir)
    assert counts["resolvedIds"] > 0


def test_no_display_strings() -> None:
    raw_json_dir = footage.resolve_extract_dir() / "raw" / "json"
    if not raw_json_dir.is_dir():
        pytest.skip(f"Extracted raw JSON dir not found: {raw_json_dir}")

    sample = _sample_valid_fixture()
    fixture.validate_no_display_strings(sample, raw_json_dir=raw_json_dir)

    bad_name = _sample_valid_fixture()
    bad_name["party"][0]["characterId"]["value"] = "Makoto Yuki"
    with pytest.raises(fixture.FixtureError):
        fixture.validate_no_display_strings(bad_name, raw_json_dir=raw_json_dir)

    bad_persona = _sample_valid_fixture()
    bad_persona["party"][0]["characterId"]["value"] = "Seiryu"
    with pytest.raises(fixture.FixtureError):
        fixture.validate_no_display_strings(bad_persona, raw_json_dir=raw_json_dir)

    assert FIXTURE_PATH.is_file(), f"Missing {FIXTURE_PATH}"
    real_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    fixture.validate_no_display_strings(real_doc, raw_json_dir=raw_json_dir)


def test_fixture_validates_against_schema() -> None:
    assert SCHEMA_PATH.is_file(), f"Missing {SCHEMA_PATH}"
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))

    assert FIXTURE_PATH.is_file(), f"Missing {FIXTURE_PATH}"
    real_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(instance=real_doc, schema=schema)

    invalid_doc = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    del invalid_doc["date"]
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(instance=invalid_doc, schema=schema)
