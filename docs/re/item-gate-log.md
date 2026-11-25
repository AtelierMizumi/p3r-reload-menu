# Camp Item Screen (`item`) Gate Log

- **Screen ID**: `item`
- **Sub-states**: `item.list`, `item.targetSelect`, `item.confirmDialog`
- **Footage**: `4d6x1CIgLSc` (segment frames `[588, 798]`; checkpoints `652, 705, 725, 732, 743, 790`)
- **Overall Gate Status**: **FAILED-GATE** (Visual G4 below threshold; Timing G4, Unit Tests, Static Gates, and TypeScript **PASS**)

## Check Results (Final Run After Calibration Iteration 2)

| Check | Status | Details |
| :--- | :--- | :--- |
| `pnpm gen` | PASS | `4669` provenance records (`pak=3707`, `footage=818`, `derived=144`), `237` BMDs (`7251` strings), `45` input bindings, `939` assets |
| `pnpm test` | PASS | `19 passed (19)` test files, `47 passed (47)` tests (including `tests/unit/screens/item.test.ts` `3/3`) |
| `pnpm test:gates` | PASS | `6 passed (6)` gate files (`shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`, `provenance`) |
| `pnpm exec tsc --noEmit` | PASS | Zero TypeScript errors |
| `PLAYWRIGHT_PORT=4183 pnpm verify -- --screen item` (Timing) | PASS | `9` events (`588, 659, 713, 728, 735, 740, 747, 752, 758`), `maxDeltaFrames: 1` (`<= 1`) |
| `PLAYWRIGHT_PORT=4183 pnpm verify -- --screen item` (Visual) | FAILED-GATE | `6` checkpoints (`item.list`), `minMeanSsim: 0.42742`, `maxBadRegionFrac: 0.761002` (Gate requires `meanSsim >= 0.97`, `maxBadRegionFrac <= 0.005`) |

## Calibration History (2 Iterations)

### Baseline
- **Visual**: `minMeanSsim: 0.279826`, `maxBadRegionFrac: 0.894506` (`652: 0.293891`, `705: 0.285953`, `725: 0.279826`, `732: 0.281384`, `743: 0.288829`, `790: 0.283797`).
- **Timing**: FAIL (`9` events, `maxDeltaFrames: 2` on frame `740` -> `renderOnset: 738` because `ListRedSlideFrame = 6` caused prior `735` cursor slide to bleed past `737`).
- **Key visual deltas observed**: `topWhiteWedge` covered only right half; `Item` PLG watermark rendered behind wedge and shifted off-top; `PartyPanel` bars (`SPR_UI_Camp[462]`) tinted white over `[58,58,58]` texture produced grey `[131,131,131]` instead of black `[0,0,0]`; `PC0051` hero rendered full-color opaque white instead of cobalt-navy silhouette; `ListAllSlideFrame`/`ListRedSlideFrame` caused timing bleed.

### Calibration Iteration 1
- Updated `data/measurements/item-layout.json`, `src/screens/item/data.ts`, and `src/screens/item/index.ts`:
  - Full-width `topWhiteWedge` (`[0, 0, 1920, 0, 1920, 203, 0, 203]`) and `Item` PLG draw order (`topWhiteMesh` before `itemPlgMesh`), bbox `(x=318, y=106, scale=1.08)`, color `[0.702, 0.702, 0.702, 1.0]`.
  - Tinted `SPR_UI_Camp[462]` party bars `LINEAR_BLACK` and rotated `LEADER`/`PARTY`/`NAVI` tags (`roleAngleDeg`).
  - Added cobalt-navy silhouette shader (`uSilDark`, `uSilLight`, `uSilAlpha`) and positive hero offset `(85, 110)` to counter `ItemSilhouetteTarget` `(-90, -110)`.
  - Calibrated `usableCyan`, `unusableBlue`, `selectedUnusableGrey`, and used `ListAllSlideBackFrame` (`2`) / `ListRedSlideBackFrame` (`1`) for cursor slide timing.
- **Visual**: `minMeanSsim: 0.430655`, `maxBadRegionFrac: 0.767428` (`652: 0.452706`, `705: 0.440689`, `725: 0.430655`, `732: 0.431404`, `743: 0.442682`, `790: 0.434326`).
- **Timing**: **PASS** (`9` events, `maxDeltaFrames: 1`).

### Calibration Iteration 2
- Updated `data/measurements/item-layout.json`:
  - Adjusted `partyPanel.barX: 168`, `barScaleX: 0.742` so the left margin `x=0..185` shows the classroom backdrop cleanly behind role tags/portraits instead of solid black.
  - Tuned `roleX: 2, roleYOffset: 20, roleScale: 0.78, roleAngleDeg: -18`, `nameFontSize: 27`, `slashX: 486`, `lvX: 500`.
  - Tuned `list.nameX: 1210, nameFontSize: 31`, `info.descY: 748, descMaxWidth: 480`, and `hero.offsetX: 120, offsetY: 60, silAlpha: 0.92`.
- **Visual**: `minMeanSsim: 0.42742`, `maxBadRegionFrac: 0.761002` (`652: 0.44999`, `705: 0.436047`, `725: 0.42742`, `732: 0.429607`, `743: 0.440022`, `790: 0.43231`).
- **Timing**: **PASS** (`9` events, `maxDeltaFrames: 1`).

## Sub-State Status

| Sub-state | Status | Coverage |
| :--- | :--- | :--- |
| `item.list` | Implemented & tested | Category tabs (`L`/`R`, 5 dots, `DT_UIUseTextName.102..106`), 8-row slanted list with `NEW` badges, Skill Card icon (`SPR_UI_Camp[467]`), `×` qty pill, scrollbar, `Info` BMD help (`BMD_Item*Help`), `KeyHelp` bar, `CampBackdrop`, `PC0051` silhouette. Unit-tested (`item.test.ts`) + visually verified at 6 footage checkpoints (`4d6x1CIgLSc`). |
| `item.targetSelect` | Implemented & tested | Party panel target highlight (`usableInCamp` single-target & `all allies` detection, skipping `ROLE_NAVI`), up/down target selection, target-mode `KeyHelp` prompt, cancel back to `item.list`. Unit-tested in `item.test.ts`; no checkpoints in `4d6x1CIgLSc`. |
| `item.confirmDialog` | Implemented & tested | Slanted confirm dialog box (`Yes`/`No` `DT_UIUseTextName.108` / `DT_SystemTextName.3006`), left/right/up/down choice toggle, item quantity decrement/removal on confirm `Yes`, cancel back to `item.targetSelect`. Unit-tested in `item.test.ts`; no checkpoints in `4d6x1CIgLSc`. |

## Documented Gaps & Discrepancies

1. **Shared `CampBackdrop` Ceiling**: `createCampBackdrop` (`src/screens/shared/backdrop.ts`) leaves the classroom + caustic water background substantially brighter than capture (`root` screen itself currently achieves `minMeanSsim: 0.535711`), capping full-frame SSIM on `item`.
2. **Missing Pak Assets (Unmodified Shared `data/asset-requirements.json`)**:
   - `SPR_UI_ItemIcon_00` (item category icons such as bottles, keys, gems) is not exported into `src/generated/sprites.ts`; only Skill Card icon `SPR_UI_Camp[467]` exists in pak.
   - `SPR_UI_Camp_PartyPanel[19]` (Fuuka `PC0006` side-profile portrait) has `width: 0, height: 0` in extracted pak metadata and is omitted.
   - Footage `4d6x1CIgLSc` shows Nintendo Switch `L`/`R` tab bumpers, whereas pak contains Xbox `LB`/`RB` in `SPR_UI_Keyhelp_Camp_Button_XSX[203..204]`.
3. **Timeline Discrepancy (`data/timeline/4d6x1CIgLSc.json`)**: Events `713, 728, 735, 740, 747, 752, 758` in `4d6x1CIgLSc.json` are annotated as `"down"` (and frame `763` is omitted), whereas footage frames `713..790` scroll upward through `Order Obtained` (`Leafy Soul Spinach -> Steel Dice`). Shared timeline was left untouched per policy.
4. **Shared Text Resolver (`src/render/text.ts`)**: Added `'mName'` to `extractRowString` field order so `names.DatPlayerFirstNameDataAsset.<id>` resolves party member first names from generated pak data.
