# AGENTS.md — Phour Desktop Engineering & Design Craft Guide

These rules apply to **every** task, feature, bugfix, and UI pass inside `rayvin04/phour` (**Phour Desktop**). Read and follow them strictly before making changes.

---

## 1. Mandatory Design & Craft Skills (Always Use)

Before designing, building, refactoring, or polishing any UI in Phour Desktop, load and apply these skills:

- **`/impeccable`** — Primary design quality bar, hierarchy, layout rhythm, typography, color discipline, and craft floor.
- **`/apple-design`** — Fluid, physical motion (critically damped springs, `bounce: 0` by default, instant pointer-down feedback, interruptible transitions, reduced-motion & reduced-transparency support).
- **`/ui-skills`** — Strict UI constraints (compositor-only animations on `transform`/`opacity`, `tabular-nums`, `text-wrap: balance`/`pretty`, `aria-label` on icon-only buttons, `AlertDialog` for destructive actions, empty states with one clear next action).
- **`/figma-use`** — Use whenever pulling design context, tokens, assets, or specs from Figma.
- **`/motion`** — Use with `motion/react` (`LazyMotion` + `m.*`) for intentional micro-interactions.
- **`/design-qa`** — Compare rendered screens against visual targets before claiming UI work is finished.

> **Principle:** Keep Phour calm, icon-first, and visually distinctive — **never** turn it into a text-heavy generic SaaS template. Preserve signature elements (pixel display counters/clock, colored priority/category stats, curved Focus `ArcPicker`, custom workspace covers).

---

## 2. Phour Brand Identity & Typography

- **Official Palette:**
  - Midnight: `#0C0F16` / `#0B1018`
  - Ink Navy: `#131722` / `#171E2B`
  - Dark Plum: `#363047`
  - Muted Orchid: `#A18CBF`
  - Warm Ivory: `#FAF9F7` / `#F1EEE8`
- **Typography:**
  - **Body & UI:** `Geist` (`500` weight for crisp metadata/captions — never thin illegible gray text).
  - **Pixel Display:** `Press Start 2P` strictly for hero headings, task stat counters, and focus clock.
  - **Monospace:** `Cascadia Mono` / `JetBrains Mono` strictly for file paths, shortcuts, JSON snippets, and code blocks.
- **Logos:** Always use the official Phour assets (light wordmark on dark mode, midnight wordmark on light mode). Verify visibility in both themes.

---

## 3. Apple-Design & UI-Skills Craft Floor

- **Response:** Tactile feedback on `:active` / pointer-down (`transform: scale(0.97)` on buttons, `<= 120ms ease-out`).
- **Animation:** Animate **only** compositor properties (`transform`, `opacity`). Default springs: `type: 'spring', bounce: 0, duration: 0.22–0.35`. Always honor `@media (prefers-reduced-motion: reduce)` and `@media (prefers-reduced-transparency: reduce)`.
- **Typography:** `text-wrap: balance` on headings, `text-wrap: pretty` on body copy/subtitles, `font-variant-numeric: tabular-nums` on numbers, badges, timers, and streaks.
- **Accessibility & Focus:** Every icon-only button requires an `aria-label`. All modals and dialogs dismiss cleanly on `Escape`. Destructive or irreversible actions require an accessible `AlertDialog` (`role="alertdialog"`) confirmation.
- **Never block paste** in any `<input>` or `<textarea>`.

---

## 4. Strict Data Safety Rule (Non-Negotiable)

- **NEVER delete user files on disk** when uninstalling Phour, removing a workspace bookmark, unmounting a PC folder, or removing an opened file entry.
- Deleting a Vault note moves it safely into `<vault>/.phour/trash/`.
- Custom workspace cover images are **copied** into `<vault>/.phour/cover.<ext>` — never move, overwrite, or delete the user's original image file.
- Local SQLite data (`<vault>/.phour/phour.db`) and `.md`/`.txt` notes stay 100% offline unless the user explicitly triggers Cloud Sync in Settings.

---

## 5. Tauri v2 Windows Engineering Gotchas

1. **Multi-window routing:** Always use **hash fragments** (`index.html#surface=sticky&noteId=...`), **never** `?query` strings — Tauri v2's embedded Windows asset resolver treats `?` as part of the filename and returns a blank 404 page.
2. **Frameless window drag regions:** Never place `data-tauri-drag-region` on a `<header>` wrapping clickable buttons (Close/Pin/Color). Place it **only** on an empty spacer `<div>` between controls.
3. **Closing floating windows:** Call Rust `close_current_window` (`window.destroy()`) for floating stickies/widgets, and keep `"core:window:allow-destroy"` in `capabilities/default.json`.
4. **Floating window visibility:** Spawn widgets and stickies with `.always_on_top(true)`, `.focused(true)`, `.visible(true)`, and explicit coordinates so Windows doesn't hide them behind the main window.
5. **Global shortcuts:** In `tauri-plugin-global-shortcut`, always filter on `event.state() == ShortcutState::Pressed` to prevent double-firing on key release.
6. **Multiple Rust binaries:** Keep `default-run = "phour"` in `src-tauri/Cargo.toml` so `tauri build` targets the main GUI binary while `phour-mcp` builds cleanly as the stdio MCP server binary.
7. **Windows shell note:** PowerShell 5.1 does not support `&&`/`||` — use `;` and quote paths with spaces. Add `$env:USERPROFILE\.cargo\bin` to `$env:PATH` when invoking `cargo` or `pnpm tauri:build`.
