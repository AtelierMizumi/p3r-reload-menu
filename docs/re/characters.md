# 3D Characters, Personas, Camera & Scene Capture Pipeline

Documentation of the UE4.27 Camp Menu 3D character/Persona stage (`src/render/chara3d.ts`), verified directly against raw extracted JSONs (`BP_CampCharaModel.json`, `ABP_PC0051.json`, `BP_Camp_Scene_Capture.json`, `DT_CampCameraTable.json`, `DT_CampParamCommon.json`, `PersonaListLayoutDataAsset.json`, `PersonaStatusLayoutDataAsset.json`, `WBP_CampCustomStensilRendring.json`) and extracted `.glb` / `.mesh.json` / `.anim.json` files under `$P3R_EXTRACT_DIR/raw/`.

## 1. Master-Pose Character Assembly (`BP_CampCharaModel`)

All Camp player models (`PC0001`–`PC0010` and `PC0051`) share the `SKEL_Human` skeleton and follow `BP_CampCharaModel_C`:

- **Master skeleton (`CharacterMesh0`):** `SK_<id>_BaseSkelton` (for `PC0051`: `417` bones, `8` verts, `4` tris, material `MI_CH_Hide` hidden at runtime, `BoundsScale = 200.0`).
- **Attached part meshes (`SetMasterPoseComponent(Mesh, false)`):**
  - `CostumeMesh`: `SK_PC0051_C002` (`19,762` verts, `25,746` tris, `166` bones, `9` material slots: `CaRtOp`, `CaBaOp`, `OlOpCamp`, `CaFiOp` ×5, `CaFiOpTxRs`), or `C002`/`C006`/`C001` on `PC0001`–`PC0010`.
  - `FaceMesh`: `SK_PC0051_F000` (`3,691` verts, `5,622` tris, `89` bones, `3` material slots: `CaEyOp`, `OlOpCamp`, `CaBaOp`).
  - `HairMesh`: `SK_PC0051_H000` (`1,717` verts, `2,061` tris, `68` bones, `2` material slots: `CaRtOp`, `CaBaOp`).
- Every bone in every part mesh (`C001`/`C002`/`C006`, `F000`, `H000`) across all 11 player characters (`PC0001`–`PC0010`, `PC0051`) is a strict subset of its `BaseSkelton` bones. `chara3d.ts` loads the GLBs via `GLTFLoader`, clones via `SkeletonUtils.clone`, and rebinds each part's `THREE.Skeleton` to the master `BaseSkelton` bone instances.
- All mesh and animation URLs load exclusively from `/@p3r/raw/` (`generated.characters`).

## 2. Personas (`PS*`)

`generated.characters.personas` covers all `22` extracted Persona blueprints (`BP_UIPs*.json`), mapping each `PSxxxx` ID to its `Ps*` model code, `SK_Ps*` skeletal mesh(es), `AM_BtlPs*` montage, and `A_Ps*` battle idle sequences (`30` fps). `PS0064` (Orpheus) includes both `SK_Ps1001_010` and `SK_Ps1001_015`.

## 3. Animations (`30` fps source → `60` fps menu clock)

- `PC0051` has `26` `A_PC0051_UIA*` Camp sequences (`2,779` tracks on `SKEL_Human`), `PC0001`–`PC0010` have `1`–`9` sequences, and each Persona has `3` animation assets (`AM_BtlPs*`, `BTL0001_BASE_Idle`, `BTL0009_BASE_MagicIdle`).
- Source sequences are authored at `30` fps with `durationSec = (numFrames - 1) / framesPerSecond` (e.g. `A_PC0051_UIA0002_BASE_CampTopLoop` has `201` frames = `6.6666665` s).
- `menuFrameToAnimTimeSec(menuFrame, startFrame, animDef)` converts elapsed `60` fps menu frames (`meta.fps`) to seconds (`(menuFrame - startFrame) / 60`) and drives `THREE.AnimationMixer.setTime(...)` deterministically.

## 4. Camera, Coordinate Mapping & `lookAdjust`

- **`BP_Camp_Scene_Capture` (`generated.camera.sceneCapture`):**
  - `FOVAngle = 37.35°`, `OrthoWidth = 1920.0`, `PrimitiveRenderMode = PRM_UseShowOnlyList`, `CaptureSource = SCS_FinalToneCurveHDR`, `AtlSceneCaptureMode = ASCM_WriteSceneAlpha`.
  - Default UE post-processing disabled (`BloomIntensity = 0`, `AmbientOcclusionIntensity = 0`, `VignetteIntensity = 0`, `MotionBlurAmount = 0`, `ToneCurveAmount = 0`, `AutoExposureBias = 0`).
- **`DT_CampCameraTable` (`generated.camera.rows`):** Per-screen `CameraPos`, `CameraRot`, `CharaPos`, `CharaRot` offsets (`Top`, `Skill`, `Item`, `Equip`, `Persona`, `Status`, `Quest`, `Commu`, `Calender`, `System`) converted from UE cm (`X = lateral`, `Y = depth`, `Z = up`) to Three.js glTF meters (`x = X/100`, `y = Z/100`, `z = -Y/100`).
- **`ModelCaptureLayoutDataAsset` (`generated.camera.personaCapture`):** `list` and `status` tables (`464` entries indexed by numeric Persona ID, e.g. `PS0094` → `94`), specifying `Fov` (`45°`), `Location` (`X = depth`, `Y = lateral`, `Z = vertical` in cm), `Rotation`, and `Environment` light/shadow/rim color parameters.
- **`DT_CampParamCommon` (`generated.lookAdjust`):** Screen-specific `lightVecOffsets` (`LightVecOfs*`) and `dof` fill colors (`Edit_*_FillColor`).

## 5. Scene Capture & Post-Processing Chain

`createCharaStage` implements the 3-pass offscreen pipeline returning a `THREE.Texture`:

1. **`RT_UI_CampSceneCapture2D` (`captureTarget`):** `1920×1080` RGBA8 target cleared to `HeroCaptureBgColor` (`#002A6C`, alpha `0`). Character/Persona toon (`CaBaOp`, `CaEyOp`, `CaFiOp*`, `CaRtOp` silhouette-rim, `FuBaMk*`, `SiBaMkPs`) and outline (`OlOpCamp`, `OlMk`) shaders output opaque alpha `1.0` for `ASCM_WriteSceneAlpha` coverage.
2. **`HeroGaussMask` (`gaussMaskTarget`):** Softens the silhouette mask (`HeroGaussType = EUIGaussType::VeryWeak1`, `HeroGaussHorizontal = 128`, `HeroGaussVertical = 128`, `HeroGaussScale = 1.0`).
3. **`HeroBlur` (`outputTarget`):** Composites two horizontally offset ghost copies behind the main character (`HeroBlurPrev1Offset = 150.0` px @ `Alpha = 128/255`, `HeroBlurPrev2Offset = 300.0` px @ `Alpha = 64/255`) and returns `outputTarget.texture`.
