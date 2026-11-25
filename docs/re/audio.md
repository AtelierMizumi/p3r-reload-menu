# P3R Audio RE & Verification (`G5`)

## 1. CriWare ACB/AWB Container Layout

Persona 3 Reload stores UI sound effects and BGM in CriWare ADX2 assets under `Xrd777/CriData/`:

| Asset (`raw/raw/Xrd777/CriData/...`) | Size (bytes) | Embedded `@UTF` ACB Offset | Paired Stream AWB | Streams / Cues |
|---|---:|---:|---|---:|
| `CueSheet/system.uasset` | 9,046,112 | `149,248` (`8,896,856` B table; `AFS2` at `272,096`) | `Stream/system.awb` (`44,436,566` B, 48 subfiles, subkey `0xf4b9`) | `315` `CueInfos` (`109` `SYSTEM` + `Configue_SE`); `422` streams in `system.acb` |
| `CueSheet/BGM/bgm.uasset` | 245,791 | `154,943` | `Stream/bgm.awb` (`762,692,032` B) | `126` streams (`348` `CueInfos`) |
| `CueSheet/BGM/bgm_01.uasset` | 12,096 | `3,872` | `Stream/bgm_01.awb` (`25,751,616` B) | `6` streams (`Sound_01`..`Sound_05`, `Sound_Result_01`) |
| `CueSheet/BGM/bgm_02.uasset` | 12,096 | `3,872` | `Stream/bgm_02.awb` (`58,802,240` B) | `6` streams (`Sound_06`..`Sound_10`, `Sound_Result_02`) |

### HCA / ADX Decoding & Key Details

- Decoded locally via `vgmstream-cli` (`r2168`, built from source under `$P3R_EXTRACT_DIR/tools/vgmstream/`) and `ffmpeg`.
- P3R HCA encryption key built into `vgmstream` (`src/meta/hca_keys.h:1545`): `11918920` (`0x0000000000B5DE48`).
- Most UI cues and all BGM tracks are `48,000 Hz` CRI HCA. Two cues (`equiped` CueId `12`, `Shop_Weapon_Compare`) use `44,100 Hz` CRI ADX 4-bit ADPCM (type 9 encryption) and are resampled by `ffmpeg` to `48,000 Hz` PCM16 `.wav` and `.ogg` (`libvorbis -q:a 5`).
- All decoded files live under `$P3R_EXTRACT_DIR/audio/{cues,bgm}/` with deterministic metadata and SHA-256 hashes in `$P3R_EXTRACT_DIR/audio/manifest.json` (`109` UI cues decoded; `138` BGM streams decoded; `47` timeline cue keys mapped).

## 2. Camp Menu Cue ID Mapping

Verified by 800 Hz 4th-order Butterworth high-pass normalized cross-correlation (first 250 ms active transient, `min_ncc = 0.20`) against `$P3R_EXTRACT_DIR/ground-truth/4d6x1CIgLSc/audio.wav` (48,000 Hz stereo, 167.300 s):

| CriWare CueId | Cue Name | Stream Index (`system.acb`) | Format | Triggered By (Timeline `cue.*` keys) | Measured NCC Range |
|---:|---|---:|---|---|---|
| `0` | `Sys_Cursor` | `186` | 48 kHz Mono, `28,801` samples (600 ms) | `cue.down`, `cue.up`, `cue.left`, `cue.right` | `0.346 – 0.677` |
| `1` | `ok_1` | `212` | 48 kHz Mono, `48,000` samples (1,000 ms) | `cue.confirm`, `cue.*.enter` (except `personaDetail` / `missingPersons`) | `0.604 – 0.873` |
| `2` | `cancel` | `216` | 48 kHz Mono, `14,400` samples (300 ms) | `cue.cancel`, `cue.*.exit` | `0.726 – 0.889` |
| `3` | `camp_open` | `184` | 48 kHz Stereo, `52,534` samples (1,094 ms) | `cue.camp.open` (audible at pre-menu frame `127`, `ncc = 0.731`) | `0.731` |
| `4` | `camp_close` | `183` | 48 kHz Stereo, `41,601` samples (866 ms) | `cue.camp.close` | — |
| `5` | `page` | `219` | 48 kHz Mono, `24,000` samples (500 ms) | `cue.nextTab`, `cue.prevTab`, `cue.page`, `cue.quest.missingPersons.enter`, `cue.stats.personaDetail.enter` | `0.247 – 0.538` |
| `8` | `error` | `187` | 48 kHz Mono, `4,800` samples (100 ms) | `cue.error` | — |
| `12` | `equiped` | `1` | 44.1→48 kHz Mono, `34,587` samples (720 ms) | `cue.equip.confirm` | — |
| `16` | `persona_change` | `196` | 48 kHz Mono, `52,557` samples (1,095 ms) | `cue.persona.change` (Persona Status tab cycle & equip) | `0.815 – 0.817` |
| `28` | `Sys_Configue_Switch` | `205` | 48 kHz Mono, `6,176` samples (129 ms) | `cue.config.switch` | — |

Note: `ok_1` (`CueId 1`) consistently outscored `ok_2` (`CueId 14`) across every confirm/enter event in `4d6x1CIgLSc` (e.g., `0.810` vs `0.747` at frame 252; `0.873` vs `0.810` at frame 7064).

## 3. BGM Identification (`4d6x1CIgLSc`)

Normalized cross-correlation across decoded BGM tracks against `4d6x1CIgLSc/audio.wav` (`t = 5.0..35.0 s` window at 8 kHz screen + full 48 kHz top-3 refinement):

| Rank | Track ID | Bank / Stream | CriWare Cue Name | Normalized Cross-Correlation | Lag (samples @ 48 kHz) | Lag (sec) |
|---:|---|---|---|---:|---:|---:|
| **1** | **`bgm_045`** | `bgm.awb` #45 | **`51`** | **`0.918203`** | **`-6,137,823`** | **`-127.871313`** |
| 2 | `bgm_006` | `bgm.awb` #6 | `31` | `0.084749` | `-283,780` | `-5.912083` |
| 3 | `bgm_105` | `bgm.awb` #105 | `Sound_41` | `0.039684` | `-6,604,359` | `-137.590812` |

`bgm_045` (`bgm.awb` stream 45, cue `"51"`) exceeds the runner-up by >10× (`0.9182` vs `0.0847`).

## 4. Timeline `cue` Frame & Label Refinements (`data/timeline/4d6x1CIgLSc.json`)

Task 5 placed `cue` events using visual `diffcurve` estimates before `audio.wav` cross-correlation existed (only `36/105` events initially fell within `±1` frame of the true waveform onset). All `105` `cue` events were verified directly against `audio.wav`:

1. **Frame alignment (`91` events refined, `±1` to `-16`/`+12` frames):**
   - Exit cues (`cue.*.exit`, `cue.cancel`) in the game fire `2–16` frames *before* the visual screen transition completes (e.g. `503 → 499` `cue.skill.exit`, `1960 → 1952` `cue.persona.exit`, `3567 → 3557` `cue.stats.theurgy.exit`, `4220 → 4204` `cue.stats.characterDetail.exit`, `8295 → 8290` `cue.system.dictionary.exit`), placing them inside the preceding segment's `[start, end)` span.
   - Cursor & page cues (`cue.down`, `cue.up`, `cue.nextTab`) were aligned to exact waveform transient peaks (`253→252`, `448→446`, `751→749`, `860→858`, `943→944`, `990→989`, `1053→1051`, `1108→1112`, `1196→1193`, `1303→1300`, `1341→1347`, `1378→1377`, `1451→1462`, `1506→1512`, `1561→1563`, `1616→1614`, `1887→1884`, `2050→2049`, `2125→2131`, `2180→2186`, `2207→2211`, `2303→2306`, `2330→2334`, `2372→2371`, `2550→2554`, `2656→2653`, `2729→2734`, `2812→2816`, `2888→2885`, `3018→3020`, `3082→3079`, `3153→3150`, `3416→3421`, `3512→3517`, `3626→3622`, `3691→3695`, `4150→4147`, `4361→4360`, `4516→4517`, `4611→4610`, `4625→4631`, `4708→4715`, `5082→5081`, `5195→5194`, `5450→5453`, `5518→5522`, `5793→5797`, `6040→6041`, `6095→6096`, `6302→6309`, `6565→6562`, `6663→6662`, `7008→7005`, `7044→7051`, `7065→7064`, `7462→7461`, `7703→7705`, `7717→7719`, `7772→7770`, `8049→8046`, `8088→8095`, `8118→8117`, `8225→8233`, `8239→8245`, `8253→8251`, `8335→8338`, `8397→8398`, `8514→8517`, `8527→8530`, `8555→8558`, `8625→8622`, `8734→8736`, `8801→8800`, `8893→8900`, `8940→8939`, `9132→9134`).
2. **Mislabeled / phantom events reconciled against `audio.wav`:**
   - `1206 cue.cancel`: no cancel audio exists at frame `1206` (`ncc = 0.108`); replaced with the real `equip.slotSelect.exit` cancel peak at `1236` (`ncc = 0.889`).
   - `1736 cue.nextTab` & `1822 cue.confirm` (`persona.status`): both trigger `persona_change` (`CueId 16`) at frames `1734` (`0.815`) and `1826` (`0.817`) → updated to `cue.persona.change`.
   - `2413 cue.up` (`stats.partyList`): no `Sys_Cursor` at `2413`; `ok_1` (`0.737`) sounds at `2418` to enter `stats.characterDetail` → updated to `2418 cue.stats.characterDetail.enter`.
   - `5353 cue.down` (`socialLink.detail`): `cancel` (`0.861`) sounds at `5351` → updated to `5351 cue.cancel`.
   - `5656` & `5694 cue.nextTab` (`socialLink.detail`): `Sys_Cursor` (`0.415`, `0.473`) sounds at `5655` and `5693` → updated to `cue.down`.
   - `6837 cue.down` (`calendar.monthGrid`), `7634` & `7744 cue.down` (`system.tutorial`): `page` (`0.314`, `0.474`, `0.409`) sounds at `6838`, `7641`, `7740` → updated to `cue.page`.

## 5. Web Audio Engine (`src/audio/engine.ts`)

- `createAudio(generated.audio)` returns `{ play(cueId, frame), startBgm(trackId), unlock(), scheduledEvents(), dispose() }`.
- Respects Deviation **D2**: `AudioContext` creation/resume and BGM playback remain deferred until `unlock()` is triggered by the first user gesture (`keydown` / `pointerdown` in `src/app.ts`).
- Every `play(cueId, frame)` call deterministically records `{ cueId, resolvedCueId, frame, timeSec: frame / meta.fps, url }` in `scheduledEvents()`, allowing headless replay verification without browser audio playback.
