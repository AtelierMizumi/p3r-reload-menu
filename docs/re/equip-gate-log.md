# Screen `equip` (`equip.partyList`, `equip.slotSelect`, `equip.itemList`, `equip.detailCompare`) Gate G4 Verification Log

Footage: `4d6x1CIgLSc` (`equip` — 18 visual checkpoints across `[858, 1303]` and `[8799, 10033]`, 15 timing events)
Thresholds (unchanged): `meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005` (`0.5%`), timing `|deltaFrames| <= 1`.
Overall Gate G4 Status: **FAILED-GATE** (Visual: `FAILED-GATE`, Timing: **PASS**)

## Summary Table

| Iteration | Visual `minMeanSsim` | Visual `maxBadRegionFrac` | Frame 933 (`meanSsim` / `badRegionFrac`) | Timing Pass / `maxDeltaFrames` | Gate G4 |
| --- | --- | --- | --- | --- | --- |
| Iter 0 (Baseline) | `0.588033` | `0.483355` | `0.623708` / `0.421721` | `12/15` passed (`1073`, `1133`, `1206` had `renderOnset: null`) | FAILED-GATE |
| Iter 1 | `0.571715` | `0.480744` | `0.597291` / `0.303211` | `14/15` passed (`1206` had `renderOnset: null`) | FAILED-GATE |
| Iter 2 | `0.559997` | `0.508395` | `0.587223` / `0.472018` | **`15/15` passed (`maxDeltaFrames = 1`)** | FAILED-GATE |

---

## Sub-State Status

- `equip.partyList`: Implemented, unit-tested, visually & timing evaluated at checkpoints `933`, `1282`, `8875`, `8915`, `8934`, `9195`, `9493`, `9625`, `9725` (`Timing PASS`, `Visual FAILED-GATE`).
- `equip.slotSelect`: Implemented, unit-tested, visually & timing evaluated at checkpoints `984`, `1197`, `1218`, `9081` (`Timing PASS`, `Visual FAILED-GATE`).
- `equip.itemList`: Implemented, unit-tested, visually & timing evaluated at checkpoints `1027`, `1061`, `1105`, `1120`, `1172` (`Timing PASS`, `Visual FAILED-GATE`).
- `equip.detailCompare`: `UNVERIFIED-VISUAL` — implemented & unit-tested against `fixture.unverifiedVisualDefaults['equip.detailCompare']` (`PC0001` Makoto Weapon comparing `IT_WEA_SWORD_38_` Outenta Mitsuyo vs `IT_WEA_SWORD_35_` Onimaru Kunitsuna: `attackDelta = -52`, `accuracyDelta = -5`); absent from footage `4d6x1CIgLSc`.

---

## Iteration 0 (Baseline)

- **Visual (`PLAYWRIGHT_PORT=4184 pnpm verify -- --screen equip`)**: `18` checkpoints, `minMeanSsim = 0.588033` (frame `1218`), `maxBadRegionFrac = 0.483355` (frame `1172`); frame `933`: `meanSsim = 0.623708`, `maxBadRegionFrac = 0.421721`.
- **Timing**: `12/15` passed (`maxDeltaFrames = 1`), `3` failed (`1073` `equip.itemList.confirm`, `1133` `equip.itemList.confirm`, `1206` `equip.slotSelect.cancel` — all `renderOnset: null`).
- **Root causes diagnosed**:
  1. `CHARA_MASK_FRAG` kept `1.0 - smoothstep(...)` on `vUv.x`, clipping out the entire right half of the viewport (`PC0051` Makoto at bottom-right).
  2. Concave 6-vertex L-polygons (`selectedRedBorderPolygon`, `slotSelectedRedBorder`, `itemSelectedRedBorder`) triangulated via vertex-0 fan produced diagonal red wedges across the white highlight bars.
  3. `slotAoIta`, `slotSiroIta`, `slotTopBanner`, `equipWatermark`, and `slotSelect.rowPitch` (`98` vs `100`) deviated from footage coordinates.
  4. `resolveProtagonistFirstName()` read `DatPlayerFirstNameDataAsset[0]` (`mPlayerID: 0`) instead of `mPlayerID: 1` (`"Makoto"`).
  5. Confirm equipping (`1073`, `1133`) lacked the `EquipListEquipChange` confirm flash triangle, and `itemList -> slotSelect` (`1191`) lacked bottom-to-top slot stagger onset.

## Iteration 1

- **Changes applied**:
  - `src/screens/equip/index.ts` & `data/measurements/equip-layout.json`: removed left-half `clipX` discard in `CHARA_MASK_FRAG`, switched selected red borders to convex 4-vertex quads drawn behind the white bars, calibrated `slotAoIta`, `slotSiroIta`, `slotTopBanner` (`y = 82..176`), `equipWatermark` (`722, 900`), `slotSelect.rowPitch = 100`, `mPlayerID === 1` protagonist lookup, added `equipConfirmTriangle` confirm flash (`EquipListEquipChangeInFrame + EquipListEquipChangeOutFrame`), and added `enteredSlotFromItemList` bottom-to-top stagger.
- **Visual**: `minMeanSsim = 0.571715` (frame `9493`), `maxBadRegionFrac = 0.480744`; `000933` `badRegionFrac` improved from `0.421721` to `0.303211` and `001027` reached `0.631161` / `0.323749`.
- **Timing**: `14/15` passed (`1073` and `1133` both improved to `deltaFrames = 0`), `1` failed (`1206` `equip.slotSelect.cancel` had `renderOnset: null` because `slotCancelFlashFrames: 4` suppressed `slotSelectedBar` across `[1206..1209]`).
- **Root causes diagnosed**:
  1. `preload()` only awaited `entryAnim` (`A_PC0051_UIA0007_BASE_Campequip`) while `render()` dispatched `void charaStage.play(...)` asynchronously without awaiting, so single-frame `seek()` captures rendered Makoto in the initial entry pose (with leg raised into upper-right) rather than `CampequipLoop` (`933`/`984`/`1027`) or `CampequipUni01` (`9493`).
  2. Drawing `SPR_UI_Camp[promptIndex + 1]` (`1104`, `1106`, `1108`) in `LINEAR_BLACK` rendered an opaque black backing rectangle under the Guide prompt.
  3. `partyList` row sprites (`rowX: 16, rowScaleX: 0.595`) extended too far left into the `LEADER`/`PARTY`/`NAVI` column (`GT`: `rowX: 90, rowScaleX: 0.522`), and `equipWatermark` sat slightly low/left.
  4. `slotCancelFlashFrames: 4` suppressed `slotSelectedBar` onset inside `[1203, 1209]`.

## Iteration 2

- **Changes applied**:
  - `src/screens/equip/index.ts`: preloaded all 3 `PC0051` Equip animations and awaited `resolveHeroAnimForFrame(clock.frame)` inside `preload()`; removed opaque `promptIndex + 1` Guide backing sprites.
  - `data/measurements/equip-layout.json`: adjusted `partyList` (`rowX: 90`, `rowScaleX: 0.522`, `selectedPartyOffsetX: -22`, `selectedPartyScaleX: 0.555`, `nameCenterX: 419`), `equipWatermark` (`750, 878, scale: 1.05`), `slotStaggerBaseDelay: 9`, `slotStaggerInterval: 1`, `slotCancelFlashFrames: 0`.
- **Visual**: `minMeanSsim = 0.559997` (frame `9493`), `maxBadRegionFrac = 0.508395`; `equip.slotSelect` (`984`: `0.623377` / `0.330169`, `1197`: `0.697623` / `0.332282`) and `equip.itemList` (`1027`: `0.632859` / `0.321530`).
- **Timing**: **PASS** (`15/15` events within `|deltaFrames| <= 1`; `maxDeltaFrames = 1` at `8799`, `0` on all other 14 events including `1073`, `1133`, `1206`).

---

## Remaining Visual Gaps (External / Out-of-Scope Dependencies)

1. **Missing `SPR_UI_ItemIcon_00` in extracted raw assets**: `P3R/Content/Xrd777/UI/Common/ItemIcon/Platforms/_*/SPR_UI_ItemIcon_00.uasset` is absent from `data/asset-requirements.json` and `$P3R_EXTRACT_DIR/raw/`. Per clean-room `AGENTS.md` rule 3, slot/item weapon/armor/footwear/accessory/outfit icons are omitted rather than fabricated, accounting for the persistent icon-slot regions in `equip.partyList`, `equip.slotSelect`, and `equip.itemList`.
2. **Shared `createCampBackdrop` brightness & contrast (`src/screens/shared/backdrop.ts`)**: Shared Camp backdrop outputs lighter cyan/aqua tones than the deep cobalt/indigo backdrop in `4d6x1CIgLSc` across the upper-left and upper-right exposed areas (same shared gap documented in `docs/re/root-gate-log.md`).
3. **Shared `createCharaStage` `Equip` 3D capture (`src/render/chara3d.ts` + `camera.rows.Equip`)**: `PC0051` renders brighter pastel cel-shading and unclipped upper-right limb geometry in `[1400..1920, 0..720]` compared to footage, reducing SSIM over the right half of every `equip` frame (`009493` `meanSsim = 0.559997`).
4. **Left-edge `LEADER`/`PARTY`/`NAVI` vs portrait slant clipping**: `SPR_UI_Camp[200..209]` / `[220..229]` in `partyList` and `[230]` in `slotSelect` top-left header require diagonal/alpha stencil clipping against the slanted bar boundaries to match footage edges pixel-for-pixel.
