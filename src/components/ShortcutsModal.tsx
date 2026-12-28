import { Keyboard, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect } from 'react'

interface ShortcutsModalProps {
  open: boolean
  onClose: () => void
}

const GROUPS: { title: string; items: { keys: string; label: string }[] }[] = [
  {
    title: 'Global & Quick Actions',
    items: [
      { keys: 'Alt + Space', label: 'Global Quick Capture bar (anywhere in Windows · fallback Ctrl+Shift+Space)' },
      { keys: 'Ctrl + K', label: 'Open universal Command Palette' },
      { keys: 'Ctrl + \\', label: 'Toggle sidebar (works everywhere)' },
      { keys: 'Ctrl + Alt + N', label: 'Pop out floating Sticky Note (anywhere in Windows)' },
      { keys: 'Ctrl + Alt + H', label: 'Show / Hide all floating Sticky Notes instantly' },
      { keys: 'Ctrl + Shift + N', label: 'Create a new Markdown note' },
      { keys: 'Ctrl + Shift + D', label: 'Open or create today’s Daily Note' },
      { keys: 'Ctrl + Shift + F', label: 'Full-text search across all vault notes' },
      { keys: '?', label: 'Show keyboard shortcuts' },
      { keys: 'Esc', label: 'Close active modal, palette, or sticky note' },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: 'Ctrl + 1', label: 'Home' },
      { keys: 'Ctrl + 2', label: 'Tasks' },
      { keys: 'Ctrl + 3', label: 'Habits' },
      { keys: 'Ctrl + 4', label: 'Focus Runway' },
      { keys: 'Ctrl + 5', label: 'Notes & Docs' },
      { keys: 'Ctrl + 6', label: 'Spatial Canvas' },
      { keys: 'Ctrl + 7', label: 'Local Files' },
      { keys: 'Ctrl + 8', label: 'Settings' },
    ],
  },
  {
    title: 'Spatial Canvas',
    items: [
      { keys: 'Double-click', label: 'Drop a new card at cursor' },
      { keys: 'Shift + Click', label: 'Multi-select cards to move together' },
      { keys: 'Ctrl + Z / Ctrl + Y', label: 'Undo / Redo card moves and resizes' },
      { keys: 'Ctrl + V', label: 'Paste an image onto the canvas' },
      { keys: 'Drag background', label: 'Pan around the dot-grid canvas' },
      { keys: 'Ctrl + Scroll', label: 'Zoom in / out (45% – 160%)' },
      { keys: 'Delete', label: 'Delete selected connector arrow' },
    ],
  },
  {
    title: 'Local Files Explorer',
    items: [
      { keys: 'Space', label: 'Open Quick Look instant preview modal' },
      { keys: '↑ / ↓', label: 'Navigate files and folders with keyboard' },
      { keys: 'Enter', label: 'Open folder, browse .zip archive, or preview file' },
      { keys: 'Backspace', label: 'Go up to parent folder' },
    ],
  },
]

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 240,
        background: 'rgba(5, 8, 13, 0.68)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(520px, 100%)',
          maxHeight: 'calc(100vh - 48px)',
          overflowY: 'auto',
          borderRadius: 16,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-pop)',
          padding: 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Keyboard size={16} style={{ color: 'var(--accent)' }} />
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Keyboard Shortcuts</h2>
          </div>
          <button type="button" className="win-btn" onClick={onClose} aria-label="Close shortcuts">
            <X size={15} />
          </button>
        </div>

        <div className="stack" style={{ gap: 14 }}>
          {GROUPS.map((group) => (
            <div key={group.title} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-muted)',
                }}
              >
                {group.title}
              </div>
              {group.items.map((item) => (
                <div
                  key={item.keys}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <span style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{item.label}</span>
                  <span className="pill mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                    {item.keys}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </m.div>
    </div>
  )
}
