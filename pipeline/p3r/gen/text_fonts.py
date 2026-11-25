"""Generators for text (BMD, NameDataAssets, DataTables) and fonts modules."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from p3r.gen.context import GenContext, decode_bmd_mbuf, to_ts_json


def _resolve_font_asset(ctx: GenContext, name: str, suffix: str) -> Path:
    candidate = ctx.fonts_dir / "Xrd777" / "Font" / f"{name}{suffix}"
    if not candidate.is_file():
        raise FileNotFoundError(f"Expected font file at {candidate}")
    return candidate


def generate_text(ctx: GenContext) -> dict[str, int]:
    """Generate src/generated/text.ts from EN BMD_*, Dat*, and DT_* tables."""
    # 1. Decode all EN BMD_* message tables
    bmd_files = sorted((ctx.json_dir / "L10N/en").rglob("BMD_*.json"))
    bmd_map: dict[str, dict[str, str]] = {}
    total_bmd_strings = 0
    for fpath in sorted(bmd_files, key=lambda p: p.stem):
        doc = ctx.read_json(fpath)
        mbuf = doc["exports"][0].get("Properties", {}).get("mBuf", [])
        decoded = decode_bmd_mbuf(mbuf)
        name = fpath.stem
        bmd_map[name] = decoded
        total_bmd_strings += len(decoded)
        asset_path = str(doc.get("package") or ctx.asset_path_for_file(fpath))
        ctx.add_pak(
            f"text.bmd.{name}",
            asset_path=asset_path,
            file_path=fpath,
            pointer="/exports/0/Properties/mBuf",
        )

    # 2. EN Dat*NameDataAsset files
    name_files = sorted((ctx.json_dir / "L10N/en").rglob("Dat*NameDataAsset.json"))
    # Include DatRaceDataAsset too
    race_path = ctx.json_dir / "L10N/en/Xrd777/Blueprints/common/Names/DatRaceDataAsset.json"
    if race_path.is_file():
        name_files.append(race_path)
    names_map: dict[str, list[Any]] = {}
    for fpath in sorted(set(name_files), key=lambda p: p.stem):
        doc = ctx.read_json(fpath)
        rows = doc["exports"][0].get("Properties", {}).get("Data", [])
        name = fpath.stem
        names_map[name] = rows
        asset_path = str(doc.get("package") or ctx.asset_path_for_file(fpath))
        ctx.add_pak(
            f"text.names.{name}",
            asset_path=asset_path,
            file_path=fpath,
            pointer="/exports/0/Properties/Data",
        )

    # 3. Gameplay & localized DataTables / DataAssets
    table_candidates: list[Path] = []
    # EN localized DT_* and UITextDataAsset
    for p in sorted((ctx.json_dir / "L10N/en").rglob("DT_*.json")):
        rel = str(p.relative_to(ctx.json_dir))
        if "Layout" in rel or "TriangularCursor" in rel:
            continue
        table_candidates.append(p)
    ui_text = ctx.json_dir / "L10N/en/Xrd777/UI/Tables/UITextDataAsset.json"
    if ui_text.is_file():
        table_candidates.append(ui_text)

    # Non-L10N gameplay tables (skills, personas, items, quests, dictionary, tutorial, schedule)
    for rel in [
        "Xrd777/Battle/Tables/DatAllyPersonaGrowthDataAsset.json",
        "Xrd777/Battle/Tables/DatBtlMixraidReleaseDataAsset.json",
        "Xrd777/Battle/Tables/DatPersonaAffinityDataAsset.json",
        "Xrd777/Battle/Tables/DatPersonaDataAsset.json",
        "Xrd777/Battle/Tables/DatPersonaGrowthDataAsset.json",
        "Xrd777/Battle/Tables/DatPlayerLevelupDataAsset.json",
        "Xrd777/Battle/Tables/DatPlayerMaxHPSPDataAsset.json",
        "Xrd777/Battle/Tables/DatSkillDataAsset.json",
        "Xrd777/Battle/Tables/DatSkillNormalDataAsset.json",
        "Xrd777/Dictionary/Tables/DT_DictionaryTable.json",
        "Xrd777/Schedule/Data/DataAsset/ArbeitInfoDataAsset.json",
        "Xrd777/Schedule/Data/DataAsset/CalendarDatesDataAsset.json",
        "Xrd777/Tutorial/Tables/Battle/DT_TutorialTable_BATTLE.json",
        "Xrd777/Tutorial/Tables/Combine/DT_TutorialTable_COMBINE.json",
        "Xrd777/Tutorial/Tables/Daily/DT_TutorialTable_DAILY.json",
        "Xrd777/Tutorial/Tables/Dungeon/DT_TutorialTable_DUNGEON.json",
        "Xrd777/Tutorial/Tables/System/DT_TutorialTable_SYSTEM.json",
        "Xrd777/UI/Quest/Param/DT_Missing.json",
        "Xrd777/UI/Quest/Param/DT_Request.json",
        "Xrd777/UI/Tables/CmmProfileHelpDataAsset.json",
        "Xrd777/UI/Tables/DatItemAccsDataAsset.json",
        "Xrd777/UI/Tables/DatItemArmorDataAsset.json",
        "Xrd777/UI/Tables/DatItemCommonDataAsset.json",
        "Xrd777/UI/Tables/DatItemCostumeDataAsset.json",
        "Xrd777/UI/Tables/DatItemEvitemDataAsset.json",
        "Xrd777/UI/Tables/DatItemMaterialDataAsset.json",
        "Xrd777/UI/Tables/DatItemShoesDataAsset.json",
        "Xrd777/UI/Tables/DatItemSkillcardDataAsset.json",
        "Xrd777/UI/Tables/DatItemWeaponDataAsset.json",
        "Xrd777/UI/Tables/DisappearDataAsset.json",
        "Xrd777/UI/Tables/VelvetRoomQuestDataAsset.json",
    ]:
        cand = ctx.json_dir / rel
        if cand.is_file():
            table_candidates.append(cand)

    tables_map: dict[str, Any] = {}
    for fpath in sorted(set(table_candidates), key=lambda p: p.stem):
        doc = ctx.read_json(fpath)
        ex = doc["exports"][0]
        name = fpath.stem
        asset_path = str(doc.get("package") or ctx.asset_path_for_file(fpath))
        if "Rows" in ex:
            tables_map[name] = ex["Rows"]
            pointer = "/exports/0/Rows"
        else:
            tables_map[name] = ex.get("Properties", {}).get("Data", [])
            pointer = "/exports/0/Properties/Data"
        ctx.add_pak(f"text.tables.{name}", asset_path=asset_path, file_path=fpath, pointer=pointer)

    payload = {
        "bmd": bmd_map,
        "names": names_map,
        "tables": tables_map,
    }
    ts = (
        "// Auto-generated by `pnpm gen`. Do not edit manually.\n\n"
        "export interface TextData {\n"
        "  bmd: Record<string, Record<string, string>>;\n"
        "  names: Record<string, unknown[]>;\n"
        "  tables: Record<string, unknown>;\n"
        "}\n\n"
        f"export const text: TextData = {to_ts_json(payload)};\n"
    )
    ctx.write_module("text.ts", ts)
    return {
        "bmdFiles": len(bmd_map),
        "bmdStrings": total_bmd_strings,
        "nameTables": len(names_map),
        "dataTables": len(tables_map),
    }


def generate_fonts(ctx: GenContext) -> dict[str, int]:
    """Generate src/generated/fonts.ts from extracted OTF fonts, UFont assets, FSA_FontStyle, and FontAdjustmentDataAsset."""
    face_names = ["Amrys-Medium", "FOT-SkipPro-E", "Font_FOT-SkipStd-E"]
    faces: dict[str, Any] = {}
    for name in face_names:
        otf = _resolve_font_asset(ctx, name, ".otf")
        font_json = _resolve_font_asset(ctx, name, ".font.json")
        ufont_raw = ctx.raw_files_dir / "Xrd777" / "Font" / f"{name}.ufont"
        meta = ctx.read_json(font_json)
        faces[name] = {
            "family": name,
            "url": ctx.url_for(otf),
            "bytes": otf.stat().st_size,
            "sourceFilename": meta.get("sourceFilename", ""),
        }
        ctx.add_pak(
            f"fonts.faces.{name}",
            asset_path=f"P3R/Content/Xrd777/Font/{name}.ufont",
            file_path=otf,
            pointer="/font/otf",
        )
        if ufont_raw.is_file():
            ctx.add_pak(
                f"fonts.faces.{name}.raw",
                asset_path=f"P3R/Content/Xrd777/Font/{name}.ufont",
                file_path=ufont_raw,
                pointer="/raw",
            )

    ufont_assets = ["Font_Amrys-Medium", "Font_FOT-SkipPro-E", "Font_FOT-SkipStd-E_Font"]
    assets_map: dict[str, Any] = {}
    for name in ufont_assets:
        fpath, ex, asset_path = ctx.read_export0(f"Xrd777/Font/{name}.json")
        props = ex.get("Properties", {})
        assets_map[name] = {
            "legacyFontSize": int(props.get("LegacyFontSize", 0)),
            "fontCacheType": str(props.get("FontCacheType", "")),
            "compositeFont": props.get("CompositeFont", {}),
        }
        ctx.add_pak(f"fonts.assets.{name}", asset_path=asset_path, file_path=fpath, pointer="/exports/0/Properties")

    fsa_path, fsa_ex, fsa_asset = ctx.read_export0("L10N/en/Xrd777/Font/FSA_FontStyle.json")
    adj_path, adj_ex, adj_asset = ctx.read_export0("L10N/en/Xrd777/UI/Tables/FontAdjustmentDataAsset.json")

    fonts_payload = {
        "faces": faces,
        "assets": assets_map,
        "styles": fsa_ex.get("Properties", {}),
        "adjustments": adj_ex.get("Properties", {}).get("Data", []),
    }
    ctx.add_pak("fonts.styles", asset_path=fsa_asset, file_path=fsa_path, pointer="/exports/0/Properties")
    ctx.add_pak("fonts.adjustments", asset_path=adj_asset, file_path=adj_path, pointer="/exports/0/Properties/Data")

    ts = (
        "// Auto-generated by `pnpm gen`. Do not edit manually.\n\n"
        f"export const fonts = {to_ts_json(fonts_payload)};\n"
    )
    ctx.write_module("fonts.ts", ts)
    return {"fontFaces": len(faces)}
