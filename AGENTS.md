# AGENTS.md — p3r-reload-menu

These rules bind every agent working in this repository. They override the global
`~/.gemini/.../AGENTS.md` rules where they conflict (see "Overrides").

## Mission

Rebuild the Persona 3 Reload Camp Menu (pause menu) for the web, 1:1 with the game.
Read in this order before doing anything:

0. `docs/agents/MEMORY.md` — ultra-compact architecture, baseline metrics & AFK boot index.
1. `docs/agents/ACCESS-POLICY.md` — what you may and may not read or write. **Authoritative.**
2. `docs/specs/2026-11-25-p3r-menu-1to1-spec.md` — what "done" means.
3. `GLOSSARY.md` — the words we use.
4. `docs/adr/` — decisions you may not silently reverse.
5. `docs/superpowers/plans/2026-11-25-p3r-menu-1to1.md` — the task list.

## Non-negotiables

1. **Clean room.** Never open, search or cite anything outside the allowlist in
   `docs/agents/ACCESS-POLICY.md`. Never run `find`, `rg`, `locate`, `fd` or `ls -R`
   over `~`, `/`, `~/Projects` or any root that is not allowlisted.
2. **No invented values.** Every number, color, string, timing, coordinate, curve and
   asset shown on screen comes from extracted game data or from a cited footage frame,
   and carries a provenance record. `src/` (except `src/generated/`) may not contain color literals or numeric literals outside `{-1, 0, 1, 2, 3, 4}`. Hand-typed constants live only in `data/measurements/*.json` (footage-measured, frame-cited). See ADR 0003.
3. **No placeholders.** No TODO, FIXME, "placeholder", lorem, dummy art, stand-in
   shapes, guessed colors, free/VRM models or substitute fonts. If something cannot be
   sourced, it is not rendered; record it in `docs/re/blockers.md` and move on.
4. **Old RE docs are leads, not truth.** Anything in
   `~/.local/state/agent-artifacts/p3r-re/2026-11/{master-study,reports,research_notes,resource-kit}`
   must be re-verified against raw extracted JSON, pak contents or footage before use.
   Ignore every reference in those docs to `site-next`, `atelier-hero-vrm`,
   `ateliermizumi.*`, `midnight-atelier*` or any other prior web build.
5. **No Denuvo work, no running the game.** Do not unpack, disassemble, patch or
   bypass `P3R.exe` protection. Runtime-only behavior (easing, timing) is measured
   frame by frame from 60 fps footage.
6. **No sudo.** Install tools in user space only (`uv`, `pnpm`, `dotnet` local tools,
   or local builds under `$P3R_EXTRACT_DIR/tools/`).
7. **Never weaken a gate.** Do not lower thresholds, skip/xfail/delete tests, mask
   regions out of SSIM, or edit reference frames. If a gate cannot be met, report it.
8. **Assets stay local.** Never commit extracted assets, footage, frames, generated
   game data, fonts, audio or models. `tests/repo-hygiene.test.ts` enforces this.

## Overrides of global rules (approved by the owner on 2026-11-25)

- Do **not** read `~/Projects/_workspace/ATELIER-MAP.md` or `~/Projects/_workspace/MEMORY.md`.
- Local `git commit` is allowed after a task passes review. `git push`, adding a
  remote, force operations and history rewrites are forbidden.
- Reports to the owner are written in Vietnamese; code, comments and docs in English.

## Commands

| Purpose | Command |
|---|---|
| Unit tests | `pnpm test` |
| Lint gates (provenance, magic values, placeholders, hygiene) | `pnpm test:gates` |
| Generate `src/generated/` from extracted data | `pnpm gen` |
| Visual + timing verification | `pnpm verify` |
| Python pipeline tests | `uv run --project pipeline pytest` |
| Extractor tests | `dotnet test extractor.tests` |

## Environment

Copy `.env.example` to `.env` (gitignored). Required:
`P3R_PAKS_DIR`, `P3R_EXTRACT_DIR`, `P3R_LEGACY_RE_DIR`.
