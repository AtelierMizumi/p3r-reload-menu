# Reverse-Engineering Blockers

This document tracks game behaviors, assets, or parameters that cannot be observed in the registered Reference Footage (`4d6x1CIgLSc`, 1280×720 @ 60 fps) or sourced cleanly from extracted pak data. Per ADR 0002 and `AGENTS.md`, unobservable values are never guessed or invented.

## Unobservable `EOneAnimType` Variants in `4d6x1CIgLSc`

`src/generated/params.ts` references 12 `EOneAnimType` enum variants across `DT_CampParam*` DataTables. Nine variants are directly observed and measured in `data/measurements/anim-*.json` with `fit.maxErrorPx <= 0.75`. The following three variants have zero observable occurrences in `4d6x1CIgLSc` and remain blocked pending authentic footage capturing those states:

### 1. `EOneAnimType::CurveDown3`
- **Referenced in `src/generated/params.ts`:**
  - `DT_CampParamCommon.NewRow.CampOKInScaleAnimType` (`CampOKInScaleFrame: 8`, `CampOKInScaleWait: 0`, `CampOKInEndScale: 10.3`, `CampOKCaptureScale: 0.97`, `CampOKEndScale: 4.0`)
  - `DT_CampParamRankUp.NewRow.HumanPointUpBlueCircleFadeScaleTwoType` (`HumanPointUpBlueCircleScaleTwoFrame: 0`)
- **Why unobservable:** `CampOK*` governs the Camp confirm/close scale transition, while `4d6x1CIgLSc` enters the menu via `Suiteki` droplet wipe (`[138, 160]`) and terminates inside `equip.partyList` at frame `10033` without closing the Camp menu or confirming any `UNVERIFIED-VISUAL` dialog (`item.confirmDialog`, `persona.releaseConfirm`, `system.returnToTitle`). `DT_CampParamRankUp` is the post-activity Social Stat gain/rank-up screen outside the Camp Menu (`stats.socialStats` `[3977, 4145]` is read-only).

### 2. `EOneAnimType::EaseOut2`
- **Referenced in `src/generated/params.ts`:**
  - `DT_CampParamRankUp.NewRow.HumanPointUpHamonScaleType` (`HumanPointUpHamonScaleFrame: 15`, `HumanPointUpHamonScaleFrameWait: 24`)
- **Why unobservable:** Used exclusively in `DT_CampParamRankUp` (`FCampParamTableRankUpRow`) for the Social Stat point-up ripple animation after daily activities. Not triggered anywhere inside the Camp Menu capture `4d6x1CIgLSc`.

### 3. `EOneAnimType::EaseOut3`
- **Referenced in `src/generated/params.ts`:**
  - `DT_CampParamRankUp.NewRow.HumanRankUpHamonScaleType` (`HumanRankUpHamonScaleFrame: 15`, `HumanRankUpHamonScaleFrameWait: 20`)
- **Why unobservable:** Used exclusively in `DT_CampParamRankUp` (`FCampParamTableRankUpRow`) for the Social Stat rank-up ripple animation after daily activities. Not triggered anywhere inside `4d6x1CIgLSc`.


## Unextracted EN Text Strings Compiled Outside Pak Assets

### Quest (`quest.requests`, `quest.missingPersons`) Display Titles & Missing Person Names
- **Affected rows in `4d6x1CIgLSc`:**
  - **Elizabeth Request Titles** (7 active requests in `[4359, 4513]` & `[4846, 4986]`, e.g., `REQ_060` `"Shadow Hunting Milestone #6"`, `REQ_057` `"I'd like to try Aojiru."`, `REQ_056`, `REQ_054`, `REQ_038`, `REQ_033`, `REQ_020`): `VelvetRoomQuestDataAsset` (`128` rows) holds only numeric `QuestIndex`, `StartMonth`/`StartDay`/`EndMonth`/`EndDay`, `Request`, `Reward`, and flag IDs; `BMD_Quest` holds only `MSG_REQUEST_HELP_000..127` (flavor text + task criteria); `BMD_VelvetRoom` holds Elizabeth's order/completion dialogue.
  - **Missing Person Names** (known rescued persons in `[4513, 4846]`, e.g., `MIS_003` `"Yoshimi Miyama"`, `MIS_002` `"Kenjiro Tsutsumi"`): `DisappearDataAsset` (`20` rows) holds only dates, flags, and reward IDs/money; `BMD_DisappearHelp` holds only `MSG_000_0_0..MSG_020_0_0` (`Age`, `Gender`, `Occupation`, `Last Sighted`); `DT_FldNpcName` and `BMD_FldNPC_MissingPerson` do not contain individual Missing Person list names.
- **Why unavailable in pak:** Inspection of all `129,942` pak entries (`raw/index.json`), `940` EN `BMD_*` assets, `P3R/Content/Localization/Game/en/Game.locres` (`119` bytes, empty), and `P3R/Content/Localization/Game/ja/Game.locres` (`DT_FldFlag` comments only, e.g., `FLD_MISSING_SET02_Comment`) confirms these EN UI display strings are compiled C++ `LOCTEXT`/table strings outside extractable pak `.uasset`/`.locres` files.
- **Clean-room handling:** Per ADR 0002 / clean-room policy, `src/screens/quest/` never fabricates or hardcodes English strings; `??????` sprite masks (`SPR_UI_Camp[877]` / `[989]`) are rendered for `isNew: true` / unknown entries, and pak-absent title/name cells remain blank (`""`), while pak-backed `No.`, `Deadline`, `Status` pills, `Task`, `Last Sighted`, and `Reward` fields render from `text` and `fixture.quests`.
