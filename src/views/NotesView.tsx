import {
  Check,
  ExternalLink,
  FileDown,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  LayoutGrid,
  Pin,
  PinOff,
  Rows3,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { extFromFileName, formatExtLabel, getFileBadgeClass } from '@/lib/file-badges'
import { countWords, parseMarkdownBlocks, tokenizeInline } from '@/lib/markdown'
import { phourApi } from '@/lib/phour-bridge'
import type { DocxDocument, NoteItem, OpenedFile, Profile } from '@/types/phour'

export interface ActiveExternalState {
  path: string
  name: string
  kind: 'docx' | 'pdf' | 'image' | 'text'
  docx?: DocxDocument
  text?: string
  dataUrl?: string
}

interface NotesViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  notes: NoteItem[]
  openedFiles: OpenedFile[]
  selectedNoteId: string | null
  activeExternal: ActiveExternalState | null
  onSelectNoteId: (id: string | null) => void
  onSetActiveExternal: (ext: ActiveExternalState | null) => void
  onCreateNote: (ext: 'md' | 'txt', folder?: string) => Promise<NoteItem>
  onSaveNote: (id: string, patch: { title?: string; content?: string; folder?: string; pinned?: boolean }) => Promise<void>
  onDeleteNote: (id: string) => Promise<void>
  onPopSticky: (noteId: string) => void
  onNotesMutated: () => void
  onOpenedFilesChanged: () => void
}

export function NotesView({
  profile,
  customCoverUrl,
  notes,
  openedFiles,
  selectedNoteId,
  activeExternal,
  onSelectNoteId,
  onSetActiveExternal,
  onCreateNote,
  onSaveNote,
  onDeleteNote,
  onPopSticky,
  onNotesMutated,
  onOpenedFilesChanged,
}: NotesViewProps) {
  const [layout, setLayout] = useState<'split' | 'grid'>('split')
  const [folderFilter, setFolderFilter] = useState<string>('__all__')
  const [search, setSearch] = useState('')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [draftFolder, setDraftFolder] = useState('')
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write')
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [extDirty, setExtDirty] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pendingDeleteNote, setPendingDeleteNote] = useState<NoteItem | null>(null)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null)

  const saveTimerRef = useRef<number | null>(null)
  const pendingRef = useRef<{ id: string; title: string; content: string; folder: string } | null>(null)

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const pending = pendingRef.current
    if (pending) {
      pendingRef.current = null
      setSaveState('saving')
      await onSaveNote(pending.id, {
        title: pending.title,
        content: pending.content,
        folder: pending.folder,
      })
      setSaveState('saved')
    }
  }, [onSaveNote])

  // Flush unsaved edits cleanly whenever leaving the Notes tab or closing window
  useEffect(() => {
    return () => {
      if (pendingRef.current) {
        const p = pendingRef.current
        pendingRef.current = null
        void phourApi.updateNote({
          id: p.id,
          title: p.title,
          content: p.content,
          folder: p.folder,
        })
      }
    }
  }, [])

  const folders = useMemo(() => {
    const set = new Set<string>()
    for (const n of notes) {
      if (n.folder && n.folder.trim()) set.add(n.folder.trim())
    }
    return [...set].sort()
  }, [notes])

  const filtered = useMemo(() => {
    return notes.filter((n) => {
      if (folderFilter === '__pinned__' && !n.pinned) return false
      if (folderFilter === '__stickies__' && !n.isSticky) return false
      if (
        folderFilter !== '__all__' &&
        folderFilter !== '__pinned__' &&
        folderFilter !== '__stickies__' &&
        n.folder !== folderFilter
      ) {
        return false
      }
      if (!search.trim()) return true
      const q = search.trim().toLowerCase()
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.fileName.toLowerCase().includes(q) ||
        (n.folder ?? '').toLowerCase().includes(q)
      )
    })
  }, [notes, folderFilter, search])

  const selected = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null,
    [notes, selectedNoteId],
  )

  // Convert external PDF data URL to a Blob URL for reliable Chromium/WebView2 rendering
  useEffect(() => {
    if (activeExternal?.kind !== 'pdf' || !activeExternal.dataUrl) {
      setPdfBlobUrl(null)
      return
    }
    const [, b64] = activeExternal.dataUrl.split(',')
    if (!b64) {
      setPdfBlobUrl(null)
      return
    }
    const binary = atob(b64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    setPdfBlobUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [activeExternal?.kind, activeExternal?.dataUrl])

  useEffect(() => {
    if (selected && !activeExternal) {
      if (selectedNoteId !== selected.id) onSelectNoteId(selected.id)
      // Sync live updates from disk/sticky notes when the user isn't mid-edit
      if (!pendingRef.current || pendingRef.current.id !== selected.id) {
        setDraftTitle(selected.title)
        setDraftContent(selected.content)
        setDraftFolder(selected.folder ?? '')
        setSaveState('saved')
      }
    }
  }, [selected?.id, selected?.updatedAt, activeExternal])

  const scheduleSave = (id: string, title: string, content: string, folder: string) => {
    pendingRef.current = { id, title, content, folder }
    setSaveState('saving')
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      void flushPendingSave()
    }, 280)
  }

  const handleSelectNote = async (id: string) => {
    await flushPendingSave()
    onSetActiveExternal(null)
    onSelectNoteId(id)
    setLayout('split')
  }

  const handleNew = async (ext: 'md' | 'txt') => {
    await flushPendingSave()
    onSetActiveExternal(null)
    const defaultFolder =
      folderFilter.startsWith('__') ? '' : folderFilter
    const created = await onCreateNote(ext, defaultFolder)
    onSelectNoteId(created.id)
    setDraftTitle(created.title)
    setDraftContent(created.content)
    setDraftFolder(created.folder ?? '')
    setLayout('split')
  }

  const openPcFileByPath = async (filePath: string) => {
    await flushPendingSave()
    setErrorMsg(null)
    const name = filePath.split(/[\\/]/).pop() || filePath
    const ext = name.split('.').pop()?.toLowerCase() || ''

    try {
      if (ext === 'docx') {
        const doc = await phourApi.readDocx(filePath)
        await phourApi.recordOpenedFile(filePath, name, 'docx')
        onOpenedFilesChanged()
        onSetActiveExternal({ path: filePath, name, kind: 'docx', docx: doc })
      } else if (ext === 'pdf') {
        const dataUrl = await phourApi.readFileDataUrl(filePath)
        await phourApi.recordOpenedFile(filePath, name, 'pdf')
        onOpenedFilesChanged()
        onSetActiveExternal({ path: filePath, name, kind: 'pdf', dataUrl })
      } else if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
        const dataUrl = await phourApi.readFileDataUrl(filePath)
        await phourApi.recordOpenedFile(filePath, name, 'image')
        onOpenedFilesChanged()
        onSetActiveExternal({ path: filePath, name, kind: 'image', dataUrl })
      } else {
        const text = await phourApi.readExternalTextFile(filePath)
        await phourApi.recordOpenedFile(filePath, name, ext === 'txt' ? 'txt' : 'md')
        onOpenedFilesChanged()
        onSetActiveExternal({ path: filePath, name, kind: 'text', text })
        setExtDirty(false)
      }
      setLayout('split')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  const handleOpenExternalDoc = async () => {
    const picked = await phourApi.pickDocxOrTextDialog()
    if (!picked) return
    await openPcFileByPath(picked)
  }

  const handleImportDocx = async () => {
    if (!activeExternal?.docx) return
    try {
      const note = await phourApi.importDocxAsNote(activeExternal.docx.filePath)
      onNotesMutated()
      onSetActiveExternal(null)
      onSelectNoteId(note.id)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Notes & Docs"
        subtitle="Organize vault notes in folders & keep opened PC files (.md, .txt, .docx, .pdf, images) right at hand"
        actions={
          <>
            <div className="segmented">
              <button
                type="button"
                className={layout === 'split' ? 'active' : ''}
                onClick={() => setLayout('split')}
                title="Editor view"
                aria-label="Editor view"
              >
                <Rows3 size={13} style={{ display: 'block' }} />
              </button>
              <button
                type="button"
                className={layout === 'grid' ? 'active' : ''}
                onClick={() => setLayout('grid')}
                title="Card grid"
                aria-label="Card grid"
              >
                <LayoutGrid size={13} style={{ display: 'block' }} />
              </button>
            </div>
            <button type="button" className="btn btn-sm hero-btn" onClick={() => void handleOpenExternalDoc()}>
              <FolderOpen size={13} />
              <span>Open PC File</span>
            </button>
            <button type="button" className="btn btn-sm hero-btn" onClick={() => void handleNew('txt')}>
              <FilePlus size={13} />
              <span>.txt</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleNew('md')}
            >
              <FilePlus size={13} />
              <span>New .md</span>
            </button>
          </>
        }
      />

      {/* Folder filter pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {[
          { id: '__all__', label: `All (${notes.length})` },
          { id: '__pinned__', label: `Pinned (${notes.filter((n) => n.pinned).length})` },
          { id: '__stickies__', label: `Stickies (${notes.filter((n) => n.isSticky).length})` },
          ...folders.map((f) => ({ id: f, label: f })),
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="btn btn-sm"
            onClick={() => setFolderFilter(chip.id)}
            style={
              folderFilter === chip.id
                ? {
                    borderColor: 'var(--accent)',
                    background: 'var(--accent-soft)',
                    color: 'var(--text-primary)',
                  }
                : { fontWeight: 500 }
            }
          >
            {!chip.id.startsWith('__') && <Folder size={12} style={{ color: 'var(--amber)' }} />}
            <span>{chip.label}</span>
          </button>
        ))}
      </div>

      {errorMsg && (
        <div
          className="card"
          style={{ borderColor: 'rgba(255,120,134,0.4)', color: 'var(--rose)', fontSize: 13 }}
        >
          {errorMsg}
        </div>
      )}

      {layout === 'grid' ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
            gap: 12,
          }}
        >
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              className="card"
              onClick={() => void handleSelectNote(n.id)}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                minHeight: 132,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {n.title}
                </span>
                {n.pinned && <Pin size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5, flex: 1 }}>
                {n.excerpt}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className={getFileBadgeClass(n.extension)}>
                    {formatExtLabel(n.extension)}
                  </span>
                  {n.folder && <span>{n.folder}</span>}
                </div>
                <span>{countWords(n.content)} words</span>
              </div>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
              No notes in this folder yet.
            </div>
          )}
        </div>
      ) : (
        <div className="split-pane">
          {/* Left Sidebar: Vault Notes + Persistent Opened PC Files */}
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
                placeholder="Search notes & folders..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="note-list-card">
              {filtered.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className={`note-list-item ${!activeExternal && selected?.id === n.id ? 'active' : ''}`}
                  onClick={() => void handleSelectNote(n.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.pinned && '• '}
                      {n.title}
                    </span>
                    <span className={getFileBadgeClass(n.extension)}>
                      {formatExtLabel(n.extension)}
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
                    {n.folder ? `${n.folder} · ` : ''}
                    {n.excerpt}
                  </span>
                </button>
              ))}
              {filtered.length === 0 && <div className="empty-state">No matching notes.</div>}

              {/* Persistent Opened PC Files (never lost when switching views or restarting!) */}
              {openedFiles.length > 0 && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 6px 4px' }}>
                    Opened PC Files
                  </div>
                  {openedFiles.map((f) => (
                    <div key={f.path} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        className={`note-list-item ${activeExternal?.path === f.path ? 'active' : ''}`}
                        style={{ flex: 1, minWidth: 0, padding: '7px 8px' }}
                        onClick={() => void openPcFileByPath(f.path)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <FileText size={13} style={{ color: f.kind === 'docx' ? 'var(--cyan)' : 'var(--orchid)', flexShrink: 0 }} />
                            <span style={{ fontSize: 12.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {f.name}
                            </span>
                          </div>
                          <span className={getFileBadgeClass(extFromFileName(f.name) || f.kind)}>
                            {formatExtLabel(extFromFileName(f.name) || f.kind)}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="win-btn"
                        style={{ width: 24, height: 24 }}
                        title="Remove from opened files list"
                        onClick={async () => {
                          await phourApi.removeOpenedFile(f.path)
                          if (activeExternal?.path === f.path) onSetActiveExternal(null)
                          onOpenedFilesChanged()
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Editor OR Persistent External File Viewer */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {activeExternal ? (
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
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <FileText size={16} style={{ color: 'var(--cyan)' }} />
                      <strong style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {activeExternal.name}
                      </strong>
                      <span className="pill">
                        {activeExternal.kind === 'docx'
                          ? `Read-only .docx · ${activeExternal.docx?.wordCount ?? 0} words`
                          : activeExternal.kind === 'pdf'
                            ? 'PDF viewer'
                            : activeExternal.kind === 'image'
                              ? 'Image preview'
                              : extDirty
                                ? 'Unsaved edits'
                                : 'PC file (saved in place)'}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {activeExternal.kind === 'text' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!extDirty}
                        onClick={async () => {
                          await phourApi.writeExternalTextFile(activeExternal.path, activeExternal.text ?? '')
                          setExtDirty(false)
                        }}
                      >
                        Save file
                      </button>
                    )}
                    {activeExternal.kind === 'docx' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleImportDocx()}
                      >
                        <FileDown size={13} />
                        <span>Import as .md</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void phourApi.openInOs(activeExternal.path)}
                    >
                      <ExternalLink size={13} />
                      <span>Open app</span>
                    </button>
                  </div>
                </div>

                {activeExternal.kind === 'docx' && activeExternal.docx && (
                  <div className="selectable" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 6, flex: 1 }}>
                    {activeExternal.docx.blocks.map((block, idx) => {
                      if (block.kind === 'h1') return <h2 key={idx} style={{ margin: '6px 0 2px', fontSize: 20 }}>{block.text}</h2>
                      if (block.kind === 'h2') return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 16 }}>{block.text}</h3>
                      if (block.kind === 'h3') return <h4 key={idx} style={{ margin: '4px 0 2px', fontSize: 14 }}>{block.text}</h4>
                      if (block.kind === 'list') return <div key={idx} style={{ paddingLeft: 14, fontSize: 14, lineHeight: 1.6 }}>• {block.text}</div>
                      return <p key={idx} style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)' }}>{block.text}</p>
                    })}
                  </div>
                )}

                {activeExternal.kind === 'text' && (
                  <textarea
                    className="editor-body"
                    value={activeExternal.text ?? ''}
                    onChange={(e) => {
                      onSetActiveExternal({ ...activeExternal, text: e.target.value })
                      setExtDirty(true)
                    }}
                  />
                )}

                {activeExternal.kind === 'image' && activeExternal.dataUrl && (
                  <div style={{ flex: 1, display: 'grid', placeItems: 'center', overflow: 'auto' }}>
                    <img
                      src={activeExternal.dataUrl}
                      alt={activeExternal.name}
                      style={{ maxWidth: '100%', maxHeight: 460, borderRadius: 10, border: '1px solid var(--border-subtle)' }}
                    />
                  </div>
                )}

                {activeExternal.kind === 'pdf' && pdfBlobUrl && (
                  <iframe
                    src={pdfBlobUrl}
                    title={activeExternal.name}
                    style={{ width: '100%', height: 480, border: '1px solid var(--border-subtle)', borderRadius: 10, background: '#ffffff' }}
                  />
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)',
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {activeExternal.path}
                  </span>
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
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 500, color: saveState === 'saving' ? 'var(--amber)' : 'var(--text-secondary)' }}>
                      {saveState === 'saving' ? 'Saving...' : 'Saved locally'}
                    </span>
                    <input
                      className="input"
                      placeholder="Folder (e.g. Work)"
                      value={draftFolder}
                      onChange={(e) => {
                        const f = e.target.value
                        setDraftFolder(f)
                        scheduleSave(selected.id, draftTitle, draftContent, f)
                      }}
                      onBlur={() => void flushPendingSave()}
                      style={{ height: 26, width: 132, fontSize: 12, padding: '2px 8px' }}
                    />
                  </div>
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
                      onClick={async () => {
                        await flushPendingSave()
                        await onSaveNote(selected.id, { pinned: !selected.pinned })
                      }}
                      title={selected.pinned ? 'Unpin note' : 'Pin note to top'}
                    >
                      {selected.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onPopSticky(selected.id)}
                      title="Pop this note out as a floating desktop Sticky Note"
                    >
                      <StickyNote size={13} style={{ color: 'var(--amber)' }} />
                      <span>Sticky</span>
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
                      onClick={() => setPendingDeleteNote(selected)}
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
                    scheduleSave(selected.id, val, draftContent, draftFolder)
                  }}
                  onBlur={() => void flushPendingSave()}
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
                      scheduleSave(selected.id, draftTitle, val, draftFolder)
                    }}
                    onBlur={() => void flushPendingSave()}
                  />
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle)',
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selected.filePath}
                  </span>
                  <span style={{ flexShrink: 0 }}>
                    {countWords(draftContent)} words · {draftContent.length} chars
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state">Create a `.md` or `.txt` note to start writing.</div>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(pendingDeleteNote)}
        title={`Move "${pendingDeleteNote?.title || 'Untitled note'}" to Vault Trash?`}
        description="You can restore trashed notes anytime from Settings → Local Data, Backup & Trash."
        confirmLabel="Move to Trash"
        danger
        onCancel={() => setPendingDeleteNote(null)}
        onConfirm={async () => {
          if (!pendingDeleteNote) return
          const id = pendingDeleteNote.id
          setPendingDeleteNote(null)
          await onDeleteNote(id)
        }}
      />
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
            fontWeight: 500,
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
        if (block.type === 'h1') return <h1 key={idx} style={{ margin: '8px 0 2px', fontSize: 22, fontWeight: 700 }}>{renderInline(block.text)}</h1>
        if (block.type === 'h2') return <h2 key={idx} style={{ margin: '8px 0 2px', fontSize: 17.5, fontWeight: 600 }}>{renderInline(block.text)}</h2>
        if (block.type === 'h3') return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 15, fontWeight: 600 }}>{renderInline(block.text)}</h3>
        if (block.type === 'hr') return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '6px 0', width: '100%' }} />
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
                fontWeight: 500,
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
