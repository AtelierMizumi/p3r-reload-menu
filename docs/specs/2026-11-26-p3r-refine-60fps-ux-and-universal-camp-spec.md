# Spec — P3R Camp Menu 60 FPS Zero-Churn Engine, Flat Graphic Shader, Universal `F_camp` Character Converter, osu!-Audio & 36-SubState UX Polish

> **Date:** 2026-11-26 · **Owner:** thuanc177 · **Status:** Approved via `/diagnosing-bugs` + `/grill-with-docs` (Q1–Q12)  
> **Companion Docs:** [Diagnostic Bug Report](../reports/2026-11-26-ux-ui-diagnostic-report.md) · [GLOSSARY.md](../../GLOSSARY.md) · [ADR 0007](../adr/0007-realtime-zero-churn-disk-cache-and-ergonomics.md) · [ADR 0008](../adr/0008-flat-graphic-camp-materials.md)

---

## 1. Objectives & Hard Acceptance Criteria

Deliver a complete, production-ready refinement of `p3r-reload-menu` on `main` and deploy live to `https://p3r-menu.minhthuan.dev/` while keeping all Clean-Room and Provenance Gates (`G0–G6`, `pnpm test:gates`) intact:

1. **60 FPS Zero-Churn Rendering (Zen Browser / Gecko & Chromium):**
   - `gl.compileShader === 0` and `gl.linkProgram === 0` per steady-state idle frame across all 10 screens (down from `1.0` / `0.5` per frame).
   - `gl.createBuffer === 0` and `gl.deleteBuffer === 0` per steady-state idle frame (down from `6.0–7.5` per frame).
   - `preserveDrawingBuffer: false` and internal `DPR = 1` (`1920x1080`) in **Realtime Mode** (`/` and `/?mode=playground`); `preserveDrawingBuffer: true` preserved exclusively in **Deterministic Replay** (`?replay=`).
2. **Instant Screen Transitions & Persistent Disk Caching:**
   - Module-level shared `CharacterAssetPool` (`gltfCache` + `textureCache`) so `SK_PC0051_*.glb` and character textures are fetched and parsed **at most once (`1x`)** per session (`0` duplicate asset requests).
   - Service Worker (`public/sw.js`) persisting `/@p3r/*` into `p3r-immutable-assets-v1` on user disk and static bundles into `p3r-app-shell-<version>`, paired with `requestIdleCallback` background prefetching after `Root` mounts and a P3R-styled `LOADING...` indicator only if a cold preload exceeds `120 ms`.
3. **100% Flat Graphic Camp Shading (`ADR 0008`) & Universal `F_camp(PC000x)` Character Converter:**
   - Zero Fresnel rim (`0.0`) and zero 3D directional `N·L` gloss on `CaRtOp` (hair/jacket) and `CaFiOp` (accessories/cords/ribbons).
   - Crisp hard-stepped 2-tone cel with `ShadowColorDesaturation` (`0.5`) and zero Fresnel on `CaBaOp` (face/hands — eliminating glossy cyan hands on `Skill`/`Equip`).
   - Verified outward inverted-hull outline extrusion on `OlOpCamp`.
   - Three-tier cobalt luminance separation on `Item Silhouette` (`backdrop > face/hands/eyes > hair/jacket/outlines`) so Makoto's facial features and fingers are clearly legible on `item.list`.
   - **Universal `F_camp` Converter** applied to `PC0005` (Mitsuru) in `?mode=playground` (and architected generically for any `PC0002..PC0010` `BaseSkelton` model): hair & dark costume regions (`L < 0.42`, low `S`) -> `CaRtOp` theme-tinted backdrop cutout; face/skin & white blouse (`L >= 0.58`, `S < 0.22`) -> bleached `#FFFFFF` `CaBaOp` preserving dark line-art; saturated accents (`S >= 0.25`) -> flat `CaFiOp`; full-saturation `CaEyOp` iris; limb-length-preserving animation retargeting + bounds-scaled prop sockets (`Prop_Headphones`, `Prop_MP3Player` with zero chest clipping).
4. **Smooth Realtime Animation (`ADR 0007`):**
   - **Realtime Mode** drives `AnimationMixer.update(dt)` from continuous `performance.now()` delta, blends clip changes (`entryAnim -> loopAnim` and screen switches) with `0.15s–0.20s` `crossFadeTo`, sets `startFrame` *after* async clip load resolves (zero rubber-banding), strips unbound `Jnt_LF_Holster*` / `Jnt_*_Attach*` tracks (`0` `PropertyBinding` warnings), and resumes cleanly across background tabs.
   - **Deterministic Replay** (`?replay=`) retains exact integer frame `setTime(menuFrameToAnimTimeSec(...))` so timing/visual gates do not drift.
5. **Live Camp Audio + `osu!lazer`-Style Smooth Focus Ducking:**
   - Unlock and start `bgm_045` loop + UI SFX (`0000_Sys_Cursor`, `0001_ok_1`, `0002_cancel`, `0012_equiped`, `0016_persona_change`, ...) on first user gesture in **Realtime Mode**.
   - On `window.blur` / `document.visibilitychange` (`hidden`), smoothly ease BGM gain down (e.g. to `25%` over `~320 ms` with gentle low-pass muffling at `~900 Hz`) and ease back up to `100%` + `20 kHz` over `~280 ms` on focus — just like `osu!lazer`.
   - Wire `System -> Config -> Sound Settings` (`Master Volume` default `80%`, `BGM Volume` default `60%`, `SE Volume` default `85%`, `BGM Mute`, `Unfocused Ducking %`) persisted in `localStorage`, plus a quick Mute toggle in `#p3r-playground-drawer`.
6. **Desktop PC Keybinds, Real `_Win64` Keycap Glyphs & All-36-SubState UX Completion:**
   - Desktop PC bindings: `W/A/S/D` or `Arrows` move; `Enter`/`Space`/Left-Click confirm; `Escape`/`Backspace`/Right-Click cancel; `Q`/`E` `prevTab`/`nextTab`; `F` `detail` (keep `O`); `R` `option` (keep `Tab` fallback where non-conflicting); `Z`/`C` `prevSubTab`/`nextSubTab` (keep `[`/`]`); `V` `bgToggle` (keep `K`). Remove `SpaceBar -> cancel` and `E -> option` traps in **Realtime Mode**.
   - Map `SPR_UI_Keyhelp_Camp_Button_Win64` to its real keyboard/mouse keycap sprite frames inside `T_UI_Keyhelp_Camp_Button_00_texture.png` when `device === 'kbm'`, add mouse click hit-regions to all KeyHelp & header tab badges, enforce a `>= 4 px` pointer movement deadzone, and block pointer/wheel/contextmenu events originating outside `<canvas>` (`#p3r-playground-drawer` isolation).
   - Fix all visual/layout/font/FSM defects across all 36 sub-states cataloged in `BUG-UX-02..08` (`equip.detailCompare`, `stats.characterDetail`/`theurgy`/`personaDetail`/`socialStats`/`partyOrder`, `system.top`/`tutorial`/`dictionary`/`loadData`/`saveData`/`rewind`/`returnToTitle`, `persona.status`/`releaseConfirm`, `socialLink.detail`, `quest.requests`/`missingPersons`/`detail`, `calendar.jobInfo`, `skill` 3-step flow & `item` live healing in Realtime Mode, zero remaining Serif fallback fonts).
7. **Automated Diagnostic Gate & Video QA Exporter:**
   - Add `e2e/diagnostics.spec.ts` (`pnpm test:diag`) asserting all quantitative invariants above (`0` idle `compileShader`, `0` idle `createBuffer`, `0` duplicate `.glb` fetches, `0` Playground drawer pointer/right-click leaks, `>= 1` active AudioBufferSourceNode after user gesture).
   - Add `scripts/record-debug-video.mjs` outputting a `1920x1080` walkthrough video (`$P3R_EXTRACT_DIR/reports/diagnostics/debug-walkthrough.webm`) with optional telemetry HUD for multimodal video inspection.

---

## 2. Wave Execution Architecture (Optimized for Minimal Context & High Prompt Cache)

All numeric/color constants outside `{-1, 0, 1, 2, 3, 4}` in `src/**/*.ts` MUST live in `data/measurements/*.json` followed by `pnpm gen` (`ADR 0003`). Custom helper GLSL stays inline in `.ts` files (`shader-provenance` gate).

### Wave 1 — Engine 60 FPS, Shared Pool + SW Disk Cache, Desktop Input & KeyHelp (`P0`)
- **Files:** `src/render/compositor.ts`, `src/render/spr.ts`, `src/app.ts`, `src/render/chara3d.ts` (pool hoisting), `public/sw.js` + registration in `src/main.ts`, `src/engine/input.ts`, `src/screens/shared/keyhelp.ts`, `data/measurements/*` (keycap sprite indices, deadzone, loading indicator).
- **Deliverables:**
  1. `applyBlendState` mutates `material.needsUpdate = true` **only** when blend/stencil/transparent properties actually differ.
  2. `SpriteBatch` reuses persistent per-texture dynamic `BufferGeometry` + `MeshBasicMaterial` pools (`DynamicDrawUsage`, `setDrawRange`) instead of disposing/recreating VBOs every frame; pre-build static shard geometries outside `render()`.
  3. `createWebGL2Renderer` sets `preserveDrawingBuffer: mode === 'deterministic'`, `powerPreference: 'high-performance'`, and `currentDpr = 1` in `Realtime Mode`.
  4. Hoist `gltfCache` & `textureCache` into a module-level `CharacterAssetPool`; add `public/sw.js` (`p3r-immutable-assets-v1` + `p3r-app-shell-<ver>`) + `requestIdleCallback` screen asset prefetcher + `> 120 ms` loading badge.
  5. Guard `input.ts` pointer/wheel/contextmenu to `ev.target === canvas`, add `4 px` pointer move deadzone, apply Desktop PC keybinds (`Q/E`, `Enter/Space`, `Esc/Backspace`, `F`, `R`, `Z/C`, `V`), map true `_Win64` keycap sprites in `keyhelp.ts`, and register clickable hit-regions for KeyHelp prompts.
- **Gate:** Unit tests + `e2e/diagnostics.spec.ts` WebGL/Load/Pointer assertions GREEN.

### Wave 2 — Flat Graphic Shader, Universal `F_camp` Converter, Smooth Anim & `osu!`-Audio (`P1`)
- **Files:** `src/render/chara3d.ts`, `src/render/props.ts`, `data/measurements/playground-themes.json`, `data/measurements/item-layout.json`, `src/audio/engine.ts`, `src/app.ts`.
- **Deliverables:**
  1. Rewrite `TOON_FRAGMENT_SHADER` & `OUTLINE_FRAGMENT_SHADER` per **ADR 0008** (zero Fresnel, flat `CaRtOp` backdrop + 2D gradation, flat unlit `CaFiOp`, crisp desaturated 2-tone `CaBaOp`, outward `BackSide` `OlOpCamp`, 3-tier `Item Silhouette`).
  2. Implement universal **`uCampConvertMode` (`F_camp`)** shader + skeleton retargeting & bounds-scaled prop sockets so `PC0005` Mitsuru (and any `BaseSkelton` `PC000x` character) renders in authentic P3R Camp style (stark white skin/blouse with preserved ink line-art, `CaRtOp` translucent crimson backdrop hair & dark vest/skirt, flat crimson ribbon, vibrant crimson eyes, zero prop clipping).
  3. Split `CharaStage` animation update: `Realtime Mode` uses `AnimationMixer.update(dt)` + `crossFadeTo` (`0.16s`), sets `startFrame` post-load, and filters unbound `Holster`/`Attach` tracks on clip load.
  4. Upgrade `src/audio/engine.ts` with `Master` / `BGM` / `SE` `GainNode` graph + `BiquadFilterNode` low-pass focus ducking (`osu!lazer` ease-in-out on `blur`/`focus`/`visibilitychange`), wire `bgm_045` + UI SFX into `src/app.ts` (`Realtime Mode`), and add Playground quick Mute button.
- **Gate:** Unit tests (`chara3d`, `props`, `audio`) + visual check of `root`, `item`, `equip`, and `playground` (`PC0005` `F_camp`) GREEN.

### Wave 3 — All-36-SubState UX/UI, Font Sweep & FSM Parity (Parallelizable by Screen Group)
- **Group 3A (`equip`, `skill`, `item`):**
  - `equip`: Hide `itemList` rows while `detailCompare` modal is open; remove stray `+` crosshair; fix `PARTY`/`NAVI` badge clipping on `partyList`, `E` badge offset, and `Guide` contrast over Makoto's collar.
  - `skill` & `item`: Fix dark-navy-on-navy `Whose`/`Which` Guide contrast; complete 3-step `partySelect -> skillSelect -> targetSelect` with live HP/SP recovery in `Realtime Mode` (and live HP/SP item usage + dimmed inactive pane on `item.targetSelect`).
- **Group 3B (`stats`, `persona`):**
  - `stats`: Align `characterDetail` actions with `menuGraph` + clickable dynamic `_XSX`/`_Win64` badges (`Up/Down` party member, `Q/E` `L/R` `characterDetail <-> socialStats`, `Z/C` `LT/RT` `theurgy` & `personaDetail`); fix `HP 395/395` & `SP 235/235` spacing, `NEXT EXP` clipping, `Pierce` contrast, and hide stale `partyList` Guide text.
  - `persona`: Fix `Temperance` vs `Seiryu` header collision on `persona.status`; populate fallback skills from extracted Persona learnset data when fixture `skills` array is empty; show visual/SFX shake feedback when attempting `Release` on equipped Persona.
- **Group 3C (`system`, `quest`, `calendar`, `sociallink`):**
  - Replace all remaining Serif fonts with Camp Sans across `quest`, `calendar.jobInfo`, `socialLink.detail`, and `system`.
  - `system`: Fix `TUTORIAL`/`CONFIG` and `LOAD DATA`/`SAVE DATA` sprite Y-positions on `system.top`; fix `Guide` text collisions; add entry reading modal for `tutorial` & `dictionary`; fix `loadData`/`saveData` entry & slot confirmation dialogs (`Deviation D3`); align `rewind` dates to `1/2010`, fix `030:03` colon spacing & `NORMAL` badge overlap; wire `Sound Settings` sliders to `AudioEngine` + `localStorage`.
  - `quest`: Preserve active tab (`requests` vs `missingPersons`) when opening & cancelling `quest.detail`, render Missing Person details properly on Tab 2, fix selected title contrast, and verify `Sort` (`Z`/`C`).
  - `calendar`: Preserve `monthIndex` (`2010/1`) when opening `calendar.jobInfo`.
  - `socialLink`: Reposition `< L` / `R >` clear of `SOCIAL LINK` title, fix `Mitsuru Kirijo` bio header overlap, and adjust Makoto framing on `socialLink.detail`.

### Wave 4 — Diagnostics Gate, Video Walkthrough Exporter, Full Verification & Live Cloudflare Deploy
1. Run `pnpm gen && pnpm exec tsc --noEmit && pnpm test && pnpm test:gates && pnpm build && uv run --project pipeline pytest`.
2. Run `pnpm test:diag` (`e2e/diagnostics.spec.ts`) + `node scripts/record-debug-video.mjs` and inspect key sub-state renders via `read_file`.
3. Deploy live (with `CI=1 < /dev/null`, NEVER `git push`):
   `CI=1 node scripts/upload-r2-assets.mjs < /dev/null && CI=1 pnpm run deploy < /dev/null && node scripts/verify-cloudflare-live.mjs https://p3r-menu.minhthuan.dev/ && node scripts/capture-playground.mjs https://p3r-menu.minhthuan.dev`
4. Update `docs/reports/AFK-MORNING-REPORT.md` and commit cleanly on `main`.
