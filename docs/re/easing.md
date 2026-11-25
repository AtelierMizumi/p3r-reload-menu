# Camp Menu Easing & Runtime Timing Measurements

Empirical frame-by-frame measurements of `EOneAnimType` easing curves extracted from primary Reference Footage [`4d6x1CIgLSc`](../../data/footage-registry.json) (1280×720 @ 60 fps, `10,034` frames) via `p3r measure track` (`pipeline/p3r/measure.py`). Because P3R's `EOneAnimType` evaluator lives inside compiled `P3R.exe` (excluded from disassembly per `AGENTS.md`), all runtime curve shapes are measured empirically from 60 fps frame trajectories and stored in [`data/measurements/anim-*.json`](../../data/measurements/).

## Capture Characteristics of `4d6x1CIgLSc`

Frame-to-frame MAE inspection across active transitions shows that `4d6x1CIgLSc` retains occasional 1-frame capture holds (`MAE < 0.15` uint8 RGB across the full 1280×720 frame, ~18–24% of frames during transitions while the underlying game animation advances continuously at 60 Hz). Every primary measurement window below was selected on duplicate-free frame stretches (or low-velocity continuous loops where duplicate holds remain below `0.75 px`), yielding `fit.maxErrorPx <= 0.75 px` across all measured variants.

## Summary of `EOneAnimType` Coverage (12 / 12 Variants Accounted For)

| `EOneAnimType` | Status | Measurement File | Footage Window | Method | Fitted Model | `maxErrorPx` | `rmsePx` | Primary Cited `DT_CampParam*` Key |
|---|---|---|---|---|---|---:|---:|---|
| `Linear` | Measured | [`anim-linear.json`](../../data/measurements/anim-linear.json) | `4d6x1CIgLSc` `[5265, 5300]` | `template-subpixel` (`x`) | `linear` | `0.2124` | `0.0919` | `DT_CampParamCommu.NewRow.CommuCardAnimType` |
| `CurveUp1` | Measured | [`anim-curveup1.json`](../../data/measurements/anim-curveup1.json) | `4d6x1CIgLSc` `[274, 279]` | `template-subpixel` (`y`) | `power-k` (`out`, `k=1.155`) | `0.3176` | `0.1803` | `DT_CampParamSkill.NewRow.SkillSilhouetteAnimType` |
| `CurveUp2` | Measured | [`anim-curveup2.json`](../../data/measurements/anim-curveup2.json) | `4d6x1CIgLSc` `[2821, 2828]` | `edge-gradient-subpixel` (`x`) | `hermite` (`m0=2.2403, m1=0.4957`) | `0.4182` | `0.2580` | `DT_CampParamStatus.NewRow.Edit_CharacterShadow_Change_SlideIn_Type` |
| `CurveUp2` | Measured | [`anim-curveup2-topmenu.json`](../../data/measurements/anim-curveup2-topmenu.json) | `4d6x1CIgLSc` `[158, 176]` | `template-subpixel` (`y`) | `linear` (final `5.18 px` tail) | `0.5683` | `0.3115` | `DT_CampParamTop.NewRow.TopInMenuAnimType` |
| `CurveUp3` | Measured | [`anim-curveup3.json`](../../data/measurements/anim-curveup3.json) | `4d6x1CIgLSc` `[4850, 4854]` | `template-subpixel` (`x`) | `piecewise-bezier` (`p1=0.5381, p2=0.8162`) | `0.0477` | `0.0293` | `DT_CampParamCommon.NewRow.ListAllSlideAnimType` |
| `CurveUp3` | Measured | [`anim-curveup3-tutorial.json`](../../data/measurements/anim-curveup3-tutorial.json) | `4d6x1CIgLSc` `[7702, 7709]` | `template-subpixel` (`x`) | `power-k` (`out`, `k=1.35`) | `0.1342` | `0.0640` | `DT_CampParamCommon.NewRow.ListAllSlideAnimType` |
| `CurveDown1` | Measured | [`anim-curvedown1.json`](../../data/measurements/anim-curvedown1.json) | `4d6x1CIgLSc` `[7072, 7077]` | `edge-gradient-subpixel` (`x`) | `piecewise-bezier` (`p1=0.2272, p2=0.5085`) | `0.0492` | `0.0280` | `DT_CampParamCommon.NewRow.WipeChangeMaskBAnimType` |
| `CurveDown2` | Measured | [`anim-curvedown2.json`](../../data/measurements/anim-curvedown2.json) | `4d6x1CIgLSc` `[2888, 2891]` | `edge-gradient-subpixel` (`x`) | `hermite` (`m0=-0.3694, m1=-0.6877`) | `0.0000` | `0.0000` | `DT_CampParamStatus.NewRow.Edit_MaskB_Change_SlideIn_Type` |
| `CurveDown3` | Blocked | — | — | — | — | — | — | See [`docs/re/blockers.md`](blockers.md) |
| `EaseInOut` | Measured | [`anim-easeinout.json`](../../data/measurements/anim-easeinout.json) | `4d6x1CIgLSc` `[276, 279]` | `ridge-subpixel` (`x`) | `hermite` (`m0=2.2649, m1=0.3927`) | `0.0000` | `0.0000` | `DT_CampParamSkill.NewRow.GunRefRotAnimType` |
| `EaseOut1` | Measured | [`anim-easeout1.json`](../../data/measurements/anim-easeout1.json) | `4d6x1CIgLSc` `[3732, 3735]` | `template-subpixel` (`x`) | `piecewise-bezier` (`p1=0.5639, p2=0.8337`) | `0.0000` | `0.0000` | `DT_CampParamCommon.NewRow.TabShakeAnimType` |
| `EaseOut2` | Blocked | — | — | — | — | — | — | See [`docs/re/blockers.md`](blockers.md) |
| `EaseOut3` | Blocked | — | — | — | — | — | — | See [`docs/re/blockers.md`](blockers.md) |
| `Sin180` | Measured | [`anim-sin180.json`](../../data/measurements/anim-sin180.json) | `4d6x1CIgLSc` `[5532, 5574]` | `template-subpixel` (`x`) | `sin-180` (`A=9.9852 px`, `T/2=21`) | `0.7498` | `0.3445` | `DT_CampParamCommon.NewRow.TabLoopAnimType` |

## Detailed Curve Notes & Analytic Shapes

1. **`Linear` (`anim-linear.json`):**
   - **Observed target:** Fool Tarot card horizontal drift in `socialLink.detail` (`CommuCardAnimType`, frames `5265..5300`, ROI `[570, 140, 180, 220]`).
   - **Fit:** `v(t) = 0.0413 + 1.6706 * t` (`maxErrorPx = 0.2124`).

2. **`CurveUp1` (`anim-curveup1.json`):**
   - **Observed target:** Makoto `SkillSilhouette` vertical slide in `skill.partySelect` (`[274, 279]`, ROI `[560, 280, 220, 320]`).
   - **Normalized trajectory `u`:** `[0.0, 0.2167, 0.4645, 0.6367, 0.848, 1.0]` (mild concave ease-out).
   - **Fit:** `power-k(out)` with `k = 1.155`, `maxErrorPx = 0.3176`.

3. **`CurveUp2` (`anim-curveup2.json`, `anim-curveup2-topmenu.json`):**
   - **Observed target:** Character shadow edge slide (`Edit_CharacterShadow_Change_SlideIn_Type`) in `stats.characterDetail.nextTab` (`[2821, 2828]`, ROI `[900, 545, 75, 14]`), `38.76 px` total displacement.
   - **Normalized trajectory `u`:** `[0.0, 0.2792, 0.4858, 0.6659, 0.7758, 0.8609, 0.921, 1.0]` — decelerating ease-out (`hermite` `m0=2.2403, m1=0.4957`, `maxErrorPx = 0.4182`).
   - Also corroborated on `root.enter` `TopInMenuAnimType` (`SYSTEM` label vertical settle tail `[158, 176]`, `5.18 px`, `maxErrorPx = 0.5683`).

4. **`CurveUp3` (`anim-curveup3.json`, `anim-curveup3-tutorial.json`):**
   - **Observed targets:** `ListAllSlideAnimType` (`ListAllSlideFrame = 4`) in `quest.requests.enter` (`[4850, 4854]`, ROI `[80, 145, 400, 100]`, `9.18 px` horizontal settle) and `system.tutorial.nextTab` (`[7702, 7709]`, ROI `[120, 140, 400, 85]`, `7.94 px` horizontal settle).
   - **Normalized trajectory `u`:** `[0.0, 0.354, 0.6381, 0.8384, 1.0]` (`piecewise-bezier` `p1=0.5381, p2=0.8162`, `maxErrorPx = 0.0477`) and `[0.0, 0.163, 0.3582, 0.5334, 0.6794, 0.8105, 0.9172, 1.0]` (`power-k(out)` `k=1.35`, `maxErrorPx = 0.1342`).

5. **`CurveDown1` (`anim-curvedown1.json`):**
   - **Observed target:** `WipeChangeMaskBAnimType` outer white transition mask edge at `y=200` during `system.enter` (`[7072, 7077]`, ROI `[0, 200, 295, 4]`), expanding `-279.33 px` leftward.
   - **Normalized trajectory `u`:** `[0.0, 0.1439, 0.3088, 0.5011, 0.729, 1.0]` — accelerating ease-in (`piecewise-bezier` `p1=0.2272, p2=0.5085`, `maxErrorPx = 0.0492`).

6. **`CurveDown2` (`anim-curvedown2.json`):**
   - **Observed target:** `Edit_MaskB_Change_SlideIn_Type` gray `MaskB` right edge at `y=668` during `stats.characterDetail.nextTab` (`[2888, 2891]`, ROI `[720, 668, 290, 4]`), sweeping `+266.20 px`.
   - **Normalized trajectory `u`:** `[0.0, 0.2555, 0.8153, 1.0]` (`hermite` `m0=-0.3694, m1=-0.6877`, `maxErrorPx = 0.0`).

7. **`EaseInOut` (`anim-easeinout.json`):**
   - **Observed target:** `GunRefRotAnimType` Evoker diagonal reflection ray x-intercept at `y=280` in `skill.partySelect` (`[276, 279]`, ROI `[790, 280, 220, 4]`), sweeping `-185.88 px` across the character silhouette.
   - **Normalized trajectory `u`:** `[0.0, 0.5657, 0.8503, 1.0]` (`hermite` `m0=2.2649, m1=0.3927`, `maxErrorPx = 0.0`).

8. **`EaseOut1` (`anim-easeout1.json`):**
   - **Observed target:** `TabShakeAnimType` (`TabShakeFrame = 6`) right `>` tab arrow snap-back on `stats.personaDetail.nextTab` (`[3732, 3735]`, ROI `[670, 38, 65, 55]`), returning `-15.31 px` (720p; ~`23 px` at 1080p) to rest before `TabLoop` resumes.
   - **Normalized trajectory `u`:** `[0.0, 0.4729, 0.7921, 1.0]` (`piecewise-bezier` `p1=0.5639, p2=0.8337`, `maxErrorPx = 0.0`). Corroborated on `persona.status.nextTab` (`[1677, 1683]`: `712.17 -> 705.93 -> 700.17 -> 697.57 -> 696.34 -> 695.99`, matching `1 - (1 - t)^2`).

9. **`Sin180` (`anim-sin180.json`):**
   - **Observed target:** `TabLoopAnimType` (`TabLoopFrame = 22` per half-stroke) right `>` tab arrow continuous oscillation in `socialLink.detail` (`[5532, 5574]`, ROI `[535, 44, 65, 52]`).
   - **Fit:** `v(t) = 0.0088 + 9.9852 * sin(pi * t)` (`maxErrorPx = 0.7498`, `rmsePx = 0.3445`) across the 42-frame (`~2 * TabLoopFrame`) `0 -> +9.99 px -> 0` cycle (`~15 px` at 1920×1080).
