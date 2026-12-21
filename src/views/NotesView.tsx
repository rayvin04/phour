import {
  Check,
  ExternalLink,
  FileDown,
  FilePlus,
  FileText,
  FolderOpen,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { countWords, parseMarkdownBlocks, tokenizeInline } from '@/lib/markdown'
import { phourApi } from '@/lib/phour-bridge'
import type { DocxDocument, NoteItem } from '@/types/phour'

interface NotesViewProps {
  notes: NoteItem[]
  onCreateNote: (ext: 'md' | 'txt') => Promise<NoteItem>
  onSaveNote: (id: string, title: string, content: string) => Promise<void>
  onDeleteNote: (id: string) => Promise<void>
  onPopSticky: (noteId: string) => void
  onNotesMutated: () => void
}

export function NotesView({
  notes,
  onCreateNote,
  onSaveNote,
  onDeleteNote,
  onPopSticky,
  onNotesMutated,
}: NotesViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null)
  const [search, setSearch] = useState('')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write')
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [docxPreview, setDocxPreview] = useState<DocxDocument | null>(null)
  const [docxError, setDocxError] = useState<string | null>(null)

  const saveTimerRef = useRef<number | null>(null)

  const filtered = useMemo(() => {
    if (!search.trim()) return notes
    const q = search.trim().toLowerCase()
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.fileName.toLowerCase().includes(q),
    )
  }, [notes, search])

  const selected = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? notes[0] ?? null,
    [notes, selectedId],
  )

  useEffect(() => {
    if (selected && !docxPreview) {
      setSelectedId(selected.id)
      setDraftTitle(selected.title)
      setDraftContent(selected.content)
      setSaveState('saved')
    }
  }, [selected?.id])

  const scheduleSave = (id: string, title: string, content: string) => {
    setSaveState('saving')
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(async () => {
      await onSaveNote(id, title, content)
      setSaveState('saved')
    }, 350)
  }

  const handleNew = async (ext: 'md' | 'txt') => {
    setDocxPreview(null)
    const created = await onCreateNote(ext)
    setSelectedId(created.id)
    setDraftTitle(created.title)
    setDraftContent(created.content)
  }

  const handleOpenExternalDoc = async () => {
    setDocxError(null)
    const picked = await phourApi.pickDocxOrTextDialog()
    if (!picked) return
    const lower = picked.toLowerCase()
    try {
      if (lower.endsWith('.docx')) {
        const doc = await phourApi.readDocx(picked)
        setDocxPreview(doc)
      } else {
        const text = await phourApi.readExternalTextFile(picked)
        const baseName = picked.split(/[\\/]/).pop()?.replace(/\.(md|txt)$/i, '') || 'Imported Note'
        const ext = lower.endsWith('.txt') ? 'txt' : 'md'
        const created = await phourApi.createNote({
          title: baseName,
          content: text,
          extension: ext,
        })
        onNotesMutated()
        setDocxPreview(null)
        setSelectedId(created.id)
      }
    } catch (err) {
      setDocxError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleImportDocx = async () => {
    if (!docxPreview) return
    try {
      const note = await phourApi.importDocxAsNote(docxPreview.filePath)
      onNotesMutated()
      setDocxPreview(null)
      setSelectedId(note.id)
    } catch (err) {
      setDocxError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="workspace-inner">
      <div className="hero-banner">
        <div>
          <h1 className="pixel-heading">Notes Vault</h1>
          <p className="banner-sub">Real .md & .txt files on your PC · plus native Rust .docx reader</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => void handleOpenExternalDoc()}>
            <FolderOpen size={13} />
            <span>Open .docx / .txt</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleNew('txt')}>
            <FilePlus size={13} />
            <span>New .txt</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleNew('md')}
          >
            <FilePlus size={13} />
            <span>New .md</span>
          </button>
        </div>
      </div>

      {docxError && (
        <div
          className="card"
          style={{ borderColor: 'rgba(251,113,133,0.4)', color: 'var(--rose)', fontSize: 13 }}
        >
          {docxError}
        </div>
      )}

      <div className="split-pane">
        {/* Left Sidebar List */}
        <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 30, height: 32 }}
              placeholder="Search vault..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="note-list-card">
            {filtered.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`note-list-item ${!docxPreview && selected?.id === n.id ? 'active' : ''}`}
                onClick={() => {
                  setDocxPreview(null)
                  setSelectedId(n.id)
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {n.title}
                  </span>
                  <span className="pill" style={{ fontSize: 10, padding: '1px 6px' }}>
                    {n.isSticky ? 'sticky' : `.${n.extension}`}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    color: 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {n.excerpt}
                </span>
              </button>
            ))}
            {filtered.length === 0 && <div className="empty-state">No matching notes.</div>}
          </div>
        </div>

        {/* Right Editor OR .docx Reader */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {docxPreview ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingBottom: 12,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <FileText size={16} style={{ color: 'var(--cyan)' }} />
                    <strong style={{ fontSize: 15 }}>{docxPreview.fileName}</strong>
                    <span className="pill">Read-only .docx · {docxPreview.wordCount} words</span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {docxPreview.filePath}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void phourApi.openInOs(docxPreview.filePath)}
                  >
                    <ExternalLink size={13} />
                    <span>Open in Word</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleImportDocx()}
                  >
                    <FileDown size={13} />
                    <span>Import as .md</span>
                  </button>
                </div>
              </div>

              <div className="selectable" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 6 }}>
                {docxPreview.blocks.map((block, idx) => {
                  if (block.kind === 'h1') {
                    return <h2 key={idx} style={{ margin: '6px 0 2px', fontSize: 20 }}>{block.text}</h2>
                  }
                  if (block.kind === 'h2') {
                    return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 16 }}>{block.text}</h3>
                  }
                  if (block.kind === 'h3') {
                    return <h4 key={idx} style={{ margin: '4px 0 2px', fontSize: 14 }}>{block.text}</h4>
                  }
                  if (block.kind === 'list') {
                    return <div key={idx} style={{ paddingLeft: 14, fontSize: 14, lineHeight: 1.6 }}>• {block.text}</div>
                  }
                  return <p key={idx} style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)' }}>{block.text}</p>
                })}
              </div>
            </>
          ) : selected ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {selected.fileName} · {saveState === 'saving' ? 'Saving to disk...' : 'Saved locally'}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {selected.extension === 'md' && (
                    <div className="segmented" style={{ marginRight: 2 }}>
                      <button
                        type="button"
                        className={editorMode === 'write' ? 'active' : ''}
                        onClick={() => setEditorMode('write')}
                        style={{ height: 22, padding: '0 8px', fontSize: 11.5 }}
                      >
                        Write
                      </button>
                      <button
                        type="button"
                        className={editorMode === 'preview' ? 'active' : ''}
                        onClick={() => setEditorMode('preview')}
                        style={{ height: 22, padding: '0 8px', fontSize: 11.5 }}
                      >
                        Preview
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onPopSticky(selected.id)}
                    title="Pop this note out as a floating desktop Sticky Note"
                  >
                    <StickyNote size={13} style={{ color: 'var(--amber)' }} />
                    <span>Pop out Sticky</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void phourApi.openInOs(selected.filePath)}
                    title="Open in default external app"
                  >
                    <ExternalLink size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => void onDeleteNote(selected.id)}
                    aria-label="Delete note"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <input
                className="editor-title-input"
                value={draftTitle}
                placeholder="Note title..."
                onChange={(e) => {
                  const val = e.target.value
                  setDraftTitle(val)
                  scheduleSave(selected.id, val, draftContent)
                }}
              />

              {selected.extension === 'md' && editorMode === 'preview' ? (
                <MarkdownPreview content={draftContent} />
              ) : (
                <textarea
                  className="editor-body"
                  value={draftContent}
                  placeholder="Write freely in Markdown or plain text — autosaved directly to disk..."
                  onChange={(e) => {
                    const val = e.target.value
                    setDraftContent(val)
                    scheduleSave(selected.id, draftTitle, val)
                  }}
                />
              )}

              <div
                className="mono"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 11,
                  color: 'var(--text-muted)',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selected.filePath}
                </span>
                <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                  {countWords(draftContent)} words · {draftContent.length} chars
                </span>
              </div>
            </>
          ) : (
            <div className="empty-state">Create a `.md` or `.txt` note to start writing.</div>
          )}
        </div>
      </div>
    </div>
  )
}

function renderInline(text: string) {
  return tokenizeInline(text).map((tok, idx) => {
    if (tok.type === 'bold') {
      return <strong key={idx} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{tok.value}</strong>
    }
    if (tok.type === 'italic') {
      return <em key={idx}>{tok.value}</em>
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="mono"
          style={{
            fontSize: '0.88em',
            padding: '1px 5px',
            borderRadius: 5,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--cyan)',
          }}
        >
          {tok.value}
        </code>
      )
    }
    return <span key={idx}>{tok.value}</span>
  })
}

function MarkdownPreview({ content }: { content: string }) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content])

  if (blocks.length === 0) {
    return (
      <div className="empty-state" style={{ flex: 1 }}>
        Nothing to preview yet. Switch to Write to start drafting.
      </div>
    )
  }

  return (
    <div
      className="selectable"
      style={{
        flex: 1,
        minHeight: 360,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        paddingRight: 6,
      }}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'h1') {
          return <h1 key={idx} style={{ margin: '8px 0 2px', fontSize: 22, fontWeight: 700 }}>{renderInline(block.text)}</h1>
        }
        if (block.type === 'h2') {
          return <h2 key={idx} style={{ margin: '8px 0 2px', fontSize: 17.5, fontWeight: 600 }}>{renderInline(block.text)}</h2>
        }
        if (block.type === 'h3') {
          return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 15, fontWeight: 600 }}>{renderInline(block.text)}</h3>
        }
        if (block.type === 'hr') {
          return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '6px 0', width: '100%' }} />
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: 0,
                padding: '6px 12px',
                borderLeft: '3px solid var(--accent)',
                background: 'var(--bg-app)',
                borderRadius: '0 8px 8px 0',
                fontSize: 13.5,
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
              }}
            >
              {renderInline(block.text)}
            </blockquote>
          )
        }
        if (block.type === 'code') {
          return (
            <pre
              key={idx}
              className="mono"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12.5,
                lineHeight: 1.55,
                overflowX: 'auto',
              }}
            >
              <code>{block.content}</code>
            </pre>
          )
        }
        if (block.type === 'checklist') {
          return (
            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, lineHeight: 1.55 }}>
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 5,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: block.checked ? 'var(--accent)' : 'transparent',
                  border: block.checked ? 'none' : '1.5px solid var(--border-strong)',
                  color: '#fff',
                  flexShrink: 0,
                }}
              >
                {block.checked && <Check size={11} strokeWidth={2.5} />}
              </span>
              <span style={{ textDecoration: block.checked ? 'line-through' : 'none', color: block.checked ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                {renderInline(block.text)}
              </span>
            </div>
          )
        }
        if (block.type === 'bullet') {
          return (
            <div key={idx} style={{ display: 'flex', gap: 8, paddingLeft: 6, fontSize: 14, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--accent)' }}>•</span>
              <span>{renderInline(block.text)}</span>
            </div>
          )
        }
        return (
          <p key={idx} style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
            {renderInline(block.text)}
          </p>
        )
      })}
    </div>
  )
}
