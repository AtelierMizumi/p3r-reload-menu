# Camp Menu Screen Inventory & Asset Requirements

Source of truth:
- Game package index: `$P3R_EXTRACT_DIR/raw/index.json` (129,942 logical packages; Episode Aigis `Astrea/` excluded per spec §3)
- Machine-readable requirements: [`data/asset-requirements.json`](file:///home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2/worktrees/inventory/data/asset-requirements.json)
- Primary Reference Footage: `4d6x1CIgLSc` (1280×720 @ 60 fps, 10,034 frames: `00000..00137` pre-menu Classroom 2-F field/messages; Camp Menu active `00138..10033`)

## Summary

- **Screens:** 10 (`root`, `skill`, `item`, `equip`, `persona`, `stats`, `quest`, `socialLink`, `calendar`, `system`)
- **Sub-states:** 36 total (`23` `VERIFIED-PENDING`, `13` `UNVERIFIED-VISUAL`)
- **Unique packages in `data/asset-requirements.json`:** 2,329 (`623` shared + per-sub-state packages; `0` missing from `raw/index.json`)

> [!IMPORTANT]
> **Extra footage `p3r-ui` (`p3r-ui.mp4`, 876 frames) excluded from ground truth:**
> Visual inspection of frames `000000`–`000875` shows a Linux Mint desktop recording of OBS capturing a third-party Godot debug build (`"Persona 3: Reload. Main Menu. (DEBUG)"`), not real Persona 3 Reload gameplay. Per ADR 0002, no sub-state cites `p3r-ui`.

## Sub-state Matrix

| `screenId` | `subStateId` | Engine Class / Context | Status | `4d6x1CIgLSc` Frame Ranges | Assets |
|---|---|---|---|---|---:|
| `root` | `root.idle` | `UCmpRoot` / `UCmpRootDraw` | `VERIFIED-PENDING` | `[138, 252]`, `[501, 587]`, `[799, 857]`, `[1304, 1376]`, `[1959, 2048]`, `[4287, 4358]`, `[4987, 5079]`, `[6566, 6660]`, `[7008, 7062]`, `[8699, 8798]` | 76 |
| `skill` | `skill.partySelect` | `UCmpSkill` / `UCmpSkillDraw` | `VERIFIED-PENDING` | `[253, 500]` | 74 |
| `skill` | `skill.targetSelect` | `UCmpSkill` / `UCmpSkillSystem` | `UNVERIFIED-VISUAL` | — | 74 |
| `item` | `item.list` | `UCmpItem` / `UCmpItemDraw` | `VERIFIED-PENDING` | `[588, 798]` | 81 |
| `item` | `item.targetSelect` | `UCmpItem` / `UCmpItemSystem` | `UNVERIFIED-VISUAL` | — | 81 |
| `item` | `item.confirmDialog` | `UCmpItem` / `BMD_CampSystem` | `UNVERIFIED-VISUAL` | — | 81 |
| `equip` | `equip.partyList` | `UCmpEquip` / `UCmpEquipDraw` | `VERIFIED-PENDING` | `[858, 942]`, `[1234, 1303]`, `[8799, 8936]`, `[9133, 10033]` | 84 |
| `equip` | `equip.slotSelect` | `UCmpEquip` / `UCmpEquipDraw` | `VERIFIED-PENDING` | `[943, 989]`, `[1195, 1233]`, `[8937, 9132]` | 84 |
| `equip` | `equip.itemList` | `UCmpEquip` / `UCmpEquipSystem` | `VERIFIED-PENDING` | `[990, 1194]` | 84 |
| `equip` | `equip.detailCompare` | `UCmpEquip` / `UCmpEquipDraw` | `UNVERIFIED-VISUAL` | — | 84 |
| `persona` | `persona.list` | `UCmpPersona` / `UCmpPersonaList` | `VERIFIED-PENDING` | `[1377, 1611]`, `[1884, 1958]` | 339 |
| `persona` | `persona.status` | `AUICmpPersona` / `BP_PersonaStatusDraw` | `VERIFIED-PENDING` | `[1612, 1883]` | 339 |
| `persona` | `persona.statusBackgroundOff` | `AUICmpPersona` (Background toggle) | `UNVERIFIED-VISUAL` | — | 339 |
| `persona` | `persona.releaseConfirm` | `UCmpPersonaList` / `BMD_CampSystem` | `UNVERIFIED-VISUAL` | — | 341 |
| `stats` | `stats.partyList` | `UCmpStatus` / `UCmpStatusCharacterList` | `VERIFIED-PENDING` | `[2049, 2440]`, `[4223, 4286]` | 100 |
| `stats` | `stats.characterDetail` | `UUICmpStatus` / `UCmpCharacterStatus` | `VERIFIED-PENDING` | `[2441, 3258]`, `[3568, 3622]`, `[3809, 3976]`, `[4146, 4222]` | 100 |
| `stats` | `stats.theurgy` | `UCmpCharacterStatus` (Theurgy tab) | `VERIFIED-PENDING` | `[3259, 3567]` | 113 |
| `stats` | `stats.personaDetail` | `UCmpCharacterStatus` / `BP_PersonaStatusDraw` | `VERIFIED-PENDING` | `[3623, 3808]` | 210 |
| `stats` | `stats.socialStats` | `UCmpHeroHumanStatus` / `BP_HeroParameterStatusDraw` | `VERIFIED-PENDING` | `[3977, 4145]` | 102 |
| `stats` | `stats.partyOrder` | `UCmpStatusCharacterList` (Party reorder) | `UNVERIFIED-VISUAL` | — | 100 |
| `quest` | `quest.requests` | `UCmpQuest` / `AUICmpQuest` (`DT_Request`) | `VERIFIED-PENDING` | `[4359, 4512]`, `[4847, 4986]` | 78 |
| `quest` | `quest.missingPersons` | `UCmpQuest` / `AUICmpQuest` (`DT_Missing`) | `VERIFIED-PENDING` | `[4513, 4846]` | 78 |
| `quest` | `quest.detail` | `AUICmpQuest` (`Info` overlay) | `UNVERIFIED-VISUAL` | — | 85 |
| `socialLink` | `socialLink.list` | `UCmpCommu` / `UCmpCommuList` | `VERIFIED-PENDING` | `[5080, 5189]`, `[6513, 6565]` | 155 |
| `socialLink` | `socialLink.detail` | `UCmpCommu` / `UCmpCommuDetails` | `VERIFIED-PENDING` | `[5190, 6512]` | 183 |
| `calendar` | `calendar.monthGrid` | `UCmpCalendar` / `AUICmpCalendar` | `VERIFIED-PENDING` | `[6661, 7007]` | 77 |
| `calendar` | `calendar.jobInfo` | `AUICmpCalendar` (`Check Jobs` overlay) | `UNVERIFIED-VISUAL` | — | 77 |
| `system` | `system.top` | `UCmpSystem` / `UCmpSystemDraw` | `VERIFIED-PENDING` | `[7063, 7458]`, `[7772, 7847]`, `[8049, 8116]`, `[8292, 8438]`, `[8621, 8698]` | 69 |
| `system` | `system.tutorial` | `UCmpSystem` (Tutorial tabs) | `VERIFIED-PENDING` | `[7459, 7771]` | 308 |
| `system` | `system.config` | `UCmpSystem` / `BP_UIConfiguration` | `VERIFIED-PENDING` | `[7848, 8048]` | 164 |
| `system` | `system.configDetail` | `BP_UIConfiguration` (Sound/BGM/Graphics/Keys) | `UNVERIFIED-VISUAL` | — | 164 |
| `system` | `system.dictionary` | `UCmpSystem` (`DT_DictionaryTable`) | `VERIFIED-PENDING` | `[8117, 8291]` | 139 |
| `system` | `system.rewind` | `UCmpSystem` (Rewind autosave list) | `VERIFIED-PENDING` | `[8439, 8620]` | 89 |
| `system` | `system.loadData` | `UCmpSystem` (`Xrd777/UI/SaveLoad/`) | `UNVERIFIED-VISUAL` | — | 89 |
| `system` | `system.saveData` | `UCmpSystem` (`Xrd777/UI/SaveLoad/`) | `UNVERIFIED-VISUAL` | — | 89 |
| `system` | `system.returnToTitle` | `UCmpSystem` (`BMD_CampSystem` / Dialog) | `UNVERIFIED-VISUAL` | — | 71 |

## 3D Characters & Personas Observed in `4d6x1CIgLSc`

- **Camp Protagonist (`PC0051`):** Visible in `root.idle`, `skill.partySelect`, `item.list`, `equip.*`, `quest.*`, `socialLink.*`, and `system.top`, driven by `BP_CampCharaModel` and `ABP_PC0051` (`A_PC0051_UIA0001..0026`).
- **Party Members (`PC0001`–`PC0010`):** All 10 base-game party members (Makoto, Yukari, Junpei, Akihiko, Mitsuru, Aigis, Ken, Koromaru, Shinjiro, Fuuka) appear in `skill.partySelect`, `item.list`, `equip.partyList`, `stats.partyList`, `stats.characterDetail`, and `stats.theurgy`.
- **3D Personas Shown in Footage (10 models):**
  - Stock (`persona.list` / `persona.status`):
    - `PS0119` (`Ps0024_010`) — Seiryu
    - `PS0106` (`Ps0022_050`) — Black Frost
    - `PS0102` (`Ps0022_010`) — Shiisaa
    - `PS0152` (`Ps0051_050`) — Baphomet
    - `PS0094` (`Ps0021_030`) — Sati
    - `PS0199` (`Ps0081_040`) — Lamia
  - Party (`stats.personaDetail`):
    - `PS0005` (`Ps1001_040`) — Polydeuces (Akihiko)
    - `PS0007` (`Ps1001_050`) — Penthesilea (Mitsuru)
    - `PS0011` (`Ps1001_070`) — Palladion (Aigis)
    - `PS0013` (`Ps1001_080`) — Nemesis (Ken)
  - Additional listed stock/party Personas included in `data/asset-requirements.json`: Orpheus (`PS0064`/`Ps1001_010`), King Frost (`PS0079`), Queen Medb (`PS0080`), Kushi Mitama (`PS0083`), Gurulu (`PS0085`), Setanta (`PS0120`), Yatagarasu (`PS0190`), Io (`PS0001`), Hermes (`PS0003`), Lucia (`PS0009`), Castor (`PS0015`), Cerberus (`PS0016`).
