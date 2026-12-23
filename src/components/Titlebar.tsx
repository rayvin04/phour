import {
  Minus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Square,
  StickyNote,
  Sun,
  X,
} from 'lucide-react'
import { phourApi } from '@/lib/phour-bridge'

interface TitlebarProps {
  theme: 'dark' | 'light'
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  onToggleTheme: () => void
  onNewSticky: () => void
  onOpenCommandPalette: () => void
}

export function Titlebar({
  theme,
  sidebarCollapsed,
  onToggleSidebar,
  onToggleTheme,
  onNewSticky,
  onOpenCommandPalette,
}: TitlebarProps) {
  return (
    <header className="titlebar">
      <div className="titlebar-left" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className="win-btn"
          style={{ width: 30, height: 28 }}
          onClick={onToggleSidebar}
          title={sidebarCollapsed ? 'Show sidebar (Ctrl+B)' : 'Hide sidebar (Ctrl+B)'}
          aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          aria-pressed={!sidebarCollapsed}
        >
          {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
        <div className="brand-mark" style={{ borderRight: 'none', paddingLeft: 4 }}>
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
            }}
          />
        </div>
      </div>

      <div data-tauri-drag-region style={{ flex: 1, height: '100%' }} />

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
          <StickyNote size={13} style={{ color: 'var(--amber)' }} />
          <span>Sticky</span>
        </button>

        <button
          type="button"
          className="titlebar-action"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          style={{ padding: '0 8px' }}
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
