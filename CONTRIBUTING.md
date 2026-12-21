# Contributing to Phour

Thank you for helping build a fast, calm, local-first desktop workspace!

## Prerequisites (Windows)

- **Node.js** v20+ and **pnpm** (`corepack enable`)
- **Rust** via [rustup.rs](https://rustup.rs/)
- **Microsoft C++ Build Tools** (*Desktop development with C++* workload)
- **WebView2 Runtime** (pre-installed on Windows 11)

## Local Setup

```bash
git clone https://github.com/rayvin04/phour.git
cd phour
pnpm install

# Launch full native Tauri v2 desktop app (Vite + Rust)
pnpm tauri:dev

# Or preview the React UI only in your browser (uses local fallback store)
pnpm dev
```

## Code Style & Architecture Principles

- **Local-first by default:** Never require network access, sign-in, or cloud keys for core features.
- **Keep Rust fast and focused:** Heavy filesystem, SQLite (`rusqlite`), `.docx`, and window management work belongs in `src-tauri/src/`.
- **Respect Phour's calm UI:** Minimal chrome, clear hierarchy, official brand palette (`#0B1018`, `#171E2B`, `#F1EEE8`, `#6D4AFF`, `#A18CBF`), and `Geist` / `Press Start 2P` / `IBM Plex Mono`.
- **Safe rendering:** Avoid `dangerouslySetInnerHTML`; parse Markdown or rich text into structured React nodes.

## Pull Request Checklist

- [ ] `pnpm build` (`tsc --noEmit && vite build`) exits cleanly with 0 errors.
- [ ] New Tauri commands follow existing `camelCase` JS / `snake_case` Rust IPC conventions.
- [ ] Changes keep existing local profile vaults (`notes/`, `stickies/`, `.phour/phour.db`) backwards-compatible.
- [ ] UI changes work cleanly in both **Dark** and **Light** modes.
- [ ] Brief description of what changed and how you tested it.
