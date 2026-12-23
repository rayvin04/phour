import {
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  FolderOpen,
  Home,
  LayoutDashboard,
  LayoutGrid,
  Plus,
  Repeat,
  Settings,
  StickyNote,
} from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { getWorkspaceIconAsset } from '@/lib/covers'
import { ACCENT_PRESETS } from '@/lib/theme'
import type { NavSection, Profile } from '@/types/phour'

interface SidebarProps {
  collapsed?: boolean
  profiles: Profile[]
  activeProfile: Profile | undefined
  onSwitchProfile: (id: string) => void
  onOpenCreateWorkspace: () => void
  active: NavSection
  onSelect: (section: NavSection) => void
  openTasksCount: number
  notesCount: number
  onToggleWidget: (kind: 'todo' | 'habits' | 'focus') => void
  onNewSticky: () => void
}

const NAV_COLORS: Record<NavSection, string> = {
  home: 'var(--accent)',
  tasks: 'var(--cyan)',
  habits: 'var(--emerald)',
  focus: '#60a5fa',
  notes: 'var(--amber)',
  canvas: '#a78bfa',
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
  { id: 'canvas', label: 'Canvas', icon: LayoutDashboard },
  { id: 'files', label: 'Files', icon: FolderOpen },
]

export function Sidebar({
  collapsed = false,
  profiles,
  activeProfile,
  onSwitchProfile,
  onOpenCreateWorkspace,
  active,
  onSelect,
  openTasksCount,
  notesCount,
  onToggleWidget,
  onNewSticky,
}: SidebarProps) {
  const [wsOpen, setWsOpen] = useState(false)
  const wsMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!wsOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (wsMenuRef.current && !wsMenuRef.current.contains(e.target as Node)) {
        setWsOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWsOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [wsOpen])

  const accentHex = (accentId?: string) =>
    ACCENT_PRESETS.find((a) => a.id === accentId)?.hex ?? '#6D4AFF'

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
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-hidden={collapsed}>
      <div className="nav-group">
        {/* Prominent Workspace Switcher + New Workspace button */}
        <div ref={wsMenuRef} style={{ position: 'relative', marginBottom: 8 }}>
          <button
            type="button"
            onClick={() => setWsOpen((o) => !o)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              height: 40,
              padding: '0 10px',
              borderRadius: 10,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--specular-top)',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <AnimatePresence mode="wait" initial={false}>
                {getWorkspaceIconAsset(activeProfile?.iconPreset) ? (
                  <m.img
                    key={`ws-icon:${activeProfile?.iconPreset}`}
                    src={getWorkspaceIconAsset(activeProfile?.iconPreset) ?? ''}
                    alt=""
                    width={18}
                    height={18}
                    className="ws-icon-img"
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
                    style={{ width: 18, height: 18, objectFit: 'contain', flexShrink: 0 }}
                  />
                ) : (
                  <m.span
                    key={`ws-dot:${activeProfile?.accentId ?? 'default'}`}
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 3,
                      background: accentHex(activeProfile?.accentId),
                      flexShrink: 0,
                    }}
                  />
                )}
              </AnimatePresence>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeProfile?.name ?? 'Personal'}
              </span>
            </div>
            <ChevronDown size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          </button>

          {wsOpen && (
            <div
              style={{
                position: 'absolute',
                top: 46,
                left: 0,
                right: 0,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                borderRadius: 11,
                padding: 6,
                zIndex: 60,
                boxShadow: 'var(--shadow-pop)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '4px 8px' }}>
                Workspaces
              </div>
              {profiles.map((p) => {
                const current = p.id === activeProfile?.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSwitchProfile(p.id)
                      setWsOpen(false)
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      width: '100%',
                      padding: '7px 8px',
                      borderRadius: 7,
                      border: 'none',
                      background: current ? 'var(--accent-soft)' : 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: 12.5,
                      fontWeight: current ? 600 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {getWorkspaceIconAsset(p.iconPreset) ? (
                      <img
                        src={getWorkspaceIconAsset(p.iconPreset) ?? ''}
                        alt=""
                        width={15}
                        height={15}
                        className="ws-icon-img"
                        style={{ width: 15, height: 15, objectFit: 'contain', flexShrink: 0 }}
                      />
                    ) : (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 3,
                          background: accentHex(p.accentId),
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.name}
                    </span>
                  </button>
                )
              })}
              <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
              <button
                type="button"
                onClick={() => {
                  setWsOpen(false)
                  onOpenCreateWorkspace()
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  width: '100%',
                  padding: '7px 8px',
                  borderRadius: 7,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Plus size={14} />
                <span>New workspace</span>
              </button>
            </div>
          )}
        </div>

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
        <button
          type="button"
          className="widget-chip"
          onClick={() => onToggleWidget('focus')}
        >
          <Clock size={14} style={{ color: '#60a5fa' }} />
          <span>Focus Timer</span>
        </button>
      </div>
    </aside>
  )
}
