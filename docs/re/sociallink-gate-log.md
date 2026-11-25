# Camp Social Link Screen (`socialLink`) Verification Gate Log

- **Screen ID**: `socialLink` (`socialLink.list`, `socialLink.detail`)
- **Footage**: `4d6x1CIgLSc` frames `[5080, 6565]` (`26` visual checkpoints, `24` timing events)
- **Overall Gate Status**: `FAILED-GATE` (Visual G4 failed; Timing G4, Unit Tests, Clean-Room Gates, TypeScript, Timeline, and Audio all PASS)

## Sub-States Implemented

1. `socialLink.list`:
   - 5-row slanted Social Link list (`5` visible rows over `17` entries from `fixture.socialLinks`) with `LIST` sprite header (`SPR_UI_Camp[807]`), red selection shadow (`redCursor`), `751`/`750` Tarot card badges + Roman numerals (`725..746`), Arcana names (`755..776`), `RANK` (`780`), rank digits (`781..790`), `MAX` badge (`821`), `CommunityName` labels, bottom-left `ScrollBarBase` track & proportional thumb, right-side `SiroIta` white diagonal wedge + `COMMU` PLG (`SOCIAL LINK`), `Whose S. Link do you want to view?` (`815`/`816`), `Guide` (`176`/`171`), and `[B] Confirm [A] Back` key help.
   - `PC0051` + `SK_Pp2001_000` 3D Tarot card (`Backside_00`) + `HeroBlur` silhouette shadow + `CommuCard*` background drifting cards + `CampBackdrop` (`Commu`).
2. `socialLink.detail`:
   - Top-left blue banner + `COMMU` PLG (`SOCIAL LINK`) + oscillating `<`/`>` chevrons (`351`/`352`, `TabLoopFrame=22` half-sine) + `L`/`R` outlined bumpers + `CommunityName` black bar + white slanted `ARCANA` card (`820`, `755..776`, `780`, `781..790`, `821` `MAX`, and `10` rank stars `822`).
   - Outline description resolved from `BMD_CmmOutlineHelp` (`\n\n\n` rank segments).
   - Conditional multi-member `LIST` box (`824`, hidden on single-member links, dynamically sized for `2` members on `Old Couple`, `5`-row scrollable window + scrollbar on `8`-member `SEES`), with `down`/`up` selection and right+bottom red cursor border.
   - Right diagonal white wedge + `T_UI_Camp_Commu_Bustup_*` (`0105` progressive SEES collage, `0600`/`0601` Bunkichi/Mitsuko, `0200..2200` individual Bustups) + `SK_Pp2001_000` face-up 3D Tarot card (`T_Pp2001_030_0000..0021`) + bottom-right profile box (`830..855` cyan name + `BMD_CmmProfileHelp` with protagonist full name substitution) + `[A] Back` key help.

## Calibration History (Max 2 Iterations)

| Run | `minMeanSsim` | `maxMeanSsim` | `maxBadRegionFrac` | Timing (`24` events) | Key Changes |
|---|---:|---:|---:|---|---|
| Baseline | `0.439781` | `0.5011` (`f=6180` was `0.5074`) | `0.766343` | `PASS` (`24/24`) | Initial layout (`sociallink-layout.json`) and screen module (`src/screens/sociallink/*`). |
| Iteration 1 | `0.439781` | `0.4861` (`f=6345`) | `0.758738` | `PASS` (`24/24`) | Switched `charaShadowMat`/`charaHeroMat` to `createFullscreenQuadGeometry` + `DoubleSide`, preloaded all 5 `PC0051` Commu animations, fixed `751`/`750` card layering, moved `ScrollBarBase` to bottom-left `(126, 868)`, updated `wedgeList` polygon + `commuGray` PLG, removed duplicate Bustup shadow pass, added member row cyan borders. |
| Iteration 2 | `0.457978` | `0.5011` (`f=6180`) | `0.722899` | `PASS` (`24/24`) | Swapped `UIA0014/0024` (`List`) and `UIA0016/0026` (`Detail`) animations so `list` shows `Backside_00` held in hand and `detail` floats the face-up Arcana card, added `step(0.5, a)` cutoff in `charaShadowMat`, refined `COMMU` PLG / `L`/`R` / `profileName` / `member` box / `outline` shadow metrics. |

## Observed Check Results (Iteration 2)

- `pnpm gen`: PASS (`4705` provenance records, `237` BMDs, `45` input bindings, `969` assets).
- `pnpm test`: PASS (`25 passed (25)` files, including `tests/unit/screens/sociallink.test.ts` `6/6`).
- `pnpm test:gates`: PASS (`6 passed (6)` — `provenance`, `shader-provenance`, `no-magic-values`, `no-placeholder`, `env-roots`, `repo-hygiene`).
- `pnpm exec tsc --noEmit`: PASS (`0` errors).
- `uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc` & `p3r verify audio --footage 4d6x1CIgLSc`: PASS (`maxMAE=2.48494`, `105/105` cues `0f`, `bgm_045` `ncc=0.9182`).
- `PLAYWRIGHT_PORT=4188 pnpm verify -- --screen socialLink`:
  - Playwright capture: PASS (`1 passed (1.9m)`, `26` checkpoints + onset windows at `1920x1080` DPR 1).
  - Timing G4: PASS (`24/24` events).
  - Visual G4: `FAILED-GATE` (`minMeanSsim=0.457978 < 0.97`, `maxBadRegionFrac=0.722899 > 0.005` across `26` checkpoints; range `0.4580..0.5011`).

## Remaining Visual Gaps (Root Causes)

1. `CampBackdrop` (`MI_UI_Camp_Commu_BG`, `UIM_UI_Camp_Commu_WaterLight`, `MI_UI_P_CampHologram`) global luminance/color-ramp contrast differences across the full-screen classroom backdrop dominate `maxBadRegionFrac`.
2. `CharaStage` (`PC0051` + `Pp2001`) `async play(...)` transitions on single-frame verification seeks lag one microtask behind synchronous `render()` calls, leaving `list` (`5185`) partially in the prior `Commu` pose while `detail` (`5310`) renders `UIA0016`/`UIA0024` alignment offsets.
3. Shared `TOON_FRAGMENT_SHADER` + `HeroBlur` shading contrast differs from UE5 `Edit_Commu_FillColor` tone mapping on Makoto's jacket/skin highlights.
