# Screen `root` (`root.idle`) Gate G4 Verification Log

Footage: `4d6x1CIgLSc` (`root` — 22 visual checkpoints, 24 timing events)
Thresholds (unchanged): `meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005` (`0.5%`), timing `|deltaFrames| <= 1`.

## Summary Table

| Iteration | Visual `minMeanSsim` | Visual `maxBadRegionFrac` | Frame 200 (`meanSsim` / `badRegionFrac`) | Timing Pass / `maxDeltaFrames` | Gate G4 |
| --- | --- | --- | --- | --- | --- |
| Iter 0 (Baseline) | `0.446478` | `0.807844` | `0.463055` / `0.756744` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAIL |
| Iter 1 | `0.592189` | `0.579020` | `0.610716` / `0.535824` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAIL |
| Iter 2 | `0.497953` | `0.708140` | `0.548578` / `0.639909` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAIL |
| Iter 3 | `0.545659` | `0.697357` | `0.559586` / `0.660054` | `23/24` passed (`deltaFrames = 2` at `8751`) | FAIL |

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
- **Visual (`verify visual --screen root`)**: `minMeanSsim = 0.497953`, `maxBadRegionFrac = 0.708140`; frame `200`: `meanSsim = 0.548578`, `maxBadRegionFrac = 0.639909`. (Visual metric dipped temporarily because Makoto's full 3D render became visible at `1.778x` zoom without right-edge feathered clipping and drew behind/on top of mismatched UI layers.)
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
- **Visual (`verify visual --screen root`)**:
  - `passed = false` (`22` checkpoints; range `minMeanSsim = 0.545659` at frame `8743` to `0.565211` at frame `5025`; `maxBadRegionFrac = 0.697357` at frame `855`, range `0.660054`..`0.697357`).
  - Frame `200`: `meanSsim = 0.559586`, `maxBadRegionFrac = 0.660054`.
  - Selected-item checkpoint (`frame 8725`, `SYSTEM` selected): `meanSsim = 0.555509`, `maxBadRegionFrac = 0.674365`.
- **Timing (`verify timing --screen root`)**:
  - `passed = false`, `24` events, `23/24` passed (`deltaFrames = 0`), `1` failed: `frame 8751` (`root.idle.up`, window `[8748, 8754]`: `footageOnset = 8749`, `renderOnset = 8751`, `deltaFrames = 2`, `maxAllowedDeltaFrames = 1`).

---

## Remaining Gaps Diagnosed (Post-Iteration 3)

Inspecting `renders/4d6x1CIgLSc/000200.png`, `heatmaps/4d6x1CIgLSc/000200.png`, `renders/4d6x1CIgLSc/008725.png`, and `ground-truth/4d6x1CIgLSc/frames/000200.png`:
1. **Backdrop monochrome contrast & `WaterLight` (`x = 550..1920`, main driver of `maxBadRegionFrac = 0.66..0.70`)**: `MI_UI_P_Monochrome` at `contrast = 0.55` posterizes the classroom highlights/shadows into near-binary `#C0FFFF` / `#0022FF` bands instead of the smooth cyan-to-cobalt tone curve seen in `000200.png`, while `WaterLight_a/b` ceiling caustics at `waterLightOpacityScale = 0.25` are too faint in the upper-right band (`y = 0..260`).
2. **Menu item group X-position**: `menuGroupOrigin.x = 900` sits ~50–60 px right of ground truth (`SKILL..SYSTEM` in `000200.png` align around `x ~ 840–850`), causing text/cursor mismatch blobs in the center of the heatmap.
3. **3D Makoto horizontal alignment & `HeroBlur`**: `PC0051` is ~35–40 px right of ground truth at the chin/headphones and lacks the soft cyan-blue `HeroBlur` halo behind his hair/collar.
4. **Timing `frame 8751` (`root.idle.up`)**: `data/timeline/4d6x1CIgLSc.json` stamps `root.idle.up` at frame `8751`, whereas `timing.py` detects `footageOnset = 8749` (MAE `2.0075` below `2.2`), yielding `deltaFrames = 2` vs `maxAllowedDeltaFrames = 1`.
