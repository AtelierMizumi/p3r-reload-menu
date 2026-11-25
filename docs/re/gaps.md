# Legacy RE Gaps & Ground-Truth Findings

This document records everything omitted or unverified by the legacy RE effort (`$P3R_LEGACY_RE_DIR/{master-study,official-extract,raw-dump,resource-kit}`), discovered during Task 4 asset enumeration and footage inspection.

## 1. Non-Root Sub-states & State Machines

Legacy RE focused almost exclusively on `Root` (`UCmpRoot`) and top-level layout DataTables, leaving sub-states undocumented and unextracted:
- **Skill (`UCmpSkill`):** Target-selection overlay (`skill.targetSelect`).
- **Item (`UCmpItem`):** 5-category tab switching, ally target picker (`item.targetSelect`), and consume/discard confirm dialog (`item.confirmDialog`).
- **Equip (`UCmpEquip`):** Equipment slot picker (`equip.slotSelect`), item list with stat deltas (`equip.itemList`), and skill/compare detail toggle (`equip.detailCompare`).
- **Persona (`UCmpPersona`):** Full Persona Status (`persona.status`), Background visibility toggle (`persona.statusBackgroundOff`), and Release confirmation (`persona.releaseConfirm`).
- **Stats (`UCmpStatus`):** Split across `stats.partyList`, `stats.characterDetail`, `stats.theurgy`, `stats.personaDetail`, `stats.socialStats` (`UCmpHeroHumanStatus`), and `stats.partyOrder`.
- **Quest (`UCmpQuest`):** Separate `quest.requests` (`DT_Request`) vs `quest.missingPersons` (`DT_Missing`) tabs and `quest.detail` popup.
- **Social Link (`UCmpCommu`):** Separate `socialLink.list` vs `socialLink.detail` with 3D Tarot card rotation (`ACmpCommuModelController`).
- **Calendar (`UCmpCalendar`):** Monthly grid (`calendar.monthGrid`) and `calendar.jobInfo` overlay.
- **System (`UCmpSystem`):** Sub-screens `system.tutorial` (5 tabs), `system.config`, `system.configDetail` (BGM/Sound equalizer, Brightness, Key Config), `system.dictionary`, `system.rewind`, `system.loadData`, `system.saveData`, and `system.returnToTitle`.

## 2. 2D Character Art, Portraits & Cross-Language Sprite Atlases

Legacy RE dumped `SPR_UI_Camp` rects but missed:
- Party status portraits (`Xrd777/UI/Camp/Status/Textures/T_UI_Camp_Status_Character_0001..0010`, `Glass`, and `Shadow` layers).
- Social Link bustup portraits (`Xrd777/UI/Camp/Commu/Textures/T_UI_Camp_Commu_Bustup_*`, 28 textures).
- Arcana Tarot card textures (`L10N/en/Xrd777/UI/Community/Arcana/{Normal,Blur,Ef}/*`) and `T_Camp_ArcanaWord_*`.
- Cross-language atlas deduplication targets: `L10N/en/Xrd777/UI/Camp/Root/Texture/SPR_UI_Camp` references texture sheets in `L10N/{de,it,pl,pt,tr,zh-Hans,zh-Hant}`, `SPR_UI_Camp_Theurgia` and `SPR_UI_Keyhelp_Camp` reference `L10N/ko`, and `SPR_UI_Camp_PartyPanel` references `L10N/tr`.

## 3. 3D Persona Models & Animations

Legacy RE extracted zero Persona 3D models. Tracing `BP_UIPsXXXX` -> `BP_PsXXXX_YYY` -> `Characters/Persona/PsXXXX_YYY/` and `Battle/Personas/PSXXXX/AM_BtlPsXXXX` resolves:
- **10 Personas shown in 3D in `4d6x1CIgLSc`:** Seiryu (`PS0119`/`Ps0024_010`), Black Frost (`PS0106`/`Ps0022_050`), Shiisaa (`PS0102`/`Ps0022_010`), Baphomet (`PS0152`/`Ps0051_050`), Sati (`PS0094`/`Ps0021_030`), Lamia (`PS0199`/`Ps0081_040`), Polydeuces (`PS0005`/`Ps1001_040`), Penthesilea (`PS0007`/`Ps1001_050`), Palladion (`PS0011`/`Ps1001_070`), and Nemesis (`PS0013`/`Ps1001_080`).
- **12 additional stock/party Personas** listed in `4d6x1CIgLSc` (`Orpheus`, `King Frost`, `Queen Medb`, `Kushi Mitama`, `Gurulu`, `Setanta`, `Yatagarasu`, `Io`, `Hermes`, `Lucia`, `Castor`, `Cerberus`) also mapped in `data/asset-requirements.json`.

## 4. 3D Characters (`PC0001`–`PC0010`) Beyond `PC0051`

Legacy RE only extracted `PC0051` (Camp protagonist). All 10 base-game party members (`PC0001`–`PC0010` core meshes, skeletons, materials, textures, `AnmUI`) plus `PC0001` facial/blink animations referenced by `ABP_PC0051` (`A_PC0001_CMF0020_POSE_Blink`, `CMF0100`, `CMF0120`) were omitted and are now included in `shared`.

## 5. Fonts & Typography Metadata

Legacy RE did not extract font binaries or style/kerning tables:
- Font faces & assets: `Amrys-Medium`, `Font_Amrys-Medium`, `FOT-SkipPro-E`, `Font_FOT-SkipPro-E`, `Font_FOT-SkipStd-E`, `Font_FOT-SkipStd-E_Font`, and `MM_RenderWidgetFontMaterial`.
- Style/adjustment tables: `FSA_FontStyle` (base + EN) and `FontAdjustmentDataAsset` (base + EN).

## 6. EN Message & DataTable Text

Legacy RE did not extract EN localized strings or game DataAssets needed to populate menus without hardcoding:
- System prompts: `BMD_CampSystem` (base + EN), `UITextDataAsset`, `DT_UIUseTextName`, `DT_SystemTextName`, `DT_UILayout_DialogTextCol`.
- Skills, Items, Equipment, Personas: `DatSkillDataAsset`, `DatSkillNormalDataAsset`, `DatSkillNameDataAsset`, `BMD_SkillHelp`, `DatItem*DataAsset` / `DatItem*NameDataAsset`, `BMD_Item*Help`, `DatPersonaDataAsset`, `DatPersonaAffinityDataAsset`, `DatPersonaGrowthDataAsset`, `DatPersonaNameDataAsset`, `BMD_PersonaHelp`.
- Party, Theurgy, Social Stats, Quests, Social Links, Calendar, Config, Tutorial, Dictionary: `DatPlayerNameDataAsset`, `DatPlayerLevelupDataAsset`, `DatPlayerMaxHPSPDataAsset`, `DatAllyPersonaGrowthDataAsset`, `BMD_TheurgiaFlavorText`, `DatBtlMixraidReleaseDataAsset`, `DT_Hero_Parameter_Name`, `DT_Request`, `DT_Missing`, `BMD_Quest`, `BMD_DisappearHelp`, `DT_CommunityFormat_Name`, `BMD_CmmOutlineHelp`, `BMD_CmmProfileHelp`, `CalendarDatesDataAsset`, `ArbeitInfoDataAsset`, `BMD_CalendarDateMessages`, `BMD_ArbeitHelp`, `DT_ConfigContents`, `L10N/en/Xrd777/Tutorial/**`, `DT_DictionaryTable`, `L10N/en/Xrd777/Dictionary/**`.

## 7. Input Bindings & Multi-Platform KeyHelp Glyphs

Legacy RE did not extract `P3R/Config/DefaultInput.ini` or `P3R/Platforms/Windows/Config/WindowsInput.ini`, nor did it map platform-specific button glyph sheets (`_Win64`, `_XSX`, `_PS4`, `_PS5` under `Xrd777/UI/KeyHelp/Platforms/`). Note that `4d6x1CIgLSc` displays Nintendo-style face-button prompts (`B` Confirm / `A` Back), while Xbox/PC bindings come from `DefaultInput.ini` and `_XSX`/`_Win64` KeyHelp sheets.

## 8. Audio Decoding & BGM Correlation

Legacy RE (`master-study/11`) only inspected metadata/headers. Full extraction and decoding of `Xrd777/CriData/CueSheet/system.uasset` + `Stream/system.awb` (UI SFX) and `BGM/bgm*.uasset` + `Stream/bgm*.awb` (Camp BGM identification via audio correlation) remain to be performed in Task 16.

## 9. Shader Bytecode Decompilation

Legacy RE exported UE material/function JSON properties without extracting DXBC/DXIL bytecode via `ShaderMode` or porting shader math to GLSL ES 3.0 (to be done in Task 11).

## 10. `p3r-ui.mp4` Disqualification

Inspection of `p3r-ui` frames (`000000`–`000875`) revealed a desktop screen recording of OBS and a Godot debug window (`"Persona 3: Reload. Main Menu. (DEBUG)"`). It is not an authentic P3R capture and cannot be used for visual verification.
