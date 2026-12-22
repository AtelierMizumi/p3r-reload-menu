# 0007 — Realtime zero-churn 1080p rendering, persistent Service Worker disk cache, continuous animation, osu!-style audio ducking, and Desktop PC Binding

- **Status:** Accepted (owner-approved via `/grill-with-docs` Rounds 1–2 on 2026-11-26).

## Context

Sharing one integer-stepped 60 fps clock, per-screen `CharaStage` asset caches, `preserveDrawingBuffer: true` HiDPI backbuffers (`3840x2160` at DPR 2), per-frame `material.needsUpdate` / VBO recreation, and raw Unreal Engine debug bindings (`SpaceBar = cancel`, `E = option`, controller glyph indices `0..25` on `_Win64`) across both verification and live play caused ~25 FPS stalls on Gecko/Zen Browser, 4x duplicate `.glb` fetches, ~2s animation loop pops, silent audio, and counter-intuitive PC/mouse navigation.

## Decision

1. **Dual-Mode Execution Split:** Keep **Deterministic Replay** (`?replay=`) strictly locked to integer 60 fps steps, `setTime` animation sampling, and `preserveDrawingBuffer: true` so Gates G1–G6 remain bit-reproducible. Run **Realtime Mode** (`/` and `/?mode=playground`) on continuous `performance.now()` delta time with `AnimationMixer.update(dt)`, `0.15s–0.20s` `crossFadeTo` clip blending, stripped dead bone tracks, `preserveDrawingBuffer: false`, and native `1920x1080` (`DPR = 1`) internal rendering with zero steady-state shader recompiles or VBO allocations.
2. **Shared Memory Pool & Two-Bucket Service Worker Disk Cache:** Share one module-level `CharacterAssetPool` across all screens so each `.glb` and texture is fetched and parsed once in RAM. Register a Service Worker using two persistent `Cache API` buckets on user disk: `p3r-immutable-assets-v1` for `/@p3r/*` (survives code deploys) and `p3r-app-shell-<hash>` for static JS/HTML/CSS, paired with `requestIdleCallback` background prefetching and a `> 120 ms` P3R loading indicator on cold visits.
3. **Desktop PC Binding, True `_Win64` Keycap Glyphs & Canvas Input Isolation (Deviation D5):** Align desktop controls to Persona 3 Reload Steam PC conventions (`Enter`/`Space` confirm, `Escape`/`Backspace`/Right-Click cancel, `Q`/`E` `prevTab`/`nextTab`, `F` `detail`, `R` `option`, `Z`/`C` `prevSubTab`/`nextSubTab`, `V` `bgToggle`, `W/A/S/D` or Arrows), map `_Win64` KeyHelp prompts to the actual keyboard/mouse keycap sprite indices inside `SPR_UI_Keyhelp_Camp_Button_Win64`, make all KeyHelp and tab badges clickable by mouse, enforce a `>= 4 px` pointer deadzone, and filter pointer/wheel/contextmenu events strictly to `<canvas>` so HTML overlays (`#p3r-playground-drawer`) never leak events.
4. **Live Audio & `osu!lazer`-Style Focus Ducking:** Start `bgm_045` and extracted UI SFX automatically upon first user gesture (`Master 80% / BGM 60% / SE 85%` defaults), apply smooth ease-in-out `GainNode` + gentle low-pass ducking (~`300–350 ms`) when the window/tab loses focus instead of hard-cutting playback, and expose granular percentage & mute controls in `System -> Config -> Sound Settings` (`localStorage`-persisted) plus a quick Mute toggle in Playground.

## Amendment (2026-12-23)

Decision 1 no longer describes how the character moves in realtime mode. A second clock (`AnimationMixer.update(dt)`), looping one-shot clips and `crossFadeTo` made Makoto snap back and jump to an earlier part of a clip. Now both modes take the pose from the menu's own time, which in realtime includes the fraction of a frame; one-shot clips stop on their last pose, and a clip lasts `durationSec * 60` menu frames. Replay stays on whole frames.
