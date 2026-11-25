"""Fixture state validation against schema, citations, extracted DataTables, and EN display strings."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import jsonschema

from p3r import footage

_ID_KEY_PATTERNS: dict[str, re.Pattern[str]] = {
    "characterId": re.compile(r"^PC\d{4}$"),
    "casterCharacterId": re.compile(r"^PC\d{4}$"),
    "targetCharacterId": re.compile(r"^PC\d{4}$"),
    "activeBattleOrder": re.compile(r"^PC\d{4}$"),
    "personaId": re.compile(r"^PS\d{4}$"),
    "equippedPersonaId": re.compile(r"^PS\d{4}$"),
    "equippedPersonaAfterSwapId": re.compile(r"^PS\d{4}$"),
    "skillId": re.compile(r"^SKL_\d{4}$"),
    "skills": re.compile(r"^SKL_\d{4}$"),
    "itemId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "weaponId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "equippedWeaponId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "candidateWeaponId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "armorId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "footwearId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "accessoryId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "outfitId": re.compile(r"^IT_[A-Z0-9_]+$"),
    "arcanaId": re.compile(r"^RC_[A-Z0-9_]+$"),
    "socialLinkId": re.compile(r"^RC_[A-Z0-9_]+$"),
    "questId": re.compile(r"^(REQ|MIS)_\d{3}$"),
    "dictionary": re.compile(r"^SYS_DICTIONARY_[A-Z0-9_]+$"),
    "tutorialId": re.compile(r"^TUT_(BATTLE|COMBINE|DAILY|DUNGEON|SYSTEM)_\d{3}$"),
    "categoryId": re.compile(r"^CFG_\d{2}$"),
    "entryIds": re.compile(r"^CFG_\d{2}$"),
    "attackTypeId": re.compile(r"^ATTR_\d{2}$"),
    "statId": re.compile(r"^HERO_PARAM_(BRAIN|CHARM|COURAGE)$"),
    "jobId": re.compile(r"^ARBEIT_\d{2}$"),
}

_TUTORIAL_CATEGORY_SUBDIR = {
    "BATTLE": "Battle",
    "COMBINE": "Combine",
    "DAILY": "Daily",
    "DUNGEON": "Dungeon",
    "SYSTEM": "System",
}

_SENTINEL_DISPLAY_STRINGS = {
    "",
    "未使用",
    "Unused",
    "None",
    "UNKNOWN",
    "ブランク",
    "?",
    "-",
    "---",
}


class FixtureError(RuntimeError):
    """Raised when a fixture fails schema, citation, pointer, ID, or string checks."""


def repo_root() -> Path:
    """Return the repository root directory."""
    return Path(__file__).resolve().parents[2]


def schema_path() -> Path:
    """Return the path to the fixture JSON schema."""
    return Path(__file__).resolve().parent / "schemas" / "fixture.schema.json"


def default_fixture_path(footage_id: str = "4d6x1CIgLSc") -> Path:
    """Return the default path to data/fixtures/<footage_id>.json."""
    return repo_root() / "data" / "fixtures" / f"{footage_id}.json"


def default_raw_json_dir() -> Path:
    """Return the path to $P3R_EXTRACT_DIR/raw/json."""
    return footage.resolve_extract_dir() / "raw" / "json"


def validate_schema(doc: dict[str, Any]) -> None:
    """Validate a fixture document against fixture.schema.json."""
    schema = json.loads(schema_path().read_text(encoding="utf-8"))
    jsonschema.validate(instance=doc, schema=schema)


def resolve_pointer(doc: Any, pointer: str) -> Any:
    """Resolve an RFC 6901 JSON Pointer inside doc."""
    if not pointer.startswith("/"):
        raise FixtureError(f"Invalid JSON pointer {pointer!r}: must start with '/'")
    cur = doc
    for raw_seg in pointer[1:].split("/"):
        seg = raw_seg.replace("~1", "/").replace("~0", "~")
        if isinstance(cur, list):
            if not seg.isdigit():
                raise FixtureError(f"Pointer {pointer!r}: non-integer index {seg!r} for list")
            idx = int(seg)
            if idx < 0 or idx >= len(cur):
                raise FixtureError(f"Pointer {pointer!r}: index {idx} out of range [0, {len(cur)})")
            cur = cur[idx]
        elif isinstance(cur, dict):
            if seg not in cur:
                raise FixtureError(f"Pointer {pointer!r}: missing key {seg!r}")
            cur = cur[seg]
        else:
            raise FixtureError(f"Pointer {pointer!r}: cannot traverse {type(cur).__name__}")
    return cur


def _is_leaf_candidate(node: Any) -> bool:
    return isinstance(node, dict) and (
        "value" in node or "cite" in node or "derived" in node
    )


def collect_leaves(doc: dict[str, Any]) -> list[tuple[str, str, dict[str, Any]]]:
    """Recursively collect (json_pointer, parent_key, leaf_dict) for every leaf node."""
    leaves: list[tuple[str, str, dict[str, Any]]] = []

    def _walk(node: Any, pointer: str, parent_key: str) -> None:
        if isinstance(node, dict):
            if _is_leaf_candidate(node):
                leaves.append((pointer, parent_key, node))
                return
            for key, val in node.items():
                if pointer == "" and key == "footageId" and isinstance(val, str):
                    continue
                esc = key.replace("~", "~0").replace("/", "~1")
                _walk(val, f"{pointer}/{esc}", key)
        elif isinstance(node, list):
            for idx, item in enumerate(node):
                _walk(item, f"{pointer}/{idx}", parent_key)
        else:
            raise FixtureError(
                f"Bare scalar at {pointer or '/'} ({type(node).__name__}): "
                "every leaf must be wrapped in {value, cite|derived}"
            )

    _walk(doc, "", "")
    return leaves


def validate_leaf_provenance(doc: dict[str, Any]) -> dict[str, int]:
    """Ensure every leaf has {value, cite|derived} (XOR) and valid derived JSON pointers."""
    leaves = collect_leaves(doc)
    cited = 0
    derived = 0

    for pointer, _key, leaf in leaves:
        if "value" not in leaf:
            raise FixtureError(f"Leaf at {pointer} is missing 'value'")
        has_cite = "cite" in leaf
        has_derived = "derived" in leaf
        if has_cite == has_derived:
            raise FixtureError(
                f"Leaf at {pointer} must have exactly one of 'cite' or 'derived'"
            )
        if has_cite:
            cite = leaf["cite"]
            if not isinstance(cite, dict) or "footageId" not in cite or "frame" not in cite:
                raise FixtureError(f"Leaf at {pointer} has malformed 'cite'")
            cited += 1
        else:
            drv = leaf["derived"]
            if (
                not isinstance(drv, dict)
                or not isinstance(drv.get("from"), list)
                or not drv["from"]
                or not isinstance(drv.get("formula"), str)
                or not drv["formula"].strip()
            ):
                raise FixtureError(f"Leaf at {pointer} has malformed 'derived'")
            for src_ptr in drv["from"]:
                target = resolve_pointer(doc, src_ptr)
                if not isinstance(target, dict) or "value" not in target:
                    raise FixtureError(
                        f"Leaf at {pointer} derived pointer {src_ptr!r} does not resolve to a leaf"
                    )
            derived += 1

    return {"totalLeaves": len(leaves), "citedLeaves": cited, "derivedLeaves": derived}


def validate_citations(doc: dict[str, Any], registry_path: Path | None = None) -> None:
    """Ensure every cite.footageId exists in data/footage-registry.json and frame is in bounds."""
    reg = footage.load_registry(registry_path)
    frames_by_id = {
        entry["id"]: int(entry["frameCount"])
        for entry in reg.get("footage", [])
    }
    if not frames_by_id:
        raise FixtureError("Footage registry is empty")

    for pointer, _key, leaf in collect_leaves(doc):
        if "cite" not in leaf:
            continue
        cite = leaf["cite"]
        fid = cite["footageId"]
        frame = cite["frame"]
        if fid not in frames_by_id:
            raise FixtureError(f"Leaf {pointer}: unknown footageId {fid!r}")
        if not isinstance(frame, int) or isinstance(frame, bool) or not (0 <= frame < frames_by_id[fid]):
            raise FixtureError(
                f"Leaf {pointer}: cited frame {frame!r} outside [0, {frames_by_id[fid]}) for {fid}"
            )


def _read_json_export(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise FileNotFoundError(f"Extracted JSON not found: {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    exports = data.get("exports", [])
    if not exports:
        raise FixtureError(f"No exports in extracted JSON: {path}")
    return exports[0]


def load_id_registries(raw_json_dir: Path | None = None) -> dict[str, set[str]]:
    """Build sets of valid DataTable/DataAsset IDs from extracted raw/json files."""
    root = raw_json_dir or default_raw_json_dir()

    players = _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatPlayerNameDataAsset.json"
    )["Properties"]["Data"]
    character_ids = {f"PC{int(r['mPlayerID']):04d}" for r in players if int(r["mPlayerID"]) > 0}

    personas = _read_json_export(
        root / "Xrd777/Battle/Tables/DatPersonaDataAsset.json"
    )["Properties"]["Data"]
    persona_ids = {f"PS{idx:04d}" for idx in range(1, len(personas))}

    skills = _read_json_export(
        root / "Xrd777/Battle/Tables/DatSkillDataAsset.json"
    )["Properties"]["Data"]
    skill_ids = {f"SKL_{idx:04d}" for idx in range(len(skills))}

    item_files = [
        "DatItemWeaponDataAsset.json",
        "DatItemArmorDataAsset.json",
        "DatItemShoesDataAsset.json",
        "DatItemAccsDataAsset.json",
        "DatItemCommonDataAsset.json",
        "DatItemMaterialDataAsset.json",
        "DatItemSkillcardDataAsset.json",
        "DatItemEvitemDataAsset.json",
        "DatItemCostumeDataAsset.json",
    ]
    item_ids: set[str] = set()
    for fn in item_files:
        rows = _read_json_export(root / "Xrd777/UI/Tables" / fn)["Properties"]["Data"]
        for row in rows:
            idef = row.get("ItemDef", "")
            if idef and not idef.endswith("_BLANK"):
                item_ids.add(idef)

    races = _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatRaceDataAsset.json"
    )["Properties"]["Data"]
    arcana_ids = {
        r["Comment"]["LocalizedString"]
        for r in races
        if r["Comment"]["LocalizedString"] != "RC_BLANK__"
    }

    requests = _read_json_export(
        root / "Xrd777/UI/Tables/VelvetRoomQuestDataAsset.json"
    )["Properties"]["Data"]
    quest_ids = {f"REQ_{int(r['QuestIndex']):03d}" for r in requests if int(r["QuestIndex"]) > 0}
    disappears = _read_json_export(
        root / "Xrd777/UI/Tables/DisappearDataAsset.json"
    )["Properties"]["Data"]
    quest_ids.update(f"MIS_{int(r['Key']):03d}" for r in disappears)

    dict_rows = _read_json_export(
        root / "Xrd777/Dictionary/Tables/DT_DictionaryTable.json"
    )["Rows"]
    dictionary_ids = {
        v["OpenFlagName"]
        for v in dict_rows.values()
        if v.get("OpenFlagName", "").startswith("SYS_DICTIONARY_")
    }

    tutorial_ids: set[str] = set()
    for cat, subdir in _TUTORIAL_CATEGORY_SUBDIR.items():
        trows = _read_json_export(
            root / f"Xrd777/Tutorial/Tables/{subdir}/DT_TutorialTable_{cat}.json"
        )["Rows"]
        for key in trows:
            if key.isdigit():
                tutorial_ids.add(f"TUT_{cat}_{int(key):03d}")

    cfg_rows = _read_json_export(
        root / "L10N/en/Xrd777/UI/Configuration/DT_ConfigContents.json"
    )["Rows"]
    config_ids = {f"CFG_{int(k):02d}" for k in cfg_rows if k.isdigit()}

    attrs = _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatAttrNameDataAsset.json"
    )["Properties"]["Data"]
    attr_ids = {f"ATTR_{idx:02d}" for idx in range(len(attrs))}

    hero_params = _read_json_export(
        root / "L10N/en/Xrd777/Community/Parameter/DT_Hero_Parameter_Name.json"
    )["Rows"]
    stat_ids = {
        f"HERO_PARAM_{col.upper()}"
        for col in hero_params.get("カテゴリ名", {})
    }

    arbeits = _read_json_export(
        root / "Xrd777/Schedule/Data/DataAsset/ArbeitInfoDataAsset.json"
    )["Properties"]["Data"]
    arbeit_ids = {f"ARBEIT_{idx:02d}" for idx in range(len(arbeits))}

    return {
        "character": character_ids,
        "persona": persona_ids,
        "skill": skill_ids,
        "item": item_ids,
        "arcana": arcana_ids,
        "quest": quest_ids,
        "dictionary": dictionary_ids,
        "tutorial": tutorial_ids,
        "config": config_ids,
        "attr": attr_ids,
        "socialStat": stat_ids,
        "arbeit": arbeit_ids,
    }


def _classify_id_domain(key: str, val: str) -> str | None:
    if key in {"characterId", "casterCharacterId", "targetCharacterId", "activeBattleOrder"}:
        return "character"
    if key in {"personaId", "equippedPersonaId", "equippedPersonaAfterSwapId"}:
        return "persona"
    if key in {"skillId", "skills"}:
        return "skill"
    if key in {"itemId", "weaponId", "equippedWeaponId", "candidateWeaponId", "armorId", "footwearId", "accessoryId", "outfitId"}:
        return "item"
    if key in {"arcanaId", "socialLinkId"}:
        return "arcana"
    if key == "questId":
        return "quest"
    if key == "dictionary":
        return "dictionary"
    if key == "tutorialId":
        return "tutorial"
    if key in {"categoryId", "entryIds"} and val.startswith("CFG_"):
        return "config"
    if key == "attackTypeId":
        return "attr"
    if key == "statId":
        return "socialStat"
    if key == "jobId":
        return "arbeit"
    return None


def validate_row_ids(doc: dict[str, Any], raw_json_dir: Path | None = None) -> dict[str, int]:
    """Verify every ID-typed leaf resolves to an actual row/index in extracted DataTables."""
    registries = load_id_registries(raw_json_dir)
    resolved = 0

    for pointer, key, leaf in collect_leaves(doc):
        val = leaf.get("value")
        if not isinstance(val, str):
            continue
        domain = _classify_id_domain(key, val)
        if domain is None:
            continue
        expected_re = _ID_KEY_PATTERNS.get(key)
        if expected_re is not None and not expected_re.match(val):
            raise FixtureError(
                f"Leaf {pointer} ({key}): value {val!r} does not match expected ID format"
            )
        if val not in registries[domain]:
            raise FixtureError(
                f"Leaf {pointer} ({key}): ID {val!r} does not resolve in {domain} DataTable"
            )
        resolved += 1

    return {"resolvedIds": resolved}


def _extract_localized(obj: Any) -> str | None:
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        loc = obj.get("LocalizedString")
        if isinstance(loc, str):
            return loc
    return None


def collect_en_display_strings(raw_json_dir: Path | None = None) -> set[str]:
    """Collect EN display strings from extracted L10N/en NameDataAssets and DataTables."""
    root = raw_json_dir or default_raw_json_dir()
    strings: set[str] = set()

    def _add(text: str | None) -> None:
        if text is None:
            return
        cleaned = text.strip()
        if cleaned and cleaned not in _SENTINEL_DISPLAY_STRINGS:
            strings.add(cleaned)

    # Player names
    for rel in (
        "L10N/en/Xrd777/Blueprints/common/Names/DatPlayerNameDataAsset.json",
        "L10N/en/Xrd777/Blueprints/common/Names/DatPlayerFirstNameDataAsset.json",
        "L10N/en/Xrd777/Blueprints/common/Names/DatPlayerLastNameDataAsset.json",
    ):
        for r in _read_json_export(root / rel)["Properties"]["Data"]:
            _add(_extract_localized(r.get("mName")))

    # Persona names
    for r in _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatPersonaNameDataAsset.json"
    )["Properties"]["Data"]:
        _add(_extract_localized(r.get("Name")))

    # Skill names
    for r in _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatSkillNameDataAsset.json"
    )["Properties"]["Data"]:
        _add(_extract_localized(r))

    # Attribute names
    for r in _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatAttrNameDataAsset.json"
    )["Properties"]["Data"]:
        _add(_extract_localized(r))

    # Races / Arcana / Community names (exclude Comment column which holds RC_* IDs)
    for r in _read_json_export(
        root / "L10N/en/Xrd777/Blueprints/common/Names/DatRaceDataAsset.json"
    )["Properties"]["Data"]:
        _add(_extract_localized(r.get("Race")))
        _add(_extract_localized(r.get("Community")))

    # Item names across all item tables
    for fn in (
        "DatItemWeaponNameDataAsset.json",
        "DatItemArmorNameDataAsset.json",
        "DatItemShoesNameDataAsset.json",
        "DatItemAccsNameDataAsset.json",
        "DatItemCommonNameDataAsset.json",
        "DatItemMaterialNameDataAsset.json",
        "DatItemSkillcardNameDataAsset.json",
        "DatItemEvitemNameDataAsset.json",
        "DatItemCostumeNameDataAsset.json",
    ):
        for r in _read_json_export(root / "L10N/en/Xrd777/UI/Tables" / fn)["Properties"]["Data"]:
            _add(_extract_localized(r))

    # Social link format names
    cmm_rows = _read_json_export(
        root / "L10N/en/Xrd777/Community/Format/Name/DT_CommunityFormat_Name.json"
    )["Rows"]
    for row in cmm_rows.values():
        for col in (
            "CommunityName",
            "CampDispCommunityCharacterNameA",
            "CampDispCommunityCharacterNameB",
            "NPCFirstNameA",
            "NPCLastNameA",
            "NPCFirstNameB",
            "NPCLastNameB",
        ):
            _add(_extract_localized(row.get(col)))

    # Hero social stat names
    hero_rows = _read_json_export(
        root / "L10N/en/Xrd777/Community/Parameter/DT_Hero_Parameter_Name.json"
    )["Rows"]
    for row in hero_rows.values():
        for val in row.values():
            _add(_extract_localized(val))

    # Dictionary names
    for row in _read_json_export(
        root / "L10N/en/Xrd777/Dictionary/Tables/DT_DictionaryTable_Name.json"
    )["Rows"].values():
        _add(_extract_localized(row.get("Name")))

    # Tutorial names
    for cat, subdir in _TUTORIAL_CATEGORY_SUBDIR.items():
        for row in _read_json_export(
            root / f"L10N/en/Xrd777/Tutorial/Tables/{subdir}/DT_Tutorial_{cat}_Name.json"
        )["Rows"].values():
            _add(_extract_localized(row.get("Name")))

    # Config names
    for row in _read_json_export(
        root / "L10N/en/Xrd777/UI/Configuration/DT_ConfigContents.json"
    )["Rows"].values():
        _add(_extract_localized(row.get("Name1")))

    return strings


def validate_no_display_strings(doc: dict[str, Any], raw_json_dir: Path | None = None) -> None:
    """Verify no leaf value equals any extracted EN display string."""
    display_strings = collect_en_display_strings(raw_json_dir)
    for pointer, _key, leaf in collect_leaves(doc):
        val = leaf.get("value")
        if isinstance(val, str) and val.strip() in display_strings:
            raise FixtureError(
                f"Leaf {pointer}: value {val!r} is an EN display string; store DataTable row ID instead"
            )


def check(
    footage_id: str | None = None,
    *,
    fixture_path: Path | None = None,
    registry_path: Path | None = None,
    raw_json_dir: Path | None = None,
) -> dict[str, Any]:
    """Run all fixture validations and return summary counts."""
    reg = footage.load_registry(registry_path)
    target_id = footage_id or reg.get("primary") or "4d6x1CIgLSc"
    fx_file = fixture_path or default_fixture_path(target_id)
    if not fx_file.is_file():
        raise FileNotFoundError(f"Fixture file not found: {fx_file}")

    doc = json.loads(fx_file.read_text(encoding="utf-8"))
    try:
        validate_schema(doc)
    except jsonschema.ValidationError as exc:
        raise FixtureError(f"Schema validation failed: {exc.message}") from exc

    prov_stats = validate_leaf_provenance(doc)
    validate_citations(doc, registry_path=registry_path)
    id_stats = validate_row_ids(doc, raw_json_dir=raw_json_dir)
    validate_no_display_strings(doc, raw_json_dir=raw_json_dir)

    return {
        "footageId": doc["footageId"],
        **prov_stats,
        **id_stats,
    }
