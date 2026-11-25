"""Generators for input (bindings, glyphs, repeat) and menuGraph modules."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from p3r import inventory
from p3r.gen.context import GenContext, to_ts_json

_ACTION_RE = re.compile(
    r'^(?P<op>[+-])ActionMappings=\(ActionName="(?P<name>[^"]+)",'
    r'bShift=(?P<shift>True|False),bCtrl=(?P<ctrl>True|False),'
    r'bAlt=(?P<alt>True|False),bCmd=(?P<cmd>True|False),Key=(?P<key>[^)]+)\)$'
)
_AXIS_RE = re.compile(
    r'^(?P<op>[+-])AxisMappings=\(AxisName="(?P<name>[^"]+)",'
    r'Scale=(?P<scale>[^,]+),Key=(?P<key>[^)]+)\)$'
)


def _parse_input_inis(
    default_ini: Path,
    windows_ini: Path,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    action_rows: list[dict[str, Any]] = []
    axis_rows: list[dict[str, Any]] = []

    def apply_file(path: Path) -> None:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            m_act = _ACTION_RE.match(line)
            if m_act:
                entry = {
                    "action": m_act.group("name"),
                    "key": m_act.group("key"),
                    "shift": m_act.group("shift") == "True",
                    "ctrl": m_act.group("ctrl") == "True",
                    "alt": m_act.group("alt") == "True",
                    "cmd": m_act.group("cmd") == "True",
                }
                if m_act.group("op") == "+":
                    if entry not in action_rows:
                        action_rows.append(entry)
                else:
                    action_rows[:] = [x for x in action_rows if x != entry]
                continue
            m_ax = _AXIS_RE.match(line)
            if m_ax:
                entry_ax = {
                    "axis": m_ax.group("name"),
                    "key": m_ax.group("key"),
                    "scale": float(m_ax.group("scale")),
                }
                if m_ax.group("op") == "+":
                    if entry_ax not in axis_rows:
                        axis_rows.append(entry_ax)
                else:
                    axis_rows[:] = [x for x in axis_rows if x != entry_ax]

    apply_file(default_ini)
    if windows_ini.is_file():
        apply_file(windows_ini)
    return action_rows, axis_rows


def generate_input(ctx: GenContext) -> dict[str, int]:
    """Generate src/generated/input.ts from DefaultInput.ini, WindowsInput.ini, KeyHelp SPRs, and DT_CampParamCommon."""
    default_ini = ctx.raw_files_dir / "P3R" / "Config" / "DefaultInput.ini"
    windows_ini = ctx.raw_files_dir / "P3R" / "Platforms" / "Windows" / "Config" / "WindowsInput.ini"

    action_rows, axis_rows = _parse_input_inis(default_ini, windows_ini)

    keyboard_bindings: dict[str, list[dict[str, Any]]] = {}
    gamepad_bindings: dict[str, list[dict[str, Any]]] = {}
    mouse_bindings: dict[str, list[dict[str, Any]]] = {}

    for row in action_rows:
        key = row["key"]
        act = row["action"]
        if key.startswith("Gamepad_"):
            gamepad_bindings.setdefault(act, []).append(row)
        elif "Mouse" in key:
            mouse_bindings.setdefault(act, []).append(row)
        else:
            keyboard_bindings.setdefault(act, []).append(row)

    for row in axis_rows:
        key = row["key"]
        ax = row["axis"]
        if key.startswith("Gamepad_"):
            gamepad_bindings.setdefault(ax, []).append(row)
        else:
            mouse_bindings.setdefault(ax, []).append(row)

    # Logical timeline/menu actions mapped to UE PM_* input actions
    action_aliases = {
        "confirm": "PM_RD",
        "cancel": "PM_RR",
        "detail": "PM_RU",
        "menuOpen": "PM_RU",
        "bgToggle": "PM_RL",
        "up": "PM_LU",
        "down": "PM_LD",
        "left": "PM_LL",
        "right": "PM_LR",
        "prevTab": "PM_L1",
        "nextTab": "PM_R1",
        "prevSubTab": "PM_L2",
        "nextSubTab": "PM_R2",
        "option": "PM_OPTION",
        "touch": "PM_TOUCH",
    }

    actions = sorted(
        set(action_aliases.keys())
        | {r["action"] for r in action_rows}
        | {r["axis"] for r in axis_rows}
    )

    # Repeat / lock frames from DT_CampParamCommon
    common_path, common_ex, common_asset = ctx.read_export0("Xrd777/UI/Camp/Param/DT_CampParamCommon.json")
    common_row = common_ex["Rows"]["NewRow"]
    repeat_cfg = {
        "keyLockFrame": int(common_row["Edit_Key_Lock_Frame"]),
        "statusKeyLockFrame": int(common_row["Edit_StatusKeyLockFrame"]),
        "listCursorSlideFrame": int(common_row["Edit_List_Cursor_Slide_Frame"]),
    }

    # Keyhelp glyphs from SPR_UI_Keyhelp_Camp*
    glyphs: dict[str, Any] = {}
    kh_en_path, kh_en_ex, kh_en_asset = ctx.read_export0("L10N/en/Xrd777/UI/KeyHelp/SPR_UI_Keyhelp_Camp.json")
    glyphs["camp"] = {
        "frameCount": len(kh_en_ex.get("Properties", {}).get("SprDatas", [])),
        "spriteId": "SPR_UI_Keyhelp_Camp",
    }
    ctx.add_pak("input.glyphs.camp", asset_path=kh_en_asset, file_path=kh_en_path, pointer="/exports/0/Properties/SprDatas")

    for plat in ("PS4", "PS5", "Win64", "XSX"):
        p_path, p_ex, p_asset = ctx.read_export0(
            f"Xrd777/UI/KeyHelp/Platforms/_{plat}/SPR_UI_Keyhelp_Camp_Button.json"
        )
        glyphs[plat] = {
            "frameCount": len(p_ex.get("Properties", {}).get("SprDatas", [])),
            "spriteId": f"SPR_UI_Keyhelp_Camp_Button_{plat}",
        }
        ctx.add_pak(
            f"input.glyphs.{plat}",
            asset_path=p_asset,
            file_path=p_path,
            pointer="/exports/0/Properties/SprDatas",
        )

    payload = {
        "actions": actions,
        "actionAliases": action_aliases,
        "bindings": {
            "keyboard": keyboard_bindings,
            "gamepad": gamepad_bindings,
            "mouse": mouse_bindings,
        },
        "glyphs": glyphs,
        "repeat": repeat_cfg,
    }

    ctx.add_pak(
        "input.bindings.keyboard",
        asset_path="P3R/Config/DefaultInput.ini",
        file_path=default_ini,
        pointer="/Script/Engine.InputSettings/ActionMappings",
    )
    ctx.add_pak(
        "input.bindings.gamepad",
        asset_path="P3R/Config/DefaultInput.ini",
        file_path=default_ini,
        pointer="/Script/Engine.InputSettings/Gamepad",
    )
    ctx.add_pak(
        "input.bindings.mouse",
        asset_path="P3R/Config/DefaultInput.ini",
        file_path=default_ini,
        pointer="/Script/Engine.InputSettings/Mouse",
    )
    ctx.add_pak(
        "input.bindings.windowsOverrides",
        asset_path="P3R/Platforms/Windows/Config/WindowsInput.ini",
        file_path=windows_ini,
        pointer="/Script/Engine.InputSettings",
    )
    ctx.add_pak(
        "input.repeat",
        asset_path=common_asset,
        file_path=common_path,
        pointer="/exports/0/Rows/NewRow",
    )
    ctx.add_derived(
        "input.actions",
        from_ids=["input.bindings.keyboard", "input.bindings.gamepad", "input.bindings.mouse"],
        formula="Union of DefaultInput.ini/WindowsInput.ini action/axis names and canonical Camp Menu logical action aliases",
    )
    ctx.add_derived(
        "input.actionAliases",
        from_ids=["input.bindings.keyboard", "input.bindings.gamepad"],
        formula="Map logical Camp Menu action IDs (confirm/cancel/detail/bgToggle/dpad/tabs) to UE PM_* action names",
    )

    ts = (
        "// Auto-generated by `pnpm gen`. Do not edit manually.\n\n"
        f"export const input = {to_ts_json(payload)};\n"
    )
    ctx.write_module("input.ts", ts)
    return {"inputBindings": len(action_rows) + len(axis_rows)}


def generate_menu_graph(ctx: GenContext) -> dict[str, int]:
    """Generate src/generated/menuGraph.ts from data/asset-requirements.json and Camp Menu transitions."""
    req_path = inventory.default_requirements_path()
    req_doc = ctx.read_json(req_path)

    screens: list[dict[str, Any]] = []
    sub_states: dict[str, Any] = {}
    all_sub_ids: set[str] = set()
    for sc in req_doc["screens"]:
        sid = sc["screenId"]
        sub_ids: list[str] = []
        for sub in sc["subStates"]:
            sub_id = sub["subStateId"]
            sub_ids.append(sub_id)
            all_sub_ids.add(sub_id)
            sub_states[sub_id] = {
                "screenId": sid,
                "status": sub["status"],
                "assets": sub["assets"],
                "footage": sub["footage"],
            }
        screens.append({"screenId": sid, "subStates": sub_ids})

    # Canonical Camp Menu state transitions (D1: cancel on root.idle stays root.idle)
    edges: list[dict[str, str]] = [
        {"from": "root.idle", "action": "cancel", "to": "root.idle"},
        {"from": "root.idle", "action": "up", "to": "root.idle"},
        {"from": "root.idle", "action": "down", "to": "root.idle"},
        {"from": "root.idle", "action": "open.skill", "to": "skill.partySelect"},
        {"from": "root.idle", "action": "open.item", "to": "item.list"},
        {"from": "root.idle", "action": "open.equip", "to": "equip.partyList"},
        {"from": "root.idle", "action": "open.persona", "to": "persona.list"},
        {"from": "root.idle", "action": "open.stats", "to": "stats.partyList"},
        {"from": "root.idle", "action": "open.quest", "to": "quest.requests"},
        {"from": "root.idle", "action": "open.socialLink", "to": "socialLink.list"},
        {"from": "root.idle", "action": "open.calendar", "to": "calendar.monthGrid"},
        {"from": "root.idle", "action": "open.system", "to": "system.top"},
        # Skill
        {"from": "skill.partySelect", "action": "cancel", "to": "root.idle"},
        {"from": "skill.partySelect", "action": "confirm", "to": "skill.targetSelect"},
        {"from": "skill.targetSelect", "action": "cancel", "to": "skill.partySelect"},
        {"from": "skill.targetSelect", "action": "confirm", "to": "skill.partySelect"},
        # Item
        {"from": "item.list", "action": "cancel", "to": "root.idle"},
        {"from": "item.list", "action": "confirm", "to": "item.targetSelect"},
        {"from": "item.targetSelect", "action": "cancel", "to": "item.list"},
        {"from": "item.targetSelect", "action": "confirm", "to": "item.confirmDialog"},
        {"from": "item.confirmDialog", "action": "cancel", "to": "item.targetSelect"},
        {"from": "item.confirmDialog", "action": "confirm", "to": "item.list"},
        # Equip
        {"from": "equip.partyList", "action": "cancel", "to": "root.idle"},
        {"from": "equip.partyList", "action": "confirm", "to": "equip.slotSelect"},
        {"from": "equip.slotSelect", "action": "cancel", "to": "equip.partyList"},
        {"from": "equip.slotSelect", "action": "confirm", "to": "equip.itemList"},
        {"from": "equip.itemList", "action": "cancel", "to": "equip.slotSelect"},
        {"from": "equip.itemList", "action": "detail", "to": "equip.detailCompare"},
        {"from": "equip.detailCompare", "action": "cancel", "to": "equip.itemList"},
        {"from": "equip.detailCompare", "action": "detail", "to": "equip.itemList"},
        # Persona
        {"from": "persona.list", "action": "cancel", "to": "root.idle"},
        {"from": "persona.list", "action": "detail", "to": "persona.status"},
        {"from": "persona.list", "action": "option", "to": "persona.releaseConfirm"},
        {"from": "persona.releaseConfirm", "action": "cancel", "to": "persona.list"},
        {"from": "persona.releaseConfirm", "action": "confirm", "to": "persona.list"},
        {"from": "persona.status", "action": "cancel", "to": "persona.list"},
        {"from": "persona.status", "action": "bgToggle", "to": "persona.statusBackgroundOff"},
        {"from": "persona.statusBackgroundOff", "action": "bgToggle", "to": "persona.status"},
        {"from": "persona.statusBackgroundOff", "action": "cancel", "to": "persona.list"},
        # Stats
        {"from": "stats.partyList", "action": "cancel", "to": "root.idle"},
        {"from": "stats.partyList", "action": "confirm", "to": "stats.characterDetail"},
        {"from": "stats.partyList", "action": "option", "to": "stats.partyOrder"},
        {"from": "stats.partyOrder", "action": "cancel", "to": "stats.partyList"},
        {"from": "stats.partyOrder", "action": "confirm", "to": "stats.partyList"},
        {"from": "stats.characterDetail", "action": "cancel", "to": "stats.partyList"},
        {"from": "stats.characterDetail", "action": "nextTab", "to": "stats.theurgy"},
        {"from": "stats.theurgy", "action": "prevTab", "to": "stats.characterDetail"},
        {"from": "stats.theurgy", "action": "cancel", "to": "stats.partyList"},
        {"from": "stats.characterDetail", "action": "detail", "to": "stats.personaDetail"},
        {"from": "stats.personaDetail", "action": "cancel", "to": "stats.characterDetail"},
        {"from": "stats.characterDetail", "action": "right", "to": "stats.socialStats"},
        {"from": "stats.socialStats", "action": "left", "to": "stats.characterDetail"},
        {"from": "stats.socialStats", "action": "cancel", "to": "stats.partyList"},
        # Quest
        {"from": "quest.requests", "action": "cancel", "to": "root.idle"},
        {"from": "quest.requests", "action": "nextTab", "to": "quest.missingPersons"},
        {"from": "quest.missingPersons", "action": "prevTab", "to": "quest.requests"},
        {"from": "quest.missingPersons", "action": "cancel", "to": "root.idle"},
        {"from": "quest.requests", "action": "detail", "to": "quest.detail"},
        {"from": "quest.missingPersons", "action": "detail", "to": "quest.detail"},
        {"from": "quest.detail", "action": "cancel", "to": "quest.requests"},
        # Social Link
        {"from": "socialLink.list", "action": "cancel", "to": "root.idle"},
        {"from": "socialLink.list", "action": "confirm", "to": "socialLink.detail"},
        {"from": "socialLink.detail", "action": "cancel", "to": "socialLink.list"},
        # Calendar
        {"from": "calendar.monthGrid", "action": "cancel", "to": "root.idle"},
        {"from": "calendar.monthGrid", "action": "detail", "to": "calendar.jobInfo"},
        {"from": "calendar.jobInfo", "action": "cancel", "to": "calendar.monthGrid"},
        {"from": "calendar.jobInfo", "action": "detail", "to": "calendar.monthGrid"},
        # System
        {"from": "system.top", "action": "cancel", "to": "root.idle"},
        {"from": "system.top", "action": "open.tutorial", "to": "system.tutorial"},
        {"from": "system.tutorial", "action": "cancel", "to": "system.top"},
        {"from": "system.top", "action": "open.config", "to": "system.config"},
        {"from": "system.config", "action": "cancel", "to": "system.top"},
        {"from": "system.config", "action": "confirm", "to": "system.configDetail"},
        {"from": "system.configDetail", "action": "cancel", "to": "system.config"},
        {"from": "system.top", "action": "open.dictionary", "to": "system.dictionary"},
        {"from": "system.dictionary", "action": "cancel", "to": "system.top"},
        {"from": "system.top", "action": "open.rewind", "to": "system.rewind"},
        {"from": "system.rewind", "action": "cancel", "to": "system.top"},
        {"from": "system.top", "action": "open.loadData", "to": "system.loadData"},
        {"from": "system.loadData", "action": "cancel", "to": "system.top"},
        {"from": "system.top", "action": "open.saveData", "to": "system.saveData"},
        {"from": "system.saveData", "action": "cancel", "to": "system.top"},
        {"from": "system.top", "action": "open.returnToTitle", "to": "system.returnToTitle"},
        {"from": "system.returnToTitle", "action": "cancel", "to": "system.top"},
    ]

    # Verify every subState is reachable from root.idle
    reachable = {"root.idle"}
    adj: dict[str, list[str]] = {}
    for e in edges:
        if e["from"] not in all_sub_ids or e["to"] not in all_sub_ids:
            raise ValueError(f"Edge references unknown subStateId: {e}")
        adj.setdefault(e["from"], []).append(e["to"])
    queue = ["root.idle"]
    while queue:
        cur = queue.pop(0)
        for nxt in adj.get(cur, []):
            if nxt not in reachable:
                reachable.add(nxt)
                queue.append(nxt)
    if reachable != all_sub_ids:
        missing = sorted(all_sub_ids - reachable)
        raise ValueError(f"Unreachable subStates in menuGraph: {missing}")

    payload = {
        "screens": screens,
        "subStates": sub_states,
        "edges": edges,
    }
    ctx.add_derived(
        "menuGraph",
        from_ids=["layout.DT_UILayout_CampRoot", "params.DT_CampParamCommon", "input.actionAliases"],
        formula="Canonical Camp Menu screens/subStates from data/asset-requirements.json with FSM transition edges",
    )

    ts = (
        "// Auto-generated by `pnpm gen`. Do not edit manually.\n\n"
        f"export const menuGraph = {to_ts_json(payload)};\n"
    )
    ctx.write_module("menuGraph.ts", ts)
    return {"screens": len(screens), "subStates": len(sub_states), "edges": len(edges)}
