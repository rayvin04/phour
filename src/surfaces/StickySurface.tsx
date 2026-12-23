import { getCurrentWindow } from '@tauri-apps/api/window'
import { GripHorizontal, Pin, PinOff, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
import type { NoteItem } from '@/types/phour'

const COLORS = [
  { id: 'amber', hex: '#fbbf24' },
  { id: 'violet', hex: '#8b5cf6' },
  { id: 'mint', hex: '#34d399' },
  { id: 'rose', hex: '#fb7185' },
  { id: 'slate', hex: '#a7aab8' },
]

export function StickySurface({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<NoteItem | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [color, setColor] = useState('amber')
  const [pinned, setPinned] = useState(true)
  const [saved, setSaved] = useState(true)

  const timerRef = useRef<number | null>(null)
  const pendingRef = useRef<{ title: string; content: string; color: string } | null>(null)
  const colorRef = useRef(color)
  const pinnedRef = useRef(pinned)
  colorRef.current = color
  pinnedRef.current = pinned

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

  const closeSafely = useCallback(async () => {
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        void closeSafely()
      } else if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          void closeSafely()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeSafely])

  // Persist sticky window coordinates & size across restarts
  useEffect(() => {
    if (!isTauriRuntime()) return
    let disposed = false
    let boundsTimer: number | null = null
    const win = getCurrentWindow()

    const persistBounds = () => {
      if (boundsTimer) window.clearTimeout(boundsTimer)
      boundsTimer = window.setTimeout(() => {
        void Promise.all([win.outerPosition(), win.outerSize()]).then(([pos, size]) => {
          void phourApi.saveStickyWindowState({
            noteId,
            x: pos.x,
            y: pos.y,
            width: size.width,
            height: size.height,
            color: colorRef.current,
            alwaysOnTop: pinnedRef.current,
            isOpen: true,
          })
        })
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
    }, 300)
  }

  const togglePin = async () => {
    const next = !pinned
    setPinned(next)
    await phourApi.setWindowPin(next)
  }

  return (
    <div className={`surface-shell sticky-shell sticky-${color}`}>
      <header className="surface-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <GripHorizontal
            size={13}
            style={{ color: 'var(--text-muted)', pointerEvents: 'none', marginRight: 2 }}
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
                width: 11,
                height: 11,
                borderRadius: 99,
                border: color === c.id ? '2px solid var(--text-primary)' : 'none',
                background: c.hex,
                padding: 0,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        <div data-tauri-drag-region style={{ flex: 1, height: '100%', cursor: 'grab', minWidth: 24 }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
          <span
            title={saved ? 'Saved to local vault' : 'Saving...'}
            style={{
              width: 6,
              height: 6,
              borderRadius: 99,
              marginRight: 4,
              background: saved ? 'var(--emerald)' : 'var(--amber)',
            }}
          />
          <button
            type="button"
            className="win-btn"
            style={{
              width: 26,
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
            style={{ width: 26, height: 24 }}
            onClick={() => void closeSafely()}
            title="Close sticky note (Ctrl+W)"
            aria-label="Close sticky note"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      <div className="surface-body" style={{ padding: '12px 14px' }}>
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
            fontSize: 15,
            color: 'var(--text-primary)',
          }}
        />
        <textarea
          value={content}
          placeholder="Jot anything — saved locally as Markdown..."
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
            fontSize: 13.5,
            lineHeight: 1.6,
            color: 'var(--text-primary)',
          }}
        />
      </div>
    </div>
  )
}
