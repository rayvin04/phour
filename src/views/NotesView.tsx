import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Columns2,
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  Hash,
  ImagePlus,
  LayoutGrid,
  Link2,
  ListTree,
  Maximize2,
  Minimize2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
  Printer,
  Rows3,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Wand2,
  X,
} from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { RichNoteEditor, type RichNoteEditorHandle } from '@/components/RichNoteEditor'
import { VaultGraphView } from '@/components/VaultGraphView'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { extFromFileName, formatExtLabel, getFileBadgeClass } from '@/lib/file-badges'
import { countWords, parseMarkdownBlocks, tokenizeInline } from '@/lib/markdown'
import {
  buildPrintableNoteHtml,
  formatLongDate,
  NOTE_TEMPLATES,
  printNoteAsPdf,
  type NoteTemplate,
} from '@/lib/note-templates'
import {
  computeBacklinks,
  estimateReadingMinutes,
  extractHeadings,
  extractTags,
  extractWikilinks,
} from '@/lib/obsidian-vault'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { DocxDocument, NoteItem, OpenedFile, Profile, Task } from '@/types/phour'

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
  tasks: Task[]
  openedFiles: OpenedFile[]
  selectedNoteId: string | null
  activeExternal: ActiveExternalState | null
  onSelectNoteId: (id: string | null) => void
  onSetActiveExternal: (ext: ActiveExternalState | null) => void
  onCreateNote: (ext: 'md' | 'txt', folder?: string) => Promise<NoteItem>
  onOpenDailyNote: () => Promise<void>
  onOpenVaultSearch: () => void
  onOpenAiCopilot?: () => void
  onFocusFullscreenChange?: (active: boolean) => void
  onSaveNote: (id: string, patch: { title?: string; content?: string; folder?: string; pinned?: boolean }) => Promise<void>
  onDeleteNote: (id: string) => Promise<void>
  onPopSticky: (noteId: string) => void
  onNotesMutated: () => void
  onOpenedFilesChanged: () => void
}

type EditorMode = 'rich' | 'source' | 'split'

function cleanExcerpt(raw: string): string {
  return raw
    .replace(/<\/?u>/gi, '')
    .replace(/\+\+|==|~~|\*\*|__/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`]/g, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
    .replace(/\s+/g, ' ')
    .trim()
}

function downloadLocalFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function NotesView({
  profile,
  customCoverUrl,
  notes,
  tasks,
  openedFiles,
  selectedNoteId,
  activeExternal,
  onSelectNoteId,
  onSetActiveExternal,
  onCreateNote,
  onOpenDailyNote,
  onOpenVaultSearch,
  onOpenAiCopilot,
  onFocusFullscreenChange,
  onSaveNote,
  onDeleteNote,
  onPopSticky,
  onNotesMutated,
  onOpenedFilesChanged,
}: NotesViewProps) {
  const [layout, setLayout] = useState<'split' | 'grid' | 'graph'>('split')
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [folderFilter, setFolderFilter] = useState<string>('__all__')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [draftFolder, setDraftFolder] = useState('')
  const [editorMode, setEditorMode] = useState<EditorMode>('rich')
  const [notesListOpen, setNotesListOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('phour_notes_list_open') !== '0'
    } catch {
      return true
    }
  })
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('phour_notes_inspector')
      return saved === '1'
    } catch {
      return false
    }
  })
  const [showFullToolbar, setShowFullToolbar] = useState<boolean>(false)
  const [focusFullscreen, setFocusFullscreen] = useState<boolean>(false)
  const [readableWidth, setReadableWidth] = useState<boolean>(() => {
    try {
      return localStorage.getItem('phour_notes_readable') === '1'
    } catch {
      return false
    }
  })
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [extDirty, setExtDirty] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pendingDeleteNote, setPendingDeleteNote] = useState<NoteItem | null>(null)
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null)
  const [openTabIds, setOpenTabIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`phour_notes_tabs_${profile?.id ?? 'default'}`)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string')
      }
    } catch {
      // ignore
    }
    return selectedNoteId ? [selectedNoteId] : []
  })

  const saveTimerRef = useRef<number | null>(null)
  const pendingRef = useRef<{ id: string; title: string; content: string; folder: string } | null>(null)
  const richEditorRef = useRef<RichNoteEditorHandle | null>(null)

  const toggleNotesList = () => {
    setNotesListOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem('phour_notes_list_open', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  const toggleFocusFullscreen = () => {
    const next = !focusFullscreen
    setFocusFullscreen(next)
    onFocusFullscreenChange?.(next)
  }

  useEffect(() => {
    return () => {
      onFocusFullscreenChange?.(false)
    }
  }, [onFocusFullscreenChange])

  useEffect(() => {
    if (!focusFullscreen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusFullscreen(false)
        onFocusFullscreenChange?.(false)
      }
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [focusFullscreen, onFocusFullscreenChange])

  // Keep Multi-Note Tabs synced with selected note & pruned against deleted notes
  useEffect(() => {
    const validIds = new Set(notes.map((n) => n.id))
    setOpenTabIds((prev) => {
      const pruned = prev.filter((id) => validIds.has(id))
      if (selectedNoteId && validIds.has(selectedNoteId) && !pruned.includes(selectedNoteId)) {
        return [...pruned.slice(-11), selectedNoteId]
      }
      return pruned
    })
  }, [selectedNoteId, notes])

  useEffect(() => {
    try {
      localStorage.setItem(`phour_notes_tabs_${profile?.id ?? 'default'}`, JSON.stringify(openTabIds))
    } catch {
      // ignore
    }
  }, [openTabIds, profile?.id])

  const openTabs = useMemo(
    () =>
      openTabIds
        .map((id) => notes.find((n) => n.id === id))
        .filter((n): n is NoteItem => Boolean(n)),
    [openTabIds, notes],
  )

  const handleCloseTab = async (tabId: string) => {
    await flushPendingSave()
    const idx = openTabIds.indexOf(tabId)
    const nextTabs = openTabIds.filter((id) => id !== tabId)
    setOpenTabIds(nextTabs)
    if (selectedNoteId === tabId) {
      const fallback = nextTabs[Math.max(0, idx - 1)] ?? nextTabs[0] ?? null
      onSelectNoteId(fallback)
    }
  }

  const handleSourcePaste = async (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    noteId: string,
  ) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (!file) continue
        e.preventDefault()
        const target = e.currentTarget
        const start = target.selectionStart ?? draftContent.length
        const end = target.selectionEnd ?? draftContent.length
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result || ''))
            reader.onerror = () => reject(new Error('Failed reading pasted image'))
            reader.readAsDataURL(file)
          })
          if (!dataUrl) return
          const saved = await phourApi.saveNoteAsset({ imageDataUrl: dataUrl })
          const alt = file.name.replace(/\.[^.]+$/, '') || 'Image'
          const snippet = `![${alt}](${saved.relativePath || saved.dataUrl})`
          const next = `${draftContent.slice(0, start)}${snippet}${draftContent.slice(end)}`
          setDraftContent(next)
          scheduleSave(noteId, draftTitle, next, draftFolder)
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : String(err))
        }
        return
      }
    }
  }

  const toggleInspector = () => {
    setInspectorOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem('phour_notes_inspector', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  const toggleReadableWidth = () => {
    setReadableWidth((prev) => {
      const next = !prev
      try {
        localStorage.setItem('phour_notes_readable', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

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

  const allVaultTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of notes) {
      for (const tag of extractTags(n.content)) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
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
      if (tagFilter && !extractTags(n.content).includes(tagFilter)) return false
      if (!search.trim()) return true
      const q = search.trim().toLowerCase()
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.fileName.toLowerCase().includes(q) ||
        (n.folder ?? '').toLowerCase().includes(q)
      )
    })
  }, [notes, folderFilter, tagFilter, search])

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

  // Obsidian Knowledge Graph metadata for the active note
  const noteHeadings = useMemo(() => extractHeadings(draftContent), [draftContent])
  const noteTags = useMemo(() => extractTags(draftContent), [draftContent])
  const outgoingLinks = useMemo(() => {
    const rawLinks = extractWikilinks(draftContent)
    return rawLinks.map((target) => {
      const existing = notes.find((n) => n.title.trim().toLowerCase() === target.toLowerCase())
      return { target, note: existing ?? null }
    })
  }, [draftContent, notes])
  const backlinks = useMemo(
    () => (selected ? computeBacklinks(draftTitle || selected.title, notes, selected.id) : []),
    [selected, draftTitle, notes],
  )
  const readingMins = useMemo(() => estimateReadingMinutes(draftContent), [draftContent])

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

  const handleOpenOrCreateWikilink = async (targetTitle: string) => {
    const clean = targetTitle.trim()
    if (!clean) return
    const existing = notes.find((n) => n.title.trim().toLowerCase() === clean.toLowerCase())
    if (existing) {
      await handleSelectNote(existing.id)
      return
    }
    await flushPendingSave()
    onSetActiveExternal(null)
    const created = await phourApi.createNote({
      title: clean,
      content: `# ${clean}\n\n`,
      extension: 'md',
      folder: draftFolder,
    })
    onNotesMutated()
    onSelectNoteId(created.id)
    setDraftTitle(created.title)
    setDraftContent(created.content)
    setDraftFolder(created.folder ?? '')
    setLayout('split')
  }

  const handleNew = async (ext: 'md' | 'txt') => {
    await flushPendingSave()
    onSetActiveExternal(null)
    const defaultFolder = folderFilter.startsWith('__') ? '' : folderFilter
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
      } else if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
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

  const handleNewFromTemplate = async (template: NoteTemplate) => {
    setTemplatesOpen(false)
    await flushPendingSave()
    onSetActiveExternal(null)
    if (template.id === 'daily') {
      await onOpenDailyNote()
      setLayout('split')
      return
    }
    const built = template.build({
      today: todayIso(),
      formattedDate: formatLongDate(),
      openTasks: tasks,
    })
    const created = await phourApi.createNote({
      title: built.title,
      content: built.content,
      extension: 'md',
      folder: built.folder,
    })
    onNotesMutated()
    onSelectNoteId(created.id)
    setDraftTitle(created.title)
    setDraftContent(created.content)
    setDraftFolder(created.folder ?? '')
    setLayout('split')
  }

  const getExportHtml = () => {
    const richHtml = richEditorRef.current?.getHtml()
    if (richHtml && editorMode === 'rich') return richHtml
    // Simple safe fallback if exporting while in Source/Split mode
    return draftContent
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .split(/\n\n+/)
      .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
      .join('\n')
  }

  const showNotesList = !focusFullscreen && notesListOpen && layout === 'split'
  const showInspector = !focusFullscreen && !activeExternal && Boolean(selected) && inspectorOpen && layout === 'split'

  return (
    <div className="workspace-inner">
      {!focusFullscreen && (
        <>
          <WorkspaceHero
            profile={profile}
            customCoverUrl={customCoverUrl}
            title="Notes & Vault"
            subtitle="Local Markdown notes & knowledge graph"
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
                  <button
                    type="button"
                    className={layout === 'graph' ? 'active' : ''}
                    onClick={() => setLayout('graph')}
                    title="Interactive Knowledge Graph"
                    aria-label="Knowledge graph view"
                  >
                    <Network size={13} style={{ display: 'block' }} />
                  </button>
                </div>
                {onOpenAiCopilot && (
                  <button
                    type="button"
                    className="btn btn-sm hero-btn"
                    onClick={async () => {
                      await flushPendingSave()
                      onOpenAiCopilot()
                    }}
                    title="Summarize, extract tasks, or polish this note with AI Copilot"
                  >
                    <Sparkles size={13} />
                    <span>Copilot</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm hero-btn"
                  onClick={onOpenVaultSearch}
                  title="Search all notes (Ctrl+Shift+F)"
                  aria-label="Search all notes"
                >
                  <Search size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm hero-btn"
                  onClick={async () => {
                    await flushPendingSave()
                    await onOpenDailyNote()
                    setLayout('split')
                  }}
                  title="Today's Daily Note (Ctrl+Shift+D)"
                >
                  <CalendarDays size={13} />
                  <span>Daily</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm hero-btn"
                  onClick={() => setTemplatesOpen(true)}
                  aria-expanded={templatesOpen}
                  title="Create from template"
                  aria-label="Note templates"
                >
                  <FileCode2 size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm hero-btn"
                  onClick={() => void handleOpenExternalDoc()}
                  title="Open PC file (.docx, .pdf, .txt, .md)"
                  aria-label="Open PC file"
                >
                  <FolderOpen size={13} />
                </button>
                <button type="button" className="btn btn-sm hero-btn" onClick={() => void handleNew('txt')} title="New plain text note">
                  <FilePlus size={13} />
                  <span>.txt</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleNew('md')}
                >
                  <FilePlus size={13} />
                  <span>New</span>
                </button>
              </>
            }
          />

          {/* Folder & Vault #Tags filter bar */}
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

            {allVaultTags.length > 0 && (
              <>
                <span style={{ width: 1, height: 18, background: 'var(--border-subtle)', margin: '0 2px' }} />
                {allVaultTags.slice(0, 8).map(([tag, count]) => {
                  const active = tagFilter === tag
                  return (
                    <button
                      key={tag}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setTagFilter(active ? null : tag)}
                      style={
                        active
                          ? {
                              borderColor: 'var(--cyan)',
                              background: 'rgba(34, 211, 238, 0.14)',
                              color: 'var(--text-primary)',
                            }
                          : { fontWeight: 500, color: 'var(--text-secondary)' }
                      }
                    >
                      <Hash size={11} style={{ color: 'var(--cyan)' }} />
                      <span>{tag}</span>
                      <span style={{ opacity: 0.65, fontSize: 10.5 }}>{count}</span>
                    </button>
                  )
                })}
              </>
            )}
          </div>
        </>
      )}

      {errorMsg && (
        <div
          className="card"
          style={{ borderColor: 'rgba(255,120,134,0.4)', color: 'var(--rose)', fontSize: 13 }}
        >
          {errorMsg}
        </div>
      )}

      {layout === 'graph' ? (
        <VaultGraphView
          notes={notes}
          activeNoteId={selected?.id ?? null}
          onOpenNote={(id) => void handleSelectNote(id)}
          onOpenOrCreateWikilink={(title) => void handleOpenOrCreateWikilink(title)}
          onFilterTag={(tag) => {
            setTagFilter(tag)
            setLayout('split')
          }}
        />
      ) : layout === 'grid' ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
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
                minHeight: 136,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {n.title}
                </span>
                {n.pinned && <Pin size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5, flex: 1 }}>
                {cleanExcerpt(n.excerpt) || 'Empty note'}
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
              No notes match this filter yet.
            </div>
          )}
        </div>
      ) : (
        <div
          className={`notes-workbench ${showInspector ? 'has-inspector' : ''} ${!showNotesList ? 'no-list' : ''} ${focusFullscreen ? 'focus-fullscreen' : ''}`}
        >
          {/* Left Sidebar: Collapsible Vault Notes + Persistent Opened PC Files */}
          {showNotesList && (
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
                placeholder="Search notes, #tags & folders..."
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
                    {cleanExcerpt(n.excerpt) || 'Empty note'}
                  </span>
                </button>
              ))}
              {filtered.length === 0 && <div className="empty-state">No matching notes.</div>}

              {/* Persistent Opened PC Files */}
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
                        aria-label={`Remove ${f.name} from list`}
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
          )}

          {/* Center: Rich / Source / Split Note Editor OR External File Viewer */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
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
                    style={{ width: '100%', height: 520, border: '1px solid var(--border-subtle)', borderRadius: 10, background: '#ffffff' }}
                  />
                )}

                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--text-secondary)',
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-subtle)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activeExternal.path}
                </div>
              </>
            ) : selected ? (
              <>
                {/* Multi-Note Tab Strip (v2.3.0) */}
                {openTabs.length > 0 && (
                  <div
                    role="tablist"
                    aria-label="Open note tabs"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      overflowX: 'auto',
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    {openTabs.map((tabNote) => {
                      const active = tabNote.id === selected.id
                      return (
                        <div
                          key={tabNote.id}
                          role="tab"
                          aria-selected={active}
                          onMouseDown={(e) => {
                            if (e.button === 1) {
                              e.preventDefault()
                              void handleCloseTab(tabNote.id)
                            }
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 8px 4px 10px',
                            borderRadius: 8,
                            border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                            background: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                            color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                            fontSize: 12,
                            fontWeight: active ? 600 : 500,
                            flexShrink: 0,
                            maxWidth: 185,
                            cursor: 'pointer',
                            transition: 'background 140ms ease, border-color 140ms ease',
                          }}
                          onClick={async () => {
                            if (tabNote.id === selected.id) return
                            await flushPendingSave()
                            onSetActiveExternal(null)
                            onSelectNoteId(tabNote.id)
                          }}
                        >
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 99,
                              flexShrink: 0,
                              background: tabNote.extension === 'md' ? 'var(--accent)' : 'var(--cyan)',
                            }}
                          />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tabNote.title || 'Untitled'}
                          </span>
                          {openTabs.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Close ${tabNote.title} tab`}
                              onClick={(e) => {
                                e.stopPropagation()
                                void handleCloseTab(tabNote.id)
                              }}
                              style={{
                                display: 'inline-grid',
                                placeItems: 'center',
                                width: 16,
                                height: 16,
                                borderRadius: 4,
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      className="win-btn"
                      style={{ width: 24, height: 24, flexShrink: 0 }}
                      title="New Markdown note tab"
                      aria-label="New note tab"
                      onClick={() => void handleNew('md')}
                    >
                      <FilePlus size={12} />
                    </button>
                  </div>
                )}

                {/* Quiet Icon-First Top Note Controls Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    flexWrap: 'wrap',
                    paddingBottom: 10,
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    {!focusFullscreen && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '0 7px' }}
                        onClick={toggleNotesList}
                        title={notesListOpen ? 'Hide notes list sidebar' : 'Show notes list sidebar'}
                        aria-label={notesListOpen ? 'Hide notes list' : 'Show notes list'}
                        aria-pressed={notesListOpen}
                      >
                        {notesListOpen ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />}
                      </button>
                    )}
                    <span className={getFileBadgeClass(selected.extension)}>
                      {formatExtLabel(selected.extension)}
                    </span>
                    <span
                      title={saveState === 'saving' ? 'Saving...' : 'Saved locally'}
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 99,
                        flexShrink: 0,
                        background: saveState === 'saving' ? 'var(--amber)' : 'var(--emerald)',
                      }}
                    />
                    <input
                      className="input"
                      placeholder="Folder..."
                      value={draftFolder}
                      onChange={(e) => {
                        const f = e.target.value
                        setDraftFolder(f)
                        scheduleSave(selected.id, draftTitle, draftContent, f)
                      }}
                      onBlur={() => void flushPendingSave()}
                      style={{ height: 26, width: 84, fontSize: 12, padding: '2px 7px' }}
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap', flexShrink: 0 }}>
                    {selected.extension === 'md' && (
                      <div className="segmented" role="group" aria-label="Editor mode">
                        <button
                          type="button"
                          className={editorMode === 'rich' ? 'active' : ''}
                          onClick={() => setEditorMode('rich')}
                          style={{ height: 22, padding: '0 7px', fontSize: 11.5 }}
                          title="Rich mode (highlight text to format)"
                        >
                          Rich
                        </button>
                        <button
                          type="button"
                          className={editorMode === 'source' ? 'active' : ''}
                          onClick={() => setEditorMode('source')}
                          style={{ height: 22, padding: '0 7px', fontSize: 11.5 }}
                          title="Raw Markdown source"
                        >
                          Source
                        </button>
                        <button
                          type="button"
                          className={editorMode === 'split' ? 'active' : ''}
                          onClick={() => setEditorMode('split')}
                          style={{ height: 22, padding: '0 7px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          title="Side-by-side Source + Preview"
                        >
                          <Columns2 size={11} />
                        </button>
                      </div>
                    )}

                    {selected.extension === 'md' && editorMode === 'rich' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={
                            showFullToolbar
                              ? { borderColor: 'var(--accent)', color: 'var(--accent)', padding: '0 7px' }
                              : { padding: '0 7px' }
                          }
                          onClick={() => setShowFullToolbar((v) => !v)}
                          title={showFullToolbar ? 'Hide formatting bar (highlight text to format)' : 'Show full formatting bar'}
                          aria-label="Toggle full formatting bar"
                          aria-pressed={showFullToolbar}
                        >
                          <Type size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0 7px' }}
                          onClick={() => richEditorRef.current?.openSlashMenu()}
                          title="Insert block (/)"
                          aria-label="Insert block"
                        >
                          <Wand2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0 7px' }}
                          onClick={() => richEditorRef.current?.pickImage()}
                          title="Insert image (or paste screenshot Ctrl+V)"
                          aria-label="Insert image"
                        >
                          <ImagePlus size={13} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={toggleReadableWidth}
                      title={readableWidth ? 'Full editor width' : 'Readable width (72ch)'}
                      aria-label="Toggle readable line width"
                      style={readableWidth ? { borderColor: 'var(--accent)', color: 'var(--accent)', padding: '0 7px' } : { padding: '0 7px' }}
                    >
                      <BookOpen size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '0 7px' }}
                      onClick={async () => {
                        await flushPendingSave()
                        await onSaveNote(selected.id, { pinned: !selected.pinned })
                      }}
                      title={selected.pinned ? 'Unpin note' : 'Pin note'}
                      aria-label={selected.pinned ? 'Unpin note' : 'Pin note'}
                    >
                      {selected.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '0 7px' }}
                      onClick={() => onPopSticky(selected.id)}
                      title="Pop out as floating Sticky Note"
                      aria-label="Pop out as floating sticky note"
                    >
                      <StickyNote size={13} style={{ color: 'var(--amber)' }} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={toggleFocusFullscreen}
                      title={focusFullscreen ? 'Exit full-screen writing (Esc)' : 'Full-screen focus writing'}
                      aria-label={focusFullscreen ? 'Exit full-screen writing' : 'Enter full-screen writing'}
                      aria-pressed={focusFullscreen}
                      style={focusFullscreen ? { borderColor: 'var(--accent)', color: 'var(--accent)', padding: '0 7px' } : { padding: '0 7px' }}
                    >
                      {focusFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    </button>
                    {!focusFullscreen && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={toggleInspector}
                        title={inspectorOpen ? 'Hide Outline & Backlinks' : 'Show Outline & Backlinks'}
                        aria-label="Toggle outline and backlinks inspector"
                        style={inspectorOpen ? { borderColor: 'var(--accent)', color: 'var(--accent)', padding: '0 7px' } : { padding: '0 7px' }}
                      >
                        {inspectorOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      style={{ padding: '0 7px' }}
                      onClick={() => setPendingDeleteNote(selected)}
                      title="Move note to Trash"
                      aria-label="Delete note"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Editable Note Title */}
                <input
                  className={`editor-title-input ${readableWidth ? 'readable-measure' : ''}`}
                  value={draftTitle}
                  placeholder="Note title..."
                  onChange={(e) => {
                    const val = e.target.value
                    setDraftTitle(val)
                    scheduleSave(selected.id, val, draftContent, draftFolder)
                  }}
                  onBlur={() => void flushPendingSave()}
                />

                {/* Active Editor Surface */}
                {selected.extension === 'md' && editorMode === 'rich' ? (
                  <RichNoteEditor
                    ref={richEditorRef}
                    noteId={selected.id}
                    markdown={draftContent}
                    notes={notes}
                    readableWidth={readableWidth}
                    showFullToolbar={showFullToolbar}
                    onChangeMarkdown={(nextMd) => {
                      setDraftContent(nextMd)
                      scheduleSave(selected.id, draftTitle, nextMd, draftFolder)
                    }}
                    onBlurFlush={() => void flushPendingSave()}
                    onOpenWikilink={(target) => void handleOpenOrCreateWikilink(target)}
                  />
                ) : selected.extension === 'md' && editorMode === 'split' ? (
                  <div className="note-split-editor">
                    <textarea
                      className="editor-body mono"
                      style={{
                        fontSize: 13,
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 10,
                        padding: 12,
                        background: 'var(--bg-app)',
                      }}
                      value={draftContent}
                      placeholder="Raw Markdown source... (Ctrl+V pastes screenshots)"
                      onChange={(e) => {
                        const val = e.target.value
                        setDraftContent(val)
                        scheduleSave(selected.id, draftTitle, val, draftFolder)
                      }}
                      onPaste={(e) => void handleSourcePaste(e, selected.id)}
                      onBlur={() => void flushPendingSave()}
                    />
                    <div
                      style={{
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 10,
                        padding: '12px 16px',
                        background: 'var(--bg-app)',
                        overflowY: 'auto',
                        minHeight: 380,
                      }}
                    >
                      <MarkdownPreview
                        content={draftContent}
                        onOpenWikilink={(target) => void handleOpenOrCreateWikilink(target)}
                      />
                    </div>
                  </div>
                ) : (
                  <textarea
                    className={`editor-body ${selected.extension === 'md' ? 'mono' : ''} ${readableWidth ? 'readable-measure' : ''}`}
                    style={selected.extension === 'md' ? { fontSize: 13 } : undefined}
                    value={draftContent}
                    placeholder={
                      selected.extension === 'md'
                        ? 'Write raw Markdown (# heading, **bold**, - [ ] task, [[Link Note]], #tag)...'
                        : 'Write plain text — autosaved directly to disk...'
                    }
                    onChange={(e) => {
                      const val = e.target.value
                      setDraftContent(val)
                      scheduleSave(selected.id, draftTitle, val, draftFolder)
                    }}
                    onPaste={(e) => {
                      if (selected.extension === 'md') {
                        void handleSourcePaste(e, selected.id)
                      }
                    }}
                    onBlur={() => void flushPendingSave()}
                  />
                )}

                {/* Status Footer */}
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
                    {readingMins > 0 ? ` · ~${readingMins} min read` : ''}
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state">Create a `.md` or `.txt` note to start writing.</div>
            )}
          </div>

          {/* Right: Collapsible Obsidian Knowledge Inspector (Outline, Backlinks, Links, Tags, Export) */}
          <AnimatePresence>
            {showInspector && selected && (
              <m.aside
                key="notes-inspector"
                className="card notes-inspector"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
                aria-label="Note outline and backlinks"
              >
                {/* Outline / Table of Contents */}
                <div className="inspector-section">
                  <div className="inspector-heading">
                    <ListTree size={13} style={{ color: 'var(--accent)' }} />
                    <span>Outline</span>
                    <span className="inspector-count">{noteHeadings.length}</span>
                  </div>
                  {noteHeadings.length > 0 ? (
                    <div className="inspector-list">
                      {noteHeadings.map((h) => (
                        <button
                          key={`${h.index}-${h.text}`}
                          type="button"
                          className="inspector-link"
                          style={{ paddingLeft: `${8 + (Math.min(h.level, 4) - 1) * 12}px` }}
                          onClick={() => richEditorRef.current?.scrollToHeading(h.index)}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {h.text}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="inspector-empty">None</div>
                  )}
                </div>

                {/* Backlinks */}
                <div className="inspector-section">
                  <div className="inspector-heading">
                    <Link2 size={13} style={{ color: 'var(--cyan)' }} />
                    <span>Backlinks</span>
                    <span className="inspector-count">{backlinks.length}</span>
                  </div>
                  {backlinks.length > 0 ? (
                    <div className="inspector-list">
                      {backlinks.map((b) => (
                        <button
                          key={b.noteId}
                          type="button"
                          className="inspector-backlink"
                          onClick={() => void handleSelectNote(b.noteId)}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                            {b.noteTitle}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {b.snippet}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="inspector-empty">None</div>
                  )}
                </div>

                {/* Outgoing [[Wikilinks]] */}
                <div className="inspector-section">
                  <div className="inspector-heading">
                    <ArrowUpRight size={13} style={{ color: 'var(--emerald)' }} />
                    <span>Links</span>
                    <span className="inspector-count">{outgoingLinks.length}</span>
                  </div>
                  {outgoingLinks.length > 0 ? (
                    <div className="inspector-list">
                      {outgoingLinks.map(({ target, note }) => (
                        <button
                          key={target}
                          type="button"
                          className="inspector-link"
                          style={
                            note
                              ? undefined
                              : { borderStyle: 'dashed', borderColor: 'var(--border-strong)', color: 'var(--text-muted)' }
                          }
                          onClick={() => void handleOpenOrCreateWikilink(target)}
                          title={note ? `Open "${note.title}"` : `Create & open "${target}"`}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {target}
                          </span>
                          <span style={{ marginLeft: 'auto', fontSize: 10.5, opacity: 0.7 }}>
                            {note ? 'Open' : '+'}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="inspector-empty">None</div>
                  )}
                </div>

                {/* Note #Tags */}
                <div className="inspector-section">
                  <div className="inspector-heading">
                    <Hash size={13} style={{ color: 'var(--amber)' }} />
                    <span>Tags</span>
                    <span className="inspector-count">{noteTags.length}</span>
                  </div>
                  {noteTags.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {noteTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="pill"
                          style={{
                            cursor: 'pointer',
                            borderColor: tagFilter === tag ? 'var(--cyan)' : 'var(--border-subtle)',
                            color: tagFilter === tag ? 'var(--cyan)' : 'var(--text-secondary)',
                          }}
                          onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="inspector-empty">None</div>
                  )}
                </div>

                {/* Quick Export */}
                <div className="inspector-section" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                  <div className="inspector-heading">
                    <Download size={13} style={{ color: 'var(--orchid)' }} />
                    <span>Export</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        downloadLocalFile(
                          `${(draftTitle || 'note').replace(/[<>:"/\\|?*]/g, '-')}.md`,
                          draftContent,
                          'text/markdown;charset=utf-8',
                        )
                      }
                    >
                      .md
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        downloadLocalFile(
                          `${(draftTitle || 'note').replace(/[<>:"/\\|?*]/g, '-')}.txt`,
                          `${draftTitle}\n\n${draftContent}`,
                          'text/plain;charset=utf-8',
                        )
                      }
                    >
                      .txt
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        downloadLocalFile(
                          `${(draftTitle || 'note').replace(/[<>:"/\\|?*]/g, '-')}.html`,
                          buildPrintableNoteHtml(draftTitle || selected.title, getExportHtml()),
                          'text/html;charset=utf-8',
                        )
                      }
                    >
                      .html
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => printNoteAsPdf(draftTitle || selected.title, getExportHtml())}
                      title="Print or save as PDF"
                    >
                      <Printer size={12} />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              </m.aside>
            )}
          </AnimatePresence>
        </div>
      )}

      {templatesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Note templates"
          onClick={() => setTemplatesOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 250,
            background: 'rgba(5, 8, 13, 0.56)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <m.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(420px, 100%)',
              borderRadius: 16,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-pop)',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px 4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileCode2 size={15} style={{ color: 'var(--accent)' }} />
                <strong style={{ fontSize: 14.5 }}>Create from Template</strong>
              </div>
              <button
                type="button"
                className="win-btn"
                onClick={() => setTemplatesOpen(false)}
                aria-label="Close templates"
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="note-cmd-item"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 3,
                    padding: '10px 12px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-app)',
                    borderRadius: 10,
                  }}
                  onClick={() => void handleNewFromTemplate(tpl)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{tpl.name}</span>
                    <span className="pill" style={{ fontSize: 10.5 }}>{tpl.defaultFolder}</span>
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{tpl.description}</span>
                </button>
              ))}
            </div>
          </m.div>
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

function renderInline(text: string, onOpenWikilink: (target: string) => void) {
  return tokenizeInline(text).map((tok, idx) => {
    if (tok.type === 'bold') {
      return <strong key={idx} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{tok.value}</strong>
    }
    if (tok.type === 'italic') {
      return <em key={idx}>{tok.value}</em>
    }
    if (tok.type === 'underline') {
      return <u key={idx}>{tok.value}</u>
    }
    if (tok.type === 'highlight') {
      return (
        <mark
          key={idx}
          style={{
            background: 'rgba(245, 196, 81, 0.28)',
            color: 'inherit',
            borderRadius: 4,
            padding: '0 3px',
          }}
        >
          {tok.value}
        </mark>
      )
    }
    if (tok.type === 'strike') {
      return <s key={idx} style={{ opacity: 0.72 }}>{tok.value}</s>
    }
    if (tok.type === 'link') {
      return (
        <a
          key={idx}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--accent)', textDecoration: 'underline', textUnderlineOffset: 3 }}
        >
          {tok.label}
        </a>
      )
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
    // Render clickable [[Wikilinks]] inside Split Preview
    const parts = tok.value.split(/(\[\[[^\]]+\]\])/g)
    return (
      <span key={idx}>
        {parts.map((part, pIdx) => {
          const m = part.match(/^\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]$/)
          if (m) {
            const target = m[1].trim()
            const label = (m[2] ?? target).trim()
            return (
              <button
                key={pIdx}
                type="button"
                onClick={() => onOpenWikilink(target)}
                style={{
                  border: 'none',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  borderRadius: 5,
                  padding: '0 5px',
                  fontSize: '0.94em',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            )
          }
          return <span key={pIdx}>{part}</span>
        })}
      </span>
    )
  })
}

function MarkdownPreview({
  content,
  onOpenWikilink,
}: {
  content: string
  onOpenWikilink: (target: string) => void
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content])

  if (blocks.length === 0) {
    return (
      <div className="empty-state" style={{ flex: 1 }}>
        Nothing to preview yet. Start typing on the left.
      </div>
    )
  }

  return (
    <div
      className="selectable"
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'h1') return <h1 key={idx} style={{ margin: '8px 0 2px', fontSize: 22, fontWeight: 700 }}>{renderInline(block.text, onOpenWikilink)}</h1>
        if (block.type === 'h2') return <h2 key={idx} style={{ margin: '8px 0 2px', fontSize: 17.5, fontWeight: 600 }}>{renderInline(block.text, onOpenWikilink)}</h2>
        if (block.type === 'h3') return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 15, fontWeight: 600 }}>{renderInline(block.text, onOpenWikilink)}</h3>
        if (block.type === 'h4') return <h4 key={idx} style={{ margin: '5px 0 2px', fontSize: 13.5, fontWeight: 600 }}>{renderInline(block.text, onOpenWikilink)}</h4>
        if (block.type === 'hr') return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '6px 0', width: '100%' }} />
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              style={{
                margin: 0,
                padding: '6px 12px',
                borderLeft: '3px solid var(--accent)',
                background: 'var(--bg-surface)',
                borderRadius: '0 8px 8px 0',
                fontSize: 13.5,
                lineHeight: 1.6,
                color: 'var(--text-secondary)',
              }}
            >
              {renderInline(block.text, onOpenWikilink)}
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
                {renderInline(block.text, onOpenWikilink)}
              </span>
            </div>
          )
        }
        if (block.type === 'bullet') {
          return (
            <div key={idx} style={{ display: 'flex', gap: 8, paddingLeft: 6, fontSize: 14, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--accent)' }}>•</span>
              <span>{renderInline(block.text, onOpenWikilink)}</span>
            </div>
          )
        }
        if (block.type === 'ordered') {
          return (
            <div key={idx} style={{ display: 'flex', gap: 8, paddingLeft: 6, fontSize: 14, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
              <span style={{ color: 'var(--accent)', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{block.num}.</span>
              <span>{renderInline(block.text, onOpenWikilink)}</span>
            </div>
          )
        }
        return (
          <p key={idx} style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: 'var(--text-secondary)' }}>
            {renderInline(block.text, onOpenWikilink)}
          </p>
        )
      })}
    </div>
  )
}
