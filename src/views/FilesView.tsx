import {
  ArrowLeft,
  ExternalLink,
  FileDown,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Save,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { phourApi } from '@/lib/phour-bridge'
import type { DocxDocument, FsEntry, MountedFolder, Profile } from '@/types/phour'

interface FilesViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  folders: MountedFolder[]
  vaultPath: string
  onFoldersChanged: () => void
  onImportedNote: () => void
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
  const [history, setHistory] = useState<string[]>([])
  const [entries, setEntries] = useState<FsEntry[]>([])
  const [error, setError] = useState<string | null>(null)

  const [editingPath, setEditingPath] = useState<string | null>(null)
  const [editingContent, setEditingContent] = useState('')
  const [dirty, setDirty] = useState(false)
  const [docxDoc, setDocxDoc] = useState<DocxDocument | null>(null)
  const [binaryPreview, setBinaryPreview] = useState<{ name: string; path: string; kind: 'pdf' | 'image'; dataUrl: string } | null>(null)

  const loadDir = async (path: string, pushHistory = false) => {
    setError(null)
    try {
      const list = await phourApi.listDirectory(path)
      if (pushHistory && currentDir && currentDir !== path) {
        setHistory((h) => [...h, currentDir])
      }
      setCurrentDir(path)
      setEntries(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    void loadDir(vaultPath, false)
  }, [vaultPath])

  const handleMountFolder = async () => {
    const picked = await phourApi.pickFolderDialog()
    if (!picked) return
    try {
      await phourApi.mountFolder(picked)
      onFoldersChanged()
      await loadDir(picked, true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleOpenEntry = async (entry: FsEntry) => {
    setError(null)
    if (entry.isDir) {
      setEditingPath(null)
      setDocxDoc(null)
      setBinaryPreview(null)
      await loadDir(entry.path, true)
      return
    }
    if (entry.readableDocx) {
      try {
        const doc = await phourApi.readDocx(entry.path)
        setEditingPath(null)
        setBinaryPreview(null)
        setDocxDoc(doc)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
      return
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf'].includes(entry.extension)) {
      try {
        const dataUrl = await phourApi.readFileDataUrl(entry.path)
        setEditingPath(null)
        setDocxDoc(null)
        setBinaryPreview({
          name: entry.name,
          path: entry.path,
          kind: entry.extension === 'pdf' ? 'pdf' : 'image',
          dataUrl,
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
      return
    }
    if (entry.editableInPhour) {
      try {
        const text = await phourApi.readExternalTextFile(entry.path)
        setDocxDoc(null)
        setBinaryPreview(null)
        setEditingPath(entry.path)
        setEditingContent(text)
        setDirty(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
      return
    }
    await phourApi.openInOs(entry.path)
  }

  const handleSaveExternal = async () => {
    if (!editingPath) return
    try {
      await phourApi.writeExternalTextFile(editingPath, editingContent)
      setDirty(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const goBack = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setHistory((h) => h.slice(0, -1))
    void loadDir(prev, false)
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Local Files"
        subtitle="Browse real PC folders right inside Phour · stays 100% on your disk (never uploaded)"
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

      <div className="split-pane">
        {/* Left: Pinned / Mounted PC Folders */}
        <div className="card stack" style={{ padding: 12, gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', padding: '0 6px' }}>
            Pinned Workspaces
          </div>

          <button
            type="button"
            className={`note-list-item ${currentDir === vaultPath ? 'active' : ''}`}
            onClick={() => void loadDir(vaultPath, true)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <HardDrive size={14} style={{ color: 'var(--accent)' }} />
              Phour Vault
            </span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {vaultPath}
            </span>
          </button>

          {folders.map((f) => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className={`note-list-item ${currentDir === f.absPath ? 'active' : ''}`}
                style={{ flex: 1, minWidth: 0 }}
                onClick={() => void loadDir(f.absPath, true)}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                  <Folder size={14} style={{ color: 'var(--amber)' }} />
                  {f.label}
                </span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {f.absPath}
                </span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '0 6px', color: 'var(--text-muted)' }}
                onClick={async () => {
                  await phourApi.unmountFolder(f.id)
                  onFoldersChanged()
                }}
                aria-label={`Unmount ${f.label}`}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}

          {folders.length === 0 && (
            <div className="empty-state" style={{ padding: 16, fontSize: 12 }}>
              Click <strong>Mount PC Folder</strong> to pin any local project or Documents folder here.
            </div>
          )}
        </div>

        {/* Right: Directory Contents + In-Place File Editor / .docx Reader */}
        <div className="card stack" style={{ gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {history.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={goBack}>
                  <ArrowLeft size={13} />
                </button>
              )}
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {currentDir}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void phourApi.openInOs(currentDir)}
            >
              <ExternalLink size={13} />
              <span>Explorer</span>
            </button>
          </div>

          {editingPath ? (
            <div className="stack" style={{ gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                  {editingPath.split(/[\\/]/).pop()} {dirty ? '(unsaved)' : ''}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setEditingPath(null)}>
                    Back to folder
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!dirty}
                    onClick={() => void handleSaveExternal()}
                  >
                    <Save size={13} />
                    <span>Save to disk</span>
                  </button>
                </div>
              </div>
              <textarea
                className="editor-body mono"
                style={{ fontSize: 13, border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 12 }}
                value={editingContent}
                onChange={(e) => {
                  setEditingContent(e.target.value)
                  setDirty(true)
                }}
              />
            </div>
          ) : docxDoc ? (
            <div className="stack" style={{ gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong>{docxDoc.fileName}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setDocxDoc(null)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      await phourApi.importDocxAsNote(docxDoc.filePath)
                      onImportedNote()
                      setDocxDoc(null)
                    }}
                  >
                    <FileDown size={13} />
                    <span>Import to Vault (.md)</span>
                  </button>
                </div>
              </div>
              <div className="selectable" style={{ maxHeight: 420, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {docxDoc.blocks.map((b, i) => (
                  <p key={i} style={{ margin: 0, fontSize: b.kind === 'h1' ? 18 : 13.5, fontWeight: b.kind.startsWith('h') ? 600 : 400, lineHeight: 1.6 }}>
                    {b.kind === 'list' ? `• ${b.text}` : b.text}
                  </p>
                ))}
              </div>
            </div>
          ) : binaryPreview ? (
            <div className="stack" style={{ gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong>{binaryPreview.name}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setBinaryPreview(null)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void phourApi.openInOs(binaryPreview.path)}
                  >
                    <ExternalLink size={13} />
                    <span>Open app</span>
                  </button>
                </div>
              </div>
              {binaryPreview.kind === 'image' ? (
                <div style={{ display: 'grid', placeItems: 'center', padding: 10 }}>
                  <img
                    src={binaryPreview.dataUrl}
                    alt={binaryPreview.name}
                    style={{ maxWidth: '100%', maxHeight: 440, borderRadius: 10, border: '1px solid var(--border-subtle)' }}
                  />
                </div>
              ) : (
                <iframe
                  src={binaryPreview.dataUrl}
                  title={binaryPreview.name}
                  style={{ width: '100%', height: 460, border: '1px solid var(--border-subtle)', borderRadius: 10 }}
                />
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {entries.map((entry) => (
                <button
                  key={entry.path}
                  type="button"
                  className="row-item"
                  style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => void handleOpenEntry(entry)}
                >
                  {entry.isDir ? (
                    <Folder size={15} style={{ color: 'var(--amber)' }} />
                  ) : (
                    <FileText
                      size={15}
                      style={{
                        color: entry.readableDocx
                          ? 'var(--cyan)'
                          : entry.editableInPhour
                            ? 'var(--accent)'
                            : 'var(--text-muted)',
                      }}
                    />
                  )}
                  <span className="row-title" style={{ flex: 1 }}>
                    {entry.name}
                  </span>
                  {!entry.isDir && (
                    <span className="pill">
                      {entry.readableDocx
                        ? 'Read .docx'
                        : entry.editableInPhour
                          ? `Edit .${entry.extension}`
                          : entry.extension || 'file'}
                    </span>
                  )}
                </button>
              ))}
              {entries.length === 0 && (
                <div className="empty-state">
                  Folder is empty (or running in browser preview mode — full disk browsing activates in the Windows app).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
