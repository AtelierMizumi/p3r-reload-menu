# Camp Quest Screen (`quest`) Gate Log

- **Screen ID**: `quest`
- **Sub-states**: `quest.requests`, `quest.missingPersons`, `quest.detail` (`UNVERIFIED-VISUAL`)
- **Footage**: `4d6x1CIgLSc` (segments `[4359, 4513]` `quest.requests`, `[4513, 4846]` `quest.missingPersons`, `[4846, 4986]` `quest.requests`; checkpoints `4405, 4600, 4617, 4705, 4730, 4765, 4795, 4810, 4975`)
- **Overall Gate Status**: **FAILED-GATE** (Visual G4 below threshold due to shared `CampBackdrop` ceiling and pak-absent request titles / missing-person names; Timing G4 `maxDeltaFrames: 0`, Timeline, Audio, Unit Tests, Static Gates, and TypeScript **PASS**)

## Check Results (Final Run After Calibration Iteration 2)

| Check | Status | Details |
| :--- | :--- | :--- |
| `pnpm gen` | PASS | `4672` provenance records (`pak=3707`, `footage=821`, `derived=144`), `237` BMDs (`7251` strings), `45` input bindings, `939` assets |
| `pnpm exec tsc --noEmit` | PASS | Zero TypeScript errors |
| `pnpm test` | PASS | `22 passed (22)` test files, `60 passed (60)` tests (including `tests/unit/screens/quest.test.ts` `5/5`) |
| `pnpm test:gates` | PASS | `6 passed (6)` gate files (`shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`, `provenance`) |
| `uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc` | PASS | `49` segments covering `10034` frames @ `60` fps; `203` checkpoints (`maxMAE=2.48494 <= 2.5`) |
| `uv run --project pipeline p3r verify audio --footage 4d6x1CIgLSc` | PASS | `105/105` cues (`maxDelta=0f`), `BGM=bgm_045` (`51`, `ncc=0.9182`) |
| `PLAYWRIGHT_PORT=4187 pnpm verify -- --screen quest` (Timing) | PASS | `11` events (`4359, 4513, 4607, 4620, 4626, 4633, 4710, 4742, 4772, 4798, 4846`), `maxDeltaFrames: 0` (`<= 1`) |
| `PLAYWRIGHT_PORT=4187 pnpm verify -- --screen quest` (Visual) | FAILED-GATE | `9` checkpoints (`4405, 4600, 4617, 4705, 4730, 4765, 4795, 4810, 4975`), `minMeanSsim: 0.543261`, `maxBadRegionFrac: 0.800178` (Gate requires `meanSsim >= 0.97`, `maxBadRegionFrac <= 0.005`) |

## Calibration History (2 Iterations)

### Baseline
- **Visual**: `minMeanSsim: 0.540769`, `maxBadRegionFrac: 0.767858` (`4405: 0.566583`, `4600: 0.547219`, `4617: 0.540769`, `4705: 0.546548`, `4730: 0.548687`, `4765: 0.548850`, `4795: 0.544769`, `4810: 0.548230`, `4975: 0.565497`).
- **Timing**: FAIL (`11` events, `maxDeltaFrames: 2` on `4513, 4620, 4626, 4710, 4742` because unmasked full-body `PC0051` 3D layer animated across the entire right third, raising idle frame-to-frame MAE to `2.5..2.6 > 2.2`).
- **Key visual deltas observed**: `QUEST` watermark PLG oversized; `topWhiteWedge` extended too far left behind `Requests` tab; `scrollbar` spanned full track height (`369..711`) instead of black track + white top segment at `[465..693]`; unmasked `PC0051` covered right-third classroom/caustics instead of glass-shard cutouts; cobalt `PC0051` silhouette missing from inside dark board background.

### Calibration Iteration 1
- Updated `data/measurements/quest-layout.json` and `src/screens/quest/index.ts`:
  - Masked `PC0051` `heroScene` to the 3 glass-shard quads (`shardHead`, `shardTorso`, `shardLeftHand`) observed in `004405.png`, and moved `silhouetteScene` inside `darkBoardQuad` (`uUvScale`/`uUvOffset`, cobalt tint `[0.11, 0.12, 0.50, 0.35]`).
  - Calibrated `QUEST` PLG (`x=255, y=88, scale=0.65, angle=-10`), narrowed `topWhiteWedge`, shifted `scrollbar` to `(44, 465..693)` with `thumbMinHeight=38`, and aligned `NEW`, `SORT`, `No.`, `Deadline`, `Task`/`Last Sighted`, and `Guide`/`KeyHelp`.
- **Visual**: `minMeanSsim: 0.543543`, `maxBadRegionFrac: 0.800770` (`4405: 0.580516`, `4975: 0.581239`).
- **Timing**: **PASS** (`11` events, **`maxDeltaFrames: 0`**).

### Calibration Iteration 2
- Updated `data/measurements/quest-layout.json`:
  - Adjusted `QUEST` watermark (`y=115, scale=0.78`), `topWhiteWedge` right-shifted (`560..860`), `board` bottom-left edge (`115`), `noDigitScale=0.86`, `statusScale=0.88`, `guideLineY=962, guideLineScaleY=1.0`, angled `hero` shard quads, and stronger cobalt silhouette (`[0.14, 0.16, 0.58, 0.42]`).
- **Visual**: `minMeanSsim: 0.543261`, `maxBadRegionFrac: 0.800178` (`4405: 0.580028`, `4600: 0.551596`, `4617: 0.543261`, `4705: 0.549555`, `4730: 0.551668`, `4765: 0.550931`, `4795: 0.546733`, `4810: 0.548327`, `4975: 0.580942`).
- **Timing**: **PASS** (`11` events, **`maxDeltaFrames: 0`**).

## Sub-State Status

| Sub-state | Status | Coverage |
| :--- | :--- | :--- |
| `quest.requests` | Implemented & tested | Tab bar (`L`/`R` + `<`/`>` chevrons + `Requests`/`Missing Persons` pills), `QUEST` PLG watermark, slanted dark navy board + grid, 7-row Requests list (`No.`, `Deadline`, `Status` pills `✓InProgress`/`Available`/`Report`/`Done`/`Expired`), scrollbar, `Task` heading + bullet + `BMD_Quest` task text, `Guide` + `[RT] Sort by No./Status  [Y] Info  [A] Back`, `CampBackdrop`, `PC0051` shard hero + silhouette. Unit-tested (`quest.test.ts`) + verified at checkpoints `4405, 4975`. |
| `quest.missingPersons` | Implemented & tested | Tab switch via `nextTab`/`prevTab`, Missing Persons list (`MIS_008..002`), `NEW` badge clearing on cursor move away (`4600 -> 4617 -> 4705 -> 4730 -> 4765 -> 4795 -> 4810`), `??????` name & dashed `Last Sighted` mask when `isNew: true`, outline `Rescued` status pills, Missing Persons `KeyHelp` order (`[Y] Info [A] Back [RT] Sort`), `up`/`down`/sort. Unit-tested (`quest.test.ts`) + verified at 7 checkpoints. |
| `quest.detail` | Implemented & tested (`UNVERIFIED-VISUAL`) | Detail overlay card rendered from `BMD_Quest`, `VelvetRoomQuestDataAsset`, `BMD_DisappearHelp`, `DisappearDataAsset` (reward items/money, difficulty rank, age/sex/job/last sighted, `Tatsumi East Police Station` logo `[953]`); `cancel` restores originating tab (`requests` or `missingPersons`). Unit-tested in `quest.test.ts`; zero checkpoints in `4d6x1CIgLSc`. |

## Documented Fixes, Gaps & Blockers

1. **Authorized Timeline Fix (`data/timeline/4d6x1CIgLSc.json`, segment `4513..4846`, per coordinator #67)**:
   - Ground-truth inspection across frames `4595..4846` established cursor row transitions at `4607` (`0->1`), `4620` (`1->2`), `4626` (`2->3`), `4633` (`3->4`), `4710` (`4->3`), `4742` (`3->2`), `4772` (`2->1`), `4798` (`1->0`). Added missing `down` input + `anim-onset` at `4626`, and corrected `4710, 4742, 4772, 4798` from `down` to `up` (preserving all frame numbers and `cue` timestamps). Verified `p3r timeline check` (`maxMAE=2.48494`) and `p3r verify audio` (`105/105` `0f`) both PASS.
2. **Pak-Absent EN Strings (`docs/re/blockers.md`)**:
   - Elizabeth Request display titles (`REQ_060` etc.) and Missing Person list names (`Yoshimi Miyama`, `Kenjiro Tsutsumi`) do not exist in any pak `.uasset` or `.locres` (`en/Game.locres` is 119 bytes empty; compiled C++ `LOCTEXT` outside pak). Left blank (`""`) cleanly without fabrication; `isNew: true` rows show `SPR_UI_Camp[989]` (`??????`).
3. **Shared `CampBackdrop` & `_XSX` Platform Glyphs**:
   - Shared `createCampBackdrop` (`Quest` water lights + classroom monochrome) renders brighter than capture across the right third (`root` itself caps at `minMeanSsim: 0.535711`), capping Quest SSIM.
   - Footage shows Nintendo Switch `L`/`R`/`ZR` glyphs, while pak exports Xbox `LB`/`RB`/`RT` in `SPR_UI_Keyhelp_Camp_Button_XSX`.
