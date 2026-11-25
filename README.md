# p3r-reload-menu

Local web reconstruction of the Persona 3 Reload Camp Menu, driven strictly by extracted game data and reference footage.

## Setup

1. Copy `.env.example` to `.env` and verify the local directory roots.
2. Install Node dependencies and Chromium for Playwright:
   ```bash
   pnpm install
   pnpm exec playwright install chromium
   ```
3. Sync the Python pipeline environment:
   ```bash
   uv sync --project pipeline
   ```

## Commands

- `pnpm dev`: Start the local Vite development server (serves extracted local assets via `/@p3r/`).
- `pnpm build`: Build the web application bundle.
- `pnpm test`: Run unit tests with Vitest.
- `pnpm test:gates`: Run repository hygiene, marker, magic-value, and environment gate tests.
- `pnpm gen`: Generate `src/generated/` modules and provenance records via `p3r gen`.
- `pnpm verify`: Run Playwright checkpoint renders plus visual and timing verification.
- `uv run --project pipeline p3r --help`: Inspect Python pipeline commands.
- `uv run --project pipeline pytest`: Run Python pipeline tests.
- `dotnet test extractor.tests`: Run .NET CUE4Parse extractor tests.
