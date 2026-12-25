import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  ExternalLink,
  Eye,
  FileCode2,
  FileDown,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { formatExtLabel, getFileBadgeClass, normalizeExt } from '@/lib/file-badges'
import { parseMarkdownBlocks, tokenizeInline } from '@/lib/markdown'
import { phourApi } from '@/lib/phour-bridge'
import type { DocxDocument, FsEntry, MountedFolder, Profile } from '@/types/phour'

type ExplorerViewMode = 'list' | 'grid' | 'gallery'
type SortKey = 'name' | 'type' | 'size' | 'modified'

interface FilesViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  folders: MountedFolder[]
  vaultPath: string
  onFoldersChanged: () => void
  onImportedNote: () => void
}

type PreviewPayload =
  | { kind: 'loading'; entry: FsEntry }
  | { kind: 'error'; entry: FsEntry; message: string }
  | { kind: 'text'; entry: FsEntry; text: string; dirty: boolean; mdPreview: boolean }
  | { kind: 'docx'; entry: FsEntry; doc: DocxDocument }
  | { kind: 'image'; entry: FsEntry; dataUrl: string }
  | { kind: 'pdf'; entry: FsEntry; blobUrl: string }
  | { kind: 'audio'; entry: FsEntry; dataUrl: string }
  | { kind: 'video'; entry: FsEntry; dataUrl: string }
  | { kind: 'other'; entry: FsEntry }

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov'])
const CODE_EXTS = new Set([
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'rs',
  'go',
  'java',
  'c',
  'cpp',
  'h',
  'json',
  'yaml',
  'yml',
  'toml',
  'xml',
  'sql',
  'sh',
  'ps1',
  'bat',
])

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function getParentPath(dirPath: string): string | null {
  const trimmed = dirPath.replace(/[\\/]+$/, '')
  if (!trimmed) return null
  // Windows drive root like "C:"
  if (/^[a-zA-Z]:$/.test(trimmed)) return null
  const sep = trimmed.includes('\\') ? '\\' : '/'
  const idx = trimmed.lastIndexOf(sep)
  if (idx < 0) return null
  const parent = trimmed.slice(0, idx)
  if (/^[a-zA-Z]:$/.test(parent)) return `${parent}\\`
  return parent || sep
}

function splitBreadcrumbs(dirPath: string): { label: string; path: string }[] {
  if (!dirPath) return []
  const isWin = dirPath.includes('\\') || /^[a-zA-Z]:/.test(dirPath)
  const sep = isWin ? '\\' : '/'
  const parts = dirPath.split(/[\\/]+/).filter(Boolean)
  const crumbs: { label: string; path: string }[] = []
  let acc = ''
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (i === 0 && isWin && /^[a-zA-Z]:$/.test(part)) {
      acc = `${part}\\`
      crumbs.push({ label: part, path: acc })
    } else if (i === 0 && !isWin) {
      acc = `/${part}`
      crumbs.push({ label: part, path: acc })
    } else {
      acc = acc.endsWith(sep) ? `${acc}${part}` : `${acc}${sep}${part}`
      crumbs.push({ label: part, path: acc })
    }
  }
  return crumbs
}

function dataUrlToBlobUrl(dataUrl: string): string {
  const [header, b64] = dataUrl.split(',')
  const mimeMatch = header.match(/data:([^;]+);/)
  const mime = mimeMatch?.[1] ?? 'application/pdf'
  const binary = atob(b64 ?? '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return URL.createObjectURL(new Blob([bytes], { type: mime }))
}

function EntryIcon({ entry, size = 16 }: { entry: FsEntry; size?: number }) {
  if (entry.isDir) return <Folder size={size} style={{ color: 'var(--amber)', flexShrink: 0 }} />
  const ext = normalizeExt(entry.extension)
  if (IMAGE_EXTS.has(ext)) return <FileImage size={size} style={{ color: '#e879f9', flexShrink: 0 }} />
  if (ext === 'pdf') return <FileText size={size} style={{ color: 'var(--rose)', flexShrink: 0 }} />
  if (ext === 'docx' || ext === 'doc') return <FileText size={size} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
  if (ext === 'csv' || ext === 'xlsx') return <FileSpreadsheet size={size} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
  if (AUDIO_EXTS.has(ext)) return <FileMusic size={size} style={{ color: '#f472b6', flexShrink: 0 }} />
  if (VIDEO_EXTS.has(ext)) return <FileVideo size={size} style={{ color: '#60a5fa', flexShrink: 0 }} />
  if (CODE_EXTS.has(ext)) return <FileCode2 size={size} style={{ color: 'var(--amber)', flexShrink: 0 }} />
  if (ext === 'md' || ext === 'markdown') return <FileText size={size} style={{ color: 'var(--accent)', flexShrink: 0 }} />
  if (ext === 'txt') return <FileText size={size} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
  return <FileText size={size} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
}

export function FilesView({
  profile,
  customCoverUrl,
  folders,
  vaultPath,
  onFoldersChanged,
  onImportedNote,
}: FilesViewProps) {
  const [currentDir, setCurrentDir] = useState<string>(vaultPath)
  const [backStack, setBackStack] = useState<string[]>([])
  const [forwardStack, setForwardStack] = useState<string[]>([])
  const [entries, setEntries] = useState<FsEntry[]>([])
  const [loadingDir, setLoadingDir] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [viewMode, setViewMode] = useState<ExplorerViewMode>(() => {
    try {
      const saved = localStorage.getItem('phour_files_view_mode')
      if (saved === 'list' || saved === 'grid' || saved === 'gallery') return saved
    } catch {
      // ignore
    }
    return 'list'
  })
  const [sortBy, setSortBy] = useState<SortKey>('name')
  const [filterText, setFilterText] = useState('')

  const [preview, setPreview] = useState<PreviewPayload | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const previewReqIdRef = useRef(0)
  const activePdfBlobRef = useRef<string | null>(null)

  const revokeActivePdfBlob = useCallback(() => {
    if (activePdfBlobRef.current) {
      URL.revokeObjectURL(activePdfBlobRef.current)
      activePdfBlobRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => revokeActivePdfBlob()
  }, [revokeActivePdfBlob])

  const changeViewMode = (mode: ExplorerViewMode) => {
    setViewMode(mode)
    try {
      localStorage.setItem('phour_files_view_mode', mode)
    } catch {
      // ignore
    }
  }

  const navigateTo = useCallback(
    async (nextPath: string, mode: 'push' | 'replace' | 'back' | 'forward' = 'push') => {
      setError(null)
      setLoadingDir(true)
      try {
        const list = await phourApi.listDirectory(nextPath)
        if (mode === 'push' && currentDir && currentDir !== nextPath) {
          setBackStack((prev) => [...prev.slice(-24), currentDir])
          setForwardStack([])
        }
        setCurrentDir(nextPath)
        setEntries(list)
        setFilterText('')
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoadingDir(false)
      }
    },
    [currentDir],
  )

  useEffect(() => {
    setBackStack([])
    setForwardStack([])
    revokeActivePdfBlob()
    setPreview(null)
    setExpanded(false)
    void navigateTo(vaultPath, 'replace')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultPath])

  // Load live image thumbnails when in Grid or Large Gallery mode
  useEffect(() => {
    if (viewMode === 'list') return
    let cancelled = false
    const imageEntries = entries
      .filter((e) => !e.isDir && IMAGE_EXTS.has(normalizeExt(e.extension)) && e.size <= 8 * 1024 * 1024)
      .slice(0, 36)

    for (const item of imageEntries) {
      if (thumbs[item.path]) continue
      void phourApi
        .readFileDataUrl(item.path)
        .then((url) => {
          if (!cancelled) {
            setThumbs((prev) => (prev[item.path] ? prev : { ...prev, [item.path]: url }))
          }
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [entries, viewMode, thumbs])

  const openFilePreview = useCallback(
    async (entry: FsEntry, openExpanded = false) => {
      const reqId = ++previewReqIdRef.current
      revokeActivePdfBlob()
      setPreview({ kind: 'loading', entry })
      if (openExpanded) setExpanded(true)

      const ext = normalizeExt(entry.extension)
      try {
        if (entry.readableDocx || ext === 'docx') {
          const doc = await phourApi.readDocx(entry.path)
          if (previewReqIdRef.current !== reqId) return
          setPreview({ kind: 'docx', entry, doc })
          return
        }
        if (ext === 'pdf') {
          const dataUrl = await phourApi.readFileDataUrl(entry.path)
          if (previewReqIdRef.current !== reqId) return
          const blobUrl = dataUrlToBlobUrl(dataUrl)
          activePdfBlobRef.current = blobUrl
          setPreview({ kind: 'pdf', entry, blobUrl })
          return
        }
        if (IMAGE_EXTS.has(ext)) {
          const cached = thumbs[entry.path]
          const dataUrl = cached ?? (await phourApi.readFileDataUrl(entry.path))
          if (previewReqIdRef.current !== reqId) return
          if (!cached) {
            setThumbs((prev) => ({ ...prev, [entry.path]: dataUrl }))
          }
          setPreview({ kind: 'image', entry, dataUrl })
          return
        }
        if (AUDIO_EXTS.has(ext)) {
          const dataUrl = await phourApi.readFileDataUrl(entry.path)
          if (previewReqIdRef.current !== reqId) return
          setPreview({ kind: 'audio', entry, dataUrl })
          return
        }
        if (VIDEO_EXTS.has(ext)) {
          const dataUrl = await phourApi.readFileDataUrl(entry.path)
          if (previewReqIdRef.current !== reqId) return
          setPreview({ kind: 'video', entry, dataUrl })
          return
        }
        if (entry.editableInPhour || CODE_EXTS.has(ext) || ext === 'md' || ext === 'txt') {
          const text = await phourApi.readExternalTextFile(entry.path)
          if (previewReqIdRef.current !== reqId) return
          setPreview({
            kind: 'text',
            entry,
            text,
            dirty: false,
            mdPreview: ext === 'md' || ext === 'markdown',
          })
          return
        }
        setPreview({ kind: 'other', entry })
      } catch (err) {
        if (previewReqIdRef.current !== reqId) return
        setPreview({
          kind: 'error',
          entry,
          message: err instanceof Error ? err.message : String(err),
        })
      }
    },
    [revokeActivePdfBlob, thumbs],
  )

  const handleSaveTextPreview = useCallback(async () => {
    if (!preview || preview.kind !== 'text' || !preview.dirty) return
    try {
      await phourApi.writeExternalTextFile(preview.entry.path, preview.text)
      setPreview((prev) => (prev && prev.kind === 'text' ? { ...prev, dirty: false } : prev))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [preview])

  const closePreview = useCallback(() => {
    revokeActivePdfBlob()
    setExpanded(false)
    setPreview(null)
  }, [revokeActivePdfBlob])

  // Keyboard shortcuts for preview modal & saving
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && preview?.kind === 'text' && preview.dirty) {
        e.preventDefault()
        void handleSaveTextPreview()
      } else if (e.key === 'Escape') {
        if (expanded) {
          setExpanded(false)
        } else if (preview) {
          closePreview()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [preview, expanded, handleSaveTextPreview, closePreview])

  const goBack = () => {
    const prev = backStack[backStack.length - 1]
    if (!prev) return
    setBackStack((s) => s.slice(0, -1))
    setForwardStack((f) => [currentDir, ...f.slice(0, 24)])
    void navigateTo(prev, 'back')
  }

  const goForward = () => {
    const next = forwardStack[0]
    if (!next) return
    setForwardStack((f) => f.slice(1))
    setBackStack((s) => [...s.slice(-24), currentDir])
    void navigateTo(next, 'forward')
  }

  const goUp = () => {
    const parent = getParentPath(currentDir)
    if (!parent || parent === currentDir) return
    void navigateTo(parent, 'push')
  }

  const handleMountFolder = async () => {
    const picked = await phourApi.pickFolderDialog()
    if (!picked) return
    try {
      await phourApi.mountFolder(picked)
      onFoldersChanged()
      closePreview()
      await navigateTo(picked, 'push')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleEntryClick = (entry: FsEntry) => {
    if (entry.isDir) {
      void navigateTo(entry.path, 'push')
    } else {
      void openFilePreview(entry, false)
    }
  }

  const handleEntryDoubleClick = (entry: FsEntry) => {
    if (entry.isDir) return
    void openFilePreview(entry, true)
  }

  const visibleEntries = useMemo(() => {
    const q = filterText.trim().toLowerCase()
    const filtered = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries
    return [...filtered].sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
      if (sortBy === 'size') return b.size - a.size
      if (sortBy === 'type') {
        const cmp = a.extension.localeCompare(b.extension)
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      }
      if (sortBy === 'modified') {
        return (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? '')
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    })
  }, [entries, filterText, sortBy])

  const breadcrumbs = useMemo(() => splitBreadcrumbs(currentDir), [currentDir])
  const parentDir = useMemo(() => getParentPath(currentDir), [currentDir])
  const selectedPath = preview?.entry.path ?? null

  const renderPreviewContent = (isLightbox: boolean) => {
    if (!preview) return null
    const { entry } = preview
    const ext = normalizeExt(entry.extension)

    return (
      <>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingBottom: 10,
            borderBottom: '1px solid var(--border-subtle)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <EntryIcon entry={entry} size={16} />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {entry.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                <span className={getFileBadgeClass(entry.extension)}>{formatExtLabel(entry.extension)}</span>
                <span className="mono">{formatFileSize(entry.size)}</span>
                {entry.modifiedAt && <span>· {formatDateShort(entry.modifiedAt)}</span>}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            {preview.kind === 'text' && (ext === 'md' || ext === 'markdown') && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setPreview((p) => (p && p.kind === 'text' ? { ...p, mdPreview: !p.mdPreview } : p))
                }
                title={preview.mdPreview ? 'Edit source' : 'Rendered Markdown preview'}
              >
                {preview.mdPreview ? <Pencil size={12} /> : <Eye size={12} />}
                <span>{preview.mdPreview ? 'Edit' : 'Preview'}</span>
              </button>
            )}
            {preview.kind === 'text' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!preview.dirty}
                onClick={() => void handleSaveTextPreview()}
                title="Save file to disk (Ctrl+S)"
              >
                <Save size={12} />
                <span>{preview.dirty ? 'Save' : 'Saved'}</span>
              </button>
            )}
            {preview.kind === 'docx' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  await phourApi.importDocxAsNote(preview.doc.filePath)
                  onImportedNote()
                }}
              >
                <FileDown size={12} />
                <span>Import .md</span>
              </button>
            )}
            <button
              type="button"
              className="win-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => void phourApi.openInOs(entry.path)}
              title="Open in default Windows app"
              aria-label="Open in default app"
            >
              <ExternalLink size={13} />
            </button>
            <button
              type="button"
              className="win-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => setExpanded((e) => !e)}
              title={isLightbox ? 'Shrink to side preview (Esc)' : 'Expand preview'}
              aria-label={isLightbox ? 'Shrink preview' : 'Expand preview'}
            >
              {isLightbox ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <button
              type="button"
              className="win-btn"
              style={{ width: 28, height: 28 }}
              onClick={closePreview}
              title="Close preview"
              aria-label="Close preview"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="files-preview-body">
          {preview.kind === 'loading' && (
            <div className="empty-state" style={{ flex: 1 }}>
              Loading preview...
            </div>
          )}

          {preview.kind === 'error' && (
            <div className="empty-state" style={{ flex: 1, gap: 10 }}>
              <div style={{ color: 'var(--rose)', fontWeight: 500 }}>{preview.message}</div>
              <button type="button" className="btn btn-sm" onClick={() => void phourApi.openInOs(entry.path)}>
                <ExternalLink size={13} />
                <span>Open in default app</span>
              </button>
            </div>
          )}

          {preview.kind === 'image' && (
            <div
              style={{
                flex: 1,
                minHeight: isLightbox ? 460 : 280,
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                display: 'grid',
                placeItems: 'center',
                padding: 12,
                cursor: isLightbox ? 'zoom-out' : 'zoom-in',
              }}
              onClick={() => setExpanded((e) => !e)}
              title={isLightbox ? 'Click to shrink' : 'Click to view larger'}
            >
              <img
                src={preview.dataUrl}
                alt={entry.name}
                style={{
                  maxWidth: '100%',
                  maxHeight: isLightbox ? '72vh' : 460,
                  borderRadius: 8,
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            </div>
          )}

          {preview.kind === 'pdf' && (
            <iframe
              src={preview.blobUrl}
              title={entry.name}
              style={{
                width: '100%',
                flex: 1,
                minHeight: isLightbox ? '72vh' : 520,
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                background: '#ffffff',
              }}
            />
          )}

          {preview.kind === 'audio' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                padding: 24,
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <FileMusic size={34} style={{ color: 'var(--accent)' }} />
              <audio controls src={preview.dataUrl} style={{ width: '100%', maxWidth: 420 }} />
            </div>
          )}

          {preview.kind === 'video' && (
            <video
              controls
              src={preview.dataUrl}
              style={{
                width: '100%',
                maxHeight: isLightbox ? '72vh' : 420,
                borderRadius: 10,
                background: '#000000',
                border: '1px solid var(--border-subtle)',
              }}
            />
          )}

          {preview.kind === 'docx' && (
            <div
              className="selectable"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 9,
                padding: '6px 4px',
              }}
            >
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {preview.doc.wordCount.toLocaleString()} words · Read-only Word document preview
              </div>
              {preview.doc.blocks.map((b, i) => {
                if (b.kind === 'h1') return <h2 key={i} style={{ margin: '6px 0 2px', fontSize: 19 }}>{b.text}</h2>
                if (b.kind === 'h2') return <h3 key={i} style={{ margin: '6px 0 2px', fontSize: 16 }}>{b.text}</h3>
                if (b.kind === 'h3') return <h4 key={i} style={{ margin: '4px 0 2px', fontSize: 14 }}>{b.text}</h4>
                if (b.kind === 'list') return <div key={i} style={{ paddingLeft: 14, fontSize: 13.5, lineHeight: 1.6 }}>• {b.text}</div>
                return (
                  <p key={i} style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                    {b.text}
                  </p>
                )
              })}
            </div>
          )}

          {preview.kind === 'text' &&
            (preview.mdPreview ? (
              <div
                className="selectable"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                  padding: '6px 4px',
                }}
              >
                {parseMarkdownBlocks(preview.text).map((block, idx) => {
                  const renderInline = (text: string) =>
                    tokenizeInline(text).map((tok, j) => {
                      if (tok.type === 'bold') return <strong key={j}>{tok.value}</strong>
                      if (tok.type === 'italic') return <em key={j}>{tok.value}</em>
                      if (tok.type === 'underline') return <u key={j}>{tok.value}</u>
                      if (tok.type === 'highlight') {
                        return (
                          <mark key={j} style={{ background: 'rgba(245, 196, 81, 0.28)', color: 'inherit', borderRadius: 4, padding: '0 3px' }}>
                            {tok.value}
                          </mark>
                        )
                      }
                      if (tok.type === 'strike') return <s key={j}>{tok.value}</s>
                      if (tok.type === 'link') {
                        return (
                          <a key={j} href={tok.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
                            {tok.label}
                          </a>
                        )
                      }
                      if (tok.type === 'code') {
                        return (
                          <code
                            key={j}
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.9em',
                              padding: '1px 5px',
                              borderRadius: 5,
                              background: 'var(--bg-input)',
                            }}
                          >
                            {tok.value}
                          </code>
                        )
                      }
                      return <span key={j}>{tok.value}</span>
                    })

                  if (block.type === 'h1') return <h2 key={idx} style={{ margin: '6px 0 2px', fontSize: 19 }}>{block.text}</h2>
                  if (block.type === 'h2') return <h3 key={idx} style={{ margin: '6px 0 2px', fontSize: 16 }}>{block.text}</h3>
                  if (block.type === 'h3') return <h4 key={idx} style={{ margin: '4px 0 2px', fontSize: 14 }}>{block.text}</h4>
                  if (block.type === 'h4') return <h5 key={idx} style={{ margin: '4px 0 2px', fontSize: 13 }}>{block.text}</h5>
                  if (block.type === 'ordered') {
                    return (
                      <div key={idx} style={{ paddingLeft: 10, fontSize: 13.5, lineHeight: 1.6 }}>
                        {block.num}. {renderInline(block.text)}
                      </div>
                    )
                  }
                  if (block.type === 'hr') {
                    return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '6px 0' }} />
                  }
                  if (block.type === 'code') {
                    return (
                      <pre
                        key={idx}
                        style={{
                          margin: '4px 0',
                          padding: '10px 12px',
                          borderRadius: 9,
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-subtle)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12,
                          overflowX: 'auto',
                        }}
                      >
                        <code>{block.content}</code>
                      </pre>
                    )
                  }
                  if (block.type === 'checklist') {
                    return (
                      <div key={idx} style={{ paddingLeft: 10, fontSize: 13.5, lineHeight: 1.6, display: 'flex', gap: 7 }}>
                        <span style={{ color: block.checked ? 'var(--emerald)' : 'var(--text-muted)' }}>
                          {block.checked ? '☑' : '☐'}
                        </span>
                        <span style={{ textDecoration: block.checked ? 'line-through' : undefined }}>
                          {renderInline(block.text)}
                        </span>
                      </div>
                    )
                  }
                  if (block.type === 'bullet') {
                    return (
                      <div key={idx} style={{ paddingLeft: 14, fontSize: 13.5, lineHeight: 1.6 }}>
                        • {renderInline(block.text)}
                      </div>
                    )
                  }
                  if (block.type === 'blockquote') {
                    return (
                      <blockquote
                        key={idx}
                        style={{
                          margin: '2px 0',
                          padding: '6px 12px',
                          borderLeft: '2px solid var(--accent)',
                          color: 'var(--text-secondary)',
                          fontSize: 13.5,
                        }}
                      >
                        {renderInline(block.text)}
                      </blockquote>
                    )
                  }
                  return (
                    <p key={idx} style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                      {renderInline(block.text)}
                    </p>
                  )
                })}
              </div>
            ) : (
              <textarea
                className="editor-body"
                style={{
                  fontFamily: CODE_EXTS.has(ext) ? 'var(--font-mono)' : 'var(--font-ui)',
                  fontSize: CODE_EXTS.has(ext) ? 12.5 : 13.5,
                  minHeight: isLightbox ? '70vh' : 460,
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: 12,
                  background: 'var(--bg-app)',
                }}
                value={preview.text}
                onChange={(e) => {
                  const val = e.target.value
                  setPreview((p) => (p && p.kind === 'text' ? { ...p, text: val, dirty: true } : p))
                }}
              />
            ))}

          {preview.kind === 'other' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                gap: 12,
                padding: 28,
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <EntryIcon entry={entry} size={36} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>{entry.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 300 }}>
                Inline preview isn&apos;t available for {formatExtLabel(entry.extension)} files yet — open it directly with its native Windows app.
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void phourApi.openInOs(entry.path)}>
                <ExternalLink size={13} />
                <span>Open in default app</span>
              </button>
            </div>
          )}
        </div>

        <div
          className="mono"
          style={{
            fontSize: 11,
            color: 'var(--text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            paddingTop: 6,
            borderTop: '1px solid var(--border-subtle)',
            flexShrink: 0,
          }}
          title={entry.path}
        >
          {entry.path}
        </div>
      </>
    )
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Local Files"
        subtitle="Browse real PC folders right inside Phour · click any file to inspect on the side"
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleMountFolder()}>
            <FolderPlus size={14} />
            <span>Mount PC Folder</span>
          </button>
        }
      />

      {error && (
        <div className="card" style={{ borderColor: 'rgba(251,113,133,0.4)', color: 'var(--rose)', fontSize: 13 }}>
          {error}
        </div>
      )}

      <div className={`files-workbench ${preview && !expanded ? 'has-preview' : ''}`}>
        {/* Left: Pinned / Mounted PC Folders */}
        <div className="card stack" style={{ padding: 12, gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 6px 4px' }}>
            Pinned Folders
          </div>

          <button
            type="button"
            className={`note-list-item ${currentDir.toLowerCase().startsWith(vaultPath.toLowerCase()) ? 'active' : ''}`}
            onClick={() => {
              closePreview()
              void navigateTo(vaultPath, 'push')
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <HardDrive size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              Phour Vault
            </span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {vaultPath}
            </span>
          </button>

          {folders.map((f) => {
            const isActiveRoot = currentDir.toLowerCase().startsWith(f.absPath.toLowerCase())
            return (
              <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className={`note-list-item ${isActiveRoot ? 'active' : ''}`}
                  style={{ flex: 1, minWidth: 0 }}
                  onClick={() => {
                    closePreview()
                    void navigateTo(f.absPath, 'push')
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <Folder size={14} style={{ color: 'var(--amber)', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.label}</span>
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {f.absPath}
                  </span>
                </button>
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 26, height: 26, flexShrink: 0 }}
                  onClick={async () => {
                    await phourApi.unmountFolder(f.id)
                    onFoldersChanged()
                  }}
                  title={`Unmount ${f.label}`}
                  aria-label={`Unmount ${f.label}`}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )
          })}

          {folders.length === 0 && (
            <div className="empty-state" style={{ padding: 14, fontSize: 12 }}>
              Click <strong>Mount PC Folder</strong> to pin any local project or Documents folder here.
            </div>
          )}
        </div>

        {/* Center: Navigation Bar, Breadcrumbs, View Switcher & Directory Items */}
        <div className="card files-main-pane">
          {/* Row 1: History nav + Breadcrumbs + Explorer */}
          <div className="files-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
              <button
                type="button"
                className="win-btn"
                style={{ width: 28, height: 28, opacity: backStack.length ? 1 : 0.4 }}
                disabled={backStack.length === 0}
                onClick={goBack}
                title="Back"
                aria-label="Go back"
              >
                <ArrowLeft size={14} />
              </button>
              <button
                type="button"
                className="win-btn"
                style={{ width: 28, height: 28, opacity: forwardStack.length ? 1 : 0.4 }}
                disabled={forwardStack.length === 0}
                onClick={goForward}
                title="Forward"
                aria-label="Go forward"
              >
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                className="win-btn"
                style={{ width: 28, height: 28, opacity: parentDir ? 1 : 0.4 }}
                disabled={!parentDir}
                onClick={goUp}
                title="Up one folder"
                aria-label="Go to parent folder"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="win-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => void navigateTo(currentDir, 'replace')}
                title="Refresh folder"
                aria-label="Refresh folder"
              >
                <RefreshCw size={13} />
              </button>

              <nav className="files-breadcrumbs" aria-label="Folder path">
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1
                  return (
                    <div key={crumb.path} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      {idx > 0 && <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                      <button
                        type="button"
                        className={`files-crumb ${isLast ? 'current' : ''}`}
                        onClick={() => {
                          if (!isLast) void navigateTo(crumb.path, 'push')
                        }}
                      >
                        {crumb.label}
                      </button>
                    </div>
                  )
                })}
              </nav>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void phourApi.openInOs(currentDir)}
              title="Open current folder in Windows Explorer"
            >
              <ExternalLink size={13} />
              <span>Explorer</span>
            </button>
          </div>

          {/* Row 2: Filter + Sort + View Mode Switcher (List / Grid / Large Preview) */}
          <div className="files-toolbar" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 180, maxWidth: 320 }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="input"
                style={{ height: 30, paddingLeft: 30, fontSize: 12.5 }}
                placeholder={`Filter ${entries.length} items...`}
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                className="select"
                style={{ height: 30, fontSize: 12, width: 'auto', paddingRight: 26 }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort files"
              >
                <option value="name">Sort: Name</option>
                <option value="type">Sort: Type</option>
                <option value="size">Sort: Size</option>
                <option value="modified">Sort: Modified</option>
              </select>

              <div className="segmented" role="group" aria-label="Explorer view mode">
                <button
                  type="button"
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => changeViewMode('list')}
                  title="List view"
                  aria-label="List view"
                >
                  <List size={13} style={{ display: 'block' }} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => changeViewMode('grid')}
                  title="Medium icons & thumbnails"
                  aria-label="Medium tile view"
                >
                  <LayoutGrid size={13} style={{ display: 'block' }} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'gallery' ? 'active' : ''}
                  onClick={() => changeViewMode('gallery')}
                  title="Large visual preview grid"
                  aria-label="Large image preview view"
                >
                  <ImageIcon size={13} style={{ display: 'block' }} />
                </button>
              </div>
            </div>
          </div>

          {/* Directory Listing with Smooth Folder & View Transitions */}
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={`${currentDir}::${viewMode}`}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
              style={{ flex: 1 }}
            >
              {loadingDir ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  Loading folder...
                </div>
              ) : visibleEntries.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  {filterText
                    ? `No items matching "${filterText}".`
                    : 'Folder is empty (full PC folder browsing runs in the native Windows app).'}
                </div>
              ) : viewMode === 'list' ? (
                <div className="files-list">
                  {visibleEntries.map((entry) => {
                    const isSelected = selectedPath === entry.path
                    return (
                      <button
                        key={entry.path}
                        type="button"
                        className={`files-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleEntryClick(entry)}
                        onDoubleClick={() => handleEntryDoubleClick(entry)}
                      >
                        <EntryIcon entry={entry} size={15} />
                        <span
                          className="row-title"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.name}
                        </span>
                        {!entry.isDir && entry.modifiedAt && (
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {formatDateShort(entry.modifiedAt)}
                          </span>
                        )}
                        {!entry.isDir && (
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', minWidth: 58, textAlign: 'right' }}>
                            {formatFileSize(entry.size)}
                          </span>
                        )}
                        {!entry.isDir ? (
                          <span className={getFileBadgeClass(entry.extension)}>
                            {formatExtLabel(entry.extension)}
                          </span>
                        ) : (
                          <ChevronRight size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        )}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className={viewMode === 'gallery' ? 'files-grid-large' : 'files-grid-medium'}>
                  {visibleEntries.map((entry) => {
                    const isSelected = selectedPath === entry.path
                    const isImage = !entry.isDir && IMAGE_EXTS.has(normalizeExt(entry.extension))
                    const thumbUrl = isImage ? thumbs[entry.path] : undefined
                    return (
                      <button
                        key={entry.path}
                        type="button"
                        className={`files-tile ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleEntryClick(entry)}
                        onDoubleClick={() => handleEntryDoubleClick(entry)}
                      >
                        <div className={`files-thumb ${viewMode === 'gallery' ? 'files-thumb-lg' : 'files-thumb-md'}`}>
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={entry.name}
                              loading="lazy"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                          ) : (
                            <EntryIcon entry={entry} size={viewMode === 'gallery' ? 34 : 26} />
                          )}
                          {!entry.isDir && (
                            <span
                              className={getFileBadgeClass(entry.extension)}
                              style={{ position: 'absolute', top: 6, right: 6 }}
                            >
                              {formatExtLabel(entry.extension)}
                            </span>
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={entry.name}
                          >
                            {entry.name}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {entry.isDir ? 'Folder' : formatFileSize(entry.size)}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </m.div>
          </AnimatePresence>
        </div>

        {/* Right: Antigravity-Style Side Preview Pane */}
        <AnimatePresence>
          {preview && !expanded && (
            <m.aside
              key="files-side-preview"
              className="card files-preview-pane"
              initial={{ opacity: 0, x: 18, scale: 0.99 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 14, scale: 0.99 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.26 }}
              aria-label="File preview"
            >
              {renderPreviewContent(false)}
            </m.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Expanded Full-Size Lightbox Modal */}
      <AnimatePresence>
        {preview && expanded && (
          <m.div
            key="files-lightbox"
            className="files-lightbox-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setExpanded(false)}
            role="dialog"
            aria-modal="true"
            aria-label={`Expanded preview of ${preview.entry.name}`}
          >
            <m.div
              className="files-lightbox-card"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.26 }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderPreviewContent(true)}
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}
