# Bulk Extraction Findings (Task 6 / Gate G2)

Summary of the full bulk extraction across all **2,329** unique asset paths in [`data/asset-requirements.json`](../../data/asset-requirements.json) into `$P3R_EXTRACT_DIR/raw/`.

## Coverage & Manifest Summary

- **Command:** `uv run --project pipeline p3r extract run`
- **Unique required assets:** `2,329` (`2,320` `.uasset`, `4` `.awb`, `3` `.ufont`, `2` `.ini`)
- **Batch counts (0 errors across all 7 modes):**
  - `raw`: `13` (`2` `.ini`, `4` `.awb`, `3` `.ufont`, `4` `CriData/CueSheet/*.uasset` + `.uexp` companions)
  - `font`: `9` (`3` `.ufont`, `3` `UFontFace` `.uasset`, `3` `UFont` `.uasset`)
  - `texture`: `534` (`522` `T_*`, `12` `CA_*` curve atlases -> `.png` + `.tex.json`)
  - `mesh`: `81` (`SK_*` skeletal meshes across `PC0001`–`PC0010`, `PC0051`, and `22` Personas -> `.glb` + `.mesh.json`)
  - `anim`: `117` (`95` `A_*` `AnimSequence` + `22` `AM_*` `AnimMontage` -> `.glb` + `.anim.json`)
  - `shader`: `188` (`24` `MM_*`, `162` `MI_*`, `2` `MB_*` -> `shadermap.json` + `.bin` / `.dxil`)
  - `json`: `2,320` (every `.uasset` -> `.json`)
- **Manifest (`$P3R_EXTRACT_DIR/raw/manifest.jsonl`):** `27,136` lines covering all `2,329` unique `assetPath` entries (`100%` coverage; every `outPath` verified on disk with matching byte size and SHA-256).
- **Blockers / XPS cross-checks:** `0`. All characters and Personas extracted directly from the game paks; `AllModelXPS` was not needed.

## Asset Type Findings

### 1. `BMD_*` Message Assets (`239` assets)
- `237` localized EN assets under `L10N/en/` plus `2` base assets (`Xrd777/UI/Camp/BMD_CampSystem.uasset` and `Xrd777/UI/Camp/Tutorial/BMD/BMD_NoneMessage.uasset`).
- CUE4Parse serializes `UBmdAsset` cleanly in `json` mode with `Properties.mBuf` containing the raw Atlus `MSG1` binary buffer (magic bytes `1GSM` at byte offset `8..12`, e.g., `BMD_CampSystem` `mBuf` length `8,406` bytes with strings such as `SYS_PERSONA_DROP`, `SYS_PERSONA_SET`, `SYS_PERSONA_EQUIPED`).
- Downstream generators (Task 8) can decode `mBuf` directly from the extracted `.json` without requiring separate `.uexp` parsing.

### 2. `SPR_*`, `PLG_*`, and `UIM_*` Custom Atlus UI Assets
- **`SPR_*` (`13` assets):** Export as `SprAsset` with `Properties.mTexArray` (linking texture sheets, including cross-language L10N atlas paths in `de`, `it`, `ko`, `pl`, `pt`, `tr`, `zh-Hans`, `zh-Hant` all present in `textures/`) and `Properties.SprDatas` sprite rect tables.
- **`PLG_*` (`7` assets):** Export as `PlgAsset` with `Properties.PlgData.PlgDatas[]` containing 2D polygon vertex/index arrays (e.g., `PLG_UI_Camp` contains `172` polygon shapes; first shape has `456` vertices).
- **`UIM_*` (`808` assets):** `806` export `UimAsset` with `Properties.UimData` (`780` single-frame `frameNum=1, coordinate=3`; `26` animated multi-frame UIMs with `frameNum` in `{4, 8, 24, 75, 201, 210}`). Two gun-skill UIMs (`UIM_UI_Camp_Skill_Gun_L_In` and `UIM_UI_Camp_Skill_Gun_S_In`) export as `UimAsset` with no `Properties` block (empty/unused entries in the pak).

### 3. 3D Characters (`PC0001`–`PC0010` and `PC0051`)
- All `11` player character sets extracted cleanly to `.glb` + `.mesh.json` and `.anim.json`:
  - `PC0001`–`PC0008`: `5`–`6` meshes each (`BaseSkelton`, `C001`/`C002`/`C006`, `F000`, `H000`) and `1`–`9` animations (`PC0001` includes `9` `AnmUI`/`CMF` blink/pose sequences).
  - `PC0009` (Koromaru): `3` meshes (`BaseSkelton`, `C006`, `F000`, `2` anims).
  - `PC0010` (Shinjiro): `4` meshes (`BaseSkelton`, `C006`, `F000`, `H000`, `1` anim).
  - `PC0051` (Camp Protagonist): `4` meshes (`BaseSkelton`, `C002` `19,762` verts / `166` bones, `F000`, `H000`) and `26` `A_PC0051_UIA*` animation sequences.

### 4. 3D Personas (`22` models, `44` sequences, `22` montages)
- All `22` Persona directories under `Xrd777/Characters/Persona/Ps*` (`10` shown in `4d6x1CIgLSc` + `12` stock/party Personas) extracted to `.glb` + `.mesh.json` (e.g., `SK_Ps0012_050`: `10,751` verts, `9,534` tris, `105` bones; `SK_Ps0021_030`: `14,110` verts, `15,932` tris, `162` bones).
- `AM_BtlPs*` (`22` `AnimMontage` assets under `Xrd777/Battle/Personas/`) also export cleanly via `anim` mode alongside `44` `A_Ps*` `AnimSequence` files (e.g., `AM_BtlPs0001` wraps `A_Ps1001_020_BTL0001_BASE_Idle` at `121` frames / `30.0` fps).

### 5. Fonts & Typography
- All three font binaries extracted as OpenType-CFF (`.otf`) via `FontMode`:
  - `Amrys-Medium.otf` (`286,228` bytes)
  - `FOT-SkipPro-E.otf` (`9,659,908` bytes)
  - `Font_FOT-SkipStd-E.otf` (`6,559,600` bytes)
- Companion `UFont` wrapper assets (`Font_Amrys-Medium`, `Font_FOT-SkipPro-E`, `Font_FOT-SkipStd-E_Font`) map `CompositeFont.DefaultTypeface` to those faces with `LegacyFontSize` `27`/`28`.
- **Extractor fix applied:** `FontMode.cs` previously wrote `.font.json` for both `Amrys-Medium.uasset` (`UFontFace`) and `Amrys-Medium.ufont`, causing the `.ufont` pass to overwrite the `UFontFace` `.font.json` and break manifest size/hash verification. `.ufont` metadata now writes to `*.ufont.json`, preserving `*.font.json` for `UFontFace`/`UFont`.

### 6. Shaders (`188` materials & material instances)
- `183` of `188` materials/material instances resolved ShaderMaps (`1` resource each) yielding **`11,568` DXIL** shader containers (`formatTag: "DXIL"`, inline shader map code; `0` DXBC/SPIRV).
- `5` `MaterialInstanceConstant` assets (`MI_PC0007_H000_00_TiFiOpSp`, `MI_PC0051_C002_00_CaBaOp`, `MI_PC0051_F000_00_CaBaOp`, `MI_PC0051_H000_00_CaBaOp`, and `MI_UI_P_CampHologram`) recorded `resourceCount: 0` in `shadermap.json` while still extracting full `parameters` (`scalars`, `colors`, `switches`, `textures`). For `MI_UI_P_CampHologram`, parent `MB_UI_P_Hologram` is already extracted with `13` DXIL shaders; `MB_CH_TiFiOpSp` and `MB_CH_CaBaOp` live outside `data/asset-requirements.json` and can be extracted on demand in Task 11 if needed for character shading.

### 7. Input & CriWare Audio Assets
- `DefaultInput.ini` (`53` `ActionMappings`/`AxisMappings`) and `WindowsInput.ini` (`8` mappings) extracted cleanly under `raw/P3R/`.
- CriWare `SoundAtomCueSheet` JSONs record `system` (`315` cues), `bgm` (`348` cues), `bgm_01` (`6` cues), and `bgm_02` (`6` cues), with raw `.uasset`/`.uexp` and `.awb` archives staged under `raw/` for Task 16 decoding.
