import {
  CalendarDays,
  CalendarRange,
  CheckSquare,
  Clock,
  EyeOff,
  FileText,
  FolderOpen,
  Home,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  MoonStar,
  Palette,
  Repeat,
  Search,
  Settings,
  Sparkles,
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
  onOpenDailyNote: () => void
  onOpenVaultSearch: () => void
  onOpenEveningReview: () => void
  onOpenWeeklyReview?: () => void
  onOpenAiCopilot?: () => void
  onNewSticky: () => void
  onToggleAllStickies: () => void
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
  onOpenDailyNote,
  onOpenVaultSearch,
  onOpenEveningReview,
  onOpenWeeklyReview,
  onOpenAiCopilot,
  onNewSticky,
  onToggleAllStickies,
  onToggleWidget,
  onOpenCoverModal,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIndex(0)
      window.setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase()
    const matches = (label: string, group: string, extra = '') =>
      !q ||
      label.toLowerCase().includes(q) ||
      group.toLowerCase().includes(q) ||
      extra.toLowerCase().includes(q)

    const base: PaletteItem[] = [
      { id: 'nav-home', label: 'Go to Home', group: 'Navigate', hint: 'Ctrl+1', icon: Home, action: () => onNavigate('home') },
      { id: 'nav-tasks', label: 'Go to Tasks', group: 'Navigate', hint: 'Ctrl+2', icon: CheckSquare, action: () => onNavigate('tasks') },
      { id: 'nav-habits', label: 'Go to Habits', group: 'Navigate', hint: 'Ctrl+3', icon: Repeat, action: () => onNavigate('habits') },
      { id: 'nav-focus', label: 'Go to Focus Runway', group: 'Navigate', hint: 'Ctrl+4', icon: Clock, action: () => onNavigate('focus') },
      { id: 'nav-notes', label: 'Go to Notes Vault', group: 'Navigate', hint: 'Ctrl+5', icon: FileText, action: () => onNavigate('notes') },
      { id: 'nav-canvas', label: 'Go to Spatial Canvas', group: 'Navigate', hint: 'Ctrl+6', icon: LayoutDashboard, action: () => onNavigate('canvas') },
      { id: 'nav-files', label: 'Go to Local Files', group: 'Navigate', hint: 'Ctrl+7', icon: FolderOpen, action: () => onNavigate('files') },
      { id: 'nav-settings', label: 'Go to Settings', group: 'Navigate', hint: 'Ctrl+8', icon: Settings, action: () => onNavigate('settings') },
      { id: 'act-daily', label: 'Open Today’s Daily Note', group: 'Notes', hint: 'Ctrl+Shift+D', icon: CalendarDays, action: onOpenDailyNote },
      { id: 'act-vault-search', label: 'Full-Text Vault Search', group: 'Notes', hint: 'Ctrl+Shift+F', icon: Search, action: onOpenVaultSearch },
      { id: 'act-evening-review', label: 'Evening Review (Rollover & Check-In)', group: 'Daily', icon: MoonStar, action: onOpenEveningReview },
      ...(onOpenWeeklyReview
        ? [{ id: 'act-weekly-review', label: 'Weekly Review (7-Day Summary & Vault Note)', group: 'Daily', icon: CalendarRange, action: onOpenWeeklyReview }]
        : []),
      { id: 'act-new-note', label: 'New Markdown Note', group: 'Notes', hint: 'Ctrl+Shift+N', icon: FileText, action: onNewNote },
      { id: 'act-sticky', label: 'New Floating Sticky Note', group: 'Desktop', hint: 'Ctrl+Alt+N', icon: StickyNote, action: onNewSticky },
      { id: 'act-toggle-stickies', label: 'Show / Hide All Stickies', group: 'Desktop', hint: 'Ctrl+Alt+H', icon: EyeOff, action: onToggleAllStickies },
      { id: 'act-todo', label: 'Toggle Today Widget', group: 'Desktop', icon: LayoutGrid, action: () => onToggleWidget('todo') },
      { id: 'act-habits', label: 'Toggle Habits Widget', group: 'Desktop', icon: Repeat, action: () => onToggleWidget('habits') },
      { id: 'act-focus-widget', label: 'Toggle Focus Mini-Timer Widget', group: 'Desktop', icon: Clock, action: () => onToggleWidget('focus') },
      { id: 'act-cover', label: 'Customize Workspace Cover', group: 'Workspace', icon: Palette, action: onOpenCoverModal },
      ...(onOpenAiCopilot
        ? [{ id: 'act-ai-copilot', label: 'Local AI Copilot (Summarize / Tasks / Ask Vault)', group: 'Workspace', icon: Sparkles, action: onOpenAiCopilot }]
        : []),
      { id: 'act-shortcuts', label: 'Keyboard Shortcuts', group: 'Workspace', hint: '?', icon: Keyboard, action: onOpenShortcuts },
    ].filter((item) => matches(item.label, item.group, item.hint))

    // Filter across ALL vault items first so notes/tasks beyond index 8 remain searchable
    const noteItems: PaletteItem[] = notes
      .filter((n) => matches(n.title, 'Notes Vault', `${n.folder} ${n.excerpt}`))
      .slice(0, q ? 20 : 8)
      .map((n) => ({
        id: `note-${n.id}`,
        label: n.title,
        group: 'Notes Vault',
        hint: n.folder ? `${n.folder} · .${n.extension}` : `.${n.extension}`,
        icon: FileText,
        action: () => onSelectNote(n.id),
      }))
    const taskItems: PaletteItem[] = tasks
      .filter((t) => !t.archived && matches(t.title, 'Tasks', t.description ?? ''))
      .slice(0, q ? 16 : 8)
      .map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        group: 'Tasks',
        hint: t.completed ? 'Done' : t.priority,
        icon: CheckSquare,
        action: () => onNavigate('tasks'),
      }))
    const habitItems: PaletteItem[] = habits
      .filter((h) => matches(h.title, 'Habits'))
      .slice(0, q ? 12 : 6)
      .map((h) => ({
        id: `habit-${h.id}`,
        label: h.title,
        group: 'Habits',
        hint: `${h.streak}d streak`,
        icon: Repeat,
        action: () => onNavigate('habits'),
      }))
    const cardItems: PaletteItem[] = canvasCards
      .filter((c) => matches(c.title || 'Untitled card', 'Canvas', c.content))
      .slice(0, q ? 12 : 6)
      .map((c) => ({
        id: `card-${c.id}`,
        label: c.title || 'Untitled card',
        group: 'Canvas',
        hint: 'Card',
        icon: LayoutDashboard,
        action: () => onNavigate('canvas'),
      }))

    return [...base, ...noteItems, ...taskItems, ...habitItems, ...cardItems]
  }, [
    tasks,
    habits,
    notes,
    canvasCards,
    query,
    onNavigate,
    onSelectNote,
    onNewNote,
    onOpenDailyNote,
    onOpenVaultSearch,
    onOpenEveningReview,
    onNewSticky,
    onToggleAllStickies,
    onToggleWidget,
    onOpenCoverModal,
    onOpenShortcuts,
  ])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-palette-idx="${selectedIndex}"]`) as
      | HTMLElement
      | null
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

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

        <div ref={listRef} style={{ maxHeight: 340, overflowY: 'auto', padding: 6 }}>
          {items.map((item, idx) => {
            const Icon = item.icon
            const active = idx === selectedIndex
            return (
              <button
                key={item.id}
                data-palette-idx={idx}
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
