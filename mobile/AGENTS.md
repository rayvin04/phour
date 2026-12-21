# AGENTS.md — Phour Mobile (`v2.0`) Craft & Engineering Guide

1. **Mandatory Design Skills:** Always apply `/impeccable`, `/apple-design`, `/ui-skills`, `/figma-use`, `/motion`, and `/design-qa` before designing or editing mobile UI.
2. **Mobile Ergonomics:** Keep all interactive touch targets `>= 44px`, use `100dvh` (`min-height: 100dvh`), respect `safe-area-inset-*`, hide desktop scrollbars inside `.mobile-scroll` and `.sheet-panel`, and keep bottom sheets on critically damped springs (`bounce: 0, duration: 0.26–0.28`).
3. **Brand & Contrast:** Maintain crisp contrast in both Dark (`#0C0F16` / `#131722`) and Light (`#F7F6F2` / `#FFFFFF`) themes, invert dark-stroke workspace icons (`.ws-icon-img`) on dark surfaces/covers, and keep readability scrims over pixel cover thumbnails.
4. **Offline-First & Data Safety:** Never require an account to launch. Cloud Sync (`src/lib/sync.ts`) is strictly opt-in and explicit.
