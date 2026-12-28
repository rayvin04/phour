# Changelog

All notable changes to **Phour Desktop** (`rayvin04/phour`) are documented here.

## [2.5.1] — Layout Overhaul, Workspace Icon Tab Fix & 4-Tab Settings Redesign
- **Fixed Workspace Cover & Icon Modal (`WorkspaceCoverModal.tsx`):** Clicking an icon or color no longer jumps back to the Image tab or spams confirmation toasts — you can freely preview every icon and cover in place.
- **4-Tab Organized Settings (`SettingsView.tsx`):** Grouped Settings into 4 crisp tabs (`Workspaces & Widgets`, `Sync, Backup & Import`, `AI Copilot & MCP`, `Appearance & Logs`) and merged the duplicate `.zip` Backup/Restore card into **Local Data, Backup & Trash**.
- **Full-Height Aligned Workbenches (`NotesView`, `FilesView`, `DayTimelineView`, `TasksView`):** Fixed floating-short left sidebars in Notes and Local Files (`align-items: stretch`), hid irrelevant List/Board filter bars on Timeline & Calendar views, fixed 1-line task description truncation at compact widths (`1120px`), and added idle view prefetching to eliminate `"Loading view..."` flashes.

## [2.5.0] — Offline Mobile PWA LAN CSP, Local CSS Snippets & Frontend Code-Splitting
- **Obsidian-Style Local CSS Snippets (`Settings → Appearance → Custom CSS Snippets`):** Drop `.css` files into `<vault>/snippets/` and toggle them live without rebuilding Phour.
- **Offline Mobile PWA & Local Wi-Fi CSP (`mobile/`):** Bumped offline Service Worker cache (`phour-mobile-v2-5`), added `mobile-web-app-capable`, and allowed private RFC1918 LAN IPs (`192.168.*`, `10.*`, `172.*`) in Mobile CSP `connect-src` so phones on home Wi-Fi connect seamlessly to Desktop LAN Sync.
- **Frontend Code-Splitting (`vite.config.ts`):** Split `vendor-tiptap`, `vendor-highlight`, `vendor-motion`, `vendor-icons`, and `vendor-react` chunks for faster cold-start and cleaner production bundles.

## [2.4.0] — Visual Hourly Day Timeline, Bulk Task Actions & Weekly Review Ritual
- **Visual Hourly Day Timeline (`Tasks → Timeline`):** Drag unscheduled tasks onto any 06:00–23:00 hourly slot (or pick a quick-assign time), see a live current-time line on Today, and launch a linked Focus sprint directly from any time block.
- **Bulk Task Actions & Smart Filter Tabs (`Tasks`):** Added `Overdue` and `Unscheduled` filter tabs plus a **Bulk** selection mode to batch-complete, move to tomorrow, or set High Priority across multiple tasks in one click.
- **Weekly Review Ritual (`Home`, `Tasks`, & `Ctrl+K → Weekly Review`):** Summarizes the last 7 days (completed tasks, focus minutes, habit check-ins, notes updated), captures wins/friction/next-week priorities, and saves a clean `Weekly Review — YYYY-Www.md` note into your vault’s `Reviews/` folder.

## [2.3.0] — Power Notes 3.0: Multi-Note Tabs, Callout & Date Slash Commands, and Source Image Paste
- **Multi-Note Tabs (`NotesView.tsx`):** Keep up to 12 open vault notes in a persistent tab strip above the editor with file-type indicators, middle-click or `×` close (auto-flushing saves), and a `+` quick-new-note button.
- **Expanded `/` Slash Commands (`RichNoteEditor.tsx`):** Added **Callout — Note (`[!NOTE]`)**, **Callout — Tip (`[!TIP]`)**, **Callout — Warning (`[!WARNING]`)**, and **Today’s Date (`YYYY-MM-DD`)** blocks directly to the `/` slash command menu.
- **Source & Split Mode `Ctrl+V` Screenshot Paste (`NotesView.tsx`):** Pasting any clipboard image in raw Markdown Source or Split mode now saves it into `<vault>/.phour/note-assets/` and inserts clean Markdown image syntax at your cursor.

## [2.2.0] — Instant Offline QR Wi-Fi Sync, Habit/Session Union Merge & 1-Click Vault .zip Backup
- **Offline SVG QR Code for Zero-Cloud Wi-Fi Sync (`Settings → Local Wi-Fi Sync`):** Renders a 100%-offline scannable QR code for `phour-lan://pair?...` right in Desktop Settings, paired with `?lanPair=` deep-link auto-fill in Phour Mobile.
- **Habit Check-In Union Merge & Bidirectional Focus Sessions over Wi-Fi (`lan_sync.rs` + Phour Mobile):** Checking off a habit on your phone now set-unions `completedDates` with Desktop without ever overwriting PC check-ins, and Focus sessions sync bidirectionally so 14-day Calm Analytics stays identical on both devices.
- **1-Click Full Vault `.zip` Backup & Safe Restore (`Settings → Full Vault .zip Backup`):** Runs a clean SQLite WAL checkpoint and exports `phour.db`, Markdown notes, stickies, and canvas assets into a single portable `.zip`. Restoring a `.zip` always creates a **new workspace** (with zip-slip & executable filtering) so existing files are never overwritten.

## [2.1.0] — Full Bidirectional Wi-Fi LAN Sync (Tasks, Habits & Vault Notes) + Updated Shortcuts Guide
- **Bidirectional Zero-Cloud Wi-Fi Sync for Vault Notes (`lan_sync.rs` + Phour Mobile):** `POST /api/lan-sync/merge` now merges **Markdown Vault Notes** alongside Tasks and Habits (storing new phone notes cleanly into your Desktop vault's `Mobile/` folder and returning Desktop vault notes to Phour Mobile while preserving local pinned states).
- **Updated Keyboard Shortcuts Reference (`?`):** Added Spatial Canvas Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), `Shift+Click` Multi-Select, and Files Explorer 2.0 Quick Look (`Space`, `↑/↓`, `Enter`, `Backspace`) shortcuts.

## [2.0.1] — Mobile Zero-Cloud Wi-Fi Sync Client & Desktop UX Polish
- **Zero-Cloud Local Wi-Fi Sync Client in Phour Mobile (`Settings → Zero-Cloud Wi-Fi Sync`):** Paste the `phour-lan://pair?...` URI from Phour Desktop (or enter your Desktop LAN URL + 6-digit PIN), test `/health`, and merge tasks & habits directly over local Wi-Fi with zero cloud servers.
- **1-Click AI Copilot in Notes (`Notes → Copilot`):** Summarize, extract tasks, or polish the active note right from the Notes toolbar after flushing pending edits.
- **Spatial Canvas Visible Undo / Redo & Multi-Select Pill:** Dedicated Undo (`Ctrl+Z`) and Redo (`Ctrl+Y`) buttons with live disabled states plus a `{N} selected` indicator when multi-selecting cards with `Shift+Click`.

## [2.0.0] — Milestone Release: Zero-Cloud Wi-Fi LAN Sync, Pomodoro Auto-Cycles, Flexible Habits, Canvas Undo/Redo & Clipboard History
- **Zero-Cloud Local Wi-Fi Sync (`Settings → Zero-Cloud Local Wi-Fi Sync`):** Built-in pure-Rust LAN HTTP sync server (`lan_sync.rs`) with 6-digit PIN authentication and pairing URI so **Phour Mobile** and **Phour Desktop** sync directly over home Wi-Fi with zero cloud servers.
- **Pomodoro Auto-Cycles (`25 / 5` & `50 / 10`):** Automatically transitions from a completed Focus sprint into a calm emerald Break countdown with 1-click **Skip break** and break-complete notifications.
- **Flexible Weekly Habit Targets (`3× / week`, `5× / week`, `Weekdays`, `1× / week`, `Daily`):** Live weekly progress counter (`2/3 wk`) so rest days never punish your streak.
- **Spatial Canvas Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) & `Shift+Click` Multi-Select:** Select multiple cards to move together and undo/redo card moves and resizes cleanly.
- **Opt-In Offline Clipboard History (`Quick Capture → Clipboard`):** Local-only 25-item clipboard ring right inside `Alt+Space` Quick Capture alongside `;snippets`.
- **Updated `README.md` (`v2.0.0`):** Complete documentation of the `v2.0.0` local-first workspace.

## [1.9.0] — Obsidian / Notion Vault Importer & Opt-In Local AI Copilot (Ollama / BYOK)
- **Obsidian & Notion Vault Importer (`Settings → Obsidian & Notion Vault Importer`):** Pick any local Obsidian vault or Notion Markdown export folder to copy up to 500 notes and image assets into your Phour vault while preserving folder hierarchy and stripping Notion's 32-char hex UUID suffixes — 100% read-only on your source folder.
- **Opt-In Local AI Copilot (`Settings` & `Ctrl+K → Local AI Copilot`):** Off by default with zero background network calls. Connect to local **Ollama** (`http://127.0.0.1:11434`, with 1-click local model detection) or any **OpenAI-compatible BYOK** endpoint (API key stored securely in Windows Credential Manager) to summarize notes, extract action items directly into Phour Tasks, polish writing, or ask questions grounded in your local vault.
- **GitHub Actions Manual-Only Trigger:** Switched `.github/workflows/release.yml` to `workflow_dispatch` only so local builds and tag pushes never trigger unwanted CI failure emails.

## [1.8.0] — Focus Soundscape Mixer, Desktop Notifications & Calm Local Analytics
- **4-Channel Offline Focus Soundscape Mixer (`Focus → Offline Soundscape Mixer`):** Layer **Soft Rain**, **Brown Noise**, **Forest Breeze** (LFO-modulated pine wind), and **Lo-Fi Drone** (warm ambient Cmaj9 pad + vinyl dust) with independent sliders and 1-click presets (`Silent`, `Rainy Desk`, `Deep Cabin`, `Pine Breeze`) — 100% Web Audio synthesis with zero external audio bloat, persisted across sessions.
- **Native Desktop Notifications & Scheduled Task Reminders (`Alerts on/off`):** Opt-in Windows desktop notifications when a Focus block finishes or when a task scheduled for today reaches its due time.
- **Calm Local Analytics (`Focus` & `Home → Insights`):** 100% offline 14-day Focus minutes bar chart, 7-day task completion velocity delta, 7-day habit consistency & streak tracking, and time-of-day focus rhythm detection (`Morning`, `Afternoon`, `Evening`, `Late Night`).

## [1.7.0] — App-Wide Rust Performance & Files Explorer 2.0 (RustyFiles Edition)
- **App-Wide Rust & SQLite Performance Upgrades:**
  - Cached one-time SQLite migrations per vault + WAL tuning (`PRAGMA synchronous = NORMAL`, `busy_timeout = 5000`, `temp_store = MEMORY`, `cache_size = -16000`) and covering indexes so Tasks, Notes, Stickies, Widgets, and Quick Capture never stall each other.
  - Moved heavy disk/archive/document IPC calls (`list_directory`, `search_directory_recursive`, `list_zip_entries`, `extract_zip_archive`, `scan_folder_disk_usage`, `read_text_file_smart`, `read_file_data_url`, `read_docx`) onto `tauri::async_runtime::spawn_blocking` so the window never freezes on large folders.
  - Enabled optimized Rust release profile (`lto = "thin"`, `strip = true`, `panic = "abort"`, `codegen-units = 4`) for snappier execution and lean installers.
- **Files Explorer 2.0 — Tier 1:**
  - **Folder Tabs (`Ctrl+T` / `Ctrl+W`) & Dual-Pane Split View:** Browse multiple folders at once and copy or move files side-by-side between your Phour Vault and mounted PC folders.
  - **Browse `.zip` Archives Like Folders:** Click straight into `.zip` files to inspect nested folders, preview `.md`/`.txt`/code/images inside without extracting, or extract safely with zip-slip protection and collision auto-renaming (`name (2).ext`).
  - **Spacebar Quick Look, Keyboard Navigation & Dockable Preview:** Navigate with `↑ / ↓ / Enter / Backspace / F2`, toggle centered Quick Look with `Space`, step through files while previewing, and dock the inline preview **Right or Bottom**.
  - **Smart Filter (`ext:`, `-ext:`, `kind:`, `*`) + Async Subfolder Search & Natural Sorting:** Filter with queries like `report ext:pdf,docx` or `kind:image`, search subfolders asynchronously (skipping `node_modules` & `.git`), and sort naturally (`Chapter 2` before `Chapter 10`) with ascending/descending toggle.
  - **Smart Text Decoding & Bounded 32 MB LRU Thumbnail Cache:** Decodes UTF-8 BOM, UTF-16 LE/BE, and legacy text encodings cleanly, head-previews huge (>5 MB) log files safely, and bounds Grid/Gallery thumbnail memory.
- **Files Explorer 2.0 — Tier 2:**
  - **Safe File Ops:** New Folder, Rename (`F2`), Duplicate, Copy Path, and Copy/Move strictly scoped to Vault & mounted PC folders (never silently deletes user files).
  - **1-Click "Send to Phour":** Import `.md`/`.txt`/`.docx` straight into Notes, drop images onto Spatial Canvas, or create a Task referencing any file.
  - **Mini Storage Usage Breakdown (`Usage`):** Background Rust scan showing the largest subfolders and files with visual proportion bars.

## [1.6.0] — Spatial Canvas 2.0: Curved Connector Arrows, Live Vault Note Embeds, Group Frames & Export
- **Curved Connector Arrows (`canvas_edges` SQLite table):** Hover any card or frame to reveal 4 directional port handles — drag from any handle to another card to draw smooth cubic Bézier arrows with arrowheads, editable midpoint labels, color swatches, and cascade cleanup when cards are deleted.
- **Live Vault Note Embeds (`Embed note`):** Drop any local `.md` or `.txt` vault note directly onto your spatial canvas — previews stay synced with your real local files and include a 1-click jump button straight into the Notes workbench.
- **Group Frames (`Frame`):** Create translucent labeled Group Frames behind cards to organize architecture, study maps, or project phases — dragging a frame moves every card inside it together.
- **Interactive Minimap, Fit-to-Content & 1-Click Export:** Jump across large boards with the bottom-right Minimap, auto-frame everything with **Fit**, or export your entire board locally as a crisp HiDPI **PNG** snapshot or portable **`.canvas.json`**.

## [1.5.0] — Tasks 2.0: Calendar & Time-Blocking, Recurring Tasks, Natural-Language Add & Calm Evening Review
- **Calendar & Time-Blocking View (`Tasks → Board | List | Calendar`):** Switch seamlessly into an interactive **Week Time-Block** hourly schedule (`07:00–21:00` + Anytime strip + draggable Unscheduled tray + daily Focus minutes badges) or a **Month Overview** grid — drag any task onto a day or time slot to reschedule instantly.
- **Natural-Language Task Quick-Add:** Type phrases like `Ship Q2 deck tomorrow 3pm !high every week` directly into Tasks (or Quick Capture `Alt+Space`) and watch live detected pills for date, time, priority, and recurrence before pressing Enter.
- **Recurring Tasks (`daily`, `weekdays`, `weekly`, `monthly`):** Stored in local SQLite (`recurrence` column) — completing a recurring task automatically spawns the next scheduled occurrence (and `weekdays` skips Saturday & Sunday cleanly).
- **Calm Evening Review (`Evening Review` in Home, Tasks & `Ctrl+K`):** Guided 3-step shutdown modal to roll unfinished/overdue tasks to tomorrow in one click, check off today's habits, and log a 1-line win directly into today's `Daily/YYYY-MM-DD.md` note.
- **Task ↔ Vault Note Linking:** Link any task to a local `.md`/`.txt` vault note inside Task Details and jump directly into the note from the task row or modal.

## [1.4.0] — Raycast-Style Global Quick Capture (`Alt+Space`) & Local Snippets
- **Global Floating Quick Capture Bar (`Alt+Space` / `Ctrl+Shift+Space` & Tray):** Summon a lightweight centered floating launcher from anywhere in Windows without switching windows — press `Esc` to dismiss back to your app cleanly.
- **Natural-Language Capture Prefixes:**
  - `t <task> tomorrow 3pm !high` → creates a local Task with parsed due date (`today`, `tomorrow`, `next week`, weekdays, `in 3d`, ISO dates), time (`3pm`, `14:30`), and priority (`!high`, `!med`, `!low`).
  - `n <thought>` → appends a timestamped bullet straight into today's `Daily/YYYY-MM-DD.md` note (creating it automatically if needed).
  - `s <note>` → pops out a pre-filled floating Sticky Note right onto your desktop.
  - `f [minutes]` → opens Phour and launches a deep work Focus Runway session immediately.
  - Plain typing → fuzzy-searches all local Notes, Tasks, Habits, Mounted PC Folders, and quick actions.
- **100% Offline Text Snippets (`;trigger`):** Built-in Snippets tab to create, manage, and copy reusable text templates (`;standup`, `;meet`, `;bug`, or custom triggers) in one keystroke — completely local, never uploaded.

## [1.3.2] — Deep Bug-Audit & Reliability Polish
- **Command Palette (`Ctrl+K`) Full-Vault Search:** Fixed truncation bug where notes/tasks past the first 8 items were unreachable in `Ctrl+K`, added Daily Note, Full-Text Vault Search, and Show/Hide All Stickies actions, and added keyboard auto-scroll.
- **Focus Ambient Audio & Timer Stability:** Lifted Focus ambient soundscapes (Rain / Brown noise), mute toggle, and linked task into `App.tsx` so switching tabs never kills your ambient audio or resets your linked task; guarded `00:00` timer restarts cleanly across Focus and the Focus Widget.
- **Task Detail Modal & Focus Shortcut:** Moved the Task detail & subtasks editor into a centered modal (`Esc` to close) with a 1-click **Focus** button so clicking any task in long lists opens immediately in view.
- **Canvas Unmount Flush & Image Cache Fix:** Automatically flushes unsaved inline card edits when leaving Canvas and stops redundant image data-URL re-reads.
- **Notes Bubble Menu, Settings Deep-Link & Midnight Rollover:** Dismisses the selection bubble bar on scroll/`Esc`, updates Settings live on `phour://sync-connected` deep links, adds a Show/Hide All Stickies control, refreshes Home greeting/date past midnight, and clears all `cargo clippy --all-targets` warnings to zero.

## [1.3.1] — Distraction-Free Notes: Highlight-to-Format Bubble Bar, Full-Screen Focus & Clean Outlines
- **Highlight-to-Format Floating Icon Bubble Bar:** Removed the permanent 2-row formatting toolbar by default so your writing surface stays calm and distraction-free — simply **highlight any text** to reveal a sleek floating icon-only formatting bar (Headings H1–H3, Bold, Italic, Underline, Strike, Highlight, Inline Code, Align, Checklist, Quote, Link), or click the `Type` icon anytime to pin the full toolbar.
- **Toggleable Notes List Sidebar & 1-Click Full-Screen Writing:** Collapse the left Notes list panel (`PanelLeftClose` / `PanelLeftOpen`) independently or click **Full-Screen Focus** (`Maximize2` / `Esc`) to hide the app sidebar, hero banner, filters, notes list, and inspector for pure full-screen writing.
- **Cleaner Outlines, Excerpts & Quiet Inspector:** Stripped `++`, `==`, `~~`, and raw Markdown markers from Outline headings and note list excerpts, fixed template starter bullets, and removed verbose empty-state helper text from the right Inspector.

## [1.3.0] — Obsidian Knowledge Graph, Daily Notes, Templates, Inline Images & Vault Search
- **Interactive Vault Knowledge Graph (`Notes → Graph`):** Force-directed HiDPI canvas visualizing all notes, `[[wikilinks]]`, `#tags`, uncreated ghost links, and orphan notes — drag nodes, pan/zoom, filter/highlight in real time, and click any node to jump straight to that note.
- **1-Click Daily Notes (`Ctrl+Shift+D`) & Note Templates:** Automatically opens or creates `Daily/YYYY-MM-DD.md` pre-populated with your open tasks, plus a **Templates** menu (`Daily Note`, `Meeting Notes`, `Study Summary`, `Project Spec`, `Weekly Review`).
- **Inline Images & Screenshot Paste (`Ctrl+V`):** Paste screenshots, drag-and-drop images, or pick images directly inside Rich Notes — stored safely in `.phour/note-assets/` using portable Markdown image links and included automatically in `.zip` workspace backups.
- **Full-Text Vault Search (`Ctrl+Shift+F`):** Search across every note's title, folder, `#tags`, and full body text with ranked results, line numbers, and highlighted snippets.
- **Clean HTML & PDF Print Export:** Export any formatted note as standalone `.html` or print/save cleanly as a styled **PDF** right from the Inspector.

## [1.2.1] — Sticky Notes 2.0: Edge-Tuck Auto-Peek, Corner Pills, Roll-Up & Checklists
- **Tuck to Screen Edge with Auto-Peek:** Snap any floating Sticky Note flush against the left or right edge of your monitor as a sleek `36 × 152` vertical pull-tab — hover over the tab to peek your note open, and move away to tuck it right back automatically (inspired by StickyEdges & StickyDock).
- **Hide in Any Corner as a Compact Pill:** Park a sticky cleanly in the Top-Left, Top-Right, Bottom-Left, or Bottom-Right corner (automatically clamped above the Windows Taskbar) as a compact color-tinted pill, and click once to expand right out from that corner.
- **Roll-Up / Shade Mode:** Double-click the sticky title bar (or click the roll-up chevron) to collapse a sticky vertically down to a `38px` strip without moving it.
- **Instant Hide / Show All Stickies (`Ctrl+Alt+H` & Tray):** Minimize/hide individual stickies (`Minus` / `Ctrl+M`) or toggle visibility of all floating stickies globally with `Ctrl+Alt+H` or the Windows System Tray menu.
- **Interactive Checklists, Ghost Opacity & Focus Polish:** Toggle clickable checkboxes right inside a sticky, cycle Ghost Dim opacity (`100% / 85% / 70%`), adjust font size (`12px–18px`), enjoy auto-quieting unfocused chrome, and jump straight into Phour's full Notes workbench in 1 click.

## [1.2.0] — Obsidian + Google Docs Rich Notes Workbench
- **Rich WYSIWYG + Live Markdown Editor (`TipTap v3`):** Full Google Docs-style formatting toolbar (Undo/Redo, Normal + Heading 1–4 styles, Bold `Ctrl+B`, Italic `Ctrl+I`, Underline `Ctrl+U`, Strikethrough, Highlight, Inline Code, Text Alignment, Bullet/Numbered/Interactive Checklists, Blockquotes, Syntax-Highlighted Code Blocks in 15 languages, Markdown Tables with row/column controls, Dividers, and Hyperlinks) — every `.md` note still saves cleanly as portable Markdown on disk.
- **Slash Commands (`/`) & `[[Wikilinks]]`:** Type `/` to insert any block with keyboard navigation, or type `[[` to search and link any note in your local vault (clicking uncreated `[[Links]]` creates and opens them automatically).
- **Obsidian Knowledge Inspector:** Collapsible right sidebar showing live **Document Outline (TOC)** with click-to-scroll headings, **Backlinks** with context snippets, **Outgoing Links**, clickable **`#tags`** (plus Vault `#tag` filter chips), reading time estimate, **Readable Line Length (`72ch`)** toggle, and 1-click `.md`/`.txt` export.
- **3 Seamless Editor Modes:** Switch instantly between **Rich**, **Source** (raw Markdown), and **Split** (side-by-side Source + Preview).

## [1.1.2] — Local Files Explorer, Spatial Canvas Images, Sticky Fix & Security Hardening
- **Redesigned Local Files Explorer:** Antigravity-style Side Preview pane + Expandable Full-Size modal (`Maximize2` / double-click), List / Medium Tiles / Large Image Preview Grid views, Back/Forward/Up/Refresh + clickable Breadcrumbs, instant Filter & Sort, and native inline previews for PDFs (`Blob` URL up to 25 MB), images/SVGs, `.docx`, Markdown, code/text, audio, and video.
- **Spatial Canvas Image Cards:** Add images via file picker, `Ctrl+V` clipboard paste, or drag-and-drop (safely copied into `.phour/canvas-assets/` and included in `.zip` backups).
- **Windows WebView2 Sticky & Widget Deadlock Fix:** Spawned all floating windows (`sticky-*`, `widget-*`) asynchronously off the main Win32 UI thread using plain `index.html` + `initialization_script`, saved stickies as `.txt`, and synced Light/Dark theme + Accent changes live across open floating windows.
- **Layout, Motion & Visual Polish:** Collapsible sidebar toggle (button + `Ctrl+B`), full-width left-to-right workspace layout, smooth crossfade cover & spring icon transitions, crisp white icons on dark covers, and color-coded file extension pills (`.md`, `.txt`, `.docx`, `.pdf`, code/data, images).
- **Security Hardening, Automated Tests & Local Diagnostics:** Enabled strict Tauri v2 & Mobile CSP, split least-privilege floating window capabilities, added Rust filesystem path/write guards, added 18 automated tests (`cargo test` + `Vitest` + Web sync security tests), fixed `notes_index` `UNIQUE` constraint on trashed note restore, and added zero-PII rotating local logs (`Diagnostics & Local Logs` in Settings).

## [1.1.1] — Full-Codebase Bug Audit & Reliability Release
- **Mobile ↔ Phour Web Sync & CORS:** Aligned Mobile `pull`/`push` payload contracts (`remoteId`, `localId`, active-workspace scoping) and added CORS + `OPTIONS` preflight support on `phour-web` sync routes.
- **Wall-Clock Focus Timers & Persistence:** Upgraded Desktop (`FocusView`, `FocusWidgetSurface`) and Mobile Focus timers to wall-clock timing with StrictMode-safe single completion, and lifted Desktop's active Focus timer into `App.tsx` so switching tabs never cancels a running session.
- **Sticky Note Flush & Window Safety:** Added synchronous flush-on-close/blur and window bounds persistence in `StickySurface`, and switched `close_all_floating_windows` to `win.destroy()`.
- **SQLite WAL Backup Checkpoint & Local Timezone Streaks:** Added `PRAGMA wal_checkpoint(TRUNCATE)` before `.zip` backup export, switched Rust `compute_streak` to `chrono::Local`, and replaced naive `+1/-1` streaks in Mobile & preview with proper consecutive-day calculation.
- **UX & Bundle Polish:** `Ctrl+K` now opens the exact clicked note, fixed Tauri `listen()` unsubscribe races, added missing widget `aria-label`s, enabled pinch-to-zoom + `safeId()` on Mobile, and code-split secondary desktop views with `React.lazy`.

## [1.1.0] — Focus Mini-Timer Widget, Workspace Icons & Markdown Export
- **Floating Focus Mini-Timer Widget:** Compact always-on-top Windows desktop focus timer (`270 × 210`) with cyan pixel countdown, `15m / 25m / 45m` presets, Pin toggle, Tray shortcut, and automatic SQLite session logging.
- **22 Workspace Icons (matching `phour-web`):** Pick an icon for any local workspace right inside the Cover/Appearance modal; displays in the Sidebar workspace switcher and across every view's `WorkspaceHero` banner.
- **1-Click Export Summary (`.md`):** Export all tasks, habits, focus totals, and notes in the active workspace into a single clean Markdown file.

## [1.0.0] — Public Release
- **Live Browser Visual & Functional QA:** Verified all 8 views (`Home`, `Tasks`, `Habits`, `Focus`, `Notes`, `Canvas`, `Files`, `Settings`), Workspace Cover modal, Light/Dark themes, and `Ctrl+K` Command Palette with **0 console errors**.
- **Button Layout Polish:** Prevented 2-line label wrapping on action buttons next to inputs (`white-space: nowrap; flex-shrink: 0;`).
- **Keyboard Shortcuts Cheat Sheet (`?`):** Instant modal listing global shortcuts, `Ctrl+1..8` view navigation, and Spatial Canvas controls.

## [0.6.0] — Cohesive Covers, Canvas Resize & Toast Feedback
- **Shared `WorkspaceHero`:** Active workspace covers (pixel scenes, gradients, solid/hex colors, copied PC images) now carry consistently across all views.
- **Upgraded Spatial Canvas:** Double-click empty grid to drop a card, 24px snap-to-grid toggle, bottom-right card resize handles, and `ConfirmDialog` delete protection.
- **Agency & Forgiveness:** Added accessible `ConfirmDialog` for habit deletion and non-blocking spring `Toast` confirmations.

## [0.5.0] — Backup, Trash Restore & Cross-Platform Release CI
- **Vault Trash Restore:** Recover deleted `.md`/`.txt` notes directly from `.phour/trash/` inside Settings.
- **1-Click Local ZIP Backup:** Export the active workspace (`notes/`, `stickies/`, `phour.db`, custom cover) to a timestamped `.zip` archive offline.
- **Bundled Local MCP Binary & macOS CI:** Auto-bundled `phour-mcp` alongside `phour` and upgraded GitHub Actions to a Windows + macOS `.dmg` matrix.

## [0.4.0] — Built-in Local Phour MCP Server & Craft Pass
- **Local Phour MCP Server (`phour-mcp`):** Offline JSON-RPC 2.0 stdio server with 7 tools for Claude Desktop, Cursor, and Antigravity + 1-click config copy in Settings.
- **Apple-Design & UI-Skills Polish:** Tactile pointer-down feedback, `prefers-reduced-motion` & `prefers-reduced-transparency` support, universal `Ctrl+K` search, and `AGENTS.md`.

## [0.3.0] — Custom Workspace Covers, Spatial Canvas & Weekly Insights
- **Custom Workspace Covers:** 8 pixel-art scenes, 14 gradients, 8 solid swatches, custom hex picker, and safe PC image copy (`.phour/cover.*`).
- **Offline Spatial Canvas:** Infinite dot-grid board with draggable colored cards backed by local SQLite.
- **Local Weekly Insights:** 3-stat weekly summary strip on Home.

## [0.2.0 – 0.2.1] — Multi-Window Hardening & Phour Web Cloud Bridge
- Hash-routed floating Sticky Notes (`Ctrl+Alt+N`), Today Widget, Habits Widget, and System Tray.
- Explicit Phour Web Sync Bridge (`phour://auth`, Windows Credential Manager, diff-preview Smart Merge).
- Workspace creation, rename, and safe bookmark removal (never deletes files on disk).

## [0.1.0] — Initial Windows Local-First Preview
- Frameless Windows 11 Tauri v2 + Rust + React 19 shell, embedded SQLite + `.md`/`.txt` Hybrid Vault, pure-Rust `.docx` reader, and local PC folder explorer.
