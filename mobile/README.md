# Phour Mobile (`v2.0`)

**Local-first, offline-first mobile companion for Phour (Android, iOS & Installable PWA).**

Built with **React 19 + TypeScript + Vite + Motion + Capacitor**, sharing the exact same design system, workspace covers/icons, and optional explicit sync protocol (`phour.r4yv.tech/connect-desktop`) as **Phour Desktop (`v1.1`)** and **Phour Web**.

---

## Features

- **100% Offline-First:** Instant local storage + PWA Service Worker (`public/sw.js`) + 1-click JSON export/restore backup.
- **Floating Translucent Bottom Tab Bar:** 5 touch-first surfaces (`Home`, `Tasks`, `Focus`, `Habits`, `Notes`) with critically damped spring indicator and `>= 44px` hit targets.
- **Floating `+` Quick Capture Sheet:** 1-tap Task, Habit, or Note capture from anywhere on Home or Tasks.
- **Focus Runway + Offline Audio:** Draggable curved SVG arc dial, cyan `Press Start 2P` pixel countdown, Web Audio chimes, and offline ambient sounds (*Soft Rain*, *Brown Noise*).
- **Habits + 28-Day Heatmap:** 7-day interactive strip plus expandable 4-week calendar per habit with amber pixel streaks.
- **Notes + Markdown Preview:** Instant autosave, Pin toggle, safe `Write | Preview` toggle, and live word count.
- **Workspace Covers & Icons:** 8 pixel-art scenes, 6 gradients, 12 workspace icons, dynamic accent colors, and Dark/Light themes.
- **Optional Phour Web & Desktop Sync:** Paste a scoped sync token from `https://phour.r4yv.tech/connect-desktop` to explicitly **Pull** or **Push** whenever you choose.

---

## Run Locally or Install on Your Phone

```bash
pnpm install
pnpm dev
```

### Option A — Install Instantly as an Offline PWA (Android & iOS)
Deploy `phour-mobile` (e.g., Vercel or Netlify) and open it in **Chrome (Android)** or **Safari (iOS)** → **Add to Home Screen**. It launches fullscreen with the official Phour app icon and works offline.

### Option B — Build a Native Android `.apk` (No Android Studio Needed on Your PC)
Push this directory to a GitHub repo and run the included **`.github/workflows/android-apk.yml`** workflow (via **Actions → Run workflow** or a `mobile-v*` tag) to download `app-debug.apk`.
