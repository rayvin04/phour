import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUp,
  CheckSquare,
  ChevronRight,
  Columns2,
  Copy,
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
  FolderArchive,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelRight,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { formatExtLabel, getFileBadgeClass, normalizeExt } from '@/lib/file-badges'
import {
  defaultDirForSort,
  matchesSmartFileFilter,
  parseSmartFileFilter,
  type SortDir,
  type SortKey,
  sortEntries,
  ThumbnailLruCache,
} from '@/lib/files-explorer'
import { parseMarkdownBlocks, tokenizeInline } from '@/lib/markdown'
import { phourApi } from '@/lib/phour-bridge'
import type {
  DiskUsageReport,
  DocxDocument,
  FsEntry,
  MountedFolder,
  Profile,
  ZipEntryItem,
} from '@/types/phour'

type ExplorerViewMode = 'list' | 'grid' | 'gallery'
type PreviewDock = 'right' | 'bottom'

interface ExplorerTab {
  id: string
  dir: string
  zipPath: string | null
  zipPrefix: string
  backStack: string[]
  forwardStack: string[]
}

interface FilesViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  folders: MountedFolder[]
  vaultPath: string
  onFoldersChanged: () => void
  onImportedNote: () => void
  onSendImageToCanvas?: (filePath: string, title: string) => Promise<void>
  onCreateTaskForFile?: (fileName: string, filePath: string) => Promise<void>
  onToast?: (msg: string) => void
}

type PreviewPayload =
  | { kind: 'loading'; entry: FsEntry; fromZip?: { zipPath: string; innerPath: string } }
  | { kind: 'error'; entry: FsEntry; message: string; fromZip?: { zipPath: string; innerPath: string } }
  | {
      kind: 'text'
      entry: FsEntry
      text: string
      encoding: string
      truncated: boolean
      totalBytes: number
      dirty: boolean
      mdPreview: boolean
      fromZip?: { zipPath: string; innerPath: string }
    }
  | { kind: 'docx'; entry: FsEntry; doc: DocxDocument }
  | { kind: 'image'; entry: FsEntry; dataUrl: string; fromZip?: { zipPath: string; innerPath: string } }
  | { kind: 'pdf'; entry: FsEntry; blobUrl: string }
  | { kind: 'audio'; entry: FsEntry; dataUrl: string }
  | { kind: 'video'; entry: FsEntry; dataUrl: string }
  | { kind: 'other'; entry: FsEntry; fromZip?: { zipPath: string; innerPath: string } }

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov'])
const ARCHIVE_EXTS = new Set(['zip', '7z', 'tar', 'gz', 'rar'])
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
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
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
  if (/^[a-zA-Z]:$/.test(trimmed)) return null
  const sep = trimmed.includes('\\') ? '\\' : '/'
  const idx = trimmed.lastIndexOf(sep)
  if (idx < 0) return null
  const parent = trimmed.slice(0, idx)
  if (/^[a-zA-Z]:$/.test(parent)) return `${parent}\\`
  return parent || sep
}

function folderLabel(dirPath: string): string {
  const trimmed = dirPath.replace(/[\\/]+$/, '')
  if (!trimmed) return 'Vault'
  const parts = trimmed.split(/[\\/]+/).filter(Boolean)
  return parts[parts.length - 1] || trimmed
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

function zipItemToFsEntry(zipPath: string, item: ZipEntryItem): FsEntry {
  const ext = normalizeExt(item.extension)
  return {
    name: item.name,
    path: `${zipPath}::${item.innerPath}`,
    isDir: item.isDir,
    extension: item.extension,
    size: item.size,
    modifiedAt: null,
    editableInPhour: !item.isDir && (CODE_EXTS.has(ext) || ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'log'),
    readableDocx: false,
  }
}

function EntryIcon({ entry, size = 16 }: { entry: FsEntry; size?: number }) {
  if (entry.isDir) return <Folder size={size} style={{ color: 'var(--amber)', flexShrink: 0 }} />
  const ext = normalizeExt(entry.extension)
  if (ARCHIVE_EXTS.has(ext)) return <Archive size={size} style={{ color: '#c084fc', flexShrink: 0 }} />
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
  onSendImageToCanvas,
  onCreateTaskForFile,
  onToast,
}: FilesViewProps) {
  const [tabs, setTabs] = useState<ExplorerTab[]>(() => [
    { id: 'tab-1', dir: vaultPath, zipPath: null, zipPrefix: '', backStack: [], forwardStack: [] },
  ])
  const [activeTabId, setActiveTabId] = useState('tab-1')

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  )

  const [entries, setEntries] = useState<FsEntry[]>([])
  const [loadingDir, setLoadingDir] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Optional Dual Pane (Split View)
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitDir, setSplitDir] = useState(vaultPath)
  const [splitEntries, setSplitEntries] = useState<FsEntry[]>([])
  const [splitLoading, setSplitLoading] = useState(false)

  const [viewMode, setViewMode] = useState<ExplorerViewMode>(() => {
    try {
      const saved = localStorage.getItem('phour_files_view_mode')
      if (saved === 'list' || saved === 'grid' || saved === 'gallery') return saved
    } catch {
      // ignore
    }
    return 'list'
  })
  const [previewDock, setPreviewDock] = useState<PreviewDock>('right')
  const [sortBy, setSortBy] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [filterText, setFilterText] = useState('')
  const [recursiveMode, setRecursiveMode] = useState(false)
  const [recursiveEntries, setRecursiveEntries] = useState<FsEntry[] | null>(null)
  const [searchingDeep, setSearchingDeep] = useState(false)

  const [focusedIndex, setFocusedIndex] = useState<number>(-1)
  const [preview, setPreview] = useState<PreviewPayload | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [thumbVersion, setThumbVersion] = useState(0)

  // Inline File Ops Modals & Disk Usage
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [renameTarget, setRenameTarget] = useState<FsEntry | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [diskUsageOpen, setDiskUsageOpen] = useState(false)
  const [diskUsageLoading, setDiskUsageLoading] = useState(false)
  const [diskUsageReport, setDiskUsageReport] = useState<DiskUsageReport | null>(null)

  const thumbCacheRef = useRef(new ThumbnailLruCache(32 * 1024 * 1024))
  const previewReqIdRef = useRef(0)
  const activePdfBlobRef = useRef<string | null>(null)

  const notify = useCallback(
    (msg: string) => {
      onToast?.(msg)
    },
    [onToast],
  )

  const revokeActivePdfBlob = useCallback(() => {
    if (activePdfBlobRef.current) {
      URL.revokeObjectURL(activePdfBlobRef.current)
      activePdfBlobRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => revokeActivePdfBlob()
  }, [revokeActivePdfBlob])

  const updateActiveTab = useCallback(
    (updater: (tab: ExplorerTab) => ExplorerTab) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTabId ? updater(t) : t)))
    },
    [activeTabId],
  )

  const changeViewMode = (mode: ExplorerViewMode) => {
    setViewMode(mode)
    try {
      localStorage.setItem('phour_files_view_mode', mode)
    } catch {
      // ignore
    }
  }

  const loadActiveDirectory = useCallback(async (tab: ExplorerTab) => {
    setError(null)
    setLoadingDir(true)
    setRecursiveEntries(null)
    try {
      if (tab.zipPath) {
        const zipItems = await phourApi.listZipEntries(tab.zipPath, tab.zipPrefix)
        setEntries(zipItems.map((zi) => zipItemToFsEntry(tab.zipPath!, zi)))
      } else {
        const list = await phourApi.listDirectory(tab.dir)
        setEntries(list)
      }
      setFocusedIndex(-1)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingDir(false)
    }
  }, [])

  const loadSplitDirectory = useCallback(async (dir: string) => {
    setSplitLoading(true)
    try {
      const list = await phourApi.listDirectory(dir)
      setSplitEntries(list)
      setSplitDir(dir)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSplitLoading(false)
    }
  }, [])

  // Reload whenever active tab's path or virtual ZIP location changes
  useEffect(() => {
    void loadActiveDirectory(activeTab)
  }, [activeTab.id, activeTab.dir, activeTab.zipPath, activeTab.zipPrefix, loadActiveDirectory])

  // Reset primary tab when switching Phour workspaces
  useEffect(() => {
    setTabs([{ id: 'tab-1', dir: vaultPath, zipPath: null, zipPrefix: '', backStack: [], forwardStack: [] }])
    setActiveTabId('tab-1')
    setSplitDir(vaultPath)
    revokeActivePdfBlob()
    setPreview(null)
    setExpanded(false)
  }, [vaultPath, revokeActivePdfBlob])

  useEffect(() => {
    if (splitOpen) {
      void loadSplitDirectory(splitDir)
    }
  }, [splitOpen, splitDir, loadSplitDirectory])

  // Async debounced recursive subfolder search
  useEffect(() => {
    if (!recursiveMode || activeTab.zipPath) {
      setRecursiveEntries(null)
      setSearchingDeep(false)
      return
    }
    const q = filterText.trim()
    if (!q) {
      setRecursiveEntries(null)
      setSearchingDeep(false)
      return
    }
    let cancelled = false
    setSearchingDeep(true)
    const timer = window.setTimeout(() => {
      void phourApi
        .searchDirectoryRecursive(activeTab.dir, q, 250)
        .then((res) => {
          if (!cancelled) setRecursiveEntries(res)
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : String(err))
        })
        .finally(() => {
          if (!cancelled) setSearchingDeep(false)
        })
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [recursiveMode, filterText, activeTab.dir, activeTab.zipPath])

  const navigateTo = useCallback(
    (nextDir: string, pushHistory = true) => {
      setFilterText('')
      updateActiveTab((tab) => ({
        ...tab,
        dir: nextDir,
        zipPath: null,
        zipPrefix: '',
        backStack:
          pushHistory && tab.dir !== nextDir
            ? [...tab.backStack.slice(-24), tab.dir]
            : tab.backStack,
        forwardStack: pushHistory ? [] : tab.forwardStack,
      }))
    },
    [updateActiveTab],
  )

  const enterZipArchive = useCallback(
    (zipPath: string, prefix = '') => {
      setFilterText('')
      updateActiveTab((tab) => ({
        ...tab,
        zipPath,
        zipPrefix: prefix,
      }))
    },
    [updateActiveTab],
  )

  const exitZipLevel = useCallback(() => {
    updateActiveTab((tab) => {
      if (!tab.zipPath) return tab
      if (!tab.zipPrefix) {
        return { ...tab, zipPath: null, zipPrefix: '' }
      }
      const parts = tab.zipPrefix.split('/').filter(Boolean)
      parts.pop()
      return { ...tab, zipPrefix: parts.join('/') }
    })
  }, [updateActiveTab])

  const openNewTab = useCallback(
    (dir?: string) => {
      const id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const target = dir ?? activeTab.dir
      setTabs((prev) => [
        ...prev,
        { id, dir: target, zipPath: null, zipPrefix: '', backStack: [], forwardStack: [] },
      ])
      setActiveTabId(id)
    },
    [activeTab.dir],
  )

  const closeTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        if (prev.length <= 1) return prev
        const idx = prev.findIndex((t) => t.id === id)
        const next = prev.filter((t) => t.id !== id)
        if (activeTabId === id) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0]
          setActiveTabId(fallback.id)
        }
        return next
      })
    },
    [activeTabId],
  )

  // Bounded LRU thumbnail loader for Grid & Large Gallery modes
  useEffect(() => {
    if (viewMode === 'list' || activeTab.zipPath) return
    let cancelled = false
    const imageEntries = entries
      .filter((e) => !e.isDir && IMAGE_EXTS.has(normalizeExt(e.extension)) && e.size <= 8 * 1024 * 1024)
      .slice(0, 36)

    for (const item of imageEntries) {
      if (thumbCacheRef.current.has(item.path)) continue
      void phourApi
        .readFileDataUrl(item.path)
        .then((url) => {
          if (!cancelled) {
            thumbCacheRef.current.set(item.path, url)
            setThumbVersion((v) => v + 1)
          }
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [entries, viewMode, activeTab.zipPath])

  const openFilePreview = useCallback(
    async (entry: FsEntry, openExpanded = false) => {
      const reqId = ++previewReqIdRef.current
      revokeActivePdfBlob()

      const zipSep = entry.path.indexOf('::')
      const fromZip =
        zipSep > -1
          ? { zipPath: entry.path.slice(0, zipSep), innerPath: entry.path.slice(zipSep + 2) }
          : undefined

      setPreview({ kind: 'loading', entry, fromZip })
      if (openExpanded) setExpanded(true)

      const ext = normalizeExt(entry.extension)
      try {
        if (fromZip) {
          if (IMAGE_EXTS.has(ext)) {
            const dataUrl = await phourApi.readZipEntryDataUrl(fromZip.zipPath, fromZip.innerPath)
            if (previewReqIdRef.current !== reqId) return
            setPreview({ kind: 'image', entry, dataUrl, fromZip })
            return
          }
          if (entry.editableInPhour || CODE_EXTS.has(ext) || ext === 'md' || ext === 'txt') {
            const res = await phourApi.readZipEntryText(fromZip.zipPath, fromZip.innerPath)
            if (previewReqIdRef.current !== reqId) return
            setPreview({
              kind: 'text',
              entry,
              text: res.text,
              encoding: res.encoding,
              truncated: res.truncated,
              totalBytes: res.totalBytes,
              dirty: false,
              mdPreview: ext === 'md' || ext === 'markdown',
              fromZip,
            })
            return
          }
          setPreview({ kind: 'other', entry, fromZip })
          return
        }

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
          const cached = thumbCacheRef.current.get(entry.path)
          const dataUrl = cached ?? (await phourApi.readFileDataUrl(entry.path))
          if (previewReqIdRef.current !== reqId) return
          if (!cached) {
            thumbCacheRef.current.set(entry.path, dataUrl)
            setThumbVersion((v) => v + 1)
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
          const res = await phourApi.readTextFileSmart(entry.path)
          if (previewReqIdRef.current !== reqId) return
          setPreview({
            kind: 'text',
            entry,
            text: res.text,
            encoding: res.encoding,
            truncated: res.truncated,
            totalBytes: res.totalBytes,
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
          fromZip,
        })
      }
    },
    [revokeActivePdfBlob],
  )

  const handleSaveTextPreview = useCallback(async () => {
    if (!preview || preview.kind !== 'text' || !preview.dirty || preview.fromZip || preview.truncated) return
    try {
      await phourApi.writeExternalTextFile(preview.entry.path, preview.text)
      setPreview((prev) => (prev && prev.kind === 'text' ? { ...prev, dirty: false } : prev))
      notify(`Saved ${preview.entry.name}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [preview, notify])

  const closePreview = useCallback(() => {
    revokeActivePdfBlob()
    setExpanded(false)
    setPreview(null)
  }, [revokeActivePdfBlob])

  const visibleEntries = useMemo(() => {
    if (recursiveEntries !== null) {
      return sortEntries(recursiveEntries, sortBy, sortDir)
    }
    const parsed = parseSmartFileFilter(filterText)
    const filtered = entries.filter((e) => matchesSmartFileFilter(parsed, e))
    return sortEntries(filtered, sortBy, sortDir)
  }, [entries, recursiveEntries, filterText, sortBy, sortDir])

  const goBack = useCallback(() => {
    if (activeTab.zipPath) {
      exitZipLevel()
      return
    }
    if (activeTab.backStack.length === 0) return
    const prev = activeTab.backStack[activeTab.backStack.length - 1]
    updateActiveTab((tab) => ({
      ...tab,
      dir: prev,
      backStack: tab.backStack.slice(0, -1),
      forwardStack: [tab.dir, ...tab.forwardStack.slice(0, 24)],
    }))
  }, [activeTab, exitZipLevel, updateActiveTab])

  const goForward = useCallback(() => {
    if (activeTab.forwardStack.length === 0) return
    const next = activeTab.forwardStack[0]
    updateActiveTab((tab) => ({
      ...tab,
      dir: next,
      zipPath: null,
      zipPrefix: '',
      forwardStack: tab.forwardStack.slice(1),
      backStack: [...tab.backStack.slice(-24), tab.dir],
    }))
  }, [activeTab.forwardStack, updateActiveTab])

  const goUp = useCallback(() => {
    if (activeTab.zipPath) {
      exitZipLevel()
      return
    }
    const parent = getParentPath(activeTab.dir)
    if (!parent || parent === activeTab.dir) return
    navigateTo(parent, true)
  }, [activeTab, exitZipLevel, navigateTo])

  const handleEntryClick = useCallback(
    (entry: FsEntry, idx?: number) => {
      if (idx !== undefined) setFocusedIndex(idx)
      if (activeTab.zipPath) {
        const inner = entry.path.slice(entry.path.indexOf('::') + 2)
        if (entry.isDir) {
          enterZipArchive(activeTab.zipPath, inner)
        } else {
          void openFilePreview(entry, false)
        }
        return
      }
      if (entry.isDir) {
        navigateTo(entry.path, true)
      } else if (normalizeExt(entry.extension) === 'zip') {
        enterZipArchive(entry.path, '')
      } else {
        void openFilePreview(entry, false)
      }
    },
    [activeTab.zipPath, enterZipArchive, navigateTo, openFilePreview],
  )

  const handleEntryDoubleClick = useCallback(
    (entry: FsEntry) => {
      if (entry.isDir || normalizeExt(entry.extension) === 'zip') return
      void openFilePreview(entry, true)
    },
    [openFilePreview],
  )

  // Keyboard-first RustyFiles controls: ↑/↓ select & step Quick Look, Space Quick Look, Enter open, Backspace up, F2 rename, Ctrl+T/W tabs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && preview?.kind === 'text' && preview.dirty) {
        e.preventDefault()
        void handleSaveTextPreview()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault()
        openNewTab()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w' && tabs.length > 1) {
        e.preventDefault()
        closeTab(activeTabId)
        return
      }
      if (e.key === 'Escape') {
        if (renameTarget) {
          setRenameTarget(null)
        } else if (newFolderOpen) {
          setNewFolderOpen(false)
        } else if (diskUsageOpen) {
          setDiskUsageOpen(false)
        } else if (expanded) {
          setExpanded(false)
        } else if (preview) {
          closePreview()
        }
        return
      }

      if (inInput) return

      if (e.key === 'ArrowDown' && visibleEntries.length > 0) {
        e.preventDefault()
        const nextIdx = Math.min(visibleEntries.length - 1, focusedIndex + 1)
        setFocusedIndex(nextIdx)
        const item = visibleEntries[nextIdx]
        if ((expanded || preview) && item && !item.isDir && normalizeExt(item.extension) !== 'zip') {
          void openFilePreview(item, expanded)
        }
      } else if (e.key === 'ArrowUp' && visibleEntries.length > 0) {
        e.preventDefault()
        const prevIdx = Math.max(0, focusedIndex <= 0 ? 0 : focusedIndex - 1)
        setFocusedIndex(prevIdx)
        const item = visibleEntries[prevIdx]
        if ((expanded || preview) && item && !item.isDir && normalizeExt(item.extension) !== 'zip') {
          void openFilePreview(item, expanded)
        }
      } else if (e.key === ' ' && focusedIndex >= 0 && visibleEntries[focusedIndex]) {
        const item = visibleEntries[focusedIndex]
        if (!item.isDir && normalizeExt(item.extension) !== 'zip') {
          e.preventDefault()
          if (expanded && preview?.entry.path === item.path) {
            setExpanded(false)
          } else {
            void openFilePreview(item, true)
          }
        }
      } else if (e.key === 'Enter' && focusedIndex >= 0 && visibleEntries[focusedIndex]) {
        e.preventDefault()
        handleEntryClick(visibleEntries[focusedIndex], focusedIndex)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        goUp()
      } else if (e.key === 'F2' && !activeTab.zipPath && focusedIndex >= 0 && visibleEntries[focusedIndex]) {
        e.preventDefault()
        const item = visibleEntries[focusedIndex]
        setRenameTarget(item)
        setRenameDraft(item.name)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    preview,
    expanded,
    renameTarget,
    newFolderOpen,
    diskUsageOpen,
    visibleEntries,
    focusedIndex,
    tabs.length,
    activeTabId,
    activeTab.zipPath,
    handleSaveTextPreview,
    closePreview,
    openNewTab,
    closeTab,
    openFilePreview,
    handleEntryClick,
    goUp,
  ])

  const handleMountFolder = async () => {
    const picked = await phourApi.pickFolderDialog()
    if (!picked) return
    try {
      await phourApi.mountFolder(picked)
      onFoldersChanged()
      closePreview()
      navigateTo(picked, true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFolderName.trim() || activeTab.zipPath) return
    try {
      await phourApi.createFolderInDir(activeTab.dir, newFolderName.trim())
      setNewFolderName('')
      setNewFolderOpen(false)
      await loadActiveDirectory(activeTab)
      notify('Folder created')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!renameTarget || !renameDraft.trim()) return
    try {
      const renamed = await phourApi.renameEntrySafe(renameTarget.path, renameDraft.trim())
      setRenameTarget(null)
      if (preview?.entry.path === renameTarget.path) {
        void openFilePreview(renamed, expanded)
      }
      await loadActiveDirectory(activeTab)
      if (splitOpen) void loadSplitDirectory(splitDir)
      notify(`Renamed to ${renamed.name}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDuplicate = async (entry: FsEntry) => {
    try {
      const dup = await phourApi.duplicateEntrySafe(entry.path)
      await loadActiveDirectory(activeTab)
      notify(`Created ${dup.name}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleTransferToSplit = async (entry: FsEntry, moveItem: boolean) => {
    if (!splitOpen) return
    try {
      const created = await phourApi.transferEntrySafe(entry.path, splitDir, moveItem)
      await Promise.all([loadActiveDirectory(activeTab), loadSplitDirectory(splitDir)])
      notify(`${moveItem ? 'Moved' : 'Copied'} ${created.name} → ${folderLabel(splitDir)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleExtractCurrentZip = async () => {
    if (!activeTab.zipPath) return
    try {
      const outDir = await phourApi.extractZipArchive(activeTab.zipPath)
      notify(`Extracted safely to ${folderLabel(outDir)}`)
      navigateTo(outDir, true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleOpenDiskUsage = async () => {
    setDiskUsageOpen(true)
    setDiskUsageLoading(true)
    try {
      const report = await phourApi.scanFolderDiskUsage(activeTab.dir)
      setDiskUsageReport(report)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setDiskUsageLoading(false)
    }
  }

  const breadcrumbs = useMemo(() => splitBreadcrumbs(activeTab.dir), [activeTab.dir])
  const parentDir = useMemo(() => getParentPath(activeTab.dir), [activeTab.dir])
  const selectedPath = preview?.entry.path ?? visibleEntries[focusedIndex]?.path ?? null

  const renderPreviewContent = (isLightbox: boolean) => {
    if (!preview) return null
    const { entry } = preview
    const ext = normalizeExt(entry.extension)
    const isFromZip = 'fromZip' in preview && Boolean(preview.fromZip)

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
            flexWrap: 'wrap',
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
              <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                <span className={getFileBadgeClass(entry.extension)}>{formatExtLabel(entry.extension)}</span>
                <span className="mono">{formatFileSize(entry.size)}</span>
                {preview.kind === 'text' && <span>· {preview.encoding}</span>}
                {preview.kind === 'text' && preview.truncated && (
                  <span style={{ color: 'var(--amber)' }}>· Previewing first 256 KB</span>
                )}
                {isFromZip && <span style={{ color: 'var(--accent)' }}>· Inside ZIP</span>}
                {entry.modifiedAt && <span>· {formatDateShort(entry.modifiedAt)}</span>}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0, flexWrap: 'wrap' }}>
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
            {preview.kind === 'text' && !isFromZip && !preview.truncated && (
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

            {/* Tier 2: Send to Phour bridge */}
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
            {preview.kind === 'text' && !isFromZip && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await phourApi.importTextFileAsNote(entry.path)
                  onImportedNote()
                }}
                title="Import a copy into your Phour Notes vault"
              >
                <Sparkles size={12} style={{ color: 'var(--accent)' }} />
                <span>To Notes</span>
              </button>
            )}
            {preview.kind === 'image' && !isFromZip && onSendImageToCanvas && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void onSendImageToCanvas(entry.path, entry.name.replace(/\.[^.]+$/, '') || 'Image')
                }
                title="Drop this image onto Phour Spatial Canvas"
              >
                <Layers size={12} style={{ color: 'var(--cyan)' }} />
                <span>To Canvas</span>
              </button>
            )}
            {!isFromZip && onCreateTaskForFile && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void onCreateTaskForFile(entry.name, entry.path)}
                title="Create a Task linked to this file"
              >
                <CheckSquare size={12} style={{ color: 'var(--emerald)' }} />
                <span>Task</span>
              </button>
            )}

            {!isFromZip && (
              <>
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => {
                    setRenameTarget(entry)
                    setRenameDraft(entry.name)
                  }}
                  title="Rename file (F2)"
                  aria-label="Rename file"
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => void handleDuplicate(entry)}
                  title="Duplicate file"
                  aria-label="Duplicate file"
                >
                  <Copy size={12} />
                </button>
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
              </>
            )}

            {!isLightbox && (
              <button
                type="button"
                className="win-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setPreviewDock((d) => (d === 'right' ? 'bottom' : 'right'))}
                title={previewDock === 'right' ? 'Dock preview at bottom' : 'Dock preview on right'}
                aria-label="Toggle preview dock position"
              >
                {previewDock === 'right' ? <PanelBottom size={13} /> : <PanelRight size={13} />}
              </button>
            )}

            <button
              type="button"
              className="win-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => setExpanded((e) => !e)}
              title={isLightbox ? 'Shrink to docked preview (Esc)' : 'Quick Look expand (Space)'}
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

        {/* Optional Split-Pane Transfer Strip */}
        {splitOpen && !isFromZip && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: 11.5 }}>
            <ArrowRightLeft size={12} style={{ color: 'var(--accent)' }} />
            <span style={{ color: 'var(--text-muted)' }}>Split target: {folderLabel(splitDir)}</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 24, fontSize: 11, marginLeft: 'auto' }}
              onClick={() => void handleTransferToSplit(entry, false)}
            >
              Copy →
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 24, fontSize: 11 }}
              onClick={() => void handleTransferToSplit(entry, true)}
            >
              Move →
            </button>
          </div>
        )}

        <div className="files-preview-body">
          {preview.kind === 'loading' && (
            <div className="empty-state" style={{ flex: 1 }}>
              Loading preview...
            </div>
          )}

          {preview.kind === 'error' && (
            <div className="empty-state" style={{ flex: 1, gap: 10 }}>
              <div style={{ color: 'var(--rose)', fontWeight: 500 }}>{preview.message}</div>
              {!isFromZip && (
                <button type="button" className="btn btn-sm" onClick={() => void phourApi.openInOs(entry.path)}>
                  <ExternalLink size={13} />
                  <span>Open in default app</span>
                </button>
              )}
            </div>
          )}

          {preview.kind === 'image' && (
            <div
              style={{
                flex: 1,
                minHeight: isLightbox ? 460 : 260,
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
                  maxHeight: isLightbox ? '72vh' : 440,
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
                minHeight: isLightbox ? '72vh' : 480,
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
            <div className="selectable" style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '6px 4px' }}>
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
              <div className="selectable" style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '6px 4px' }}>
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
                    return <div key={idx} style={{ paddingLeft: 10, fontSize: 13.5, lineHeight: 1.6 }}>{block.num}. {renderInline(block.text)}</div>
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
                    return <div key={idx} style={{ paddingLeft: 14, fontSize: 13.5, lineHeight: 1.6 }}>• {renderInline(block.text)}</div>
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
                readOnly={isFromZip || preview.truncated}
                style={{
                  fontFamily: CODE_EXTS.has(ext) ? 'var(--font-mono)' : 'var(--font-ui)',
                  fontSize: CODE_EXTS.has(ext) ? 12.5 : 13.5,
                  minHeight: isLightbox ? '68vh' : 420,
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
                {isFromZip
                  ? 'Extract this archive to open binary files with their native Windows app.'
                  : `Inline preview isn't available for ${formatExtLabel(entry.extension)} files yet — open it directly with its native Windows app.`}
              </div>
              {!isFromZip && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void phourApi.openInOs(entry.path)}>
                  <ExternalLink size={13} />
                  <span>Open in default app</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingTop: 6,
            borderTop: '1px solid var(--border-subtle)',
            flexShrink: 0,
          }}
        >
          <span
            className="mono"
            style={{
              fontSize: 11,
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={entry.path}
          >
            {entry.path}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ height: 22, fontSize: 10.5, padding: '0 7px', flexShrink: 0 }}
            onClick={() => {
              void navigator.clipboard?.writeText(entry.path)
              notify('Path copied to clipboard')
            }}
          >
            Copy path
          </button>
        </div>
      </>
    )
  }

  // Keep thumbVersion referenced so Grid/Gallery re-renders when LRU thumbnails arrive
  void thumbVersion

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Local Files"
        subtitle="Tabs, dual pane, browse .zip as folders, Space Quick Look & smart ext:/kind: search"
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm hero-btn"
              onClick={() => void handleOpenDiskUsage()}
              title="Analyze folder storage usage"
            >
              <PieChart size={13} />
              <span>Usage</span>
            </button>
            <button
              type="button"
              className="btn btn-sm hero-btn"
              onClick={() => setSplitOpen((s) => !s)}
              title="Toggle Dual-Pane Split View"
              style={splitOpen ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}
            >
              <Columns2 size={13} />
              <span>Split</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleMountFolder()}>
              <FolderPlus size={14} />
              <span>Mount PC Folder</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="card" style={{ borderColor: 'rgba(251,113,133,0.4)', color: 'var(--rose)', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button type="button" className="win-btn" onClick={() => setError(null)} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      <div
        className={`files-workbench ${
          preview && !expanded && previewDock === 'right' ? 'has-preview' : ''
        }`}
      >
        {/* Left: Pinned / Mounted PC Folders */}
        <div className="card stack" style={{ padding: 12, gap: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 6px 4px' }}>
            Pinned Folders
          </div>

          <button
            type="button"
            className={`note-list-item ${activeTab.dir.toLowerCase().startsWith(vaultPath.toLowerCase()) ? 'active' : ''}`}
            onClick={() => {
              closePreview()
              navigateTo(vaultPath, true)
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
            const isActiveRoot = activeTab.dir.toLowerCase().startsWith(f.absPath.toLowerCase())
            return (
              <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className={`note-list-item ${isActiveRoot ? 'active' : ''}`}
                  style={{ flex: 1, minWidth: 0 }}
                  onClick={() => {
                    closePreview()
                    navigateTo(f.absPath, true)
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

        {/* Center: Multi-Tab Explorer + Optional Dual Pane + Optional Bottom Preview */}
        <div className="stack" style={{ gap: 12, minWidth: 0 }}>
          <div className={`files-dual-wrap ${splitOpen ? 'split' : ''}`}>
            {/* Primary Explorer Pane */}
            <div className="card files-main-pane">
              {/* Tab Strip */}
              <div className="files-tabbar" role="tablist" aria-label="Folder tabs">
                {tabs.map((tab) => {
                  const isActive = tab.id === activeTab.id
                  const label = tab.zipPath ? folderLabel(tab.zipPath) : folderLabel(tab.dir)
                  return (
                    <div
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      className={`files-tab ${isActive ? 'active' : ''}`}
                      onClick={() => setActiveTabId(tab.id)}
                    >
                      {tab.zipPath ? (
                        <Archive size={11} style={{ color: '#c084fc', flexShrink: 0 }} />
                      ) : (
                        <Folder size={11} style={{ color: 'var(--amber)', flexShrink: 0 }} />
                      )}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 130 }}>
                        {label}
                      </span>
                      {tabs.length > 1 && (
                        <button
                          type="button"
                          className="files-tab-close"
                          aria-label={`Close tab ${label}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            closeTab(tab.id)
                          }}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  )
                })}
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 24, height: 24, flexShrink: 0 }}
                  onClick={() => openNewTab()}
                  title="New folder tab (Ctrl+T)"
                  aria-label="New folder tab"
                >
                  <Plus size={12} />
                </button>
              </div>

              {/* Row 1: History nav + Breadcrumbs + New Folder + Explorer */}
              <div className="files-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 28, height: 28, opacity: activeTab.backStack.length || activeTab.zipPath ? 1 : 0.4 }}
                    disabled={activeTab.backStack.length === 0 && !activeTab.zipPath}
                    onClick={goBack}
                    title="Back"
                    aria-label="Go back"
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 28, height: 28, opacity: activeTab.forwardStack.length ? 1 : 0.4 }}
                    disabled={activeTab.forwardStack.length === 0}
                    onClick={goForward}
                    title="Forward"
                    aria-label="Go forward"
                  >
                    <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 28, height: 28, opacity: parentDir || activeTab.zipPath ? 1 : 0.4 }}
                    disabled={!parentDir && !activeTab.zipPath}
                    onClick={goUp}
                    title="Up one folder (Backspace)"
                    aria-label="Go to parent folder"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={() => void loadActiveDirectory(activeTab)}
                    title="Refresh folder"
                    aria-label="Refresh folder"
                  >
                    <RefreshCw size={13} />
                  </button>

                  <nav className="files-breadcrumbs" aria-label="Folder path">
                    {breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1 && !activeTab.zipPath
                      return (
                        <div key={crumb.path} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          {idx > 0 && <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                          <button
                            type="button"
                            className={`files-crumb ${isLast ? 'current' : ''}`}
                            onClick={() => {
                              if (!isLast) navigateTo(crumb.path, true)
                            }}
                          >
                            {crumb.label}
                          </button>
                        </div>
                      )
                    })}
                    {activeTab.zipPath && (
                      <>
                        <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        <button
                          type="button"
                          className={`files-crumb ${!activeTab.zipPrefix ? 'current' : ''}`}
                          style={{ color: '#c084fc' }}
                          onClick={() => enterZipArchive(activeTab.zipPath!, '')}
                        >
                          {folderLabel(activeTab.zipPath)}
                        </button>
                        {activeTab.zipPrefix
                          .split('/')
                          .filter(Boolean)
                          .map((seg, i, arr) => {
                            const subPath = arr.slice(0, i + 1).join('/')
                            const isLast = i === arr.length - 1
                            return (
                              <div key={subPath} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                <ChevronRight size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                                <button
                                  type="button"
                                  className={`files-crumb ${isLast ? 'current' : ''}`}
                                  onClick={() => enterZipArchive(activeTab.zipPath!, subPath)}
                                >
                                  {seg}
                                </button>
                              </div>
                            )
                          })}
                      </>
                    )}
                  </nav>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {activeTab.zipPath ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handleExtractCurrentZip()}
                      title="Extract ZIP safely into a non-colliding folder"
                    >
                      <FolderArchive size={13} />
                      <span>Extract Here</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setNewFolderOpen(true)}
                      title="Create a new subfolder here"
                    >
                      <FolderPlus size={13} />
                      <span>New Folder</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void phourApi.openInOs(activeTab.zipPath ?? activeTab.dir)}
                    title="Open current folder in Windows Explorer"
                  >
                    <ExternalLink size={13} />
                  </button>
                </div>
              </div>

              {/* Row 2: Smart Filter (`ext:` / `kind:` / `*`) + Recursive Toggle + Natural Sort + View Switcher */}
              <div className="files-toolbar" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 200 }}>
                  <div style={{ position: 'relative', flex: 1, maxWidth: 340 }}>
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
                      placeholder="Filter (try: ext:pdf,md  kind:image  -ext:tmp)"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                    />
                  </div>
                  {!activeTab.zipPath && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setRecursiveMode((r) => !r)}
                      title="Search all subfolders recursively (skips node_modules & .git)"
                      style={
                        recursiveMode
                          ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--text-primary)' }
                          : undefined
                      }
                    >
                      <span>{searchingDeep ? 'Scanning...' : 'Subfolders'}</span>
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    className="select"
                    style={{ height: 30, fontSize: 12, width: 'auto', paddingRight: 26 }}
                    value={sortBy}
                    onChange={(e) => {
                      const nextKey = e.target.value as SortKey
                      setSortBy(nextKey)
                      setSortDir(defaultDirForSort(nextKey))
                    }}
                    aria-label="Sort files"
                  >
                    <option value="name">Sort: Name</option>
                    <option value="type">Sort: Type</option>
                    <option value="size">Sort: Size</option>
                    <option value="modified">Sort: Modified</option>
                  </select>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 28, height: 28 }}
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    title={sortDir === 'asc' ? 'Ascending (click to flip)' : 'Descending (click to flip)'}
                    aria-label="Toggle sort direction"
                  >
                    {sortDir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                  </button>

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

              {/* Directory Listing */}
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={`${activeTab.id}::${activeTab.dir}::${activeTab.zipPath ?? ''}::${activeTab.zipPrefix}::${viewMode}`}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                  style={{ flex: 1 }}
                >
                  {loadingDir ? (
                    <div className="empty-state" style={{ padding: 32 }}>
                      Loading {activeTab.zipPath ? 'archive...' : 'folder...'}
                    </div>
                  ) : visibleEntries.length === 0 ? (
                    <div className="empty-state" style={{ padding: 32 }}>
                      {filterText
                        ? `No items matching "${filterText}".`
                        : 'Folder is empty (full PC folder browsing runs in the native Windows app).'}
                    </div>
                  ) : viewMode === 'list' ? (
                    <div className="files-list">
                      {visibleEntries.map((entry, idx) => {
                        const isSelected = selectedPath === entry.path
                        const isZip = !entry.isDir && normalizeExt(entry.extension) === 'zip'
                        return (
                          <button
                            key={entry.path}
                            type="button"
                            className={`files-row ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleEntryClick(entry, idx)}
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
                                {isZip ? 'ZIP ▸' : formatExtLabel(entry.extension)}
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
                      {visibleEntries.map((entry, idx) => {
                        const isSelected = selectedPath === entry.path
                        const isImage = !entry.isDir && IMAGE_EXTS.has(normalizeExt(entry.extension))
                        const thumbUrl = isImage ? thumbCacheRef.current.get(entry.path) : undefined
                        return (
                          <button
                            key={entry.path}
                            type="button"
                            className={`files-tile ${isSelected ? 'selected' : ''}`}
                            onClick={() => handleEntryClick(entry, idx)}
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

              {/* Status Footer Hint */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid var(--border-subtle)', fontSize: 11, color: 'var(--text-muted)' }}>
                <span className="mono">{visibleEntries.length} items</span>
                <span>↑/↓ navigate · Space Quick Look · F2 rename · Ctrl+T new tab</span>
              </div>
            </div>

            {/* Optional Right Dual Pane */}
            {splitOpen && (
              <div className="card files-main-pane">
                <div className="files-toolbar" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      className="win-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => {
                        const p = getParentPath(splitDir)
                        if (p) setSplitDir(p)
                      }}
                      title="Up one folder"
                      aria-label="Split pane parent folder"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <select
                      className="select"
                      style={{ height: 28, fontSize: 12, flex: 1, minWidth: 0 }}
                      value={splitDir}
                      onChange={(e) => setSplitDir(e.target.value)}
                      aria-label="Split pane folder"
                    >
                      <option value={vaultPath}>Phour Vault ({folderLabel(vaultPath)})</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.absPath}>
                          {f.label}
                        </option>
                      ))}
                      {splitDir !== vaultPath && !folders.some((f) => f.absPath === splitDir) && (
                        <option value={splitDir}>{folderLabel(splitDir)}</option>
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setSplitOpen(false)}
                    title="Close split pane"
                    aria-label="Close split pane"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div className="files-list" style={{ flex: 1, overflowY: 'auto' }}>
                  {splitLoading ? (
                    <div className="empty-state">Loading pane...</div>
                  ) : splitEntries.length === 0 ? (
                    <div className="empty-state">Empty folder.</div>
                  ) : (
                    splitEntries.map((entry) => (
                      <button
                        key={entry.path}
                        type="button"
                        className="files-row"
                        onClick={() => {
                          if (entry.isDir) setSplitDir(entry.path)
                          else void openFilePreview(entry, false)
                        }}
                      >
                        <EntryIcon entry={entry} size={14} />
                        <span className="row-title" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.name}
                        </span>
                        {!entry.isDir && (
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {formatFileSize(entry.size)}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Optional Bottom-Docked Preview Pane */}
          <AnimatePresence>
            {preview && !expanded && previewDock === 'bottom' && (
              <m.aside
                key="files-bottom-preview"
                className="card files-preview-pane files-preview-bottom"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
                aria-label="Bottom file preview"
              >
                {renderPreviewContent(false)}
              </m.aside>
            )}
          </AnimatePresence>
        </div>

        {/* Right-Docked Side Preview Pane */}
        <AnimatePresence>
          {preview && !expanded && previewDock === 'right' && (
            <m.aside
              key="files-side-preview"
              className="card files-preview-pane"
              initial={{ opacity: 0, x: 18, scale: 0.99 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 14, scale: 0.99 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
              aria-label="File preview"
            >
              {renderPreviewContent(false)}
            </m.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Spacebar Quick Look Lightbox Modal */}
      <AnimatePresence>
        {preview && expanded && (
          <m.div
            key="files-lightbox"
            className="files-lightbox-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setExpanded(false)}
            role="dialog"
            aria-modal="true"
            aria-label={`Quick Look preview of ${preview.entry.name}`}
          >
            <m.div
              className="files-lightbox-card"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderPreviewContent(true)}
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      {/* New Folder Modal */}
      {newFolderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new folder"
          onClick={() => setNewFolderOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 250,
            background: 'rgba(5, 8, 13, 0.62)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            onClick={(e) => e.stopPropagation()}
            className="card stack"
            style={{ width: 'min(400px, 100%)', gap: 12, padding: 18, background: 'var(--bg-elevated)', boxShadow: 'var(--shadow-pop)' }}
          >
            <strong style={{ fontSize: 14 }}>New Folder in {folderLabel(activeTab.dir)}</strong>
            <input
              autoFocus
              className="input"
              placeholder="Folder name..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setNewFolderOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm">Create</button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Modal (F2) */}
      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rename item"
          onClick={() => setRenameTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 250,
            background: 'rgba(5, 8, 13, 0.62)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <form
            onSubmit={(e) => void handleRenameSubmit(e)}
            onClick={(e) => e.stopPropagation()}
            className="card stack"
            style={{ width: 'min(420px, 100%)', gap: 12, padding: 18, background: 'var(--bg-elevated)', boxShadow: 'var(--shadow-pop)' }}
          >
            <strong style={{ fontSize: 14 }}>Rename "{renameTarget.name}"</strong>
            <input
              autoFocus
              className="input"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setRenameTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm">Rename</button>
            </div>
          </form>
        </div>
      )}

      {/* Mini Folder Disk Usage Modal */}
      {diskUsageOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Folder disk usage"
          onClick={() => setDiskUsageOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 250,
            background: 'rgba(5, 8, 13, 0.64)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card stack"
            style={{ width: 'min(520px, 100%)', maxHeight: '78vh', overflowY: 'auto', gap: 12, padding: 18, background: 'var(--bg-elevated)', boxShadow: 'var(--shadow-pop)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PieChart size={15} style={{ color: 'var(--accent)' }} />
                <strong style={{ fontSize: 14 }}>Storage Usage · {folderLabel(activeTab.dir)}</strong>
              </div>
              <button type="button" className="win-btn" onClick={() => setDiskUsageOpen(false)} aria-label="Close storage usage">
                <X size={14} />
              </button>
            </div>

            {diskUsageLoading ? (
              <div className="empty-state">Scanning folder sizes on background thread...</div>
            ) : diskUsageReport ? (
              <>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>Total: <strong className="mono" style={{ color: 'var(--text-primary)' }}>{formatFileSize(diskUsageReport.totalBytes)}</strong></span>
                  <span>Files: <strong className="mono">{diskUsageReport.totalFiles.toLocaleString()}</strong></span>
                  <span>Folders: <strong className="mono">{diskUsageReport.totalDirs.toLocaleString()}</strong></span>
                  {diskUsageReport.truncated && <span style={{ color: 'var(--amber)' }}>Capped at 25,000 files</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {diskUsageReport.items.map((item) => {
                    const pct = diskUsageReport.totalBytes > 0 ? Math.max(2, Math.round((item.size / diskUsageReport.totalBytes) * 100)) : 0
                    return (
                      <div key={item.path} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.isDir ? <Folder size={13} style={{ color: 'var(--amber)' }} /> : <FileText size={13} style={{ color: 'var(--cyan)' }} />}
                            {item.name}
                          </span>
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                            {formatFileSize(item.size)} ({pct}%)
                          </span>
                        </div>
                        <div style={{ height: 6, borderRadius: 99, background: 'var(--bg-input)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: item.isDir ? 'var(--accent)' : 'var(--cyan)', borderRadius: 99 }} />
                        </div>
                      </div>
                    )
                  })}
                  {diskUsageReport.items.length === 0 && <div className="empty-state">No files found in this folder.</div>}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
