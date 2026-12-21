import { Pin, PinOff, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import type { NoteItem } from '@/types/phour'

const COLORS = [
  { id: 'amber', hex: '#fbbf24' },
  { id: 'violet', hex: '#8b5cf6' },
  { id: 'mint', hex: '#34d399' },
  { id: 'rose', hex: '#fb7185' },
  { id: 'slate', hex: '#94a3b8' },
]

export function StickySurface({ noteId }: { noteId: string }) {
  const [note, setNote] = useState<NoteItem | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [color, setColor] = useState('amber')
  const [pinned, setPinned] = useState(true)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    void phourApi.getNote(noteId).then((loaded) => {
      setNote(loaded)
      setTitle(loaded.title)
      setContent(loaded.content)
      setColor(loaded.color === 'default' ? 'amber' : loaded.color)
    })
  }, [noteId])

  const scheduleSave = (nextTitle: string, nextContent: string, nextColor: string) => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      void phourApi.updateNote({
        id: noteId,
        title: nextTitle,
        content: nextContent,
        color: nextColor,
        isSticky: true,
      })
    }, 300)
  }

  const togglePin = async () => {
    const next = !pinned
    setPinned(next)
    await phourApi.setWindowPin(next)
  }

  return (
    <div className={`surface-shell sticky-shell sticky-${color}`}>
      <header className="surface-bar" data-tauri-drag-region>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="win-btn"
            style={{ width: 26, height: 24, color: pinned ? 'var(--sticky-accent)' : 'var(--text-muted)' }}
            onClick={() => void togglePin()}
            title={pinned ? 'Pinned always on top' : 'Unpinned (desktop layer)'}
          >
            {pinned ? <Pin size={12} /> : <PinOff size={12} />}
          </button>
          <button
            type="button"
            className="win-btn close"
            style={{ width: 26, height: 24 }}
            onClick={() => void phourApi.closeWindow()}
            aria-label="Close sticky note"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      <div className="surface-body" style={{ padding: '10px 13px' }}>
        <input
          value={title}
          placeholder={note ? 'Title...' : 'Loading...'}
          onChange={(e) => {
            setTitle(e.target.value)
            scheduleSave(e.target.value, content, color)
          }}
          style={{
            border: 'none',
            background: 'transparent',
            outline: 'none',
            fontWeight: 600,
            fontSize: 14.5,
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
          style={{
            flex: 1,
            width: '100%',
            border: 'none',
            background: 'transparent',
            outline: 'none',
            resize: 'none',
            fontSize: 13.5,
            lineHeight: 1.55,
            color: 'var(--text-primary)',
          }}
        />
      </div>
    </div>
  )
}
