<div align="center">

<img src="./assets/cover.jpg" alt="Phour — Local-first desktop workspace" width="100%" />

<br />
<br />

# Phour

**A fast, local-first, open-source desktop workspace for calm daily work.**
<br />
Tasks, habits, focus sessions, plain-file notes (`.md` / `.txt` / `.docx`), local PC folders, and floating desktop widgets — stored privately on your machine, with optional explicit sync to [Phour Web](https://phour.r4yv.tech).

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-6D4AFF?style=for-the-badge" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri%20v2-18181B?style=for-the-badge&logo=tauri&logoColor=24C8D8" alt="Rust + Tauri v2" />
  <img src="https://img.shields.io/badge/UI-React%20%2B%20TypeScript-18181B?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Platform-Windows%2011-18181B?style=for-the-badge&logo=windows11&logoColor=0078D4" alt="Windows 11" />
  <img src="https://img.shields.io/badge/Storage-100%25%20Local--First-059669?style=for-the-badge" alt="100% Local-First" />
  <a href="https://github.com/rayvin04/phour-web">
    <img src="https://img.shields.io/badge/Companion-phour--web-6D4AFF?style=for-the-badge" alt="Phour Web Companion" />
  </a>
</p>

[Features](#-features) · [Local-First Architecture](#-local-first-architecture) · [Widgets & Stickies](#-windows-widgets--sticky-notes) · [Phour Web Sync](#-optional-phour-web-sync) · [Development](#-development) · [Roadmap](#-roadmap)

</div>

---

## Why Phour Desktop?

Most productivity apps lock your notes and tasks behind cloud accounts, subscriptions, and slow Electron wrappers. **Phour** takes the opposite approach:

- **Your files stay on your machine.** Notes live as real `.md` and `.txt` files inside a folder you choose; tasks, habits, and focus sessions live in a tiny local SQLite file (`phour.db`). Zero accounts required.
- **Rust-powered speed.** Built on **Tauri v2 + Rust**, keeping the installer lightweight (~10–15 MB) and background RAM low enough to leave desktop widgets and sticky notes running all day.
- **A calm GUI for your real work.** Mount real folders on your PC right inside **Files**, read `.docx` Word documents without leaving your workspace, and pop out notes onto your desktop as floating sticky notes.
- **Optional cloud bridge, zero lock-in.** Already use [phour.r4yv.tech](https://phour.r4yv.tech) (`phour-web`)? Link a local profile in **Settings** whenever you want to explicitly pull or push progress — with a clear diff preview before anything changes.

---

## ✨ Features

| Module | What it does |
| :--- | :--- |
| **Home** | Calm daily command center — Today's task progress, open/done pixel counters, Runway focus launcher, and daily habit check-ins. |
| **Tasks** | Fast local Kanban & List views with priorities, due dates, tags, instant search, and zero network latency. |
| **Habits** | Daily & weekly habit tracking with live pixel streak counters and zero streak guilt. |
| **Focus** | Signature cyan pixel **Runway** countdown timer with curved `ArcPicker` duration selector and session history. |
| **Notes** | Native live editor for local `.md` & `.txt` files, built-in Rust `.docx` reader (with 1-click *Import as `.md`* & *Open in Word*), and instant pop-out to Sticky Notes. |
| **Files** | Mount and pin real folders from your computer as a clean project workspace GUI — never uploaded to the cloud. |
| **Local Profiles** | Create unlimited independent offline profiles (`Personal`, `Work`, `School`) with zero cloud or Google sign-in required. |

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
        └── phour.db           # Embedded local SQLite database (Tasks, Habits, Focus, metadata)
```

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
- **Filesystem & Docs:** Native file watching (`notify`) + pure-Rust `.docx` reader (`zip` + `quick-xml`)
- **Frontend UI:** React 19 + TypeScript + Vite + Motion + Lucide Icons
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

- [x] Architecture blueprint, hybrid vault model & open-source repository setup
- [ ] **v0.1 (Windows Core):** Frameless Windows 11 shell, local multi-profile SQLite + `.md`/`.txt` Vault, Home, Tasks, Habits & Focus
- [ ] **v0.2 (Workspace & Docs):** Rust `.docx` reader, live file watcher, local PC folder explorer (`Files`)
- [ ] **v0.3 (Desktop Surfaces):** Pop-up Sticky Notes, Today's To-Do Widget, Interactive Habits Widget, System Tray & global hotkeys
- [ ] **v0.4 (Cloud Bridge):** Explicit `phour://` deep-link auth & diff-preview sync with `phour-web`
- [ ] **v1.5:** Built-in **Phour Local MCP Server** (for Claude, Cursor & AI agents), Spatial Canvas & **macOS** build
- [ ] **v2.0:** Local-first **Mobile companion app** (Android / iOS)

---

## 📄 License

Phour is open-source software licensed under the [MIT License](./LICENSE).
<br />
Built with care by [Rayvin Gianan](https://github.com/rayvin04).
