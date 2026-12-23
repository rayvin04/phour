import {
  CheckSquare,
  Clock,
  FileText,
  FolderOpen,
  Home,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Palette,
  Repeat,
  Search,
  Settings,
  StickyNote,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CanvasCard, Habit, NavSection, NoteItem, Task } from '@/types/phour'

interface CommandPaletteProps {
  open: boolean
  tasks: Task[]
  habits: Habit[]
  notes: NoteItem[]
  canvasCards: CanvasCard[]
  onClose: () => void
  onNavigate: (section: NavSection) => void
  onSelectNote: (noteId: string) => void
  onNewNote: () => void
  onNewSticky: () => void
  onToggleWidget: (kind: 'todo' | 'habits' | 'focus') => void
  onOpenCoverModal: () => void
  onOpenShortcuts: () => void
}

interface PaletteItem {
  id: string
  label: string
  group: string
  hint?: string
  icon: typeof Home
  action: () => void
}

export function CommandPalette({
  open,
  tasks,
  habits,
  notes,
  canvasCards,
  onClose,
  onNavigate,
  onSelectNote,
  onNewNote,
  onNewSticky,
  onToggleWidget,
  onOpenCoverModal,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIndex(0)
      window.setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      { id: 'nav-home', label: 'Go to Home', group: 'Navigate', hint: 'Ctrl+1', icon: Home, action: () => onNavigate('home') },
      { id: 'nav-tasks', label: 'Go to Tasks', group: 'Navigate', hint: 'Ctrl+2', icon: CheckSquare, action: () => onNavigate('tasks') },
      { id: 'nav-habits', label: 'Go to Habits', group: 'Navigate', hint: 'Ctrl+3', icon: Repeat, action: () => onNavigate('habits') },
      { id: 'nav-focus', label: 'Go to Focus Runway', group: 'Navigate', hint: 'Ctrl+4', icon: Clock, action: () => onNavigate('focus') },
      { id: 'nav-notes', label: 'Go to Notes Vault', group: 'Navigate', hint: 'Ctrl+5', icon: FileText, action: () => onNavigate('notes') },
      { id: 'nav-canvas', label: 'Go to Spatial Canvas', group: 'Navigate', hint: 'Ctrl+6', icon: LayoutDashboard, action: () => onNavigate('canvas') },
      { id: 'nav-files', label: 'Go to Local Files', group: 'Navigate', hint: 'Ctrl+7', icon: FolderOpen, action: () => onNavigate('files') },
      { id: 'nav-settings', label: 'Go to Settings', group: 'Navigate', hint: 'Ctrl+8', icon: Settings, action: () => onNavigate('settings') },
      { id: 'act-cover', label: 'Customize Workspace Cover', group: 'Workspace', icon: Palette, action: onOpenCoverModal },
      { id: 'act-shortcuts', label: 'Keyboard Shortcuts', group: 'Workspace', hint: '?', icon: Keyboard, action: onOpenShortcuts },
      { id: 'act-new-note', label: 'New Markdown Note', group: 'Desktop', hint: 'Ctrl+Shift+N', icon: FileText, action: onNewNote },
      { id: 'act-sticky', label: 'New Floating Sticky Note', group: 'Desktop', hint: 'Ctrl+Alt+N', icon: StickyNote, action: onNewSticky },
      { id: 'act-todo', label: 'Toggle Today Widget', group: 'Desktop', icon: LayoutGrid, action: () => onToggleWidget('todo') },
      { id: 'act-habits', label: 'Toggle Habits Widget', group: 'Desktop', icon: Repeat, action: () => onToggleWidget('habits') },
      { id: 'act-focus-widget', label: 'Toggle Focus Mini-Timer Widget', group: 'Desktop', icon: Clock, action: () => onToggleWidget('focus') },
    ]
    const noteItems: PaletteItem[] = notes.slice(0, 8).map((n) => ({
      id: `note-${n.id}`,
      label: n.title,
      group: 'Notes Vault',
      hint: `.${n.extension}`,
      icon: FileText,
      action: () => onSelectNote(n.id),
    }))
    const taskItems: PaletteItem[] = tasks
      .filter((t) => !t.archived)
      .slice(0, 8)
      .map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        group: 'Tasks',
        hint: t.completed ? 'Done' : t.priority,
        icon: CheckSquare,
        action: () => onNavigate('tasks'),
      }))
    const habitItems: PaletteItem[] = habits.slice(0, 6).map((h) => ({
      id: `habit-${h.id}`,
      label: h.title,
      group: 'Habits',
      hint: `${h.streak}d streak`,
      icon: Repeat,
      action: () => onNavigate('habits'),
    }))
    const cardItems: PaletteItem[] = canvasCards.slice(0, 6).map((c) => ({
      id: `card-${c.id}`,
      label: c.title || 'Untitled card',
      group: 'Canvas',
      hint: 'Card',
      icon: LayoutDashboard,
      action: () => onNavigate('canvas'),
    }))
    const all = [...base, ...taskItems, ...noteItems, ...habitItems, ...cardItems]
    if (!query.trim()) return all
    const q = query.trim().toLowerCase()
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    )
  }, [tasks, habits, notes, canvasCards, query, onNavigate, onSelectNote, onNewNote, onNewSticky, onToggleWidget, onOpenCoverModal, onOpenShortcuts])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  if (!open) return null

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return
    onClose()
    item.action()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        background: 'rgba(5, 8, 13, 0.62)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 96,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(520px, calc(100% - 32px))',
          borderRadius: 14,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          boxShadow: '0 22px 54px rgba(0, 0, 0, 0.5)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 14px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Jump to view, note, or desktop widget..."
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSelectedIndex((i) => Math.min(items.length - 1, i + 1))
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSelectedIndex((i) => Math.max(0, i - 1))
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                runItem(items[selectedIndex])
              }
            }}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              outline: 'none',
              fontSize: 13.5,
              color: 'var(--text-primary)',
            }}
          />
          <span className="pill mono" style={{ fontSize: 10, padding: '2px 6px' }}>
            ESC
          </span>
        </div>

        <div style={{ maxHeight: 340, overflowY: 'auto', padding: 6 }}>
          {items.map((item, idx) => {
            const Icon = item.icon
            const active = idx === selectedIndex
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => runItem(item)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: active ? 'var(--accent-soft)' : 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: 13,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Icon size={15} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.label}
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {item.hint || item.group}
                </span>
              </button>
            )
          })}
          {items.length === 0 && (
            <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              No matching commands or notes.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
