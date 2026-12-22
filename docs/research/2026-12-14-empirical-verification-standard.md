# Empirical Verification & Measurement Standard (4 Pillars)

> Established 2026-12-14 to eliminate Goodhart's Law ("green tests, broken experience") across audio loudness, transition pacing, visual parity, and spatial topology.

## 1. Why Legacy Gates Missed Real User Bugs

1. **Audio**: `p3r verify audio` checks normalized cross-correlation (NCC) on offline ground-truth waveforms, which is 100% scale-invariant and never measures actual runtime loudness or Web Audio gain. Meanwhile, `e2e/diagnostics.spec.ts` only checked `bufferSourcesStarted >= 1` (BGM alone passed) and never tested mouse hover or mouse click SFX.
2. **Transition Pacing**: `e2e/checkpoints.spec.ts` uses a deterministic virtual clock (`clock.step(1)`), while `e2e/perf.spec.ts` logged `meanMs = 340.43 ms` and `maxMs = 1783.3 ms` to JSON without asserting any frame-time or wall-clock threshold. Furthermore, `clock.ts` (`MAX_CATCHUP_STEPS = 4`, resetting `accumulatorMs = 0`) turned GPU stalls into slow-motion animation.
3. **Transition Topology**: `p3r verify timing` only checks the first frame where MAE >= 2.2. Scalar curve fitting (`partyGone`, `SKILL tag`) on `close` wipe accepted a single-blob `Wipe_In_Mask_B` instead of the game's two opposite-corner bubbles (`f798..f813`, 250 ms).
4. **Stats ROI**: `data/parity-regions.json` covered 8 regions on `root` and **0** on `stats`, allowing `NoColorSpace` double-gamma washout on `T_UI_Camp_Status_Character_Glass_0001.png`, missing `Jnt_R_*` upper fingers, and hand shading/outline regressions (`f2090`) to ship unnoticed.

## 2. The 4 Empirical Measurement Pillars

### Pillar 1 — Short-Transient Psychoacoustic Audio DSP (`p3r verify audio-loudness` + `e2e/audio-interaction.spec.ts`)
- **Primary sources**: ITU-R BS.1770-4 Annex 1 (K-weighting), IEC 61672-1 (A-weighting), Sony ASWG-R001 (`-1.0 dBTP` ceiling, short-SFX active-window fallback), ISO 532-1 (2–5 kHz ear-canal sensitivity).
- **Rule**: Never normalize sub-400 ms UI SFX by whole-file or looped Integrated LUFS (silence tails dilute `0000_Sys_Cursor` by >10 dB). Measure directly on decoded 48 kHz `.ogg` assets using **max 50 ms sliding K-weighted loudness (`K_50ms`)**, **max 100 ms A-weighted (`A_100ms`)**, **2–5 kHz bandpass energy**, and **4x oversampled True Peak (`<= -1.5 dBTP`)**.
- **Role-tiered targets (at pre-fader unit bus)**:
  - Hover / Cursor (`0000_Sys_Cursor`, `0507_Sys_Mail_Cursor`, `0601_Shop_Cursor_Weapon`, `0607_Velvet_Tarot_Cursor`, `0019_A_Event_Choices_Cursor`): `Eff_K50` in `[-27.0, -25.0] LUFS`, `Eff_2_5kHz <= -33.0 dB`, plus cursor choke (`>= 35 ms`).
  - Standard UI Action (`ok_1`, `ok_2`, `cancel`, `page`, `Sys_Configue_Switch`, `camp_open`, `camp_close`): `Eff_K50` in `[-24.5, -21.5] LUFS`.
  - Alert / Heavy (`error`, `equiped`, `persona_change`, etc.): `Eff_K50` in `[-24.5, -20.5] LUFS` (eliminating +14.6 dB spikes like raw `0012_equiped.ogg`).
- **E2E Interaction Hook**: Wrap `AudioBufferSourceNode.prototype.start` in Playwright to verify mouse hover across items triggers `0000_Sys_Cursor` once per item change, Root click triggers `0001_ok_1` once, and cancel triggers `0002_cancel` once.

### Pillar 2 — Real Wall-Clock Pacing, CDP & LoAF (`e2e/perf.spec.ts`)
- **Primary sources**: W3C Long Animation Frames API (`PerformanceObserver('long-animation-frame')`), Chrome DevTools Protocol, Khronos WebGL2.
- **Rule**: Run real-clock performance tests with hardware GPU (`--use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist --disable-renderer-backgrounding`), verify renderer is not SwiftShader/llvmpipe, and assert on every wipe transition:
  - `wallDurationMs` in `[190, 340] ms` (target `250 ms` @ 60 fps)
  - `framesRendered >= 10`
  - `p95DtMs <= 22 ms`, `maxDtMs <= 40 ms`
  - `loafCount === 0` (>50 ms animation frames) during the wipe window.

### Pillar 3 — Mid-Transition Spatial Topology & Stats ROI (`e2e/wipe-topology.spec.ts` + `data/parity-regions.json`)
- **Primary sources**: NVIDIA FLIP (Andersson et al., HPG 2020) & CIEDE2000 regional error mapping, OpenCV `connectedComponentsWithStats`.
- **Rule**: Verify early return-to-root wipe (`elapsed = 2..4` frames) exhibits `>= 2` disconnected reveal blobs: one centroid in Top-Right (`cx > 0.55W, cy < 0.45H`) with `area_TR > area_BL`, and one centroid in Bottom-Left (`cx < 0.45W, cy > 0.55H`). Enforce `stats.partyList` (`f2090`) ROI regions for `stats-glass-hair`, `stats-upper-hand`, and `stats-lower-hand` alongside mandatory side-by-side GT-vs-App contact-sheet review.

### Pillar 4 — 3D Bone-to-Viewport Projection (`src/embed/hero.ts`)
- Expose read-only `atelier:query-metrics` -> `atelier:metrics` using `CharaStage.projectBoneToCanvas` + hero alpha bounding box so host embedding layouts can verify `0%` head occlusion by DOM overlays.
