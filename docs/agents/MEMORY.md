# AGENT MEMORY — p3r-reload-menu (Ultra-Compact Index)

> **Token Budget Target:** Read this file + `docs/agents/ACCESS-POLICY.md` FIRST when starting `/afk`, Neon Orchestrator, or any subagent. Do NOT grep broad roots or re-read large files already summarized here unless modifying them.

## 1. Identity & Roots
- **Canonical Repo:** `/home/thuanc177/Projects/Apps/p3r-reload-menu` (branch `main`, Vite + TypeScript + Three.js WebGL2 + Python `pipeline/`).
- **Extracted Runtime Root (`$P3R_EXTRACT_DIR`):** `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2`
- **Source Paks (`Read-Only`):** `/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks`
- **Extractor Binary:** `extractor/bin/Release/net10.0/Extractor` (no `.NET SDK` installed — call compiled binary directly).
- **Live Deploy Target (ADR 0006):** `https://p3r-menu.minhthuan.dev` (Cloudflare Workers + R2 `p3r-reload-menu-assets`; apex `minhthuan.dev` reserved for Phase 4 blog).

## 2. Hard Invariants (NEVER VIOLATE)
- **Clean-Room Quarantine:** NEVER read/reference `/mnt/Baracuda/Archives/p3r-legacy-quarantine/`, `ateliermizumi*`, `atelier-hero-*`, free `*.vrm` models, third-party remakes (`sources/p3r-pause-menu/`), `~/Projects/_workspace/{ATELIER-MAP,MEMORY}.md`, or other brain conversations.
- **Real Pak Assets Only:** Only real extracted P3R assets (`PC0051` Makoto, `PC0001..PC0010` SEES, `SKEL_Human`, Personas, official fonts/PLG/UIM/SPR/shaders). Zero VRM/fanmade/placeholder fallbacks.
- **No Magic Values / No Placeholders:** `src/` (outside `src/generated/`) allows NO color literals and NO numeric literals outside `{-1, 0, 1, 2, 3, 4}`. Every measurement/color/timing lives in `data/measurements/*.json` with footage/pak provenance -> `pnpm gen`. Never use words matching `\b(TODO|FIXME|XXX|placeholder|lorem|ipsum|dummy|stub|mock)\b` in code/data.
- **Never Weaken Gates:** G4 thresholds are fixed (`meanSsim >= 0.97`, `localSsim >= 0.80`, `maxBadRegionFrac <= 0.005`, timing `±1 frame`). Report real status (`PASS` / `FAILED-GATE` / `UNVERIFIED-VISUAL` / `BLOCKED`).
- **Never Edit `src/generated/**` Directly:** Edit `pipeline/p3r/gen/*`, `data/*`, then run `pnpm gen`. Never commit binary assets or `src/generated/`.

## 3. Architecture Map (Where Things Live)
- **Compositor & Backdrop:** `src/render/compositor.ts`, `src/screens/shared/backdrop.ts` (`BACKDROP_FINAL_TARGET = 'RT_UI_Camp_BackdropFinal'`, sRGB pass-through blit, `WaterLight_a/b`, `MM_UI_Camp_Wave`, `camp_monochrome.frag.glsl` + `u_InputScale`).
- **3D Character Pipeline:** `src/render/chara3d.ts` — 2-pass linear `CaRtOp` (`MM_CH_Camp_OpMk`) sampling `uBackdropTex` (`uBackdropIsLinear`, `uBackdropOffsetPx`) + `DT_CampCharaLookAdjust` uniforms (`world_media.py`), `OlOpCamp` inward-normal outline (`uOutlineSign = -1`), `heroBlurStrength = 0` default, `itemSilhouette` mode.
- **Screens (`src/screens/*`):** `root`, `skill`, `item`, `equip`, `persona`, `stats` (uses `RT_UI_Camp_StatsBg` before `layerHero`, `glassCutout` in front of palm), `quest` (full quad `CaRtOp` + `titlesByQuestId` in `quest-layout.json`), `sociallink`, `calendar`, `system` (`preload(subStateId)` awaits `SYSTEMCONFIG*` anims; `helpers.ts` preserves PLG vertex alpha).
- **Cloudflare Runtime:** `wrangler.jsonc`, `worker/index.ts` (serves `/@p3r/*` from `P3R_ASSETS` R2), `scripts/upload-r2-assets.mjs` (~965 runtime files / ~611 MiB, skips `.awb`).

## 4. Exact Verification & Build Commands
```bash
pnpm gen                  # Regenerate src/generated/* + 4708 provenance records
pnpm exec tsc --noEmit    # Typecheck
pnpm test && pnpm test:gates  # Unit + 6 clean-room/provenance/hygiene/magic-value gates
pnpm build                # Code-split Vite production bundle (chunks < 20 MiB)
uv run --project pipeline pytest  # Pipeline + 2330/2330 extraction coverage tests
uv run --project pipeline p3r timeline check --footage 4d6x1CIgLSc
uv run --project pipeline p3r verify audio --footage 4d6x1CIgLSc
PLAYWRIGHT_PORT=4191 pnpm exec playwright test --workers=1 e2e/shell.spec.ts e2e/render-2d.spec.ts e2e/chara-3d.spec.ts e2e/perf.spec.ts
PLAYWRIGHT_PORT=4191 pnpm verify  # Checkpoints + SSIM + timing + gallery HTML
pnpm run deploy           # Build + incremental R2 sync + wrangler deploy
```

## 5. Verified Baseline (Commit `0736dfd` + Deploy Setup)
- **PASS:** G0 (`test:gates` 6/6), G1 (`timeline` 51 seg / 10,034f / 203 ckpts), G2 (`pytest` 34/34, 2,330 assets), G3 (`test` + `tsc` + `build` + 8 Playwright E2E + `checkpoints.spec.ts` 1/1), G5 (`audio` 105/105 cues `maxDelta=0f`, `bgm_045` `NCC=0.9182`).
- **FAILED-GATE:** G4/G6 Visual `0/203` (`overallMeanSsim=0.4995`), Timing `161/180` within `±1f` (19 at `2f`).
- **Gaps:** `12 Config` still uses `System` row in `lookAdjust.campChara` instead of `Config` row; 13 `UNVERIFIED-VISUAL` sub-states; Switch `L/R` vs XSX `LB/RB` glyphs; Quest short titles cited from GT footage in `quest-layout.json`.

## 6. AFK / Neon Orchestrator Cold-Boot Protocol
1. Read ONLY `docs/agents/MEMORY.md` -> `docs/agents/ACCESS-POLICY.md` -> active phase in `docs/superpowers/plans/2026-11-26-p3r-roadmap-deploy-playground-rice-blog.md`.
2. Verify `/mnt/Baracuda` is mounted before pak/quarantine commands (`test -d /mnt/Baracuda/SteamLibrary`).
3. Execute one task slice at a time with TDD + `pnpm test:gates`; never batch untested edits or modify `tests/gates/*` thresholds.

## 7. Roadmap Summary (Phases 0–4)
- **Phase 0:** Cloudflare `p3r-menu.minhthuan.dev` deploy (Workers+R2), legacy VRM Trash + Archive quarantine, Agent Memory.
- **Phase 1:** G4 closure (lookAdjust `Config` row, 19 timing events `±1f`, missing icons, `Persona`/`Stats`/`Item` SSIM lift, anim audit).
- **Phase 2:** Playground (`?mode=playground`) — `PC0005` Kirijo Mitsuru + extracted MP3/Headphone prop from `PC0051` + `CharacterThemeToken` (1:1 Makoto locked as default).
- **Phase 3:** P3R 3D Linux Rice (**Rust + `wgpu` Vulkan + Wayland Layer-Shell**; 3 layers `Background`/`Top` HUD/`Overlay` `Super` launcher; 150-250ms interruptible transitions; GLSL→WGSL `CaRtOp`/`OlOpCamp` + PipeWire backdrop).
- **Phase 4:** Personal technical blog on apex `minhthuan.dev` linking/embedding `p3r-menu.minhthuan.dev`.

## 8. Latest Handoff (2026-12-22) — read before touching motion or performance
`~/.local/state/agent-artifacts/p3r-reload-menu/2026-12/handoff-2026-12-22-motion-perf.md`
- **DT_CampParam frame counts are 30 fps units** (x2 on our clock). Applied to the opening wipe, party rows and Skill shadow only; verify others against footage first.
- **Opening wipe:** frozen root capture, zoom 1/0.7, multiplied by blue in `Wipe_In_Mask_A`; new screen in `Wipe_In_Mask_B`; both rotate 42.1 deg per unit of scale (`camp-wipe.json`).
- **Character shadow:** a separate flat grey copy that slides out (`shared/charaShadow.ts`, `<Screen>Silhouette*`); it never moves or tints the character. Applied to Skill, Item, Equip and Stats; Social Link and Persona not checked. Item hero sits at the native (0, 0).
- **Motion check:** `p3r verify motion` + `data/motion-windows.json`. Item PASS, Skill FAIL (arm swing 2-4 frames late), close wipe not analysed.
- **Performance rules:** images go through `render/textureUpload.ts` (three.js r170 internals); flat 2D materials need `forceSinglePass`; layers that rarely change use `LayerDef.contentKey`; never toggle `needsUpdate` per frame.
- **Never benchmark on the NVIDIA card while a game runs** (driver deadlock, forced reboot).
- **Bone scale:** Unreal multiplies parent and child scale axis by axis; three.js shears. Camp clips shorten the upper arm (0.923) and undo it on the forearm (1.084), so every pose goes through `render/boneScale.ts`. Without it hands and the Evoker sit 25-40 px off and too large.
- **Skill light streaks:** native sprites `SPR_UI_Camp` 171/172/173 about one centre at the gun hand (173 is the long lower-left arm). `UIM_UI_Camp_Skill_Gun_L_In`/`_S_In` are empty in the game's own files. Opening: 150 deg back (`GunRefOffset`), every input: 90 deg back, always easing to the same rest angle.
- **Root cursor:** `screens/root/cursorMotion.ts`. Triangles keep 1/3 of the distance per frame (no overshoot), label pops 1/1.2/1.05/1, pink pulses every 48 frames. `UIM_UI_Camp_Cursor_In_Bounce` is NOT used on item changes. Label tones depend on the selected item (`menuItemTones`).
- **Project a bone with its frame** (`projectBoneToCanvas(bones, frame)`), or the point belongs to the previous frame.
- **Audio:** every song is levelled to -18 LUFS before the volume settings and fades in over 3 s; opening song `bgm_037`. A new song needs its measured `lufs` in `root-layout.json`.
- **Known gaps:** the shared `anim-easeinout` fit came from a wrong reading of the Skill streaks (they ease symmetrically); Makoto on Equip sits some 10-25 px off as a whole.
- **One time source for the pose (2026-12-23):** Makoto's pose comes from the menu's time in both modes (ADR 0007 amendment). Never add a second clock, never restart a clip on a repeated scene request, never loop a one-shot clip.
- **Party lists:** Equip and Stats share `shared/partyPanel.ts` and `shared/guidePrompt.ts`. Equip rows drop bottom first, then a white plate is swept in along a diagonal.
- **`ScreenModule.enter(from, frame)` gets the state being LEFT.** Read the state to show from `app.fsm`. Persona misread this and never played its opening live.
- **Colours:** sprite and text textures that get tinted need `SRGBColorSpace`. See-through hair and jacket show the plain backdrop: the per-screen tints on Equip and Stats were invented and are gone.
- **Deploy:** always run `node scripts/keep-recent-assets.mjs` between build and `wrangler deploy` (`pnpm run deploy` does), and again with `--live` once the deploy succeeded: the live version's files never expire, and their 7 days start when it is replaced. Without older script files, visitors who get the old page during a deploy cannot start the menu. The retry lives inside `index.html` (`p3r-boot-guard`) and reacts only to `/assets/` scripts: Cloudflare adds an analytics script that ad blockers stop. After a deploy, open the live page as a new visitor.
- **Still different from the game:** Persona status, Stats character detail, brightness of the classroom behind Persona, the "+" crosshair on Equip (an older test, BUG-UX-03, demands it stays out).
