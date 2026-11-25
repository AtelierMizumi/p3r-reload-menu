# Persona 3 Reload — Camp Menu Shader Reconstruction

## 1. Decompilation Toolchain

UE4/UE5 shader bytecode extracted from P3R `.pak` ShaderMaps (`raw/shaders/**/shadermap.json` + `.dxil` DXBC containers with `formatTag: "DXIL"`) is decompiled into readable GLSL ES 3.00 in user space under `$P3R_EXTRACT_DIR/tools/`:

1. **`dxil-spirv`** (`https://github.com/HansKristian-Work/dxil-spirv`, built via `cmake -G Ninja -DCMAKE_BUILD_TYPE=Release`): converts each `.dxil` DXBC container directly into SPIR-V (`.spv`).
2. **`SPIRV-Cross`** (`https://github.com/KhronosGroup/SPIRV-Cross`, built via `cmake -G Ninja -DCMAKE_BUILD_TYPE=Release`): cross-compiles validated `.spv` into GLSL ES 3.00 (`--es --version 300`).
3. **Orchestration (`pipeline/p3r/shaders.py`, `p3r shaders decompile <target>`)**:
   - Processes all target Camp UI & character materials (`p3r shaders decompile camp`).
   - Emits `$P3R_EXTRACT_DIR/shaders/<material>/<stage>_<hash>.glsl` and `$P3R_EXTRACT_DIR/shaders/manifest.json` (`rawSha256`, `decompiledSha256`, `id`, `material`, `stage`, paths).
   - Wired into `pipeline/p3r/gen/world_media.py` so `pnpm gen` pulls all decompiled shader records into `src/generated/provenance.json` under `shader:<material>/<stem>` (`kind: "pak"`).

## 2. Extraction & Decompilation Inventory

- Supplemental base-material ShaderMaps extracted with `extractor shader`: `MB_CH_CaBaOp`, `MB_CH_TiFiOpSp`, `MB_UI_2D_Caustics_00` (`ok=3, err=0`).
- `p3r shaders decompile camp` decompiled **`605` graphics shaders** (`SF_Vertex`, `SF_Pixel`) across **`46 / 47` materials** (`errors=0`).
- **Inherited MIC note:** `MI_UI_P_CampHologram` (along with `MI_PC0051_*` / `MI_PC0007_*` instances) has `resourceCount: 0` in its ShaderMap and inherits bytecode from its parent base material (`MB_UI_P_Hologram`, `MB_CH_CaBaOp`, `MB_CH_OlOpCamp`, `MB_CH_TiFiOpSp`).

## 3. Ported GLSL ES 3.00 Shaders (`src/render/shaders/`)

Every file under `src/render/shaders/*.glsl` carries `// provenance: <id>` on line 1 referencing `src/generated/provenance.json`, omits `#version` for Three.js `glslVersion: THREE.GLSL3`, and is validated by `tests/gates/shader-provenance.test.ts` using `glslangValidator`.

| Shader File | Provenance ID | Materials / Role |
|---|---|---|
| `ui_slate.vert.glsl` | `shader:MM_UI_Camp_Wave/res0_shader0_e12_Vertex` | Shared UE Slate quad/mesh vertex pass (`v_Uv`, `v_Color`, `u_TintColor`) |
| `camp_wave.frag.glsl` | `shader:MM_UI_Camp_Wave/res0_shader4_e4_Pixel` | `MM_UI_Camp_Wave` animated caustic/wave menu backdrop |
| `camp_ripples.frag.glsl` | `shader:MM_UI_Ripples/res0_shader4_e18_Pixel` | `MM_UI_Ripples`, `MI_UI_Ripples` concentric ring ripple |
| `camp_hologram.vert.glsl` | `shader:MB_UI_P_Hologram/res0_shader0_e5_Vertex` | `MB_UI_P_Hologram`, `MI_UI_P_CampHologram` vertex pass |
| `camp_hologram.frag.glsl` | `shader:MB_UI_P_Hologram/res0_shader4_e11_Pixel` | `MB_UI_P_Hologram`, `MI_UI_P_CampHologram` 4-layer rotating/panning mask + color curve |
| `camp_caustics.frag.glsl` | `shader:MB_UI_2D_Caustics_00/res0_shader4_e10_Pixel` | `MB_UI_2D_Caustics_00` screen-space distorted water caustics |
| `camp_bg_stylized.frag.glsl` | `shader:MM_UI_Camp_Commu_BG/res0_shader4_e12_Pixel` | `MM_UI_Camp_{Commu,Missing,Theurgia}_BG`, `MM_UI_Community_BG`, `MM_UI_SaveLoad_BG` stylized threshold + curve-atlas BG |
| `camp_calendar_bg.frag.glsl` | `shader:MM_UI_Camp_Calendar_BG/res0_shader4_e1_Pixel` | `MM_UI_Camp_Calendar_BG`, `MI_UI_Camp_Calendar_BG` radial circle mask + stylized BG |
| `camp_config_bg.frag.glsl` | `shader:MM_UI_Camp_Config_BG/res0_shader4_e4_Pixel` | `MM_UI_Camp_Config_BG`, `MI_UI_Camp_Config_BG` |
| `camp_persona_status_bg.frag.glsl` | `shader:MM_UI_Camp_PersonaStatus_BG/res0_shader4_e12_Pixel` | `MM_UI_Camp_PersonaStatus_BG`, `MI_UI_Camp_PersonaStatus_BG` |
| `camp_quest_bg.frag.glsl` | `shader:MM_UI_Camp_Quest_BG/res0_shader4_e1_Pixel` | `MM_UI_Camp_Quest_BG`, `MI_UI_Camp_Quest_BG` |
| `camp_tutorial_gradation.frag.glsl` | `shader:MM_TutorialGradation/res0_shader4_e17_Pixel` | `MM_TutorialGradation`, `MI_TutorialGradation` category curve selector |
| `camp_community_text.frag.glsl` | `shader:MM_UI_Community_Text/res0_shader4_e15_Pixel` | `MM_UI_Community_Text`, `MI_UI_Community_Text` warped L/C/R text sampler |
| `camp_saveload_slot.frag.glsl` | `shader:MM_UI_SaveLoad_GoodEnd_SlotBG/res0_shader4_e17_Pixel` | `MM_UI_SaveLoad_GoodEnd_SlotBG`, `MI_UI_SaveLoad_GoodEnd_SlotBG` 3-layer rotating sakura |
| `camp_equalizer.frag.glsl` | `shader:MM_UI_Configuration_Equalizer/res0_shader4_e2_Pixel` | `MM_UI_Configuration_Equalizer`, `MI_UI_Configuration_Equalizer01..03` |
| `camp_all_mask.frag.glsl` | `shader:MM_UI_AllMask/res0_shader4_e7_Pixel` | `MM_UI_AllMask` solid stencil mask pass |
| `camp_one_mask.frag.glsl` | `shader:MM_UI_OneMask/res0_shader4_e5_Pixel` | `MM_UI_OneMask` alpha-masked scene copy |
| `camp_custom_stencil.frag.glsl` | `shader:MM_UI_CampCustomStencil/res0_shader4_e5_Pixel` | `MM_UI_CampCustomStencil` (`heroGaussMask` pass) |
| `camp_monochrome.vert.glsl` | `shader:MM_UI_P_Monochrome/res0_shader0_e7_Vertex` | `MM_UI_P_Monochrome` vertex pass |
| `camp_monochrome.frag.glsl` | `shader:MM_UI_P_Monochrome/res0_shader1_e4_Pixel` | `MM_UI_P_Monochrome`, `MI_UI_P_Monochrome` edge/contrast halftone pass |
| `camp_simple_copy.frag.glsl` | `shader:MM_UI_P_Simple_Copy/res0_shader4_e3_Pixel` | `MM_UI_P_Simple_Copy` (`heroBlur` & `simpleCopy` ghost-trail composite) |
| `chara_toon.vert.glsl` | `shader:MM_CH_Camp_OpMk/res0_shader6_e6_Vertex` | `MM_CH_Camp_OpMk`, `MB_CH_CaBaOp`, `MI_PC0051_C002_00_CaBaOp` skinned toon vertex |
| `chara_toon.frag.glsl` | `shader:MM_CH_Camp_OpMk/res0_shader10_e10_Pixel` | Two-band spherical-normal toon lighting + rim specular (`RLS`) |
| `chara_outline.vert.glsl` | `shader:MB_CH_OlOpCamp/res0_shader0_e0_Vertex` | `MB_CH_OlOpCamp` distance/view/light-biased backface outline extrusion |
| `chara_outline.frag.glsl` | `shader:MB_CH_OlOpCamp/res0_shader15_e15_Pixel` | `MB_CH_OlOpCamp` alpha-crunched outline fill |
| `chara_tifi.frag.glsl` | `shader:MB_CH_TiFiOpSp/res0_shader3_e3_Pixel` | `MB_CH_TiFiOpSp`, `MI_PC0007_H000_00_TiFiOpSp` title-fill mask |

## 4. HLSL -> WebGL2 / Three.js Math Correspondence

- **UE4 Slate UVs & Vertex Color:** Decompiled Slate pixel shaders read `TEXCOORD_1.xy * TEXCOORD_1.zw` for texture UVs and `COLOR` for tint/opacity. `ui_slate.vert.glsl` preserves `v_Uv = uv` and `v_Color = color * u_TintColor` while transforming positions via `projectionMatrix * modelViewMatrix * vec4(position, 1.0)`.
- **Curve Atlas Aliasing:** Screen background materials (`MM_UI_Camp_Commu_BG`, `MM_UI_Camp_Missing_BG`, `MM_UI_Camp_Theurgia_BG`, `MM_UI_Community_BG`, `MM_UI_SaveLoad_BG`) share the stylized threshold + curve-gradient shader (`camp_bg_stylized.frag.glsl`), sampling `u_CurveAtlas`. `src/render/materials.ts` binds each material's per-screen `CA_*` curve texture parameter to both `u_<CA_Name>` and `u_CurveAtlas`.
- **Hero Capture & Post Passes:** `createPostPassMaterial` wires `MM_UI_CampCustomStencil` (`heroGaussMask`) and `MM_UI_P_Simple_Copy` (`heroBlur`) using exact `lookAdjust.heroCapture` values (`HeroGaussScale`, `HeroGaussHorizontal`, `HeroGaussVertical`, `HeroCaptureBgColor`, `HeroBlurPrev1Alpha`, `HeroBlurPrev1Offset`, `HeroBlurPrev2Alpha`, `HeroBlurPrev2Offset`).
- **Character Skinning & Outline:** `chara_toon.vert.glsl` and `chara_outline.vert.glsl` sample `boneTexture` (`bindMatrix` / `bindMatrixInverse`) for Three.js `SkinnedMesh`, keeping the UE spherical-normal offset (`u_SphereNormal_Toon`, `u_HeightOffset_SpN`, `u_CenterDepthOffset_SpN`, `u_DownwardVectorOffset_SpN`), two-step toon ramp (`u_ToonThreshold_TS`, `u_ToonSoftness_TS`, `u_ToonDarkness_TS`, `u_Toon2Softness_TS`), and `MB_CH_OlOpCamp` distance-lerped outline width (`u_LineWidthNear`, `u_LineWidthFar`, `u_LineWidthViewBias`, `u_LineWidthLightBias`).
