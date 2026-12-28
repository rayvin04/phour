<div align="center">

<img src="./assets/cover.jpg" alt="Phour — Local-first desktop workspace for Windows" width="100%" />

<br />
<br />

# Phour

**A fast, local-first, open-source desktop workspace for calm daily work.**
<br />
Tasks, habits, focus sessions, plain-file notes (`.md` / `.txt` / `.docx`), local PC folders, and floating desktop widgets — stored privately on your machine, with optional explicit sync to [Phour Web](https://phour.r4yv.tech).

<p>
  <a href="https://github.com/rayvin04/phour/releases">
    <img src="https://img.shields.io/github/v/release/rayvin04/phour?include_prereleases&style=for-the-badge&label=Download%20Windows&color=6D4AFF" alt="Download Windows Release" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-171E2B?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri%20v2-171E2B?style=for-the-badge&logo=tauri&logoColor=24C8D8" alt="Rust + Tauri v2" />
  <img src="https://img.shields.io/badge/UI-React%20%2B%20TypeScript-171E2B?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Storage-100%25%20Local--First-059669?style=for-the-badge" alt="100% Local-First" />
  <a href="https://github.com/rayvin04/phour-web">
    <img src="https://img.shields.io/badge/Cloud%20Companion-phour--web-363047?style=for-the-badge" alt="Phour Web Companion" />
  </a>
</p>

[Download & Platforms](#-download--platforms) · [Features](#-features) · [Local-First Architecture](#-local-first-architecture) · [Widgets & Stickies](#-windows-widgets--sticky-notes) · [Phour Web Sync](#-optional-phour-web-sync) · [Development](#-development)

</div>

---

## 📦 Download & Platforms

| Platform | Status | Download |
| :--- | :--- | :--- |
| **Windows 10 / 11 (64-bit)** | **Available (`v2.0.0` · ~4.8 MB)** | [Latest GitHub Release (`.exe` / `.msi`)](https://github.com/rayvin04/phour/releases) |
| **macOS (Apple Silicon / Intel)** | **Manual CI Ready (`v2.0.0`)** | Build `.dmg` via `pnpm tauri:build` or manual workflow dispatch |
| **Android & iOS (Mobile `mobile/`)** | **Available (`v2.0`)** | Offline PWA (`mobile/`) + LAN Wi-Fi Sync with Desktop |

> **No developer tools required:** End users downloading `.exe` / `.msi` / `.dmg` do **not** need VS Code, Visual Studio Build Tools, Rust, or Node — just double-click and install.
> **Windows SmartScreen note:** Early open-source preview installers aren't code-signed yet. If Windows shows *"Windows protected your PC"*, click **More info → Run anyway** (or build directly from source below).

---

## Why Phour Desktop?

Most productivity apps lock your notes and tasks behind cloud accounts, subscriptions, and heavy Electron wrappers. **Phour** takes the opposite approach:

- **Your files stay on your machine.** Notes live as real `.md` and `.txt` files inside a folder you choose; tasks, habits, and focus sessions live in a tiny local SQLite file (`phour.db`). Zero accounts required.
- **Rust-powered speed.** Built on **Tauri v2 + Rust**, keeping the installer lightweight (~10–15 MB) and background RAM low enough to leave desktop widgets and sticky notes running all day.
- **A calm GUI for your real work.** Mount real folders on your PC right inside **Files**, read `.docx` Word documents without leaving your workspace, and pop out notes onto your desktop as floating sticky notes.
- **Optional cloud bridge, zero lock-in.** Already use [phour.r4yv.tech](https://phour.r4yv.tech) (`phour-web`)? Link a local profile in **Settings** whenever you want to explicitly pull or push progress — with a clear diff preview before anything changes.

---

## ✨ Features

| Module | What it does |
| :--- | :--- |
| **Home & Insights** | Calm daily command center — Today's task progress, open/done pixel counters, Runway focus launcher, Evening Review, and toggleable Calm Local Analytics. |
| **Tasks 2.0 & Calendar** | Board, List & **Week/Month Time-Blocking Calendar**, natural-language quick-add (`tomorrow 3pm !high every week`), recurring tasks (`daily`, `weekdays`, `weekly`, `monthly`), Task ↔ Note linking, and Calm Evening Review. |
| **Habits** | Daily, Weekday, and flexible weekly goals (`3×/wk`, `5×/wk`, `1×/wk`) with 28-day heatmaps and zero streak guilt. |
| **Focus 2.0 & Soundscape Mixer** | Signature cyan pixel **Runway** dial, **Pomodoro Auto-Cycles** (`25/5`, `50/10`), **4-channel offline Web Audio Soundscape Mixer** (Rain, Brown Noise, Forest Breeze, Lo-Fi Drone), native Desktop Notifications, and 14-day Calm Local Analytics. |
| **Notes & Knowledge Graph** | Distraction-free TipTap Rich Notes with highlight-to-format floating bubble bar, `/` slash commands, `[[wikilinks]]`, `#tags`, **Interactive Knowledge Graph**, 1-click **Daily Notes** (`Ctrl+Shift+D`), Templates, inline screenshot paste, Full-Text Vault Search (`Ctrl+Shift+F`), and PDF/HTML export. |
| **Spatial Canvas 2.0** | Infinite dot-grid canvas with **curved Bézier connector arrows**, **live Vault Note embeds**, **Group Frames**, image paste, `Shift+Click` multi-select, `Ctrl+Z`/`Ctrl+Y` Undo/Redo, interactive Minimap, and PNG/JSON export. |
| **Files Explorer 2.0** | RustyFiles-inspired async Rust explorer with **Folder Tabs**, **Dual-Pane Split View**, **browse `.zip` archives as folders**, **Spacebar Quick Look**, `ext:`/`kind:` & recursive subfolder search, natural sorting, bounded LRU thumbnails, Storage Usage breakdown, and 1-click **Send to Phour**. |
| **Global Quick Capture** | Raycast-style floating bar (`Alt+Space` / `Ctrl+Shift+Space`) with `t`/`n`/`s`/`f`/`;` prefixes, offline `;snippets`, and opt-in local **Clipboard History**. |
| **Sticky Notes 2.0 & Widgets** | Edge-tuck auto-peek, corner pills, roll-up shade, `Ctrl+Alt+H` show/hide all stickies, Today/Habits/Focus floating desktop widgets, and Windows Tray mode. |
| **Ecosystem & Privacy** | **Obsidian & Notion Vault Importer**, opt-in **Local AI Copilot** (Ollama offline / OpenAI BYOK), **Zero-Cloud Local Wi-Fi Sync** (Desktop ↔ Mobile via 6-digit PIN), bundled **`phour-mcp`** stdio MCP server, and 1-click `.zip` backups. |

---

## 🪟 Windows Widgets & Sticky Notes

Phour Desktop runs lightweight, frameless multi-window surfaces synchronized over a live Rust event bus:

- **Pop-up Sticky Notes** — Spawn multiple color-tinted notes anywhere on your desktop (`Ctrl+Alt+N`), toggle **Always on Top** or **Pin to Desktop**, and auto-restore exact positions on restart.
- **Today's To-Do Widget** — Check off tasks and quick-add new items right from your desktop without opening the main window.
- **Interactive Habits Widget** — One-click daily habit check-ins with instant streak updates.
- **System Tray Mode** — Closing the main window tucks Phour cleanly into the Windows tray so your widgets and global hotkeys stay ready.

---

## 📁 Local-First Architecture

Each local profile lives inside a human-readable folder on your computer:

```text
Documents/Phour/
├── profiles.json              # Local profile registry
└── Personal/
    ├── notes/                 # Plain .md & .txt files (editable in Phour, VS Code, or Notepad)
    ├── stickies/              # Backing files for floating sticky notes
    └── .phour/
        ├── phour.db           # Embedded local SQLite database (Tasks, Habits, Focus, Canvas)
        ├── cover.<ext>        # Safely copied custom workspace cover image (optional)
        └── trash/             # Recoverable deleted Vault notes
```

---

## 🤖 Local AI / MCP Server (`phour-mcp`)

Phour Desktop bundles **`phour-mcp.exe`** (stdio JSON-RPC 2.0 MCP server) so AI tools like **Claude Desktop**, **Cursor**, or **Antigravity** can work with your offline workspaces — zero cloud required:

1. Open **Settings → Local AI / MCP Server**.
2. Click **Copy MCP Config JSON** and paste it into your MCP client config.
3. Available tools: `phour_list_workspaces`, `phour_list_tasks`, `phour_create_task`, `phour_toggle_task`, `phour_list_habits`, `phour_search_notes`, `phour_create_note`.

---

## ☁️ Optional Phour Web Sync

Phour Desktop works **100% offline forever**. If you also use [Phour Web](https://phour.r4yv.tech) ([`rayvin04/phour-web`](https://github.com/rayvin04/phour-web)):

1. Open **Settings → Phour Cloud Sync** and click **Connect in Browser**.
2. Approve access on `phour.r4yv.tech` — your desktop app receives a scoped, revocable sync token via `phour://` deep link (stored securely in **Windows Credential Manager**).
3. Bind a local profile **1-to-1** to a Phour Web workspace.
4. Preview exact local vs. cloud diffs before running **Smart Merge**, **Pull from Web**, or **Push to Web**.

> **Privacy boundary:** Only lightweight Tasks, Habits, Focus sessions, and Vault Notes sync. Mounted PC folders and local binary files **never leave your computer**.

---

## 🛠️ Tech Stack

- **Desktop Core:** [Rust](https://www.rust-lang.org/) + [Tauri v2](https://v2.tauri.app/)
- **Local Database:** Embedded SQLite via [`rusqlite`](https://github.com/rusqlite/rusqlite) (bundled, zero external dependencies)
- **Filesystem & Docs:** Native file browsing + pure-Rust `.docx` reader (`zip` + `quick-xml`)
- **Frontend UI:** React 19 + TypeScript + Vite + Motion + Lucide Icons
- **Typography & Palette:** `Geist`, `Press Start 2P`, `IBM Plex Mono` · Midnight `#0B1018`, Ink Navy `#171E2B`, Dark Plum `#363047`, Muted Orchid `#A18CBF`, Warm Ivory `#F1EEE8`
- **Secure Token Storage:** Windows Credential Manager (`keyring`)

---

## 🚀 Development

### Prerequisites (Windows)
- [Node.js](https://nodejs.org/) (v20+) & [`pnpm`](https://pnpm.io/)
- [Rust toolchain (`rustup`)](https://rustup.rs/)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (*Desktop development with C++* workload)
- WebView2 Runtime *(pre-installed on Windows 11)*

### Run Locally

```bash
# Clone the repository
git clone https://github.com/rayvin04/phour.git
cd phour

# Install frontend dependencies
pnpm install

# Launch the desktop app in development mode (Vite + Rust/Tauri)
pnpm tauri:dev

# Build a production Windows installer (.exe / .msi)
pnpm tauri:build
```

---

## 🗺️ Roadmap

- [x] **v0.1 (Windows Preview):** Frameless Windows 11 shell, local multi-profile SQLite + `.md`/`.txt` Vault, Home, Tasks, Habits, Focus, pure-Rust `.docx` reader, local PC folder explorer, Floating Sticky Notes, Today & Habits Widgets & System Tray
- [x] **v0.2 (Cloud Bridge & Reliability):** `phour-web` `/connect-desktop` + diff-preview Smart Merge sync, workspace rename/remove, safe Trash & hardened multi-window stickies
- [x] **v0.3 (Covers & Spatial Canvas):** Custom workspace covers (pixel scenes, gradients, solid/hex, local images), offline Spatial Canvas, and local Weekly Insights
- [x] **v0.4 (Local MCP & Craft Pass):** Built-in `phour-mcp` stdio server, universal `Ctrl+K` search, `AGENTS.md`, Apple-Design spring polish & accessible `AlertDialog`
- [x] **v0.5 (Public Release Polish):** Vault Trash Restore, 1-click local `.zip` backup, bundled `phour-mcp.exe` in installers & Windows + macOS `.dmg` release matrix
- [x] **v1.0 (Public Release):** Cohesive cross-view workspace covers, resizable snap-grid Spatial Canvas, Toast confirmations, `?` Keyboard Shortcuts cheat sheet & live visual QA pass
- [x] **v1.1 (Desktop Polish):** Floating Focus Mini-Timer widget, 22 Workspace Icons & 1-click Markdown summary export
- [x] **v2.0 (Mobile Companion in `mobile/`):** Offline-first mobile app (PWA + Capacitor Android `.apk`) with isolated workspaces, Task Details & Subtasks, Focus Runway + ambient audio, 28-day Habit heatmap, Notes Markdown preview, JSON backup & Phour Web Sync

---

## 📄 License

Phour is open-source software licensed under the [MIT License](./LICENSE).
<br />
Built with care by [Rayvin Gianan](https://github.com/rayvin04).
