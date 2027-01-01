# Spec — Persona 3 Reload Camp Menu, 1:1 web replica

Date: 2026-11-25 · Owner: thuanc177 · Status: approved via grilling session (Q1–Q20)

## 1. Goal

Render the complete Persona 3 Reload Camp Menu in a desktop Chrome tab so it is
indistinguishable from the game: same layout, art, 3D characters, shaders, fonts, text,
motion, timing and sound. Nothing invented: every element is traceable to Extracted
Data or Reference Footage (ADR 0002, ADR 0003).

## 2. Inputs

| Input | Location (see `docs/agents/ACCESS-POLICY.md`) |
|---|---|
| Installed game paks (UE 4.27, IoStore + pak, AES key and mappings already known to the legacy extractor) | `$P3R_PAKS_DIR` |
| Legacy RE results (CUE4Parse build, `P3rCampExtractor`, raw dumps, official extract incl. `pc0051-3d`, audio headers, docs) | `$P3R_LEGACY_RE_DIR` |
| Primary Footage `4d6x1CIgLSc` — VP9 1280×720 @ 60 fps, 167.3 s, starts already inside Root | `~/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.mp4` |
| Extra Reference Footage | `p3r-ui.mp4` (legacy sources) + captures the agents download and register |
| XPS character pack (cross-check only) | `…/p3r-models/AllModelXPS/` |

Try `yt-dlp` for a 1080p60 version of `4d6x1CIgLSc` first; if none exists, the 720p file is Primary Footage.

## 3. Scope

In scope — the whole base-game Camp Menu, English UI (verify language against footage):

- Root and every top-level Screen reachable from it.
- Every Sub-state of those Screens that exists in Extracted Data (lists, detail panels,
  tabs, party pickers, target pickers, compare panels, confirm dialogs, System
  sub-screens such as Tutorial, Config, Dictionary, Save/Load, Rewind, Return to Title).
- 3D protagonist and every 3D character/Persona the menu shows, with the menu's own
  materials, lighting, scene-capture post effects and animations.
- 2D character art, icons, sprites, vector primitives (PLG), mesh animations (UIM),
  backgrounds and material shaders, fonts.
- UI sound effects and the background music audible in the footage.
- Navigation by keyboard and gamepad, with the game's own bindings and button glyphs.

Observed in the Primary Footage contact sheet (a starting point; the agents' own
inventory is authoritative): Root, Skill, Equip (party list + equipment), Persona (3D
Persona model, Background toggle), Stats (party list, member detail with portrait,
protagonist Social Stats), Quest (Requests / Missing Persons tabs), Social Link (list +
detail), Calendar, System (Tutorial with tabs, Config, Dictionary, Load Data, Save Data,
Rewind, Return to Title).

Out of scope — Episode Aigis (Astrea) variants; field, battle and title systems;
anything the game renders outside the Camp Menu.

## 4. Requirements

**R1 Boot.** The app boots into the Root idle state shown at Primary Footage frame 0,
with the Fixture State of `data/fixtures/4d6x1CIgLSc.json`.

**R2 Input.** Keyboard and gamepad (Gamepad API, Xbox layout) map to the game's input
actions using bindings extracted from the game's input config. Key repeat, spam locks and
input-ignore windows use values from Extracted Data or Measurements.

**R3 Layout and art.** Every element's position, rotation, scale, color, blend mode and
draw order comes from layout DataTables, UIM/PLG/SPR assets, materials and curves in
Extracted Data. The app renders a logical 1920×1080 canvas, letterboxed to the window at
16:9, with device pixel ratio honored.

**R4 3D.** Characters and Personas come from our own pak extraction (meshes, skeletons,
materials, textures, animation sequences, camera/look-adjust tables). The menu toon
material, scene capture, gauss masks and hero blur are reconstructed from extracted
material graphs and parameters. Free/VRM/fan models are forbidden.

**R5 Text.** Fonts are the game's own font assets; all strings come from extracted
EN DataTables/message assets. The Fixture State references row IDs only.

**R6 Motion.** Transition and animation timing follows extracted frame counts
(`*Frame`, `*Wait`, curves) at 60 fps. Easing that lives only in compiled code is
measured from footage into `data/measurements/anim-*.json` with frame citations.

**R7 Audio.** UI cues are decoded from the game's CRI ACB/AWB banks and triggered by the
same events as in the game; BGM is the track audible in the footage, identified by
comparing decoded game audio with the footage audio track.

**R8 Replay.** `?replay=<footageId>` drives the app with the recorded input timeline
`data/timeline/<footageId>.json` on a deterministic 60 fps clock so any frame can be
rendered exactly; `window.__P3R__` exposes `ready`, `step`, `seek`, `input`, `state`.

**R9 Provenance.** Every generated value and loaded asset has a record in
`src/generated/provenance.json` pointing at an Extracted Data path (with sha256), a
footage frame range, or a derivation from other records.

**R10 Unverified-Visual Screens.** Sub-states without any Reference Footage are built
strictly from Extracted Data (provenance gates apply) and labeled UNVERIFIED-VISUAL in the
gallery and final report. Their Fixture State values are either game-table derivations
or Blockers, never invented.

**R11 Performance.** Steady 60 fps at 1920×1080 in Chrome on the owner's machine,
measured with a Chrome performance trace over the full Primary Footage replay. A miss is
reported with the trace; it does not relax visual gates.

## 5. Acceptance gates

| Gate | Passes when |
|---|---|
| **G0 Isolation** | Repo is a fresh git repo whose only remote is the owner's `AtelierMizumi/p3r-reload-menu`; `.env` points to the allowlisted roots; `pnpm test:gates` passes (hygiene, placeholders, magic values, provenance roots). |
| **G1 Ground truth** | Footage registry lists every footage with sha256, fps, size; all frames extracted; `data/timeline/4d6x1CIgLSc.json` covers every frame exactly once; `docs/re/screen-inventory.md` lists every Screen/Sub-state from Extracted Data with footage coverage and status. |
| **G2 Extraction coverage** | Every asset listed in `data/asset-requirements.json` has an entry in `$P3R_EXTRACT_DIR/raw/manifest.jsonl`; re-extraction of legacy-dumped assets matches the legacy JSON (normalized). |
| **G3 Engine** | Deterministic clock, replay API, input mapping and render primitives pass unit tests; provenance and magic-value gates pass. |
| **G4 Visual + timing (per Screen)** | Every Checkpoint of a Verified Screen: RGB SSIM ≥ 0.97 at footage resolution, and no connected region larger than 0.5 % of the frame whose local SSIM < 0.80. Every animation event onset within ±1 frame of the footage at 60 fps. |
| **G5 Audio** | Every UI cue in the footage timeline maps to an extracted cue; onsets align within ±1 frame (cross-correlation against the footage audio). BGM identity confirmed by correlation. |
| **G6 Full replay** | Replay of all Primary Footage frames passes G4 at every Checkpoint; gallery `$P3R_EXTRACT_DIR/reports/visual/index.html` (footage | render | diff heatmap per Checkpoint, plus UNVERIFIED-VISUAL section) and `docs/reports/FINAL-REPORT.md` (Vietnamese) are written. |

Thresholds are fixed. They may only change by an owner-approved ADR.

## 6. Deviations (exhaustive — anything else is a defect)

- **D1** The field world is not part of the menu: the app boots in Root (R1), and Cancel
  on Root does nothing instead of returning to the field.
- **D2** Browsers block audio before a user gesture: audio starts on the first input.
  Replay verification of audio uses scheduled cue times, not browser playback.
- **D3** Entries whose effect lies outside the menu (Save/Load/Rewind/Return to Title,
  gameplay effects of items/skills beyond what the menu displays) show their menu states
  and dialogs but perform no game action.
- **D4** Comparison happens at Reference Footage resolution (1280×720 if no 1080p source).

## 7. Constraints

- Access only per `docs/agents/ACCESS-POLICY.md`. No sudo. No Denuvo work, no running the game.
- Stack: Vite + TypeScript + Three.js (WebGL2); Vitest; Playwright (Chromium); Python via
  `uv` (numpy, scikit-image, Pillow, opencv-python-headless, PyCriCodecs or local
  vgmstream); .NET (CUE4Parse) for extraction.
- Assets never committed (ADR 0004); local `git commit` allowed; no other remote, push only when the owner asks.
