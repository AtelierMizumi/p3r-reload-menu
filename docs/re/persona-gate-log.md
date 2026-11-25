# Camp Persona Screen Gate Log (`4d6x1CIgLSc`)

- **Screen ID**: `persona`
- **Sub-states**: `persona.list`, `persona.status`, `persona.statusBackgroundOff` (`UNVERIFIED-VISUAL`), `persona.releaseConfirm` (`UNVERIFIED-VISUAL`)
- **Frames**: `[1377, 1958]` (`persona.list`: `1377..1611`, `1884..1958`; `persona.status`: `1612..1883`)
- **Gate Result**: `FAILED-GATE` (Visual SSIM & Timing); Unit Tests, Static Gates, `tsc --noEmit`, Timeline Check, and Audio Verify **PASS**

## Verification Summary (After Final Edit)

| Check | Result | Details |
| :--- | :--- | :--- |
| `uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc` | **PASS** | 49 segments, 10034 frames @ 60fps; 203 checkpoints (`maxMAE=2.48494 <= 2.5`), input=178, anim-onset=178, cue=105 |
| `uv run --project pipeline p3r verify audio --footage 4d6x1CIgLSc` | **PASS** | 105/105 cues (`maxDelta=0f`), BGM=`bgm_045` (`ncc=0.9182`) |
| `pnpm gen` | **PASS** | 4672 provenance records (`pak=3707`, `footage=821`, `derived=144`), 939 assets |
| `pnpm test` | **PASS** | 22/22 test files, 60/60 tests (including `tests/unit/screens/persona.test.ts` covering all 4 sub-states) |
| `pnpm test:gates` | **PASS** | 6/6 gate suites (`provenance`, `shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`) |
| `pnpm exec tsc --noEmit` | **PASS** | 0 errors |
| `PLAYWRIGHT_PORT=4185 pnpm verify -- --screen persona` | **FAILED-GATE** | Visual: `minMeanSsim=0.3541 < 0.97`, `maxBadRegionFrac=0.8485 > 0.005`; Timing: `maxDeltaFrames=2 > 1` (4/10 `delta=0`, 6/10 `delta=2`) |

## Authorized Timeline Correction (`4d6x1CIgLSc.json`)

- **Frame `1733`**: Changed `input` from `"nextTab"` to `"confirm"` and `anim-onset` from `"persona.status.nextTab"` to `"persona.status.confirm"` (coordinator authorization #62).
- **Evidence**: GT frames `001712.png` (Sati unequipped) -> `001738.png` (equip wipe) -> `001754.png`/`001780.png` (Sati equipped card shown) + `cue.persona.change` at `1734`, followed by `1785 nextTab` transitioning Sati -> Lamia (`001807.png`).

## Calibration Progression

### Baseline (Initial Render)
- **Visual**: `minMeanSsim = 0.2986`, `maxBadRegionFrac = 0.9101` (`f=1548: 0.3057`, `f=1670: 0.3122`, `f=1807: 0.3452`, `f=1923: 0.2986`)
- **Timing**: `maxDeltaFrames = 2` (4/10 at `0f`, 6/10 at `2f`)
- **Identified defects**:
  1. `drawSprite()` defaulted to top-left origin (`originX=0, originY=0`) instead of `0.5, 0.5`, shifting list pills, status chevrons, KeyHelp buttons/labels, and `Theurgia` skill icons.
  2. `DatSkillNameDataAsset` and `DatPlayerFirstNameDataAsset.mName` were looked up under `text.tables` / `.LocalizedString`, showing raw `SKL_*` IDs and missing `Makoto Yuki`.
  3. 3D Persona `charaBlitMesh` rendered centered at `x=960` instead of `x=1400..1410`.

### Calibration Iteration 1
- Centered `drawSprite` origins (`0.5`), corrected `Theurgia` icon vertical center (`0.56`), fixed `DatSkillNameDataAsset` (`text.names`) and `Makoto Yuki` (`.mName`), shifted 3D Persona stage (`listHeroOffsetX=440`, `statusHeroOffsetX=445, statusHeroOffsetY=-70`), aligned list row spacing and status banner geometry.
- **Visual**: `minMeanSsim = 0.3304`, `maxBadRegionFrac = 0.8989` (`f=1548: 0.3435`, `f=1670: 0.3304`, `f=1807: 0.3492`)
- **Timing**: `maxDeltaFrames = 2` (4/10 at `0f`, 6/10 at `2f`)

### Calibration Iteration 2 (Final)
- Added `MultiplyBlending` royal-blue backdrop scrim (`backdropMultiplyScrim`) to match deep cobalt background tone, scaled `Theurgia` skill icons (`0.50`), added `—— NONE ——` (`spr 431`) for empty skill slots (`Lamia`), moved conception heart (`spr 476`) + `??` (`spr 435` x 2) to exact skill-box corners (`1015, 595` and `902, 942`), adjusted equipped card & prompt X position.
- **Visual**: `minMeanSsim = 0.3541`, `maxBadRegionFrac = 0.8485`

| Frame | Sub-state | Mean SSIM | Max Bad Region Frac | Gate |
| :--- | :--- | :---: | :---: | :---: |
| `1548` | `persona.list` | `0.3683` | `0.8259` | FAIL |
| `1670` | `persona.status` | `0.3541` | `0.7833` | FAIL |
| `1712` | `persona.status` | `0.3795` | `0.8485` | FAIL |
| `1754` | `persona.status` | `0.3827` | `0.8441` | FAIL |
| `1780` | `persona.status` | `0.3756` | `0.8484` | FAIL |
| `1807` | `persona.status` | `0.3825` | `0.8122` | FAIL |
| `1841` | `persona.status` | `0.3881` | `0.7986` | FAIL |
| `1864` | `persona.status` | `0.3794` | `0.8180` | FAIL |
| `1923` | `persona.list` | `0.3668` | `0.8223` | FAIL |
| `1955` | `persona.list` | `0.3667` | `0.8218` | FAIL |

### Remaining Root Causes of SSIM / Timing Gap
1. **Shared `CampBackdrop` & `chara3d` Persona Composite**: `CampBackdrop` classroom/hologram textures lack the dark classroom caustics shading of `MI_UI_Camp_PersonaStatus_BG`, and `chara3d.ts` draws two translucent Persona ghost silhouettes (`uGhost1OffsetUv` / `uGhost2OffsetUv`) plus neutral lighting (e.g. missing Baphomet flame VFX / Sati fire aura VFX and rim lighting).
2. **Switch vs XSX Button Prompts**: Reference footage `4d6x1CIgLSc` uses Switch prompts (`(+)`, `L`/`R` bumpers) while extracted asset sheets supply `SPR_UI_Keyhelp_Camp_Button_XSX` (`Menu`, `LB`/`RB` / `Y` `B` `A`).
3. **Timing (`2f` delta on 6/10 events)**: Footage anim onset in Switch capture leads the annotated `input` frame by `2f` (`1451` vs `1453`, `1555` vs `1557`, `1610` vs `1612`, `1731` vs `1733`, `1783` vs `1785`), and `1504` vs `1506` (`+2f` cursor settle). Deterministic replay injects inputs on the annotated `input` frame so `renderOnset >= input.frame`.
