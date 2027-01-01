# Persona 3 Reload Camp Menu

The *Persona 3 Reload* Camp Menu, rebuilt to run in your browser. Use a mouse, keyboard or gamepad.

[![Makoto Yuki on the blue Camp Menu screen](https://p3r-menu.minhthuan.dev/@p3r/reports/story/hero-makoto-camp-2026-12.webp)](https://p3r-menu.minhthuan.dev/)

**[Open the Camp Menu](https://p3r-menu.minhthuan.dev/)** · [Try Mitsuru’s playground](https://p3r-menu.minhthuan.dev/?mode=playground) · [Read the project story (Vietnamese)](https://p3r-menu.minhthuan.dev/story/)

## Highlights

- **All ten screens:** Root, Skill, Item, Equip, Persona, Stats, Quest, Social Link, Calendar and System.
- **Matched to the game, not to memory.** Layouts, meshes and animation come from the game's files, and the screens are compared with footage.
- **Custom WebGL2 rendering:** rippling water, a cel-shaded 3D character with a hard shadow, and a hand that passes in front of the menu.
- **Mouse, keyboard and gamepad.** The button hints change with whatever you touch.
- **A playground** to switch between Makoto and Mitsuru, props and colour themes.
- **No game assets in Git.** The live site serves them from Cloudflare R2; to run it yourself you extract them from your own copy.

## Controls

| Action | Mouse | Keyboard | Gamepad (`XSX` layout) |
|---|---|---|---|
| Move / Navigate | Hover item | `Arrow Keys` / `W A S D` | `D-Pad` / Left Stick |
| Confirm / Select | Left-Click | `Enter` | `B` (Face Right / East) |
| Back / Cancel | Right-Click | `Escape` | `A` (Face Bottom / South) |
| Prev / Next Tab | Click `<` / `>` or `L` / `R` | `Q` / `E` or `Tab` | `LB` / `RB` |
| Scroll List | Mouse Wheel | `Up` / `Down` | `D-Pad Up` / `Down` |

## Architecture

```text
  Owned P3R Steam Copy (.pak/.utoc/.ucas)
        │
        ▼  [1] .NET 10 CUE4Parse Extractor (`extractor/`)
  Extracted Textures, Meshes (.glb), Animations, Materials, Fonts, Audio (.ogg)
        │
        ▼  [2] Python Data & Codegen Pipeline (`pipeline/`, `pnpm gen`)
  Typed Modules (`src/generated/*`) + Layout Measurements (`data/measurements/*.json`)
        │
        ├──▶  [3a] Local Dev (`pnpm dev`) ── Vite serves `/@p3r/*` from `P3R_EXTRACT_DIR`
        │
        └──▶  [3b] Production Deploy (`pnpm deploy`)
                    ├── R2 Bucket (`P3R_ASSETS`) via `scripts/upload-r2-assets.mjs`
                    └── Cloudflare Worker (`worker/index.ts`) + Edge Cache (`caches.default`)
```

## Quick Start (Local Development)

### Prerequisites

- **Legally owned PC (Steam) copy of Persona 3 Reload** (`.pak` / `.utoc` / `.ucas` files required for asset extraction)
- **Node.js 22+** & **pnpm**
- **Python 3.12+** & **[uv](https://docs.astral.sh/uv/)**
- **.NET 10 SDK** (for `extractor/` CUE4Parse extraction)

### Setup

1. Clone this repository and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` with your local paths:
   ```dotenv
   P3R_PAKS_DIR=/path/to/SteamLibrary/steamapps/common/P3R/P3R/Content/Paks
   P3R_EXTRACT_DIR=/path/to/local/p3r-extract-dir
   P3R_LEGACY_RE_DIR=/path/to/local/p3r-artifacts-dir
   ```
3. Install Node dependencies, Chromium for Playwright, and sync the Python pipeline:
   ```bash
   pnpm install
   pnpm exec playwright install chromium
   uv sync --project pipeline
   ```
4. Build the extractor, extract assets from your Steam installation, then generate `src/generated/` modules and provenance records:
   ```bash
   dotnet build extractor/Extractor.csproj -c Release
   uv run --project pipeline p3r extract run
   pnpm gen
   ```
   > Run `uv run --project pipeline p3r --help` to inspect the full extraction & calibration CLI commands (`extract`, `measure`, `gen`, `verify`, `report`).
5. Start the local dev server:
   ```bash
   pnpm dev
   ```
   Open `http://localhost:5173/` for the Camp Menu or `http://localhost:5173/?mode=playground` for Playground mode.

## Self-Hosting / Deploy to Cloudflare Workers + R2

Because runtime assets (`~942 MiB`) remain within Cloudflare R2's free tier (`10 GB/month` storage, zero egress) and the Worker caches `/@p3r/*` responses via `caches.default` (`public, max-age=31536000, immutable`), the full experience can be self-hosted cheaply on Cloudflare:

1. Authenticate Wrangler with your Cloudflare account:
   ```bash
   pnpm exec wrangler login
   ```
2. Update [`wrangler.jsonc`](wrangler.jsonc) with your own `bucket_name` (and `routes` / `workers_dev` domain), and match `BUCKET_NAME` in [`scripts/upload-r2-assets.mjs`](scripts/upload-r2-assets.mjs).
3. Create the R2 bucket once:
   ```bash
   pnpm exec wrangler r2 bucket create p3r-reload-menu-assets
   ```
4. Preview the build and asset upload manifest first:
   ```bash
   pnpm deploy:dry-run
   ```
5. Upload runtime assets to R2 and deploy the Worker:
   ```bash
   pnpm deploy
   ```
6. Run the live Playwright health check against your deployed URL:
   ```bash
   node scripts/verify-cloudflare-live.mjs https://your-domain.example/
   node scripts/capture-playground.mjs https://your-domain.example
   ```

## Verification & Quality Gates

| Command | Scope |
|---|---|
| `pnpm gen` | Regenerates `src/generated/` tables, shaders, fonts, audio maps, and provenance records |
| `pnpm exec tsc --noEmit` | Strict TypeScript type-check |
| `pnpm test` | Vitest unit & subsystem suite (FSM, input, shaders, compositing, 10 screens, worker) |
| `pnpm test:gates` | Clean-room provenance, shader-provenance, no-magic-values, no-placeholder, env-roots & repo-hygiene gates |
| `pnpm build` | Production Vite bundle (`dist/`) |
| `uv run --project pipeline pytest` | Python extraction, timeline, measurement & verification tests |
| `dotnet test extractor.tests` | .NET CUE4Parse asset extractor tests |
| `pnpm verify` | Headless Playwright 1920x1080 checkpoint capture + visual SSIM & timing verification |

## Project Layout & Docs

- `src/engine/` — Clock, FSM (`menuGraph`), pointer hit-testing, input bindings, asset preloaders
- `src/render/` — Multi-pass 2D compositor, `CharaStage` 3D character renderer, custom shaders, PLG/SPR/UIM/text renderers
- `src/screens/` — All 10 Camp Menu screen modules (`root`, `skill`, `item`, `equip`, `persona`, `stats`, `quest`, `sociallink`, `calendar`, `system`) + shared water backdrop & keyhelp
- `src/playground/` — Isolated theme & character switcher UI (`?mode=playground`)
- `worker/` — Cloudflare Worker entrypoint with `Cache API` edge caching & safe R2 key routing
- `data/` — JSON layout measurements (`data/measurements/*.json`), asset requirements, and replay timelines
- `pipeline/` & `extractor/` — Automated Unreal Engine asset extraction, measurement, and TypeScript codegen
- [`GLOSSARY.md`](GLOSSARY.md) · [`AGENTS.md`](AGENTS.md) · [`docs/reports/2026-11-26-p3r-visual-shader-input-audit.md`](docs/reports/2026-11-26-p3r-visual-shader-input-audit.md)

## Clean-Room & Legal Notice

This repository contains **only original reconstruction code, layout specifications, shaders, and extraction tooling**. No copyrighted assets, textures, 3D models, fonts, or audio files from *Persona 3 Reload* are distributed in Git history (`repo-hygiene` and `provenance` gates enforce this automatically). You must supply your own legally purchased copy of *Persona 3 Reload* on PC to extract runtime assets locally.

*Persona 3 Reload* is a trademark of ATLUS / SEGA. This project is an independent, non-commercial technical showcase and reverse-engineering study.
