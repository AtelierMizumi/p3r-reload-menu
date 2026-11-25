# Access Policy (authoritative)

Deny by default. If a path is not listed here, do not open, list, search, hash or cite it.
Do not run broad searches (`find`, `rg`, `fd`, `locate`, `ls -R`, `du`) over `~`, `/`,
`~/Projects`, `~/.claude`, `~/.codex`, `~/.gemini` or any non-allowlisted root.

## Environment variables (set in `.env`)

| Variable | Value |
|---|---|
| `P3R_PAKS_DIR` | `/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks` |
| `P3R_EXTRACT_DIR` | `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11/r2` |
| `P3R_LEGACY_RE_DIR` | `/home/thuanc177/.local/state/agent-artifacts/p3r-re/2026-11` |

## Read + write

| Path | Purpose |
|---|---|
| `~/Projects/Apps/p3r-reload-menu/` | This repository |
| `$P3R_EXTRACT_DIR/` (`…/p3r-re/2026-11/r2/`) | New Extracted Data, footage, frames, renders, reports, local tools |
| `~/.cache/uv`, `~/.local/share/pnpm`, `~/.cache/ms-playwright`, `~/.nuget/packages`, `~/.dotnet/tools` | Package/tool caches only |

## Read only

| Path | Allowed use | Restrictions |
|---|---|---|
| `/mnt/Baracuda/SteamLibrary/steamapps/common/P3R/` | Extraction input (paks, utoc/ucas, configs) | Never write. Never touch `P3R.exe` beyond reading its version string. |
| `$P3R_LEGACY_RE_DIR/` except `r2/` | Legacy RE: scripts, tools (CUE4Parse build, `P3rCampExtractor`, mappings), `raw-dump/`, `official-extract/`, `resource-kit/`, docs | Docs are Leads (ADR 0002). Ignore any path they mention that is not on this list. |
| `$P3R_LEGACY_RE_DIR/sources/p3rpc.nativetypes/`, `…/sources/UE.Toolkit.GeneratedTypes/` | Type, field and enum names | Names/layouts only |
| `$P3R_LEGACY_RE_DIR/sources/persona_3_reload_pause_menu/other/p3r-ui.mp4` | Extra Reference Footage | Only this one file from that folder |
| `~/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.mp4` | Primary Footage (copy into `$P3R_EXTRACT_DIR/footage/`) | Only this file |
| `~/.claude/jobs/b55ae4aa/tmp/yt/menu/4d6x1CIgLSc.en.vtt`, `…/4d6x1CIgLSc.en-orig.vtt` | Caption timing | Only these files |

## Quarantined (do not read)

- `$P3R_LEGACY_RE_DIR/sources/p3r-pause-menu/` (entire folder)
- `$P3R_LEGACY_RE_DIR/sources/persona_3_reload_pause_menu/` (everything except `other/p3r-ui.mp4`)
- `$P3R_LEGACY_RE_DIR/research_notes/deltea-rea-evidence.json`
- `/mnt/Baracuda/Archives/p3r-legacy-quarantine/` (archived legacy VRM & old web builds — permanent deny)

## Explicitly denied (non-exhaustive; deny-by-default still applies)

- `~/Projects/Apps/ateliermizumi.github.io/`, `~/Projects/Apps/ateliermizumi-p3r-v2/`
- `~/Projects/Experiments/midnight-atelier-codex/`, `~/Projects/Experiments/AtelierMizumi/`,
  `~/Projects/Experiments/atelier-hero-l2d/`, `~/Projects/Experiments/atelier-hero-vrm/`
  (except the `AllModelXPS/` folder above), including `models/private/{makoto,makoto-p3r,mitsuru-p3r,makoto-summer,src,refs,evidence,tools}` and `p3r-models/INDEX.md`
- `~/.claude/jobs/b55ae4aa/` (everything except the three files above, including `yt/menu/{f,k,s,v3}/`)
- `~/.local/state/agent-artifacts/ateliermizumi-p3r-v2/`
- `~/Projects/_workspace/` (including `ATELIER-MAP.md`, `MEMORY.md`), `~/Projects/_archive/`
- `~/.gemini/antigravity/brain/` (all conversation transcripts and artifacts), `~/.claude/`, `~/.codex/`
- `~/Projects/Tools/atelier-ds/`, `~/Projects/Tools/mizu-l2d/`, `~/Projects/Tools/dotfiles/`
- `~/.ssh/`, `~/.gnupg/`, any credential or token file

## Network

Allowed:
- Package registries (PyPI via `uv`, npm via `pnpm`, NuGet via `dotnet`), GitHub releases/source of tools (CUE4Parse, vgmstream, PyCriCodecs, yt-dlp).
- Downloading Persona 3 Reload gameplay captures with `yt-dlp` into `$P3R_EXTRACT_DIR/footage/`, registered in `data/footage-registry.json`.
- Reading P3R modding/RE community material (e.g. Reloaded-II P3R mods, `p3rpc` repos, UE modding wikis) as Leads.

Forbidden:
- Any web remake, recreation, CodePen, template or tutorial of the P3R menu as a source of code or values.
- Uploading any extracted asset outside the owner-authorized Cloudflare R2 deployment (`p3r-reload-menu-assets` / `p3r-menu.minhthuan.dev`, ADR 0006).

Allowed deployment exception (ADR 0006):
- `wrangler` deployment of built `dist/` static chunks and filtered runtime `/@p3r/` assets (excluding raw `.awb` archives) to `p3r-reload-menu-assets` and `https://p3r-menu.minhthuan.dev`.
