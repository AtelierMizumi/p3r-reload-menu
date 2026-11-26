# Comprehensive UX/UI, Rendering, Performance & Unintended Behavior Diagnostic Report

> **Date:** 2026-11-26  
> **Branch / Baseline:** `main` (`1be4f50`)  
> **Methodology:** `/diagnosing-bugs` Phases 1–3 (Automated Playwright + WebGL2 + Audio + Sub-State Diagnostic Suite across all 10 Camp Menu screens and 36 `menuGraph` sub-states; zero speculative edits applied during diagnosis).

---

## 1. Phase 1 Feedback Loop & Execution Summary

An automated headless diagnostic suite (`$P3R_EXTRACT_DIR/reports/diagnostics/run-ux-ui-diagnostics.mjs` + `capture-remaining-substates.mjs`) was built and executed against Vite dev (`1920x1080` DPR 1, `1920x1080` DPR 2 HiDPI, and `1920x920` letterboxed browser viewport) with `WebGL2RenderingContext`, `AudioContext`, network request, and `window` pointer instrumentation injected via `page.addInitScript`.

### Headline RED Signals Observed

| Probe | Target Invariant | Observed Value (RED) | Verdict |
|---|---|---|---|
| **GL Shader Recompile (`PERF-01`)** | `0` `compileShader` / `linkProgram` per steady-state idle frame | **`1.00` `compileShader` + `0.50` `linkProgram` EVERY IDLE FRAME** on `root`, `item`, `system` | **FAIL (P0)** |
| **GL VBO Churn (`PERF-02`)** | `0` `createBuffer`/`bufferData`/`deleteBuffer` per steady-state idle frame | **`6.0–7.5` `createBuffer` + `6.0–7.5` `bufferData` + `6.0` `deleteBuffer` EVERY FRAME** | **FAIL (P0)** |
| **Backbuffer & HiDPI Fill-Rate (`PERF-03`)** | `preserveDrawingBuffer: false` in realtime; capped internal RT/backbuffer resolution | `preserveDrawingBuffer: true`, `antialias: true`, **`3840x2160` backbuffer at `DPR=2`** (4x pixel fill-rate) | **FAIL (P1)** |
| **Duplicate GLB/Texture Loads (`LOAD-01`)** | Each character `.glb` fetched & parsed at most `1x` per session | `SK_PC0051_{BaseSkelton,C002,F000,H000}.glb` each fetched & parsed **`4x`**; `persona.list` bursts **`65`** cold asset requests on entry | **FAIL (P0)** |
| **Preload Hold Freeze & Input Lock (`UX-01`)** | Immediate loading feedback; no silent dropped navigation inputs | `persona.status` & `socialLink.list` freeze old screen >`470 ms` silently (`awaitingPreloadFor`); `keyLockFrame = 6` silently drops rapid navigation inputs | **FAIL (P1)** |
| **Playground Drawer Click/Right-Click Leak (`UX-02`)** | Interacting with `#p3r-playground-drawer` never affects underlying WebGL menu | `drawerPointerDownLeakedToWindow: true`; **right-clicking drawer cancelled `calendar.monthGrid` -> `root.idle`** | **FAIL (P0)** |
| **Realtime BGM & SFX (`AUDIO-01`)** | `bgmSourcesStarted >= 1` & `sfxSourcesStarted >= 1` after user gesture + navigation | `contextsCreated: 0`, `bufferSourcesStarted: 0`, `decodedBuffers: 0` | **FAIL (P1)** |
| **Item Silhouette Internal Detail (`SHADE-03`)** | Clear facial/eye/hand tonal separation inside Makoto silhouette on `item.list` | `70.35%` of pixels crushed into narrow dark band (`lum 15..40`), `0.15%` in `5..15` — solid dark blob | **FAIL (P1)** |
| **Dead Animation Tracks (`ANIM-04`)** | `0` unbound `PropertyBinding` tracks per character clip | `20+` `THREE.PropertyBinding: No target node found for track: Jnt_LF_Holster* / Jnt_*_Attach*` warnings evaluated every frame | **FAIL (P2)** |

---

## 2. Filed Bugs & Unintended Behaviors Catalog

### Domain A — Performance & WebGL Bottlenecks (~25 FPS on Zen Browser / Gecko)

#### `BUG-PERF-01` [P0] — Per-Frame GLSL Shader Compilation & Program Linking (`compileShader: 1/frame`, `linkProgram: 0.5/frame`)
- **Location:** [`src/render/compositor.ts`](../../src/render/compositor.ts) (`applyBlendState`, lines 130–139; `render`, lines 212–216).
- **Observed Symptom:** Even when standing completely idle on `root.idle`, `item.list`, or `system`, WebGL compiles and links shaders every single frame (`60` shader compiles + `30` program links per second at 60 Hz), stalling Gecko/Firefox's OpenGL/Vulkan ANGLE pipeline to ~25 FPS.
- **Minimised Trigger:** Render 2 consecutive frames on any compositor with at least one layer specifying `blendMode` (`applySceneBlendMode` unconditionally sets `material.needsUpdate = true`).
- **Ranked Falsifiable Hypotheses (Phase 3):**
  1. **H1 (Primary):** If unconditional `material.needsUpdate = true` inside `applyBlendState` increments `material.version` every frame, then gating `needsUpdate = true` strictly on actual state mutations (`material.blending !== spec.blending || material.transparent !== nextTransparent`) will drop idle `compileShader` and `linkProgram` to **`0.00/frame`**.
  2. **H2:** If `SpriteBatch.buildMeshes` creates fresh `MeshBasicMaterial` instances every frame without caching by `(texture, blendMode)`, then Three.js allocates new material IDs each frame; pooling materials per texture atlas will keep `useProgram` stable and `compileShader === 0`.
  3. **H3:** If `CharaStage` `syncManagedUniformsOnly` mutates shader defines or material properties during render, freezing material flags after initialization will eliminate remaining program checks.
- **Regression Seam:** Unit test on `applyBlendState` asserting `material.version` does not increment when called twice with identical `BlendStateSpec`, plus Playwright WebGL counter gate asserting `compileShader === 0 && linkProgram === 0` across 30 idle frames.

#### `BUG-PERF-02` [P0] — Per-Frame Geometry & GPU Buffer Churn (`6–7.5` VBO alloc/upload/delete every frame)
- **Location:** [`src/render/spr.ts`](../../src/render/spr.ts) (`buildMeshes`) and all 10 screen `render()` loops (e.g. [`src/screens/root/index.ts`](../../src/screens/root/index.ts) lines 990–1001, [`src/screens/equip/index.ts`](../../src/screens/equip/index.ts) lines 1983–1996).
- **Observed Symptom:** `clearSceneChildren(scene, true)` disposes every sprite batch VBO and `buildMeshes` allocates new `BufferGeometry` + `Float32Array` + `gl.createBuffer`/`gl.bufferData`/`gl.deleteBuffer` (`6–7.5x` per frame = `360–450` GPU buffer allocations/deletions per second), causing GC pauses and driver stalls.
- **Minimised Trigger:** Idle on `root.idle` for 10 frames with zero user input; `gl.createBuffer` increments by `60`.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** If `SpriteBatch` reuses persistent growable `Float32Array` vertex/UV/color buffers (`DynamicDrawUsage`, `setDrawRange`) per atlas texture instead of disposing and recreating `BufferGeometry` every frame, then `createBuffer` and `deleteBuffer` during idle will drop from `6/frame` to **`0/frame`**.
  2. **H2:** If overlay shards (`createPolygonGeometry` inside `render()` in `equip`, `stats`, `item`, `persona`, `system`) allocate fresh geometries per frame, pre-building shard meshes once at setup will remove the extra `1.5/frame` buffer allocations seen on `system` (`7.5` vs `6.0`).
  3. **H3:** Static text/UI layers that only change on cursor/state events can skip rebuilding when `(subStateId, cursor, animElapsed)` is settled.
- **Regression Seam:** Playwright WebGL probe asserting `createBuffer === 0 && deleteBuffer === 0` over 20 steady-state idle frames.

#### `BUG-PERF-03` [P1] — Forced `preserveDrawingBuffer: true` + Uncapped HiDPI `3840x2160` MSAA Backbuffer
- **Location:** [`src/app.ts`](../../src/app.ts) lines 65–91 & 166–170.
- **Observed Symptom:** In `realtime` mode on a `DPR=2` display (or fractional KDE scaling), the main WebGL2 backbuffer allocates at `3840x2160` with `antialias: true` and `preserveDrawingBuffer: true` (forcing full 33 MB MSAA resolve + copy every frame instead of zero-copy swapchain flip), even though internal compositor render targets run at `1920x1080`.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** If `preserveDrawingBuffer: true` is only enabled when `mode === 'deterministic'` (needed for `gl.readPixels` verification) and set to `false` in `realtime` mode (with `powerPreference: 'high-performance'`), Gecko/Linux swapchain latency will drop substantially.
  2. **H2:** If `currentDpr` in `realtime` mode is capped to `Math.min(window.devicePixelRatio || 1, 1.5)` (or matched to `1` since internal RTs are `1920x1080`), fragment fill-rate on HiDPI screens will drop by up to `4x` with zero loss of `1920x1080` RT sharpness.
  3. **H3:** Enabling `antialias: false` on the 2D blitting backbuffer (since 2D quads are pixel-aligned and 3D `CharaStage` renders into offscreen RTs) avoids redundant backbuffer MSAA resolve.
- **Regression Seam:** Unit/e2e check verifying `gl.getContextAttributes().preserveDrawingBuffer === false` in `realtime` mode and `true` in `?replay=` mode.

---

### Domain B — Asset Loading, Caching & Memory Architecture

#### `BUG-LOAD-01` [P0] — Per-Screen Isolated `gltfCache` / `textureCache` Re-Fetches & Re-Parses Makoto GLBs `4x`
- **Location:** [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 808–811 (`const gltfCache = new Map...` inside `createCharaStage`).
- **Observed Symptom:** `SK_PC0051_BaseSkelton.glb`, `SK_PC0051_C002.glb`, `SK_PC0051_F000.glb`, and `SK_PC0051_H000.glb` are each requested and parsed **4 separate times** in a single walkthrough (`root`, `skill`, `item`, `equip`, `stats`, `quest`, `socialLink`, `system` each instantiate separate `CharaStage` closures with private caches and separate `WebGLRenderTarget` allocations!). Visiting `persona.list` triggers a cold burst of **65 asset requests** at once.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** If `gltfCache` and `textureCache` (or a shared `CharacterAssetPool`) are hoisted to module level and shared across all `CharaStage` instances, duplicate `.glb` fetches/parses across screens will drop from `4x` to **`1x`**.
  2. **H2:** If a Service Worker (`Cache API` on user disk) caches immutable `/@p3r/*` responses alongside idle `requestIdleCallback` prefetching after `root.idle` mounts, repeat visits and screen transitions will complete in `< 10 ms` with `0` network round-trips.
  3. **H3:** Sharing one offscreen `CharaStage` render target pool across screens (instead of keeping 8 simultaneous `4 x 1920x1080` = 32 full-HD render targets allocated in VRAM!) will cut GPU VRAM usage by ~75%.
- **Regression Seam:** Playwright network probe walking all 10 screens and asserting `duplicateAssetRequests.length === 0`.

---

### Domain C — Character Shading, Outline & Silhouette Fidelity

#### `BUG-SHADE-01` [P1] — Non-Flat Gloss, Fresnel Rim & 3D Shading on `CaRtOp`, `CaBaOp` (Hands), and `CaFiOp` (Accessories)
- **Location:** [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 554–626 (`TOON_FRAGMENT_SHADER`).
- **Observed Symptom:**
  1. Hair (`MI_PC0051_H000_00_CaRtOp`) and jacket (`MI_PC0051_C002_00_CaRtOp`) show glowing blue-white 3D Fresnel rims (`uRimColor * fresnel * 0.12`, line 607) and directional shading (`rtShade = mix(1.0 - 0.38 * uRtShadowBlend, 1.0, litBand)`, line 603) instead of a flat transparent backdrop cutout (`ScreenAlignedUVs`) matching P3R.
  2. Hands (`MI_PC0051_C002_00_CaBaOp`, e.g. collar-pull / Evoker poses on `skill` & `equip`) exhibit a plastic/glossy cyan gradient across knuckles/palms due to soft `smoothstep` (`ToonSoftness_TS = 0.1`) + cyan `ShadowColor` + `uRimColor * fresnel * 0.04` (line 624).
  3. Accessories (`MI_PC0051_C002_02..06_CaFiOp`, `ModeSihouette: true` without `UseRenderTexture`) fall into `uIsFillOnly` (`uFillColor * celTint` + Fresnel, lines 614–624) instead of flat unlit `uFillColor`.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** If Fresnel rim (`fresnel * 0.12` / `0.04`) and `litBand` shading are removed from `CaRtOp` (`uIsSilhouette > 0.5`) and `CaFiOp` (`uIsFillOnly > 0.5`), hair, jacket, and cords/ribbons will become 100% flat graphic cutouts matching Reference Footage.
  2. **H2:** If `CaBaOp` skin/hand cel-band softness is tightened to a crisp step and `ShadowColorDesaturation` (`0.5` in `materials.ts`, currently ignored by `chara3d.ts`!) is applied to `uShadowColor`, the over-saturated cyan glossy gradient on Makoto's hands will flatten into P3R's crisp cel tone.
  3. **H3:** Look at `OlOpCamp` in [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 959–972: `uOutlineSign = -1` is paired with `side: THREE.FrontSide` (shrinking front-facing triangles inward instead of rendering `THREE.BackSide` extruded along `+normal` per ADR 0005!). Fixing inverted-hull winding + sign will restore crisp silhouette/finger outlines.
- **Regression Seam:** Shader AOV / pixel-gradient test on `CaRtOp` hair ROI asserting flat zero-Fresnel variance relative to `backdropTex`, plus unit test verifying `ShadowColorDesaturation` uniform binding.

#### `BUG-SHADE-02` [P1] — `PC0005` (Mitsuru Playground) Missing `CaRtOp` Backdrop Cutout & Oversized/Clipping `MP3Player` Prop
- **Location:** [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 998 (`isSilhouette`), [`data/measurements/playground-themes.json`](../../data/measurements/playground-themes.json), [`src/render/props.ts`](../../src/render/props.ts).
- **Observed Symptom:** In `letterbox-1920x920-playground.png` (`?mode=playground`), Mitsuru (`PC0005`, field costume `C351` rather than a Camp `CaRtOp` material) renders as opaque solid burgundy/cream with `Prop_MP3Player.glb` clipping enlarged across her chest/arm behind the `Root` menu text.
- **Ranked Falsifiable Hypotheses:**
  1. **H1:** `PC0005` field materials (`FuBaMk`/`FuHaMk`) lack `ModeSihouette + UseRenderTexture` switches; enabling optional Camp silhouette projection or tuning camera distance + `Prop_MP3Player` socket scale/offset in `playground-themes.json` will eliminate prop clipping.

#### `BUG-SHADE-03` [P1] — `item.list` Makoto Silhouette Crushed to Uniform Dark Blob (`minLum=0`, `70.35%` in `15..40`)
- **Location:** [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 579–591 & 672–674.
- **Observed Symptom:** On `item.list` (`000652`), both `uIsSilhouette` (hair/jacket) and `else` (face/eyes/hands) plus `OUTLINE_FRAGMENT_SHADER` compress RGB into linear `0.001..0.055`, obliterating eye, nose, collar, and finger contours into a single flat dark shape.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** If `uItemSilMode` preserves distinct 2-tone cobalt values between skin/eyes (`CaBaOp`/`CaEyOp`), hair/jacket (`CaRtOp`), and dark navy outlines (`OlOpCamp`), internal facial and hand features remain clearly legible inside the cobalt silhouette as in GT `000652.png`.

---

### Domain D — Animation Stutter, Transitions & Background Tab Clock

#### `BUG-ANIM-01` [P1] — Periodic ~1.3s–2.7s Idle Loop Discontinuity & Hard Unblended Clip Cuts
- **Location:** [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 264–280 (`menuFrameToAnimTimeSec`), 1534–1572 (`play`, `activeMixer.setTime`).
- **Observed Symptom:** `animJumpProbe` recorded periodic L1 pixel-diff spikes across `root.idle` (e.g. frames `143`, `173`, `178`, `258`). Clips have durations of `1.33s`, `2.0s`, `2.67s`, `4.0s`; `elapsedSec % timing.durationSec` hard-resets `activeMixer.setTime(0)` with zero pose crossfade, and `play()` calls `activeAction.stop(); reset(); play()` without `crossFadeFrom` when switching `entryAnim -> loopAnim` or changing screens.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** In `realtime` mode, driving `THREE.AnimationMixer.update(dt)` with `LoopRepeat` + short `crossFadeTo(nextAction, 0.18)` on `entryAnim -> loopAnim` and screen transitions (while keeping `setTime(menuFrameToAnimTimeSec(...))` strictly for `deterministic` replay mode!) will eliminate both loop wrap snaps and rough transition cuts.
  2. **H2:** Filtering out unbound `Jnt_LF_Holster*` / `Jnt_*_Attach*` tracks (`20+` missing-node warnings in `summary.json`) when caching clips eliminates wasted per-frame `PropertyBinding` lookups.

#### `BUG-ANIM-02` [P1] — Rubber-Banding on Low FPS / Screen Load & Frozen Animation in Background Tab
- **Location:** [`src/engine/clock.ts`](../../src/engine/clock.ts) lines 66–91 (`MAX_CATCHUP_STEPS = 4`, `accumulatorMs = 0`), [`src/render/chara3d.ts`](../../src/render/chara3d.ts) lines 1535–1545.
- **Observed Symptom:**
  1. When FPS drops (~25 FPS = `40 ms/frame`, `2.4` steps/tick) or spikes during asset load (`> 67 ms`), `clock.ts` alternates between `2`, `3`, and `4` integer frame steps and zeroes `accumulatorMs` whenever `steps === 4`, causing uneven time progression; meanwhile `play()` records `currentStartFrame` *before* `await loadGltfCached(...)`, so once the clip finishes loading `300 ms` later, `frame - currentStartFrame` jumps mid-animation!
  2. `requestAnimationFrame` is paused by browsers when the tab is hidden; on tab focus, `clampedDelta` caps at `4` frames (`66 ms`), so background time stops completely.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** Recording `currentStartFrame = clock.frame` *after* async preload resolves (or preloading clips during `screen.preload`) prevents mid-clip rubber-band jumps on screen entry.
  2. **H2:** Using continuous sub-frame `performance.now()` delta for visual animation in `realtime` mode (decoupled from discrete input-repeat frame ticks) makes motion smooth even at 25–45 FPS and naturally advances across background tabs if desired.

---

### Domain E — Realtime Audio Engine

#### `BUG-AUDIO-01` [P1] — Zero BGM or UI SFX Wired in Realtime Mode (`bufferSourcesStarted = 0`)
- **Location:** [`src/app.ts`](../../src/app.ts) lines 223–256, [`src/audio/engine.ts`](../../src/audio/engine.ts) lines 59–198.
- **Observed Symptom:** Decoded `.ogg` BGM tracks and UI SFX (`0000_Sys_Cursor.ogg`, `0001_ok_1.ogg`, `0002_cancel.ogg`) exist in `$P3R_EXTRACT_DIR/audio/` and R2, and `AudioEngine` implements `startBgm()` / `play()`, yet `audioDiag` recorded `0` `AudioContext` creations and `0` buffer sources started during realtime mouse/keyboard navigation because `app.ts` and the 10 screens never call `audio.startBgm(...)` or `audio.play(...)` outside `replay/api.ts`.
- **Ranked Falsifiable Hypotheses:**
  1. **H1 (Primary):** Wiring standard UI SFX cues (`cue.up`, `cue.down`, `cue.confirm` / `ok_1`, `cue.cancel`) at the central input/FSM dispatch seam in `src/app.ts` (when `mode === 'realtime'`) plus starting default Camp BGM on first user unlock (with a Mute/Volume toggle and `AudioContext.resume()` check) will immediately make `bgmSourcesStarted >= 1` and `sfxSourcesStarted > 0`.

---

### Domain F — UX/UI, Input Mapping, FSM Desync & Visual Layout Bugs Across All 36 Sub-States

#### `BUG-UX-01` [P0] — `#p3r-playground-drawer` Leaks `pointerdown`, `pointermove`, `wheel`, and Right-Click `contextmenu` to Underlying Canvas
- **Location:** [`src/engine/input.ts`](../../src/engine/input.ts) lines 283–318, [`src/playground/drawer.ts`](../../src/playground/drawer.ts) lines 107–110.
- **Observed Symptom:** Proven RED in `summary.json`: clicking `"Makoto Blue"` leaked `pointerdown` to `window`, and **right-clicking inside `#p3r-playground-drawer` cancelled `calendar.monthGrid` back to `root.idle`** (`drawerRightClickCancelledUnderlyingScreen: true`). Scrolling wheel over the drawer scrolls the menu behind it.
- **Hypothesis:** Ignoring pointer/wheel/contextmenu events in `input.ts` when `ev.target` is inside `#p3r-playground-drawer` (or `ev.target !== canvas`) completely isolates HTML UI overlays from the WebGL menu.

#### `BUG-UX-02` [P0] — `stats.characterDetail` Sub-States Unreachable via Standard FSM Actions & Contradictory Button Prompts (`ZL`/`ZR`/`L`/`R`)
- **Location:** [`src/screens/stats/index.ts`](../../src/screens/stats/index.ts) lines 2171–2235 vs `menuGraph` edges; visual evidence in `stats.characterDetail.png` & `stats.theurgy.png`.
- **Observed Symptom:**
  1. `menuGraph` defines `nextTab -> stats.theurgy`, `detail -> stats.personaDetail`, `right -> stats.socialStats`, `option -> stats.partyOrder`. However, `stats/index.ts` intercepts `nextTab`/`prevTab` to cycle party members (`Makoto -> Yukari`) and instead requires obscure `prevSubTab` (`[`/`X`), `nextSubTab` (`]`/`,`), and `bgToggle` (`K`) via manual `fsm.setState(...)`! Meanwhile the UI badges draw **`ZL THEURGY`** and **`PERSONA ZR`** (Switch labels instead of `_XSX`/`_Win64` dynamic glyphs!) and KeyHelp draws `(Y) Confirm`.
  2. Visual collisions on `stats.characterDetail`: `HP 395 395` and `SP 235 235` current/max numbers overlap; `NEXT EXP` is sliced in half by the white diagonal bar; Yukari's `Pierce` text is white-on-white illegible; `Whose stats do you want to view?` Guide text from `partyList` stays visible and collides behind the character's collar.

#### `BUG-UX-03` [P0] — `equip.detailCompare` Draws Compare Text Directly Over Unhidden `equip.itemList` Rows
- **Location:** [`src/screens/equip/index.ts`](../../src/screens/equip/index.ts) (`renderItemList(true, frame)`). Visual evidence: `equip.detailCompare.png`.
- **Observed Symptom:** Opening `(Y) Compare` overlays translucent navy `compareBgMat` without hiding `itemList` text/icons, causing `Makoto - Compare`, `Attack: 177 -> 177 (+0)`, and `Accuracy: 95 -> 95 (+0)` to collide directly on top of `Outenta Mitsuyo` and `Onimaru Kunitsuna`! Additionally, on `equip.partyList` & `equip.itemList`, a stray black `+` debug crosshair is drawn, `PARTY`/`NAVI` left badges are clipped on `partyList`, blue `E` overlaps `Outenta`, and `Whose equipment do you want to change?` collides white-on-white with Makoto's collar.

#### `BUG-UX-04` [P1] — `system.top` Menu Sprite Collisions (`TUTORIAL`/`CONFIG`, `LOAD DATA`/`SAVE DATA`) & Dead Sub-States (`tutorial`, `dictionary`, `loadData`, `saveData`)
- **Location:** [`src/screens/system/index.ts`](../../src/screens/system/index.ts). Visual evidence: `system.top.png`, `system.configDetail.png` (`tutorial`), `system.dictionary.png`, `system.rewind.png`, `system.returnToTitle.png`.
- **Observed Symptom:**
  1. On `system.top`, `TUTORIAL` overlaps the top half of `CONFIG`, and `LOAD DATA` overlaps directly onto `SAVE DATA`.
  2. `system.tutorial` and `system.dictionary` have no `(B) Confirm` action to view entries, and the `Guide` label collides directly into the prompt text (`Which [Guide]term do you want to view?`, `Go back [Guide]a little in time?` on `rewind`).
  3. Dispatching `open.loadData` or `open.saveData` stayed on `system.top` in `capture-remaining-substates`.
  4. On `system.rewind`, play time `030:03` overlaps the colon (`03003`), `NORMAL` triangle overlaps row 2, and slot dates show `9/7..9/9` while `Calendar` fixture is `1/9/2010`.

#### `BUG-UX-05` [P1] — `persona.status` Header Text Collision (`Tempera[Seiryu]ce`) & Empty `— NONE —` Skill Table
- **Location:** [`src/screens/persona/index.ts`](../../src/screens/persona/index.ts). Visual evidence: `persona.status_settled.png`.
- **Observed Symptom:** On `persona.status`, `Temperance` and `Seiryu` overlap horizontally at `(x ≈ 240..480, y ≈ 155)`, all 8 skill slots + `NEXT SKILL` display `— NONE —` for Lv 42 Seiryu, and pressing `option` (`Release`) on the equipped Persona fails silently with zero feedback.

#### `BUG-UX-06` [P1] — `socialLink.detail` Header & Bio Collisions (`S[L]OCIAL LIN[R]K`, `Mitsuru Kirijo` Over Portrait)
- **Location:** [`src/screens/sociallink/index.ts`](../../src/screens/sociallink/index.ts). Visual evidence: `socialLink.detail.png`.
- **Observed Symptom:** `< L` and `R >` tab badges render directly on top of the giant `SOCIAL LINK` header letters; `Mitsuru Kirijo` name heading collides with her right-side portrait border; Makoto's 3D head is cropped at the nose at top-center.

#### `BUG-UX-07` [P1] — `quest` & `calendar.jobInfo` State Bugs + Remaining Serif Fallback Fonts Across 4 Screens
- **Location:** [`src/screens/quest/index.ts`](../../src/screens/quest/index.ts), [`src/screens/calendar/index.ts`](../../src/screens/calendar/index.ts), [`src/screens/sociallink/index.ts`](../../src/screens/sociallink/index.ts), [`src/screens/system/index.ts`](../../src/screens/system/index.ts), [`src/engine/fsm.ts`](../../src/engine/fsm.ts).
- **Observed Symptom:**
  1. **Serif font regression:** `quest` (list, tasks, detail modal, missing persons), `calendar.jobInfo`, `socialLink.detail` descriptions, and `system` (`tutorial`, `dictionary`, `rewind`, `returnToTitle`) still render in Serif (`Times`/`Noto Serif`) instead of the geometric Sans-Serif Camp UI font!
  2. **`quest.detail` tab-loss bug:** Opening `quest.detail` from `quest.missingPersons` (Tab 2) displays Request #60's text instead of the Missing Person info, and pressing `Cancel` returns to `quest.requests` (Tab 1) (`afterCancelSubState: "quest.requests"` in `summary.json`) because `menuGraph` hardcodes `('quest.detail', 'cancel', 'quest.requests')`!
  3. **`calendar.jobInfo` month-reset bug:** Opening `calendar.jobInfo` jumps the background month display from `2010 / 1` (January) back to `2009 / 8` (August)!
  4. **`skill` Guide legibility & skipped `skillSelect` sub-state:** On `skill.partySelect` and `skill.targetSelect`, the first word of the Guide prompt (`"Whose"` / `"Which"`) renders in dark navy over the dark navy background (illegible), and `skill/index.ts` manages party-vs-skill-vs-target selection via internal state without exposing `skill.skillSelect` in `fsm`.

#### `BUG-UX-08` [P1] — PC Keyboard & Mouse Ergonomics Traps (`Q/E` Asymmetry, `Space` = Cancel, Mouse Jitter vs Gamepad/Keyboard, Non-Clickable KeyHelp Badges)
- **Location:** [`src/engine/input.ts`](../../src/engine/input.ts) lines 41–54 & 283–288, [`src/generated/input.ts`](../../src/generated/input.ts) lines 338–407.
- **Observed Symptom:**
  1. **`Q` vs `E` trap:** `Q` is aliased to `prevTab` (`L`), whereas `E` comes from UE's raw `PM_OPTION` (`option`), NOT `nextTab` (`R` requires `Tab` or `M`). Pressing `E` on `persona.list` unexpectedly opens `Release Persona` instead of switching tabs!
  2. **`SpaceBar` = Cancel trap:** Raw UE `PM_RR` maps `SpaceBar` to `cancel`; web users pressing `Space` to confirm accidentally exit the current screen.
  3. **Mouse micro-jitter steals focus & glyphs:** `onPointerMove` fires `setDevice('kbm')` and `onHover` even on `< 1 px` mouse sensor noise without movement threshold, overriding keyboard/gamepad cursor navigation and flashing `_XSX` -> `_Win64` glyphs.
  4. **KeyHelp badges (`(Y) Compare`, `(Y) Stats`, `(Y) Check Jobs`, `(+) Release`, `(A) Back`) have no mouse hit-regions:** Mouse-only users cannot trigger `detail` (`Y`) or `option` (`+`) actions without knowing hidden keyboard keys (`F` / `O` / `E`).
  5. **`item.targetSelect` dual-highlight confusion:** Both the right-hand item (`Life Stone`) and left-hand party target (`Makoto`) show bright active selection bars simultaneously with no dim state on the inactive pane.

---

## 3. Recommended Fix Waves (Ready for `/grill-with-docs` -> `/to-tickets`)

1. **Wave 1 — Engine & Performance Core (`P0`):**
   - Fix `applyBlendState` (`material.needsUpdate` only on diff) + dynamic reusable `SpriteBatch` VBOs + `preserveDrawingBuffer: false` in `realtime` + sensible HiDPI cap (`BUG-PERF-01..03`).
   - Hoist shared module-level `gltfCache`/`textureCache` + Service Worker disk `Cache API` for `/@p3r/*` + non-blocking preload spinner/indicator (`BUG-LOAD-01`, `BUG-UX-01` preload hold).
   - Guard `input.ts` pointer/wheel/contextmenu to `canvas` only (fixes `#p3r-playground-drawer` click/right-click leak) + add mouse movement deadzone + fix `Q/E` tab symmetry & clickable KeyHelp action pills (`BUG-UX-01`, `BUG-UX-08`).
2. **Wave 2 — Character Shader, Silhouette, Smooth Animation & Realtime Audio (`P1`):**
   - Flatten `CaRtOp` & `CaFiOp` (zero Fresnel rim, zero 3D `litBand`), apply `ShadowColorDesaturation` + crisp step on `CaBaOp` hands, fix `OlOpCamp` `BackSide` extrusion, and restore 2-tone internal detail on `item.list` silhouette (`BUG-SHADE-01..03`).
   - Switch `realtime` `CharaStage` to `AnimationMixer.update(dt)` with `0.15s–0.20s` `crossFadeTo` transitions, strip unbound `Holster`/`Attach` tracks, and set `startFrame` after clip load (`BUG-ANIM-01..02`).
   - Wire central realtime UI SFX (`cursor`, `confirm`, `cancel`) + Camp BGM playback with Mute/Volume control (`BUG-AUDIO-01`).
3. **Wave 3 — Sub-State UX/UI Layout, Typography & FSM Parity Across All 10 Screens (`P0/P1`):**
   - Sweep remaining Serif fallbacks to Camp Sans (`quest`, `calendar.jobInfo`, `socialLink.detail`, `system`).
   - Fix `equip.detailCompare` overlap, `stats.characterDetail` FSM/prompt mismatch & text overlaps, `system.top` item overlap & `Guide` collisions, `persona.status` header overlap & skill list, `socialLink.detail` `< L / R >` & bio header overlap, `quest.detail` Missing Persons return-tab & content, and `calendar.jobInfo` month reset (`BUG-UX-02..07`).
