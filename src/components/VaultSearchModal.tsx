import { FileText, Folder, Search, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { formatExtLabel, getFileBadgeClass } from '@/lib/file-badges'
import { searchVaultFullText } from '@/lib/obsidian-vault'
import type { NoteItem } from '@/types/phour'

interface VaultSearchModalProps {
  open: boolean
  notes: NoteItem[]
  onClose: () => void
  onSelectNote: (noteId: string) => void
}

function HighlightedSnippet({ text, query }: { text: string; query: string }) {
  const q = query.trim()
  if (!q) return <>{text}</>
  const idx = text.toLowerCase().indexOf(q.toLowerCase())
  if (idx === -1) return <>{text}</>
  const start = Math.max(0, idx - 32)
  const end = Math.min(text.length, idx + q.length + 68)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  const before = text.slice(start, idx)
  const match = text.slice(idx, idx + q.length)
  const after = text.slice(idx + q.length, end)
  return (
    <>
      {prefix}
      {before}
      <mark className="vault-search-mark">{match}</mark>
      {after}
      {suffix}
    </>
  )
}

export function VaultSearchModal({ open, notes, onClose, onSelectNote }: VaultSearchModalProps) {
  const [query, setQuery] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(0)

  const results = useMemo(() => searchVaultFullText(notes, query), [notes, query])

  useEffect(() => {
    if (open) {
      setSelectedIdx(0)
    }
  }, [open])

  useEffect(() => {
    setSelectedIdx(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIdx((i) => Math.min(Math.max(0, results.length - 1), i + 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIdx((i) => Math.max(0, i - 1))
      } else if (e.key === 'Enter') {
        const picked = results[selectedIdx]
        if (picked) {
          e.preventDefault()
          onSelectNote(picked.note.id)
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, results, selectedIdx, onClose, onSelectNote])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-text vault search"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 255,
        background: 'rgba(5, 8, 13, 0.68)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '72px 20px 24px',
      }}
    >
      <m.div
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(640px, 100%)',
          maxHeight: '76vh',
          borderRadius: 16,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-pop)',
          display: 'flex',
          flexDirection: 'column',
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
          <Search size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search across all notes, headings, #tags & [[wikilinks]]..."
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              outline: 'none',
              fontSize: 14,
              color: 'var(--text-primary)',
            }}
          />
          {query && (
            <span className="pill" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {results.length} {results.length === 1 ? 'note' : 'notes'}
            </span>
          )}
          <button type="button" className="win-btn" onClick={onClose} aria-label="Close vault search">
            <X size={15} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {!query.trim() ? (
            <div className="empty-state" style={{ borderStyle: 'none', padding: '24px 12px' }}>
              Type any phrase, <span className="mono">#tag</span>, or <span className="mono">[[wikilink]]</span> to search across all {notes.length} local vault notes.
            </div>
          ) : results.length === 0 ? (
            <div className="empty-state" style={{ borderStyle: 'none', padding: '24px 12px' }}>
              No matches found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((res, idx) => (
              <button
                key={res.note.id}
                type="button"
                className={`vault-search-item ${idx === selectedIdx ? 'selected' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  onSelectNote(res.note.id)
                  onClose()
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                  <FileText size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                    <HighlightedSnippet text={res.note.title} query={query} />
                  </strong>
                  {res.note.folder && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-muted)' }}>
                      <Folder size={11} />
                      {res.note.folder}
                    </span>
                  )}
                  <span style={{ marginLeft: 'auto' }} className={getFileBadgeClass(res.note.extension)}>
                    {formatExtLabel(res.note.extension)}
                  </span>
                </div>

                {res.hits.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, width: '100%', paddingLeft: 22 }}>
                    {res.hits.slice(0, 3).map((hit) => (
                      <div
                        key={hit.lineNumber}
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 8,
                          fontSize: 12,
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                          L{hit.lineNumber}
                        </span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <HighlightedSnippet text={hit.text} query={query} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      </m.div>
    </div>
  )
}
