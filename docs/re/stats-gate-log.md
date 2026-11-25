# Camp Stats Screen (`stats`) Gate Log (`4d6x1CIgLSc`)

- **Screen ID**: `stats` (`stats.partyList`, `stats.characterDetail`, `stats.theurgy`, `stats.personaDetail`, `stats.socialStats`, `UNVERIFIED-VISUAL` `stats.partyOrder`)
- **Footage**: `4d6x1CIgLSc` frames `2049..4286` (`60` visual checkpoints, `39` anim-onset timing events)
- **Final Gate Verdict**:
  - **Visual Gate (`G2`/`G4`)**: **FAILED-GATE** (`minMeanSsim = 0.28558 < 0.97`, `maxBadRegionFrac = 0.950837 > 0.005`)
  - **Timing Gate (`G3`)**: **FAILED-GATE** (`38/39` events passed `<= 1f`; `maxDeltaFrames = 2 > 1` on `4220 stats.characterDetail.exit`)
  - **Unit / Gate / TypeScript / Pipeline Audio & Timeline**: **ALL PASS**

## Sub-State Implementation & Verification Status

| Sub-State | Status | Checkpoints | Mean SSIM Range (Iter 2) | Notes |
| --- | --- | --- | --- | --- |
| `stats.partyList` | Verified (`FAILED-GATE`) | 18 | `0.3167..0.5209` (avg `0.4943`) | 3D `PC0051` hero stage (`Start` 30f -> `Loop` 400f), `Status_SenterCircleBG`/`Status_SenterCircle`/`Status_STATUS`/`Status_OutsideCircle` PLGs, glass cutout stencil, 10 party rows |
| `stats.characterDetail` | Verified (`FAILED-GATE`) | 25 | `0.2856..0.5511` (avg `0.3552`) | 2D high-res portrait (`2048x2048`) + themed shadow (`1024x1024`), `-11.45°` rotated card & `Status_<n>` SEES number PLGs, `ZL THEURGY` / `PERSONA ZR` |
| `stats.theurgy` | Verified (`FAILED-GATE`) | 10 | `0.3210..0.4799` (avg `0.3924`) | `BMD_TheurgiaFlavorText` + characteristic skill, `PLG_UI_Camp_Theurgia` (`THEURGY`, `PERSONALITY_Kira`), `SPR_UI_Camp_Theurgia` layered card & silhouettes |
| `stats.personaDetail` | Verified (`FAILED-GATE`) | 5 | `0.3719..0.3950` (avg `0.3860`) | `MI_UI_Camp_PersonaStatus_BG` shader, 3D Persona capture (`PS0005`, `PS0007`, `PS0011`, `PS0013`), 9 affinities, 8 skills + Next Skill, `St/Ma/En/Ag/Lu` bars |
| `stats.socialStats` | Verified (`FAILED-GATE`) | 2 | `0.5722..0.5934` (avg `0.5828`) | `Status_SOCIALSTATS` + `Status_6`/`Status_5` PLGs (`Charm` 6 MAX, `Courage` 5, `Academics` 5), 3 overlapping circles, center glow triangle |
| `stats.partyOrder` | `UNVERIFIED-VISUAL` | 0 | N/A | Implemented + unit-tested (`tests/unit/screens/stats.test.ts`); `PLG_UI_Camp.Status_DIRECT` + `activeBattleOrder` swap logic |

## Calibration Progression

### Baseline (with pre-existing timeline `2415` `up` bug & `u_Time` guard)
- `Visual`: `minMeanSsim = 0.301446`, `maxBadRegionFrac = 0.951702` (`partyList`: `0.484..0.507`, `characterDetail`: `0.322..0.581`, `theurgy`: `0.355..0.480`, `personaDetail`: `0.301..0.327`, `socialStats`: `0.532..0.539`).
- `Timing`: `36/39` passed (`maxDeltaFrames = 2`). Failed: `2415 stats.partyList.up` (`ren=2413, delta=2`), `4199 stats.characterDetail.cancel` (`ren=null`), `4220 stats.characterDetail.exit` (`ren=4220, delta=2`).
- Root causes identified:
  1. Timeline frame `2415` in `data/timeline/4d6x1CIgLSc.json` was `input: "up"` instead of `"confirm"` (verified visually on `002402.png`, `002425.png`, `002471.png`), shifting all 44 downstream checkpoints (`2441..4220`) by `-1` character (`Fuuka` instead of `Makoto`, etc.).
  2. `T_UI_Camp_Status_Character_*.png` is `2048x2048` while `Shadow_*.png` is `1024x1024`, causing `Character` portraits to render at `2x` size off the bottom-right corner.
  3. `PLG_UI_Camp.shapes` contains duplicate shape names: `Status_0..9` (SEES number + horizontal bars, indices 8..17) and `Status_1..6` (plain Social Stats digits, indices 19..24).
  4. `heroBlitMesh` (`PC0051`) remained in `heroScene` during `personaDetail`, and `MI_UI_Camp_PersonaStatus_BG` defaulted `u_Alpha = 0`, `u_RectScale = 0`.
  5. `dotSpriteIndex: 605` drew `<` arrows instead of circular dots, and `SPR_UI_Camp_Theurgia` card sprites needed `originX: 0.5, originY: 0.5` centering.

### Calibration Iteration 1 (Authorized `2415` timeline fix + layout/shader/layer fixes)
- Applied authorized fix to `data/timeline/4d6x1CIgLSc.json` frame `2415` (`input: "confirm"`, `anim-onset: "stats.partyList.confirm"`). Verified `timeline check` (`maxMAE = 2.48494 <= 2.5`) and `verify audio` (`105/105 cues 0f`, `BGM=bgm_045`) PASS.
- Fixed 2048 vs 1024 portrait scale (`* 0.5` on `Character`), compositor portrait depth ordering after `midPlgScene`, `useLast` PLG lookup for `socialStats` digits, `heroBlitMesh` removal in `personaDetail`, `MI_UI_Camp_PersonaStatus_BG` `u_Alpha=1` / `u_RectScale=1`, `theurgia` right-side dark panel & `0.5` card centering, and `partyList` white KeyHelp.
- Results:
  - `Visual`: `minMeanSsim = 0.316751` (avg `partyList: 0.4943`, `personaDetail: 0.3941`, `socialStats: 0.5976` with `bad=0.2541`).
  - `Timing`: `36/39` passed (`2415` `ren=null`, `4199` `ren=null`, `4220` `delta=2`) because `app.ts` skips `fsm.dispatch()` during `seekReplayMode` on non-segment-boundary transition inputs (`2415`, `4199`).

### Calibration Iteration 2 (Final calibration pass: exit animations + fine anchor alignment)
- Added pak-parameterized exit slide/wipe hooks in `src/screens/stats/index.ts` for `stats.partyList` `confirm` (`2415`) and `stats.characterDetail` `cancel` (`4199`), restoring `renderOnset = 2415` (`0f`) and `renderOnset = 4199` (`0f`).
- Fixed `personaLvSpriteIndex` (`635 -> 639`), centered `<` / `>` chevrons (`originX: 0.5, originY: 0.5`), `nextExpCommaOffsetY: 16` baseline alignment, `Status_<n>` SEES number placement (`seesNumberX: -755, seesNumberY: -140`), `dotSpriteIndex: 1147`, `characterDetail` portrait scale (`1.42`) & diagonal polygons, `theurgia` white border (`40`) & card arrow centering, `personaDetail` skill box spacing, and `socialStats` circle label separation.
- Results:
  - `Visual`: `minMeanSsim = 0.28558`, `maxBadRegionFrac = 0.950837` (`partyList` avg `0.4943`, `characterDetail` avg `0.3552`, `theurgy` avg `0.3924`, `personaDetail` avg `0.3860`, `socialStats` avg `0.5828`).
  - `Timing`: **`38/39` events passed (`<= 1f`)**; `maxDeltaFrames = 2` on `4220 stats.characterDetail.exit` (`gtOnset=4218`, `renderOnset=4220`).

## Remaining External / Shared Gaps
- **Shared `CampBackdrop` & 3D Hero/Persona Post-Processing Ceiling**: Across all Camp screens (`skill`, `item`, `equip`, `stats`), the shared `CampBackdrop` wave/caustics/hologram rendering differs from capture-footage background brightness/haze, bounding full-frame SSIM below `0.97` even where foreground UI aligns closely (`004010` `socialStats` reaches `0.5934` / `bad=0.2522`).
- **Remaining Timeline / Fixture Differences Outside Scope**:
  - Frames `3863` and `3917` in `4d6x1CIgLSc.json` record only 2 `prevTab` steps from Ken (`6`) while footage shows Makoto (`0`) entering `stats.socialStats` at `3977` (causing `4010`/`4141` `socialStats` left peek to render Mitsuru `4` instead of Makoto `0`).
  - `fixture.party[0].equippedPersonaId` is `PS0119` (`Seiryu`, `Temperance Lv42`) from pre-Velvet-Room footage (`1440`), whereas footage `2441..3259` `characterDetail` displays Makoto with `Hermit Lv25 Lamia`.
  - Shared `drawKeyHelpBar` (`src/screens/shared/keyhelp.ts`) supports only `'confirm' | 'close' | 'back'` labels (no `'Party'` / `'Stats'` / `'Personality'` labels).
  - Frame `4220` (`stats.characterDetail.exit`) shows GT onset at `4218` (2 frames before segment boundary `4220`).
