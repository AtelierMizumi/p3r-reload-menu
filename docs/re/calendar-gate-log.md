# Camp Calendar Screen Gate Log (`calendar.monthGrid`, `calendar.jobInfo`)

- **Worktree / Branch**: `worker/screen-calendar`
- **Segment**: `4d6x1CIgLSc` frames `[6661, 7007]` (8 checkpoints: `6730`, `6771`, `6785`, `6800`, `6815`, `6830`, `6845`, `7004`)
- **Sub-states**:
  - `calendar.monthGrid`: Exercised in footage segment `[6661, 7007]` (`FAILED-GATE` on Visual G4 and Timing G4; details below)
  - `calendar.jobInfo`: `UNVERIFIED-VISUAL` (not visited in footage; covered by unit tests in `tests/unit/screens/calendar.test.ts` for overlay toggle, job selection, and cancel back)
- **Authorized Timeline Fix (`@coordinator` #83)**:
  - Updated `data/timeline/4d6x1CIgLSc.json` segment `6661..7007`: changed `6759..6833` month cycling inputs from `right`/`down` to `nextTab`, and added cursor inputs `6849..6981` (`down`x3 + `right` at `6849` with `anim-onset`, `left` at `6930`, `right` at `6981` reaching `3/31` at checkpoint `7004`), keeping checkpoints and cues intact.

## Gate Results (Post-Iteration 2, Final)

| Check | Status | Details |
| :--- | :--- | :--- |
| `pnpm gen` | PASS | `4705 provenance records (pak=3737, footage=824, derived=144), 237 BMDs (7251 strings), 45 input bindings, 969 assets` |
| `pnpm test` | PASS | `25 passed (25)` test files, `75 passed (75)` tests (`tests/unit/screens/calendar.test.ts` `4/4` pass) |
| `pnpm test:gates` | PASS | `6 passed (6)` (`shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`, `provenance`) |
| `pnpm exec tsc --noEmit` | PASS | 0 errors |
| `uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc` | PASS | `49 segments covering 10034 frames @ 60 fps; 203 checkpoints (maxMAE=2.48494 <= 2.5); events input=185, anim-onset=180, cue=105` |
| `uv run --project pipeline p3r verify audio --footage 4d6x1CIgLSc` | PASS | `105/105 cues (maxDelta=0f), BGM=bgm_045 (51, ncc=0.9182)` |
| `PLAYWRIGHT_PORT=4189 pnpm verify -- --screen calendar` (Visual G4) | **FAILED-GATE** | `minMeanSsim = 0.608178 < 0.97`, `maxBadRegionFrac = 0.633063 > 0.005` |
| `PLAYWRIGHT_PORT=4189 pnpm verify -- --screen calendar` (Timing G4) | **FAILED-GATE** | `7/8` events `deltaFrames = 0`; `1/8` (`6849 calendar.monthGrid.down`) `gt=6849, ren=None, delta=None` |

## Calibration History (2 / 2 Iterations)

### Baseline (`task-229`)
- **Visual (`FAILED-GATE`)**: `minMeanSsim: 0.581581`, `maxBadRegionFrac: 0.660044`
  - Per-checkpoint mean SSIM: `6730: 0.600132`, `6771: 0.581581`, `6785: 0.593091`, `6800: 0.585327`, `6815: 0.585281`, `6830: 0.607725`, `6845: 0.582487`, `7004: 0.600314`
- **Timing (`FAILED-GATE`)**: `2/8` passed (`maxDeltaFrames: 2`: `6661: 0f`, `6759: 0f`, `6774: 0f`, `6788: ren=6786 delta=2`, `6803: ren=6801 delta=2`, `6818: ren=6816 delta=2`, `6833: ren=6831 delta=2`, `6849: ren=6851 delta=2`).
- **Root Causes**: `jobBgAngleDeg` omitted (causing `NaN` transform hiding yellow `JOBBG` PLG), `waterLightOpacity: 0.25` painting cyan bands over top-right white area and creating `4.8` MAE onset spikes at `6786/6801/6816/6831/6851`, `promptPlansBg` (`1273`) behaving as an inverted-alpha mask creating a grey box, squashed `guideLine` (`171`), and cursor step timing off by 1 frame.

### Calibration Iteration 1 (`task-264`)
- **Changes**: Applied `UseGamma: 1.0`, lowered `waterLightOpacity` to `0.04`, set `jobBgAngleDeg: -16` and `jobBgY: -215`, removed `1273` grey box, replaced `guideLine` with `createLineQuadGeometry`, held `prevMonthIndex` during month fade-out, adjusted header/year/today/pill/guide coordinates.
- **Visual (`FAILED-GATE`)**: `minMeanSsim: 0.565903`, `maxBadRegionFrac: 0.680354`
  - Per-checkpoint mean SSIM: `6730: 0.586939`, `6771: 0.572602`, `6785: 0.586444`, `6800: 0.576670`, `6815: 0.568477`, `6830: 0.591082`, `6845: 0.565903`, `7004: 0.580650`
- **Timing (`FAILED-GATE`)**: `1/8` passed (`6661: 0f`, `6759: ren=6761 delta=2`, `6774: ren=6776 delta=2`, `6788/6803/6833/6849: ren=None`, `6818: ren=6816 delta=2`).

### Calibration Iteration 2 (`task-289`, Final)
- **Changes**: Enabled `Blur: 1.0` (`blurMask`) in `MI_UI_Camp_Calendar_BG` so smooth `CampBackdrop` renders inside the `910/1080` radial circle and pure white renders outside; reduced `waterLightOpacity` to `0.015` (eliminating false `6816` jump); added `monthSwitchSlidePx: 72` horizontal slide on `nextTab`/`prevTab`; tuned `jobBgY: -175` and `promptX: 1335`.
- **Visual (`FAILED-GATE`)**: `minMeanSsim: 0.608178`, `maxBadRegionFrac: 0.633063`
  - Per-checkpoint (`meanSsim` / `badRegionFrac`):
    - `6730`: `0.622857` / `0.613045`
    - `6771`: `0.608178` / `0.622693`
    - `6785`: `0.621404` / `0.617781`
    - `6800`: `0.613186` / `0.626936`
    - `6815`: `0.612513` / `0.633063`
    - `6830`: `0.632173` / `0.608005`
    - `6845`: `0.612709` / `0.629844`
    - `7004`: `0.624842` / `0.620279`
- **Timing (`FAILED-GATE`)**: `7/8` events achieved `deltaFrames = 0` (`6661`, `6759`, `6774`, `6788`, `6803`, `6818`, `6833`); only `6849` (`calendar.monthGrid.down`) reported `gt=6849, ren=None, delta=None`.

## Remaining Gaps
- **Visual SSIM (`0.608..0.632 < 0.97`)**: Dominated by shared `CampBackdrop` wave/distortion/color differences inside the top-left radial circle and right-hand text/pill/character-render layout offsets visible in heatmap inspection.
- **Timing at `6849` (`calendar.monthGrid.down`)**: Moving the single pink cursor triangle and date pill produces a localized pixel delta whose full-frame MAE remains below the `2.2` onset detector threshold.
