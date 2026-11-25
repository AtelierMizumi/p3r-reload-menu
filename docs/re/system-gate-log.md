# Camp System Screen (`system`) Gate Log

- **Screen ID**: `system`
- **Sub-states**: `system.top`, `system.tutorial`, `system.config`, `system.configDetail` (`UNVERIFIED-VISUAL`), `system.dictionary`, `system.rewind`, `system.loadData` (`UNVERIFIED-VISUAL`), `system.saveData` (`UNVERIFIED-VISUAL`), `system.returnToTitle` (`UNVERIFIED-VISUAL`)
- **Footage**: `4d6x1CIgLSc` (`[7063, 8698]`, `41` visual checkpoints, `37` onset timing events)
- **Overall Gate Status**: **FAILED-GATE** (Visual G4 & Timing G4 below thresholds after 2/2 calibration iterations; `pnpm gen`, `pnpm test`, `pnpm test:gates`, `pnpm exec tsc --noEmit`, and Playwright `1920x1080` render capture **PASS**)

## Check Results (Final Run After Calibration Iteration 2)

| Check | Status | Details |
| :--- | :--- | :--- |
| `pnpm gen` | PASS | `4705` provenance records (`pak=3737`, `footage=824`, `derived=144`), `237` BMDs (`7251` strings), `45` input bindings, `969` assets |
| `pnpm test` | PASS | `25 passed (25)` test files, `83 passed (83)` tests (including `tests/unit/screens/system.test.ts`) |
| `pnpm test:gates` | PASS | `6 passed (6)` gate files (`shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`, `provenance`) |
| `pnpm exec tsc --noEmit` | PASS | Zero TypeScript errors |
| `PLAYWRIGHT_PORT=4190 pnpm verify -- --screen system` (Playwright) | PASS | `1 passed (2.9m)` across all `41` checkpoints and onset windows at `1920x1080` DPR `1` |
| `PLAYWRIGHT_PORT=4190 pnpm verify -- --screen system` (Visual) | FAILED-GATE | `41` checkpoints: `minMeanSsim: 0.428572`, `maxBadRegionFrac: 0.854077` (Gate requires `meanSsim >= 0.97`, `maxBadRegionFrac <= 0.005`) |
| `PLAYWRIGHT_PORT=4190 pnpm verify -- --screen system` (Timing) | FAILED-GATE | `32/37` events `deltaFrames=0`; `5` events `deltaFrames=2` (`7063 system.enter`, `7725 system.tutorial.nextTab`, `7735 system.tutorial.down`, `7745 system.tutorial.down`, `8048 system.config.exit`; `maxDeltaFrames: 2 > 1`) |

## Per-Sub-State Visual Summary (Final Run)

| Sub-state | Checkpoints | Min `meanSsim` | Max `meanSsim` | Max `badRegionFrac` |
| :--- | :--- | :--- | :--- | :--- |
| `system.top` | 22 | `0.5214` | `0.5558` | `0.6876` |
| `system.tutorial` | 6 | `0.4949` | `0.5814` | `0.4997` |
| `system.config` | 1 | `0.4987` | `0.4987` | `0.6830` |
| `system.dictionary` | 5 | `0.5314` | `0.5384` | `0.7397` |
| `system.rewind` | 7 | `0.4286` | `0.5050` | `0.8541` |

## Calibration History (2 Iterations)

### Baseline
- **Visual**: `minMeanSsim: 0.18206`, `maxBadRegionFrac: 0.889206` (`system.top: 0.3891..0.4116`, `system.tutorial: 0.4421..0.5310`, `system.config: 0.3926`, `system.dictionary: 0.5037..0.5147`, `system.rewind: 0.1821..0.2316`).
- **Timing**: `31/37` `deltaFrames=0`; `8090 system.top.down` had `ren=None` because `topBaseSpr` sprites were offscreen (`originX`/`originY` passed in pixels instead of normalized `[0, 1]`), plus `4` `d=2` events (`7063, 7725, 7735, 7745`).
- **Key deltas identified**: Normalized sprite origin bug in `drawSprite` hid all 7 `system.top` items and `tutorial` chevrons; `SYSTEM` PLG rendered white instead of black; `UITextDataAsset` hijacked literal `"01".."05"` slot numbers; opaque `MI_UI_Camp_Config_BG` / `MM_UI_SaveLoad_BG` masked `CampBackdrop`; hero clip X (`0.34..0.44`) clipped `PC0051` in `system.top` & `system.config`; tutorial/config/dictionary selected rows needed white pill + black text + top red stripe.

### Calibration Iteration 1
- Updated `data/measurements/system-layout.json`, `src/screens/system/helpers.ts`, and `src/screens/system/index.ts`:
  - Fixed normalized `originX`/`originY` (`0.5`) on `system.top` menu items and `tutorial` chevrons, switched `SYSTEM` PLG to black, placed `Top_Num_9` at `(945, 40)`, and widened hero clip bounds (`clipTopX=1.0`, `clipBotX=1.0`).
  - Changed `createSystemTextCache` to render literal strings directly via `buildDirectGlyphRun`.
  - Updated `tutorial`, `config`, and `dictionary` to white selected pill / black text / top pink-red stripe, removed opaque black BG overrides in `config` and `rewind`, ordered `subUiScene` sprites before `subTextScene` text, and right-aligned `Guide` prompts.
- **Visual**: `minMeanSsim: 0.413105`, `maxBadRegionFrac: 0.836528` (`system.top` up to `0.5128`, `system.tutorial` up to `0.5800`, `system.config` `0.4505`, `system.dictionary` up to `0.5378`, `system.rewind` up to `0.4612`).
- **Timing**: `32/37` `deltaFrames=0` (`8090 system.top.down` fixed to `d=0`); remaining `d=2` on `7063, 7725, 7735, 7745, 8048`.

### Calibration Iteration 2
- Updated `data/measurements/system-layout.json`, `src/screens/system/helpers.ts`, and `src/screens/system/index.ts`:
  - Added royal-blue `backdropTint` (`[0.01, 0.08, 0.45, 0.52]`) over `CampBackdrop` in `system.top`, `system.config`, and `system.rewind`.
  - Flipped `tutorial` chevron orientation (`<` left, `>` right), tuned `listTextCyan` (`[0.12, 0.74, 0.98, 1.0]`), refined `system.top` `menuGroupOrigin`/`systemPlg`, removed opaque `promptBg` backing rectangle behind `Guide` prompts, and tightened `rewind` playtime digit spacing.
- **Visual**: `minMeanSsim: 0.428572`, `maxBadRegionFrac: 0.854077` (`system.top: 0.5214..0.5558`, `system.tutorial: 0.4949..0.5814`, `system.config: 0.4987`, `system.dictionary: 0.5314..0.5384`, `system.rewind: 0.4286..0.5050`).
- **Timing**: `32/37` `deltaFrames=0`, `maxDeltaFrames: 2`.

## All 9 Sub-State Status

1. `system.top`: Implemented, unit-tested, visually verified (`22` checkpoints; `CampBackdrop`, `PC0051` + `Top_Num_9`, `white`/`blue`/`SYSTEM` PLGs, 7 items with stencil white/red cursor, Command Help, KeyHelp).
2. `system.tutorial`: Implemented, unit-tested, visually verified (`6` checkpoints; `MI_TutorialGradation`, 5 tabs from `fixture.system.tutorial` + `DT_TutorialTable_*` + `BMD_Tutorial_*`, scrollable list + scrollbar, `TUTRIAL` watermark).
3. `system.config`: Implemented, unit-tested, visually verified (`1` checkpoint `8045`; `BlueBoard`/`WhiteBoard`/`CONFIG` PLG, `MI_UI_Configuration_Equalizer01..03`, `PC0051`, Info strip, 5 categories from `DT_ConfigContents`).
4. `system.configDetail` (`UNVERIFIED-VISUAL`): Implemented & unit-tested; renders category settings & `< Option >` adjustments in memory from `DT_ConfigContents` and `DT_SystemTextName` (incl. `CFG_23` `entryIds` from `fixture.unverifiedVisualDefaults`).
5. `system.dictionary`: Implemented, unit-tested, visually verified (`5` checkpoints; `DICTIONARY` PLG, slanted boards, 12 entries from `DT_DictionaryTable` + `BMD_Dictionary_*`, scrollbar).
6. `system.rewind`: Implemented, unit-tested, visually verified (`7` checkpoints; `REWIND` PLG, 5 slots from `fixture.system.rewind.slots`, date/weekday/time-of-day/moon/`Classroom 2-F`/`Lounge`/`Lv 42`/`Makoto Yuki`/`030:xx`/difficulty).
7. `system.loadData` (`UNVERIFIED-VISUAL`): Implemented & unit-tested; 16 Save/Load slots in memory + `SYS_SAVE_LOAD_CHECK` confirmation dialog cleanly in memory (no disk I/O).
8. `system.saveData` (`UNVERIFIED-VISUAL`): Implemented & unit-tested; 16 Save/Load slots with in-memory slot save + `SYS_SAVE_OVERWRITE_CHECK` dialog (no disk I/O).
9. `system.returnToTitle` (`UNVERIFIED-VISUAL`): Implemented & unit-tested; renders `SYS_SYSTEM_BACK_TO_TITLE` / `SYS_RECHECK_BACK_TO_TITL` dialog and resets local menu state on confirm without navigating away.

## Known Gaps Contributing to `FAILED-GATE`

- Shared `CampBackdrop` luminance/shader composition and white left-arc/fade timing (`7063`, `7725..7745`, `8048`) cause residual `2`-frame transition onset shifts and background SSIM gaps (`minMeanSsim` ceiling ~`0.58`).
- `system.rewind` segment (`8439..8620`) in `4d6x1CIgLSc` footage begins with slot `5` highlighted while recorded timeline inputs only step `down` (`8512..8553`) and `up` (`8587`).
