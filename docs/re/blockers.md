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
