import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  GripHorizontal,
  LayoutGrid,
  Maximize2,
  Minus,
  PanelLeftClose,
  PanelRightClose,
  Pin,
  PinOff,
  Plus,
  Type,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
import type { NoteItem } from '@/types/phour'

const COLORS = [
  { id: 'amber', hex: '#fbbf24' },
  { id: 'violet', hex: '#8b5cf6' },
  { id: 'mint', hex: '#34d399' },
  { id: 'rose', hex: '#fb7185' },
  { id: 'slate', hex: '#a7aab8' },
]

type StickyMode =
  | 'normal'
  | 'shaded'
  | 'dock-left'
  | 'dock-right'
  | 'peek-left'
  | 'peek-right'
  | 'corner-tl'
  | 'corner-tr'
  | 'corner-bl'
  | 'corner-br'

type CornerId = 'tl' | 'tr' | 'bl' | 'br'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const OPACITY_STEPS = [1, 0.85, 0.7] as const

export function StickySurface({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<NoteItem | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [color, setColor] = useState('amber')
  const [pinned, setPinned] = useState(true)
  const [saved, setSaved] = useState(true)

  const [mode, setMode] = useState<StickyMode>('normal')
  const [lastCorner, setLastCorner] = useState<CornerId | null>(null)
  const [autoPeek, setAutoPeek] = useState<boolean>(() => {
    try {
      return localStorage.getItem('phour_sticky_autopeek') !== '0'
    } catch {
      return true
    }
  })
  const [dockMenuOpen, setDockMenuOpen] = useState(false)
  const [checklistView, setChecklistView] = useState(false)
  const [newCheckItem, setNewCheckItem] = useState('')
  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('phour_sticky_fontsize'))
      return n >= 12 && n <= 18 ? n : 13.5
    } catch {
      return 13.5
    }
  })
  const [opacityIdx, setOpacityIdx] = useState(0)
  const [windowFocused, setWindowFocused] = useState(true)
  const [hovered, setHovered] = useState(false)

  const timerRef = useRef<number | null>(null)
  const peekInTimerRef = useRef<number | null>(null)
  const peekOutTimerRef = useRef<number | null>(null)
  const pendingRef = useRef<{ title: string; content: string; color: string } | null>(null)
  const normalRectRef = useRef<Rect>({ x: 160, y: 140, width: 320, height: 360 })

  const colorRef = useRef(color)
  const pinnedRef = useRef(pinned)
  const modeRef = useRef<StickyMode>(mode)
  const autoPeekRef = useRef(autoPeek)
  colorRef.current = color
  pinnedRef.current = pinned
  modeRef.current = mode
  autoPeekRef.current = autoPeek

  const clearPeekTimers = () => {
    if (peekInTimerRef.current) {
      window.clearTimeout(peekInTimerRef.current)
      peekInTimerRef.current = null
    }
    if (peekOutTimerRef.current) {
      window.clearTimeout(peekOutTimerRef.current)
      peekOutTimerRef.current = null
    }
  }

  const flushSave = useCallback(async () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const pending = pendingRef.current
    if (!pending) return
    pendingRef.current = null
    await phourApi.updateNote({
      id: noteId,
      title: pending.title,
      content: pending.content,
      color: pending.color,
      isSticky: true,
    })
    setSaved(true)
  }, [noteId])

  const captureNormalRect = useCallback(async () => {
    if (!isTauriRuntime() || modeRef.current !== 'normal') return
    try {
      const win = getCurrentWindow()
      const [pos, size, scale] = await Promise.all([
        win.outerPosition(),
        win.innerSize(),
        win.scaleFactor(),
      ])
      const sf = scale > 0 ? scale : 1
      const w = size.width / sf
      const h = size.height / sf
      if (w >= 220 && h >= 180) {
        normalRectRef.current = {
          x: pos.x / sf,
          y: pos.y / sf,
          width: w,
          height: h,
        }
      }
    } catch {
      // ignore
    }
  }, [])

  const applyMode = useCallback(
    async (
      nextMode: StickyMode,
      nativeOverride?:
        | 'normal'
        | 'shaded'
        | 'dock-left'
        | 'dock-right'
        | 'peek-left'
        | 'peek-right'
        | 'corner-tl'
        | 'corner-tr'
        | 'corner-bl'
        | 'corner-br'
        | 'expand-tl'
        | 'expand-tr'
        | 'expand-bl'
        | 'expand-br',
    ) => {
      clearPeekTimers()
      setDockMenuOpen(false)
      if (modeRef.current === 'normal' && nextMode !== 'normal') {
        await captureNormalRect()
      }
      if (nextMode.startsWith('corner-')) {
        setLastCorner(nextMode.slice('corner-'.length) as CornerId)
      } else if (nextMode === 'dock-left' || nextMode === 'dock-right') {
        setLastCorner(null)
      }
      setMode(nextMode)
      modeRef.current = nextMode
      try {
        await phourApi.setStickyLayoutMode(nativeOverride ?? nextMode, normalRectRef.current)
      } catch {
        // Browser preview fallback stays responsive
      }
    },
    [captureNormalRect],
  )

  const hideToTray = useCallback(async () => {
    clearPeekTimers()
    setDockMenuOpen(false)
    try {
      await flushSave()
    } catch {
      // ignore
    }
    await phourApi.setStickyLayoutMode('hide', normalRectRef.current)
  }, [flushSave])

  const closeSafely = useCallback(async () => {
    clearPeekTimers()
    try {
      await flushSave()
    } catch {
      // Never block closing a sticky note on save failure
    } finally {
      await phourApi.closeWindow()
    }
  }, [flushSave])

  useEffect(() => {
    void phourApi
      .getNote(noteId)
      .then((loaded) => {
        setNote(loaded)
        setTitle(loaded.title)
        setContent(loaded.content)
        setColor(loaded.color === 'default' ? 'amber' : loaded.color)
      })
      .catch(() => {
        setTitle('Quick Note')
      })
  }, [noteId])

  // Track window focus so chrome gently recedes while working in other apps (GNOME Sticky pattern)
  useEffect(() => {
    const onFocus = () => setWindowFocused(true)
    const onBlur = () => {
      setWindowFocused(false)
      setDockMenuOpen(false)
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        void closeSafely()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        void hideToTray()
      } else if (e.key === 'Escape') {
        if (dockMenuOpen) {
          setDockMenuOpen(false)
          return
        }
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          if (modeRef.current === 'peek-left') void applyMode('dock-left')
          else if (modeRef.current === 'peek-right') void applyMode('dock-right')
          else void closeSafely()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [applyMode, closeSafely, dockMenuOpen, hideToTray])

  // Persist sticky window coordinates & size across restarts ONLY when in normal mode
  useEffect(() => {
    if (!isTauriRuntime()) return
    let disposed = false
    let boundsTimer: number | null = null
    const win = getCurrentWindow()

    const persistBounds = () => {
      if (modeRef.current !== 'normal') return
      if (boundsTimer) window.clearTimeout(boundsTimer)
      boundsTimer = window.setTimeout(() => {
        if (modeRef.current !== 'normal') return
        void Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor()]).then(
          ([pos, size, scale]) => {
            const sf = scale > 0 ? scale : 1
            const w = size.width / sf
            const h = size.height / sf
            if (w < 220 || h < 180) return
            normalRectRef.current = { x: pos.x / sf, y: pos.y / sf, width: w, height: h }
            void phourApi.saveStickyWindowState({
              noteId,
              x: pos.x / sf,
              y: pos.y / sf,
              width: w,
              height: h,
              color: colorRef.current,
              alwaysOnTop: pinnedRef.current,
              isOpen: true,
            })
          },
        )
      }, 350)
    }

    const unsubs: (() => void)[] = []
    void win
      .onMoved(persistBounds)
      .then((fn) => {
        if (disposed) fn()
        else unsubs.push(fn)
      })
      .catch(() => {})
    void win
      .onResized(persistBounds)
      .then((fn) => {
        if (disposed) fn()
        else unsubs.push(fn)
      })
      .catch(() => {})

    return () => {
      disposed = true
      if (boundsTimer) window.clearTimeout(boundsTimer)
      for (const fn of unsubs) fn()
    }
  }, [noteId])

  const scheduleSave = (nextTitle: string, nextContent: string, nextColor: string) => {
    pendingRef.current = { title: nextTitle, content: nextContent, color: nextColor }
    setSaved(false)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      void flushSave()
    }, 280)
  }

  const togglePin = async () => {
    const next = !pinned
    setPinned(next)
    await phourApi.setWindowPin(next)
  }

  const toggleAutoPeek = () => {
    setAutoPeek((prev) => {
      const next = !prev
      try {
        localStorage.setItem('phour_sticky_autopeek', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  const adjustFontSize = (delta: number) => {
    setFontSize((prev) => {
      const next = Math.min(18, Math.max(12, Math.round((prev + delta) * 2) / 2))
      try {
        localStorage.setItem('phour_sticky_fontsize', String(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const handleToggleShade = () => {
    if (mode === 'shaded') void applyMode('normal')
    else void applyMode('shaded')
  }

  const handleQuickTuckRight = () => {
    if (mode === 'dock-right' || mode === 'peek-right') void applyMode('normal')
    else void applyMode('dock-right')
  }

  const handleExpandFromCorner = () => {
    const corner = lastCorner
    if (corner) {
      void applyMode('normal', `expand-${corner}`)
    } else {
      void applyMode('normal')
    }
  }

  // Auto-peek on hover when tucked to left or right edge
  const handleEdgeMouseEnter = () => {
    setHovered(true)
    if (!autoPeekRef.current) return
    if (modeRef.current === 'dock-left' || modeRef.current === 'dock-right') {
      clearPeekTimers()
      const targetPeek = modeRef.current === 'dock-left' ? 'peek-left' : 'peek-right'
      peekInTimerRef.current = window.setTimeout(() => {
        void applyMode(targetPeek)
      }, 140)
    }
  }

  const handleShellMouseLeave = () => {
    setHovered(false)
    clearPeekTimers()
    if (!autoPeekRef.current) return
    if (modeRef.current === 'peek-left' || modeRef.current === 'peek-right') {
      const activeTag = document.activeElement?.tagName
      const isEditing = activeTag === 'INPUT' || activeTag === 'TEXTAREA'
      if (isEditing) return
      const targetDock = modeRef.current === 'peek-left' ? 'dock-left' : 'dock-right'
      peekOutTimerRef.current = window.setTimeout(() => {
        const stillEditing =
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        if (!stillEditing && (modeRef.current === 'peek-left' || modeRef.current === 'peek-right')) {
          void applyMode(targetDock)
        }
      }, 520)
    }
  }

  // Interactive checklist parsing & toggling
  const parsedLines = useMemo(() => {
    return content.split(/\r?\n/).map((line, index) => {
      const match = line.match(/^(\s*[-*]\s+)\[([ xX])\]\s?(.*)$/)
      if (match) {
        return {
          index,
          kind: 'check' as const,
          prefix: match[1],
          checked: match[2].toLowerCase() === 'x',
          text: match[3],
        }
      }
      return { index, kind: 'text' as const, raw: line }
    })
  }, [content])

  const checklistStats = useMemo(() => {
    const checks = parsedLines.filter((l) => l.kind === 'check')
    return {
      total: checks.length,
      done: checks.filter((l) => l.kind === 'check' && l.checked).length,
    }
  }, [parsedLines])

  const toggleChecklistLine = (lineIdx: number) => {
    const lines = content.split(/\r?\n/)
    const line = lines[lineIdx]
    if (line === undefined) return
    const nextLine = line.replace(/^(\s*[-*]\s+)\[([ xX])\]/, (_m, prefix, mark) => {
      return `${prefix}[${String(mark).toLowerCase() === 'x' ? ' ' : 'x'}]`
    })
    lines[lineIdx] = nextLine
    const nextContent = lines.join('\n')
    setContent(nextContent)
    scheduleSave(title, nextContent, color)
  }

  const appendChecklistItem = (text = '') => {
    const line = `- [ ] ${text}`
    const nextContent = content.trim() ? `${content.replace(/\s+$/, '')}\n${line}` : line
    setContent(nextContent)
    scheduleSave(title, nextContent, color)
  }

  const isEdgeDocked = mode === 'dock-left' || mode === 'dock-right'
  const isCornerPill =
    mode === 'corner-tl' || mode === 'corner-tr' || mode === 'corner-bl' || mode === 'corner-br'
  const isPeeked = mode === 'peek-left' || mode === 'peek-right'
  const isQuiet = !windowFocused && !hovered && !dockMenuOpen
  const shellOpacity = OPACITY_STEPS[opacityIdx]
  const displayTitle = title.trim() || note?.title || 'Quick Note'

  // 1. EDGE-TUCKED VERTICAL TAB (36x152 flush against monitor left or right edge)
  if (isEdgeDocked) {
    const isLeft = mode === 'dock-left'
    return (
      <div
        className={`surface-shell sticky-shell sticky-${color} sticky-edge-tab ${isLeft ? 'edge-left' : 'edge-right'}`}
        onMouseEnter={handleEdgeMouseEnter}
        onMouseLeave={() => {
          setHovered(false)
          clearPeekTimers()
        }}
      >
        <button
          type="button"
          className="sticky-edge-trigger"
          onClick={() => void applyMode('normal')}
          title={`Expand "${displayTitle}" (${autoPeek ? 'Hover to peek, click to un-dock' : 'Click to expand'})`}
          aria-label={`Expand ${displayTitle}`}
        >
          <span className="sticky-dot" style={{ background: 'var(--sticky-accent)' }} />
          {isLeft ? (
            <ChevronRight size={13} style={{ color: 'var(--sticky-accent)', flexShrink: 0 }} />
          ) : (
            <ChevronLeft size={13} style={{ color: 'var(--sticky-accent)', flexShrink: 0 }} />
          )}
          <span className="sticky-edge-label">{displayTitle}</span>
        </button>
      </div>
    )
  }

  // 2. CORNER-TUCKED PILL (196x38 tucked cleanly into a corner above taskbar)
  if (isCornerPill) {
    return (
      <div
        className={`surface-shell sticky-shell sticky-${color} sticky-corner-pill`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <button
          type="button"
          className="sticky-pill-main"
          onClick={handleExpandFromCorner}
          title={`Expand "${displayTitle}" from corner`}
          aria-label={`Expand ${displayTitle}`}
        >
          <span className="sticky-dot" style={{ background: 'var(--sticky-accent)' }} />
          <span className="sticky-pill-title">{displayTitle}</span>
          {checklistStats.total > 0 && (
            <span className="sticky-pill-count">
              {checklistStats.done}/{checklistStats.total}
            </span>
          )}
          <ChevronUp size={13} style={{ color: 'var(--sticky-accent)', flexShrink: 0 }} />
        </button>
        <button
          type="button"
          className="win-btn close"
          style={{ width: 24, height: 24, flexShrink: 0 }}
          onClick={() => void closeSafely()}
          title="Close sticky note"
          aria-label="Close sticky note"
        >
          <X size={12} />
        </button>
      </div>
    )
  }

  // 3. SHADED / ROLLED-UP BAR (38px tall title bar strip)
  if (mode === 'shaded') {
    return (
      <div
        className={`surface-shell sticky-shell sticky-${color} sticky-shaded-bar`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <header
          className="surface-bar"
          style={{ borderBottom: 'none', height: '100%' }}
          onDoubleClick={handleToggleShade}
        >
          <div
            data-tauri-drag-region
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              flex: 1,
              minWidth: 0,
              height: '100%',
              cursor: 'grab',
            }}
          >
            <span className="sticky-dot" style={{ background: 'var(--sticky-accent)' }} />
            <span className="sticky-pill-title">{displayTitle}</span>
            {checklistStats.total > 0 && (
              <span className="sticky-pill-count">
                {checklistStats.done}/{checklistStats.total}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              className="win-btn"
              style={{ width: 24, height: 24 }}
              onClick={handleToggleShade}
              title="Unroll sticky note"
              aria-label="Unroll sticky note"
            >
              <ChevronDown size={13} />
            </button>
            <button
              type="button"
              className="win-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => void applyMode('dock-right')}
              title="Tuck to right screen edge"
              aria-label="Tuck to right screen edge"
            >
              <PanelRightClose size={12} />
            </button>
            <button
              type="button"
              className="win-btn"
              style={{ width: 24, height: 24 }}
              onClick={() => void hideToTray()}
              title="Hide sticky (Ctrl+Alt+H to show)"
              aria-label="Hide sticky note"
            >
              <Minus size={12} />
            </button>
            <button
              type="button"
              className="win-btn close"
              style={{ width: 24, height: 24 }}
              onClick={() => void closeSafely()}
              title="Close sticky note"
              aria-label="Close sticky note"
            >
              <X size={12} />
            </button>
          </div>
        </header>
      </div>
    )
  }

  // 4. EXPANDED NOTE (Normal or Hover-Peeked from Edge)
  return (
    <div
      className={`surface-shell sticky-shell sticky-${color} ${isQuiet ? 'sticky-quiet' : ''}`}
      style={{ opacity: shellOpacity }}
      onMouseEnter={() => {
        setHovered(true)
        clearPeekTimers()
      }}
      onMouseLeave={handleShellMouseLeave}
    >
      <header className="surface-bar" onDoubleClick={handleToggleShade}>
        <div className="sticky-chrome-group" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <GripHorizontal
            size={13}
            style={{ color: 'var(--text-muted)', pointerEvents: 'none', marginRight: 1 }}
          />
          {COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setColor(c.id)
                scheduleSave(title, content, c.id)
              }}
              aria-label={`Color ${c.id}`}
              style={{
                width: 10,
                height: 10,
                borderRadius: 99,
                border: color === c.id ? '2px solid var(--text-primary)' : 'none',
                background: c.hex,
                padding: 0,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        <div
          data-tauri-drag-region
          title="Drag to move · Double-click to roll up"
          style={{ flex: 1, height: '100%', cursor: 'grab', minWidth: 16 }}
        />

        <div className="sticky-chrome-group" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <span
            title={saved ? 'Saved to local vault' : 'Saving...'}
            style={{
              width: 6,
              height: 6,
              borderRadius: 99,
              marginRight: 3,
              background: saved ? 'var(--emerald)' : 'var(--amber)',
            }}
          />
          <button
            type="button"
            className="win-btn"
            style={{
              width: 24,
              height: 24,
              color: dockMenuOpen ? 'var(--sticky-accent)' : undefined,
            }}
            onClick={() => setDockMenuOpen((v) => !v)}
            title="Hide to side or snap to corner"
            aria-label="Hide to side or corner menu"
            aria-expanded={dockMenuOpen}
          >
            <LayoutGrid size={12} />
          </button>
          <button
            type="button"
            className="win-btn"
            style={{ width: 24, height: 24 }}
            onClick={handleQuickTuckRight}
            title="Tuck to right screen edge (auto-peek on hover)"
            aria-label="Tuck to right screen edge"
          >
            <PanelRightClose size={12} />
          </button>
          <button
            type="button"
            className="win-btn"
            style={{ width: 24, height: 24 }}
            onClick={handleToggleShade}
            title="Roll up to title bar (double-click header)"
            aria-label="Roll up sticky note"
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            className="win-btn"
            style={{ width: 24, height: 24 }}
            onClick={() => void hideToTray()}
            title="Minimize / Hide sticky (Ctrl+Alt+H to bring back)"
            aria-label="Hide sticky note"
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            className="win-btn"
            style={{
              width: 24,
              height: 24,
              color: pinned ? 'var(--sticky-accent)' : 'var(--text-muted)',
            }}
            onClick={() => void togglePin()}
            title={pinned ? 'Pinned always on top' : 'Unpinned (desktop layer)'}
            aria-label={pinned ? 'Unpin sticky note' : 'Pin sticky note always on top'}
          >
            {pinned ? <Pin size={12} /> : <PinOff size={12} />}
          </button>
          <button
            type="button"
            className="win-btn close"
            style={{ width: 24, height: 24 }}
            onClick={() => void closeSafely()}
            title="Close sticky note (Ctrl+W)"
            aria-label="Close sticky note"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      {/* Peek indicator banner when hovered out from screen edge */}
      {isPeeked && (
        <div className="sticky-peek-strip">
          <span>Peeked from {mode === 'peek-left' ? 'left' : 'right'} edge</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="sticky-mini-btn"
              onClick={() => void applyMode('normal')}
            >
              Keep open
            </button>
            <button
              type="button"
              className="sticky-mini-btn"
              onClick={() => void applyMode(mode === 'peek-left' ? 'dock-left' : 'dock-right')}
            >
              Tuck
            </button>
          </div>
        </div>
      )}

      {/* Dock / Hide in Corner Popover */}
      {dockMenuOpen && (
        <div className="sticky-dock-popover" role="dialog" aria-label="Hide or dock sticky note">
          <div className="sticky-dock-label">Tuck to screen edge</div>
          <div className="sticky-dock-row">
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('dock-left')}
            >
              <PanelLeftClose size={12} />
              <span>Left edge</span>
            </button>
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('dock-right')}
            >
              <PanelRightClose size={12} />
              <span>Right edge</span>
            </button>
          </div>

          <div className="sticky-dock-label">Hide as corner pill</div>
          <div className="sticky-corner-grid">
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('corner-tl')}
            >
              Top-Left
            </button>
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('corner-tr')}
            >
              Top-Right
            </button>
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('corner-bl')}
            >
              Bottom-Left
            </button>
            <button
              type="button"
              className="sticky-dock-btn"
              onClick={() => void applyMode('corner-br')}
            >
              Bottom-Right
            </button>
          </div>

          <div className="sticky-dock-footer">
            <label className="sticky-toggle-row">
              <input
                type="checkbox"
                checked={autoPeek}
                onChange={toggleAutoPeek}
                style={{ accentColor: 'var(--sticky-accent)' }}
              />
              <span>Hover edge tab to peek</span>
            </label>
            <button
              type="button"
              className="sticky-dock-btn"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => void hideToTray()}
            >
              <Minus size={12} />
              <span>Hide completely (Ctrl+Alt+H)</span>
            </button>
          </div>
        </div>
      )}

      <div className="surface-body" style={{ padding: '11px 14px 8px' }}>
        <input
          value={title}
          placeholder={note ? 'Title...' : 'Quick Note'}
          onChange={(e) => {
            setTitle(e.target.value)
            scheduleSave(e.target.value, content, color)
          }}
          onBlur={() => void flushSave()}
          style={{
            border: 'none',
            background: 'transparent',
            outline: 'none',
            fontWeight: 600,
            fontSize: Math.round(fontSize + 1.5),
            color: 'var(--text-primary)',
          }}
        />

        {checklistView ? (
          <div className="sticky-checklist-surface">
            {parsedLines.map((line) => {
              if (line.kind === 'check') {
                return (
                  <button
                    key={line.index}
                    type="button"
                    className={`sticky-check-row ${line.checked ? 'done' : ''}`}
                    onClick={() => toggleChecklistLine(line.index)}
                  >
                    <span className={`sticky-checkbox ${line.checked ? 'checked' : ''}`}>
                      {line.checked && <Check size={10} strokeWidth={3} />}
                    </span>
                    <span style={{ fontSize, lineHeight: 1.45, textAlign: 'left' }}>
                      {line.text || 'Untitled item'}
                    </span>
                  </button>
                )
              }
              if (!line.raw.trim()) return null
              return (
                <div
                  key={line.index}
                  style={{ fontSize: fontSize - 0.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}
                >
                  {line.raw}
                </div>
              )
            })}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!newCheckItem.trim()) return
                appendChecklistItem(newCheckItem.trim())
                setNewCheckItem('')
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}
            >
              <Plus size={12} style={{ color: 'var(--sticky-accent)', flexShrink: 0 }} />
              <input
                value={newCheckItem}
                onChange={(e) => setNewCheckItem(e.target.value)}
                placeholder="Add checklist item..."
                style={{
                  flex: 1,
                  border: 'none',
                  background: 'transparent',
                  outline: 'none',
                  color: 'var(--text-primary)',
                  fontSize: fontSize - 0.5,
                }}
              />
            </form>
          </div>
        ) : (
          <textarea
            value={content}
            placeholder="Jot anything — saved locally as .txt..."
            onChange={(e) => {
              setContent(e.target.value)
              scheduleSave(title, e.target.value, color)
            }}
            onBlur={() => void flushSave()}
            style={{
              flex: 1,
              width: '100%',
              border: 'none',
              background: 'transparent',
              outline: 'none',
              resize: 'none',
              fontSize,
              lineHeight: 1.6,
              color: 'var(--text-primary)',
            }}
          />
        )}
      </div>

      {/* Subtle Utility Footer (auto-quiets when unfocused) */}
      <footer className="sticky-footer sticky-chrome-group">
        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <button
            type="button"
            className={`sticky-foot-btn ${checklistView ? 'active' : ''}`}
            onClick={() => {
              if (!checklistView && checklistStats.total === 0) {
                appendChecklistItem('')
              }
              setChecklistView((v) => !v)
            }}
            title={checklistView ? 'Switch back to free text' : 'Interactive checklist view'}
          >
            <CheckSquare size={11} />
            <span>
              {checklistStats.total > 0
                ? `${checklistStats.done}/${checklistStats.total}`
                : 'Tasks'}
            </span>
          </button>

          <button
            type="button"
            className={`sticky-foot-btn ${opacityIdx > 0 ? 'active' : ''}`}
            onClick={() => setOpacityIdx((i) => (i + 1) % OPACITY_STEPS.length)}
            title={`Ghost opacity: ${Math.round(shellOpacity * 100)}% (click to cycle)`}
          >
            <Eye size={11} />
            <span>{Math.round(shellOpacity * 100)}%</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="sticky-foot-btn"
            onClick={() => adjustFontSize(-1)}
            title="Smaller text"
            aria-label="Decrease font size"
          >
            <Type size={10} />
            <span>-</span>
          </button>
          <button
            type="button"
            className="sticky-foot-btn"
            onClick={() => adjustFontSize(1)}
            title="Larger text"
            aria-label="Increase font size"
          >
            <Type size={11} />
            <span>+</span>
          </button>
          <button
            type="button"
            className="sticky-foot-btn"
            onClick={async () => {
              await flushSave()
              await phourApi.openNoteInMain(noteId)
            }}
            title="Open this note in full Phour Notes editor"
            aria-label="Open in Phour Notes"
          >
            <Maximize2 size={11} />
          </button>
        </div>
      </footer>
    </div>
  )
}
