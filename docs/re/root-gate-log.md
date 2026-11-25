# Screen `root` (`root.idle`) Gate G4 Verification Log

Footage: `4d6x1CIgLSc` (`root` — 22 visual checkpoints, 24 timing events)
Thresholds (unchanged): `meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005` (`0.5%`), timing `|deltaFrames| <= 1`.
Overall Gate G4 Status: **FAILED-GATE**

## Summary Table

| Iteration | Visual `minMeanSsim` | Visual `maxBadRegionFrac` | Frame 200 (`meanSsim` / `badRegionFrac`) | Timing Pass / `maxDeltaFrames` | Gate G4 |
| --- | --- | --- | --- | --- | --- |
| Iter 0 (Baseline) | `0.446478` | `0.807844` | `0.463055` / `0.756744` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAILED-GATE |
| Iter 1 | `0.592189` | `0.579020` | `0.610716` / `0.535824` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAILED-GATE |
| Iter 2 | `0.497953` | `0.708140` | `0.548578` / `0.639909` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAILED-GATE |
| Iter 3 | `0.545659` | `0.697357` | `0.559586` / `0.660054` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAILED-GATE |
| Iter 4 | `0.535711` | `0.751752` | `0.552804` / `0.700477` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAILED-GATE |

---

## Iteration 0 (Baseline)

- **Visual (`verify visual --screen root`)**: `minMeanSsim = 0.446478`, `maxBadRegionFrac = 0.807844`; frame `200`: `meanSsim = 0.463055`, `maxBadRegionFrac = 0.756744`.
- **Timing (`verify timing --screen root`)**: `23/24` passed (`deltaFrames = 0`), `1` failed (`frame 8751` `root.idle.up`: `footageOnset = 8749`, `renderOnset = 8751`, `deltaFrames = 2`).
- **Root causes diagnosed**:
  1. `backdrop.ts` was not using `MI_UI_P_Monochrome`, `GradA`/`GradB` had linear vertex interpolation against white/grey `A=0` stops causing RGB bleed, `GradB` was not split to `AddBlend`, `WaterLight` lacked `NamiAlpha` multiplication, and `u_ColorID_Holo` was unnormalized (`rowId` instead of `(rowId + 0.5) / height` on `64x64` `CA_UI_CampColorCurve`).
  2. `root` was drawing opaque `bgSpr` shadow rectangles from `SPR_UI_Camp` (`27, 29, 33..49` inverted-luminance masks) behind Guide/Command text and lacked `CampTopStart` playback + solid wallet box meshes.
  3. `chara3d.ts` lacked deep silhouette (`uIsSilhouette`) styling matching the royal-blue/navy P3R Camp Root shading.

## Iteration 1

- **Changes applied**:
  - `src/screens/shared/backdrop.ts`: switched to `MI_UI_P_Monochrome`, fixed `GradA`/`GradB` sRGB-to-linear premultiplied alpha without white RGB bleed, split `GradB` into `AddBlend`, multiplied `WaterLight` by `NamiAlpha`, normalized `u_ColorID_Holo = (rowId + 0.5) / height`.
  - `src/render/chara3d.ts`: added `uIsSilhouette` deep silhouette shader path.
  - `src/screens/root/index.ts` & `data/measurements/root-layout.json`: added `CampTopStart` preload/playback, solid wallet box meshes, and dropped opaque `bgSpr` shadow rects on `commandHelp`.
- **Visual (`verify visual --screen root`)**: `minMeanSsim = 0.592189`, `maxBadRegionFrac = 0.579020`; frame `200`: `meanSsim = 0.610716`, `maxBadRegionFrac = 0.535824`.
- **Timing (`verify timing --screen root`)**: `23/24` passed (`deltaFrames = 0`), `1` failed (`frame 8751`, `footageOnset = 8749`, `renderOnset = 8751`, `deltaFrames = 2`).
- **Root causes diagnosed**:
  1. `T_UI_HeroGaussMaskTop.png` is a blur mask (alpha `0` over Makoto's face/right half, `255` over top-left shoulder), so multiplying `chara.a * mask` erased Makoto's head.
  2. UE4 `FOVAngle = 37.35` on `SceneCaptureComponent2D` is horizontal FOV (`MaintainXFOV`), requiring `stageCamera.zoom = stageAspect` (`1920/1080 = 1.7778x`) on player screens to match the `21.529°` vertical FOV.
  3. `menuGroupOrigin` belonged at `(900, 397)` (`TOP_SKILL_W` / `TOP_SYSTEM_W`), and selected menu items required `UIM_UI_Camp_Txt_Cursor_On` with a larger scale than unselected items.

## Iteration 2

- **Changes applied**:
  - `src/render/chara3d.ts`: set `stageCamera.zoom = stageAspect` for player screens (`stageCamera.fov` kept at `37.35` so `chara3d.test.ts` remains valid; `zoom = 1` for personas).
  - `src/screens/root/index.ts`: removed the face-erasing mask clip on Makoto and added `UIM_UI_Camp_Txt_Cursor_On` scale animation (`selectedScale = 1.0`).
  - `data/measurements/root-layout.json` & `src/screens/shared/backdrop.ts`: set `menuGroupOrigin = (900, 397)`, `monochromeContrast = 0.55`, `waterLightOpacityScale = 0.25`.
- **Visual (`verify visual --screen root`)**: `minMeanSsim = 0.497953`, `maxBadRegionFrac = 0.708140`; frame `200`: `meanSsim = 0.548578`, `maxBadRegionFrac = 0.639909`.
- **Timing (`verify timing --screen root`)**: `23/24` passed (`deltaFrames = 0`), `1` failed (`frame 8751`, `deltaFrames = 2`).
- **Root causes diagnosed**:
  1. Makoto's right-side blazer/arm (`x = 650..1920`) was unclipped and needed `heroOffsetY = -55` plus a feathered diagonal clip.
  2. `title-plg` was drawn above `chara3d` instead of between `white-wedge` and `chara3d`.
  3. `setBasicColor` / `SpriteBatch` passed sRGB floats without converting to linear via `THREE.SRGBColorSpace` (making `01` grey luminance `180` instead of `116`).
  4. `GradA` B-channel needed `0.8` opacity scaling.

## Iteration 3

- **Changes applied**:
  - `data/measurements/root-layout.json`: set `menuSelectedScale = 0.86`, `titleMain = { x: 267, y: 253 }`, `topNum = { x0: 238, y0: -145, x1: 245, y1: 68, scale: 1.12 }`, `wallet.labelScale = 0.65`, `gradAOpacityScale = 0.8`, `heroOffsetY = -55`, `heroClipTopX = 0.44`, `heroClipBotX = 0.34`, `heroClipFeather = 0.055`.
  - `src/screens/shared/backdrop.ts`: applied `gradAOpacityScale` on `GradA`.
  - `src/render/chara3d.ts`: tuned `silDeep` royal-blue silhouette shading.
  - `src/screens/root/index.ts`: enforced `white-wedge -> title-plg -> chara3d` layer order, added `CHARA_MASK_FRAG` feathered diagonal clip, converted sRGB colors to linear via `THREE.SRGBColorSpace`, applied `-55` hero Y offset and `menuSelectedScale * Txt_Cursor_On`.
- **Visual (`verify visual --screen root`)**: `minMeanSsim = 0.545659` at frame `8743` (range `0.545659..0.565211`), `maxBadRegionFrac = 0.697357` at frame `855` (range `0.660054..0.697357`); frame `200`: `meanSsim = 0.559586`, `maxBadRegionFrac = 0.660054`.
- **Timing (`verify timing --screen root`)**: `23/24` passed (`deltaFrames = 0`), `1` failed (`frame 8751`, `footageOnset = 8749`, `renderOnset = 8751`, `deltaFrames = 2`).

## Iteration 4 (Final Pass)

- **Changes applied (from decompiled DXIL `MI_UI_P_Monochrome/Pixel_e5a959409e5c.glsl` & frame `200` pixel measurements)**:
  - `src/render/shaders/camp_monochrome.frag.glsl`: restored UE4 `CheapContrast` formula (`clamp(((1.0 + u_Contrast) - (-u_Contrast)) * raw.r + (-u_Contrast), 0.0, 1.0)`), replaced dual-row vertical `gl_FragCoord.y` ramp with the single curve lookup `texture(u_CA_UI_CampColorCurve, vec2(band, u_Param)).rgb`.
  - `src/screens/shared/backdrop.ts`: loaded `fieldTex` with `tex.colorSpace = THREE.SRGBColorSpace` (`flipY = false`) so GPU decodes sRGB to linear on sample while keeping `curveTex` non-sRGB; set `u_Param = HALF / curveTex.image.height`; switched `GradA`, `GradB`, and `WaterLight_a/b` to `toDirectRgb` (`setRGB` without `SRGBColorSpace`) matching `RT_UI_Camp_Temp1` sRGB target space.
  - `data/measurements/root-layout.json` & `src/screens/root/index.ts`: restored `monochromeContrast = 0`, `waterLightOpacityScale = 1`, `gradAOpacityScale = 1`; measured 1080p frame `200` `SKILL` bounding box (`x=[792, 1046]`, `cx=933.7`, `cy=398.1` vs `rn cx=932.4`) and eye/ribbon positions (`gt eye cy=971.0` vs `rn cy=934.4`, `gt ribbon cy=247.8` vs `rn cy=215.1`), updating `menuGroupOrigin = { x: 898, y: 396 }`, `menuSelectedScale = 1.0`, `heroOffsetX = -10`, `heroOffsetY = -20`.
- **Visual (`verify visual --screen root`)**:
  - `passed = false`, `status = FAILED-GATE` (`22` checkpoints; `minMeanSsim = 0.535711` at frame `8796`, range `0.535711..0.56479`; `maxBadRegionFrac = 0.751752` at frame `8796`, range `0.700477..0.751752`).
  - Frame `200`: `meanSsim = 0.552804`, `maxBadRegionFrac = 0.700477`.
  - Best checkpoint: frame `8725` (`SYSTEM` selected): `meanSsim = 0.56479`, `maxBadRegionFrac = 0.710884`.
- **Timing (`verify timing --screen root`)**:
  - `passed = false`, `24` events, `23/24` passed (`deltaFrames = 0`), `1` failed: `frame 8751` (`root.idle.up`, window `[8748, 8754]`, `footageOnset = 8749`, `renderOnset = 8751`, `deltaFrames = 2`).
- **Timing `frame 8751` (`root.idle.up`) footage MAE analysis (`8747..8753`)**:
  - Frame-to-frame MAEs measured on ground-truth `4d6x1CIgLSc` frames:
    - `8747 -> 8748`: `MAE = 4.3075`
    - `8748 -> 8749`: `MAE = 3.4086` (exceeds `threshold = 2.2` inside window `[8748, 8754]`)
    - `8749 -> 8750`: `MAE = 0.0137` (held duplicate frame)
    - `8750 -> 8751`: `MAE = 9.5897` (actual `SOCIAL LINK -> QUEST` selection jump at `8751`)
  - In `008749.png`, `SOCIAL LINK` is still selected (`8749` is frame `+3` of the `8746` `up` bounce animation), and `QUEST` switches at `008751.png`. Because `timing.py` scans `[8748, 8754]` and selects the first transition with `MAE >= 2.2`, it detects `footageOnset = 8749` while the deterministic timeline stamps `root.idle.up` at `8751` (`renderOnset = 8751`, `deltaFrames = 2`).
- **Remaining Visual Gaps Diagnosed**:
  1. `screen-root.png` (`000200.png`) shows the classroom highlights and sky/speech-bubble tones still lighter/more cyan than ground truth (`#9FFFFF` vs `#3AD8FF` / `#1E8EFF`), while `menuGroupOrigin` / unselected item alignment (`ITEM..SYSTEM`) and Makoto's `HeroBlur` halo / silhouette edge account for the remaining localized `0.70..0.75` SSIM region failures.
