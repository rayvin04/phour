import {
  ChevronDown,
  Minus,
  Moon,
  Search,
  Square,
  StickyNote,
  Sun,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import type { Profile } from '@/types/phour'

interface TitlebarProps {
  profiles: Profile[]
  activeProfile: Profile | undefined
  theme: 'dark' | 'light'
  onSwitchProfile: (id: string) => void
  onToggleTheme: () => void
  onNewSticky: () => void
  onOpenCommandPalette: () => void
  onOpenSettingsProfiles: () => void
}

export function Titlebar({
  profiles,
  activeProfile,
  theme,
  onSwitchProfile,
  onToggleTheme,
  onNewSticky,
  onOpenCommandPalette,
  onOpenSettingsProfiles,
}: TitlebarProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-left" data-tauri-drag-region>
        <div className="brand-mark" data-tauri-drag-region>
          <img
            src={
              theme === 'dark'
                ? '/brand/phour-wordmark-dark.png'
                : '/brand/phour-wordmark-light.png'
            }
            alt="Phour"
            draggable={false}
            style={{
              height: 22,
              width: 'auto',
              display: 'block',
              pointerEvents: 'none',
              filter: theme === 'dark' ? 'brightness(1.06)' : 'none',
            }}
          />
        </div>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="profile-pill"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Switch local profile"
          >
            <span className="profile-dot" />
            <span>{activeProfile?.name ?? 'Personal'}</span>
            <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
          </button>

          {menuOpen && (
            <div
              style={{
                position: 'absolute',
                top: 32,
                left: 0,
                width: 210,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                borderRadius: 10,
                padding: 6,
                zIndex: 50,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-muted)',
                  padding: '4px 8px',
                  fontWeight: 600,
                }}
              >
                Local profiles
              </div>
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSwitchProfile(p.id)
                    setMenuOpen(false)
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    padding: '7px 8px',
                    borderRadius: 7,
                    border: 'none',
                    background:
                      p.id === activeProfile?.id ? 'var(--accent-soft)' : 'transparent',
                    color: 'var(--text-primary)',
                    fontSize: 12.5,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span>{p.name}</span>
                  {p.id === activeProfile?.id && (
                    <span style={{ fontSize: 11, color: 'var(--accent)' }}>Active</span>
                  )}
                </button>
              ))}
              <div
                style={{
                  height: 1,
                  background: 'var(--border-subtle)',
                  margin: '4px 0',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenSettingsProfiles()
                }}
                style={{
                  padding: '6px 8px',
                  borderRadius: 7,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                Manage local profiles...
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="titlebar-right">
        <button
          type="button"
          className="titlebar-search"
          onClick={onOpenCommandPalette}
          title="Open command palette (Ctrl+K)"
        >
          <Search size={12} />
          <span>Jump to...</span>
          <span className="kbd-hint">Ctrl K</span>
        </button>

        <button
          type="button"
          className="titlebar-action"
          onClick={onNewSticky}
          title="Pop out a new floating Sticky Note (Ctrl+Alt+N)"
        >
          <StickyNote size={13} />
          <span>Sticky</span>
        </button>

        <button
          type="button"
          className="titlebar-action"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          style={{ padding: '0 7px' }}
        >
          {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
        </button>

        <div className="win-controls">
          <button
            type="button"
            className="win-btn"
            onClick={() => void phourApi.minimizeWindow()}
            aria-label="Minimize"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="win-btn"
            onClick={() => void phourApi.toggleMaximizeWindow()}
            aria-label="Maximize"
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            className="win-btn close"
            onClick={() => void phourApi.closeWindow()}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </header>
  )
}
