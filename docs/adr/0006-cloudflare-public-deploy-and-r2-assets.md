# 0006 — Public Cloudflare Deploy (`p3r-menu.minhthuan.dev`) via Workers + R2

- **Status:** Accepted (owner-approved on 2026-11-26, superseding the local-only runtime restriction in [ADR 0004](0004-local-only-assets.md) for deployment).

## Context

`p3r-reload-menu` renders 100% authentic P3R UI/3D assets via `/@p3r/` URLs (`969` entries, `1,461.54 MiB` total including raw `.awb` archives). Previously, [ADR 0004](0004-local-only-assets.md) kept everything strictly local. The repository owner explicitly decided to deploy the live 3D web application publicly onto their personal domain `minhthuan.dev` for interactive demos and performance verification, while keeping `git` binary-free (`tests/gates/repo-hygiene.test.ts` unchanged) and leaving the apex `minhthuan.dev` clean for a future personal blog.

## Decision

1. **Subdomain & Isolation:** Deploy the web application to `https://p3r-menu.minhthuan.dev` using Cloudflare Workers Static Assets (`wrangler.jsonc`). Reserve apex `minhthuan.dev` for Phase 4 (personal engineering blog).
2. **Bundle Splitting:** Split Vite production output (`vite.config.ts`) via `manualChunks` (`vendor-three`, `gen-uim`, `gen-plg`, `gen-materials`, `gen-text`, `gen-camera`, `gen-sprites`, `gen-data`) so every static JS chunk stays safely below Cloudflare's `25 MiB` per-file limit.
3. **Runtime Asset Hosting on R2:** Store filtered runtime `/@p3r/*` assets (`.glb`, `.png`, `.json`, `.ttf`, `.wav`/`.ogg`, shaders — excluding unused raw `.awb` stream archives totaling `~850 MiB`, leaving `~611 MiB` of runtime files) in R2 bucket `p3r-reload-menu-assets`.
4. **Worker Gateway (`worker/index.ts`):** Serve `/@p3r/<key>` directly from `env.P3R_ASSETS` with strict path-traversal rejection and `Cache-Control: public, max-age=31536000, immutable`, falling back to `env.ASSETS` for SPA static assets.
5. **Git & Legacy Hygiene Unchanged:** `src/generated/**`, extracted binary assets, and legacy VRM/remake repositories stay completely outside git and quarantined from agent read paths.
