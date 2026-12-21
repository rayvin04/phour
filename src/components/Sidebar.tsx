import {
  CheckSquare,
  Clock,
  FileText,
  FolderOpen,
  Home,
  LayoutGrid,
  Repeat,
  Settings,
  StickyNote,
} from 'lucide-react'
import { m } from 'motion/react'
import type { NavSection } from '@/types/phour'

interface SidebarProps {
  active: NavSection
  onSelect: (section: NavSection) => void
  openTasksCount: number
  notesCount: number
  onToggleWidget: (kind: 'todo' | 'habits') => void
  onNewSticky: () => void
}

const NAV_COLORS: Record<NavSection, string> = {
  home: 'var(--accent)',
  tasks: 'var(--cyan)',
  habits: 'var(--emerald)',
  focus: '#60a5fa',
  notes: 'var(--amber)',
  files: 'var(--orchid)',
  settings: 'var(--text-secondary)',
}

const PRIMARY_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'habits', label: 'Habits', icon: Repeat },
  { id: 'focus', label: 'Focus', icon: Clock },
]

const WORKSPACE_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'files', label: 'Files', icon: FolderOpen },
]

export function Sidebar({
  active,
  onSelect,
  openTasksCount,
  notesCount,
  onToggleWidget,
  onNewSticky,
}: SidebarProps) {
  const renderNav = (item: { id: NavSection; label: string; icon: typeof Home }) => {
    const Icon = item.icon
    const isActive = active === item.id
    const badge =
      item.id === 'tasks' && openTasksCount > 0
        ? openTasksCount
        : item.id === 'notes' && notesCount > 0
          ? notesCount
          : null

    return (
      <button
        key={item.id}
        type="button"
        className={`nav-item ${isActive ? 'active' : ''}`}
        onClick={() => onSelect(item.id)}
      >
        {isActive && (
          <m.span
            layoutId="phour-nav-pill"
            className="nav-active-pill"
            transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          />
        )}
        <span className="nav-item-content">
          <Icon
            size={16}
            className="nav-icon"
            style={{ color: isActive ? NAV_COLORS[item.id] : undefined }}
          />
          <span>{item.label}</span>
          {badge !== null && <span className="nav-badge">{badge}</span>}
        </span>
      </button>
    )
  }

  return (
    <aside className="sidebar">
      <div className="nav-group">
        <div className="nav-label">Daily</div>
        {PRIMARY_ITEMS.map(renderNav)}

        <div className="nav-label" style={{ marginTop: 8 }}>
          Local Vault
        </div>
        {WORKSPACE_ITEMS.map(renderNav)}

        <div className="nav-label" style={{ marginTop: 8 }}>
          System
        </div>
        {renderNav({ id: 'settings', label: 'Settings', icon: Settings })}
      </div>

      <div className="sidebar-widgets">
        <div className="nav-label" style={{ paddingTop: 2 }}>
          Desktop Widgets
        </div>
        <button type="button" className="widget-chip" onClick={onNewSticky}>
          <StickyNote size={14} style={{ color: 'var(--amber)' }} />
          <span>Pop-up Sticky</span>
        </button>
        <button
          type="button"
          className="widget-chip"
          onClick={() => onToggleWidget('todo')}
        >
          <LayoutGrid size={14} style={{ color: 'var(--cyan)' }} />
          <span>Today Widget</span>
        </button>
        <button
          type="button"
          className="widget-chip"
          onClick={() => onToggleWidget('habits')}
        >
          <Repeat size={14} style={{ color: 'var(--emerald)' }} />
          <span>Habits Widget</span>
        </button>
      </div>
    </aside>
  )
}
