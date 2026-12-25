import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  GitMerge,
  KeyRound,
  LayoutGrid,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  StickyNote,
  Terminal,
  Trash2,
  Unlink,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { phourApi } from '@/lib/phour-bridge'
import { ACCENT_PRESETS } from '@/lib/theme'
import type {
  AppSettings,
  Profile,
  RemoteWorkspace,
  SyncDiffSummary,
  SyncLink,
  TrashedNote,
} from '@/types/phour'

interface SettingsViewProps {
  profiles: Profile[]
  activeProfile: Profile | undefined
  customCoverUrl: string | null
  settings: AppSettings
  onSwitchProfile: (id: string) => void
  onCreateProfile: (name: string) => Promise<void>
  onRenameProfile: (id: string, name: string) => Promise<void>
  onRemoveProfile: (id: string) => Promise<void>
  onUpdateSettings: (next: AppSettings) => Promise<void>
  onToggleWidget: (kind: 'todo' | 'habits' | 'focus') => void
  onNewSticky: () => void
  onOpenCoverForProfile: (profile: Profile) => void
}

export function SettingsView({
  profiles,
  activeProfile,
  customCoverUrl,
  settings,
  onSwitchProfile,
  onCreateProfile,
  onRenameProfile,
  onRemoveProfile,
  onUpdateSettings,
  onToggleWidget,
  onNewSticky,
  onOpenCoverForProfile,
}: SettingsViewProps) {
  const [newProfileName, setNewProfileName] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [connected, setConnected] = useState(false)
  const [manualToken, setManualToken] = useState('')
  const [syncLink, setSyncLink] = useState<SyncLink | null>(null)
  const [remoteWorkspaces, setRemoteWorkspaces] = useState<RemoteWorkspace[]>([])
  const [diffSummary, setDiffSummary] = useState<SyncDiffSummary | null>(null)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const [busySync, setBusySync] = useState(false)
  const [pendingRemoveProfile, setPendingRemoveProfile] = useState<Profile | null>(null)
  const [mcpInfo, setMcpInfo] = useState<{ binaryPath: string; exists: boolean; configJson: string } | null>(null)
  const [mcpCopied, setMcpCopied] = useState(false)
  const [diagInfo, setDiagInfo] = useState<{
    appVersion: string
    os: string
    arch: string
    logDir: string
    logFile: string
    logSizeBytes: number
  } | null>(null)
  const [diagCopied, setDiagCopied] = useState(false)
  const [trashedNotes, setTrashedNotes] = useState<TrashedNote[]>([])
  const [backupPath, setBackupPath] = useState<string | null>(null)
  const [backupMessage, setBackupMessage] = useState<string | null>(null)
  const [busyBackup, setBusyBackup] = useState(false)

  const refreshTrash = async () => {
    const list = await phourApi.listTrashedNotes().catch(() => [])
    setTrashedNotes(list)
  }

  useEffect(() => {
    void phourApi.getMcpServerInfo().then(setMcpInfo).catch(() => setMcpInfo(null))
    void phourApi.getDiagnosticsInfo().then(setDiagInfo).catch(() => setDiagInfo(null))
  }, [])

  useEffect(() => {
    void refreshTrash()
  }, [activeProfile?.id])

  const refreshSync = async () => {
    const [hasTok, link] = await Promise.all([
      phourApi.hasSyncToken(),
      phourApi.getSyncLink(),
    ])
    setConnected(hasTok)
    setSyncLink(link)
  }

  useEffect(() => {
    void refreshSync()
    let disposed = false
    let unsub: (() => void) | undefined
    void phourApi
      .subscribeSyncConnected(() => {
        if (!disposed) {
          setSyncMessage('Connected to Phour Web via deep link!')
          void refreshSync()
        }
      })
      .then((fn) => {
        if (disposed) fn()
        else unsub = fn
      })
    return () => {
      disposed = true
      unsub?.()
    }
  }, [activeProfile?.id])

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newProfileName.trim()) return
    await onCreateProfile(newProfileName.trim())
    setNewProfileName('')
  }

  const handleConnectBrowser = async () => {
    const base = settings.syncBaseUrl.replace(/\/$/, '')
    await phourApi.openExternalUrl(`${base}/connect-desktop`)
    setSyncMessage('Approve access in your browser to receive your phour:// deep-link token, or paste it below.')
  }

  const handleSaveManualToken = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualToken.trim()) return
    await phourApi.saveSyncToken(manualToken.trim())
    setManualToken('')
    setSyncMessage('Sync token saved securely in Windows Credential Manager.')
    await refreshSync()
  }

  const handleLoadWorkspaces = async () => {
    setBusySync(true)
    setSyncMessage(null)
    try {
      const list = await phourApi.fetchRemoteWorkspaces()
      setRemoteWorkspaces(list)
      if (list.length === 0) setSyncMessage('No workspaces returned from Phour Web.')
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusySync(false)
    }
  }

  const handleCheckChanges = async () => {
    setBusySync(true)
    setSyncMessage(null)
    try {
      const summary = await phourApi.previewSyncDiff()
      setDiffSummary(summary)
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusySync(false)
    }
  }

  const handleRunSync = async (mode: 'merge' | 'pull' | 'push') => {
    setBusySync(true)
    setSyncMessage(null)
    try {
      const res = await phourApi.executeSync(mode)
      setDiffSummary(null)
      await refreshSync()
      setSyncMessage(
        `Sync complete · pushed ${res.pushed} item(s), pulled ${res.pulled} item(s).`,
      )
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusySync(false)
    }
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={activeProfile}
        customCoverUrl={customCoverUrl}
        title="Settings"
        subtitle="Offline local profiles, Windows widgets, local MCP server, and optional Phour Web bridge"
      />

      {/* 1. Local Workspaces */}
      <section className="card stack" style={{ gap: 14 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">Local Workspaces (100% Offline)</h2>
          <span className="pill">{profiles.length} on this PC · files never deleted on remove</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {profiles.map((p) => {
            const isActive = p.id === activeProfile?.id
            const isRenaming = renamingId === p.id
            return (
              <div key={p.id} className="row-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  {isRenaming ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault()
                        if (!renameText.trim()) return
                        await onRenameProfile(p.id, renameText.trim())
                        setRenamingId(null)
                      }}
                      style={{ display: 'flex', gap: 6 }}
                    >
                      <input
                        autoFocus
                        className="input"
                        style={{ height: 28, fontSize: 12.5, padding: '0 8px', maxWidth: 220 }}
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary btn-sm">
                        Save
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setRenamingId(null)}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="row-title">
                        {p.name}{' '}
                        {isActive && (
                          <span style={{ fontSize: 11, color: 'var(--accent)', marginLeft: 6 }}>
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {p.vaultPath}
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenCoverForProfile(p)}
                >
                  <Palette size={13} />
                  <span>Cover</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void phourApi.openInOs(p.vaultPath)}
                >
                  <FolderOpen size={13} />
                  <span>Open</span>
                </button>
                {!isRenaming && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setRenamingId(p.id)
                      setRenameText(p.name)
                    }}
                  >
                    Rename
                  </button>
                )}
                {!isActive && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onSwitchProfile(p.id)}
                  >
                    Switch
                  </button>
                )}
                {profiles.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    title="Removes workspace from Phour only — never deletes files on your PC"
                    onClick={() => setPendingRemoveProfile(p)}
                  >
                    Remove
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <form onSubmit={handleCreateProfile} style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            placeholder="New local workspace name (e.g., Work, School)..."
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <Plus size={14} />
            <span>New workspace</span>
          </button>
        </form>
      </section>

      {/* 2. Windows Widgets & Tray */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">Windows Widgets & System Tray</h2>
          <span className="pill mono">Alt+Space · Quick Capture</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void phourApi.toggleQuickCapture()}
          >
            <span>Quick Capture (Alt+Space)</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={onNewSticky}>
            <StickyNote size={13} style={{ color: 'var(--amber)' }} />
            <span>New Sticky Note</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void phourApi.toggleAllStickies()}
          >
            <StickyNote size={13} style={{ color: 'var(--text-secondary)' }} />
            <span>Show / Hide All Stickies (Ctrl+Alt+H)</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onToggleWidget('todo')}>
            <LayoutGrid size={13} style={{ color: 'var(--cyan)' }} />
            <span>Toggle Today Widget</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onToggleWidget('habits')}>
            <LayoutGrid size={13} style={{ color: 'var(--emerald)' }} />
            <span>Toggle Habits Widget</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onToggleWidget('focus')}>
            <LayoutGrid size={13} style={{ color: '#60a5fa' }} />
            <span>Toggle Focus Timer Widget</span>
          </button>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 13,
            color: 'var(--text-secondary)',
            paddingTop: 4,
          }}
        >
          <span>Minimize to Windows System Tray when closing the main window</span>
          <input
            type="checkbox"
            checked={settings.closeToTray}
            onChange={(e) =>
              void onUpdateSettings({ ...settings, closeToTray: e.target.checked })
            }
          />
        </label>
      </section>

      {/* 3. Explicit Phour Web Sync Bridge */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Cloud size={15} style={{ color: 'var(--accent)' }} />
            <span>Phour Web Cloud Bridge (Optional)</span>
          </h2>
          <span className="pill">
            {connected ? 'Connected (Credential Manager)' : 'Offline only'}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Explicitly push or pull Tasks, Habits, Focus sessions, and Vault notes with{' '}
          <strong style={{ color: 'var(--text-primary)' }}>phour.r4yv.tech</strong>. Mounted PC folders
          and local binary files never leave your computer.
        </p>

        {!connected ? (
          <div className="stack" style={{ gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleConnectBrowser()}
              >
                <ExternalLink size={13} />
                <span>Connect in Browser</span>
              </button>
            </div>

            <form onSubmit={handleSaveManualToken} style={{ display: 'flex', gap: 8 }}>
              <input
                type="password"
                className="input"
                placeholder="Or paste a Phour Web Sync Token manually..."
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
              />
              <button type="submit" className="btn btn-sm">
                <KeyRound size={13} />
                <span>Save key</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            <div className="row-item">
              <div style={{ flex: 1 }}>
                <div className="row-title">
                  {syncLink
                    ? `Linked to Web workspace: ${syncLink.remoteWorkspaceName}`
                    : `Profile "${activeProfile?.name}" is not linked to a Web workspace yet`}
                </div>
                <div className="row-meta">
                  {syncLink?.lastSyncedAt
                    ? `Last synced ${new Date(syncLink.lastSyncedAt).toLocaleString()}`
                    : '1-to-1 binding prevents mixing Work and Personal profiles'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busySync}
                onClick={() => void handleLoadWorkspaces()}
              >
                <RefreshCw size={13} />
                <span>{busySync ? 'Loading...' : 'Pick Web Workspace'}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  await phourApi.clearSyncToken()
                  setRemoteWorkspaces([])
                  await refreshSync()
                }}
              >
                <Unlink size={13} />
                <span>Disconnect</span>
              </button>
            </div>

            {remoteWorkspaces.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {remoteWorkspaces.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      const saved = await phourApi.setSyncLink(ws.id, ws.name)
                      setSyncLink(saved)
                      setDiffSummary(null)
                      setSyncMessage(`Linked "${activeProfile?.name}" to "${ws.name}".`)
                    }}
                  >
                    Link &ldquo;{ws.name}&rdquo;
                  </button>
                ))}
              </div>
            )}

            {syncLink && (
              <div
                style={{
                  borderRadius: 12,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-app)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                    Manual Diff &amp; Sync
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busySync}
                    onClick={() => void handleCheckChanges()}
                  >
                    <RefreshCw size={12} />
                    <span>{busySync ? 'Checking...' : 'Check Changes'}</span>
                  </button>
                </div>

                {diffSummary && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: 8,
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <div style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>Push to Web</strong>
                        <div style={{ marginTop: 4 }}>
                          {diffSummary.pushTasks} tasks · {diffSummary.pushHabits} habits · {diffSummary.pushFocus} focus · {diffSummary.pushNotes} notes
                        </div>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>Pull from Web</strong>
                        <div style={{ marginTop: 4 }}>
                          {diffSummary.pullTasks} tasks · {diffSummary.pullHabits} habits · {diffSummary.pullFocus} focus · {diffSummary.pullNotes} notes
                        </div>
                      </div>
                    </div>

                    {diffSummary.conflicts.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--amber)' }}>
                        {diffSummary.conflicts.length} item(s) edited on both sides since last sync — Smart Merge keeps the newer timestamp.
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busySync}
                        onClick={() => void handleRunSync('merge')}
                      >
                        <GitMerge size={13} />
                        <span>Smart Merge</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busySync}
                        onClick={() => void handleRunSync('pull')}
                      >
                        <ArrowDownToLine size={13} />
                        <span>Pull from Web</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busySync}
                        onClick={() => void handleRunSync('push')}
                      >
                        <ArrowUpFromLine size={13} />
                        <span>Push to Web</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {syncMessage && (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{syncMessage}</div>
        )}
      </section>

      {/* 4. Local Data, Backup & Trash */}
      <section className="card stack" style={{ gap: 14 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Archive size={15} style={{ color: 'var(--emerald)' }} />
            <span>Local Data, Backup &amp; Trash</span>
          </h2>
          <span className="pill">100% offline · safe on this PC</span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            padding: '12px 14px',
            borderRadius: 11,
            background: 'var(--bg-app)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Export Workspace Backup (.zip)</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, textWrap: 'pretty' }}>
              Copies your active workspace&apos;s notes, stickies, <code className="mono">phour.db</code>, and custom cover into one timestamped ZIP archive.
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyBackup}
              onClick={async () => {
                const dest = await phourApi.pickFolderDialog()
                if (!dest) return
                setBusyBackup(true)
                setBackupMessage(null)
                setBackupPath(null)
                try {
                  const out = await phourApi.exportWorkspaceMarkdown(dest)
                  setBackupPath(out)
                  setBackupMessage('Markdown snapshot exported cleanly.')
                } catch (err) {
                  setBackupMessage(err instanceof Error ? err.message : String(err))
                } finally {
                  setBusyBackup(false)
                }
              }}
            >
              <FileText size={13} />
              <span>Export Summary (.md)</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busyBackup}
              onClick={async () => {
                const dest = await phourApi.pickFolderDialog()
                if (!dest) return
                setBusyBackup(true)
                setBackupMessage(null)
                setBackupPath(null)
                try {
                  const out = await phourApi.exportWorkspaceBackupZip(dest)
                  setBackupPath(out)
                  setBackupMessage('Backup saved cleanly.')
                } catch (err) {
                  setBackupMessage(err instanceof Error ? err.message : String(err))
                } finally {
                  setBusyBackup(false)
                }
              }}
            >
              <Archive size={13} />
              <span>{busyBackup ? 'Exporting...' : 'Export Backup (.zip)'}</span>
            </button>
          </div>
        </div>

        {backupMessage && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 12, color: backupPath ? 'var(--emerald)' : 'var(--rose)' }}>
            <span>
              {backupMessage}
              {backupPath && (
                <span className="mono" style={{ color: 'var(--text-secondary)', marginLeft: 6 }}>
                  {backupPath}
                </span>
              )}
            </span>
            {backupPath && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const dir = backupPath.replace(/[\\/][^\\/]+$/, '')
                  void phourApi.openInOs(dir)
                }}
              >
                <FolderOpen size={13} />
                <span>Open Folder</span>
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={13} style={{ color: 'var(--text-muted)' }} />
              <span>Recently Deleted Vault Notes ({trashedNotes.length})</span>
            </span>
            <button type="button" className="btn btn-sm" onClick={() => void refreshTrash()}>
              <RefreshCw size={12} />
              <span>Refresh</span>
            </button>
          </div>

          {trashedNotes.length === 0 ? (
            <div className="empty-state" style={{ padding: '16px 14px' }}>
              Trash is empty — deleted Vault notes appear here safely.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {trashedNotes.map((item) => (
                <div key={item.filePath} className="row-item">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-title">{item.fileName}</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {(item.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      await phourApi.restoreTrashedNote(item.fileName)
                      await refreshTrash()
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Local AI / MCP Server */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Terminal size={15} style={{ color: 'var(--orchid)' }} />
            <span>Local AI / MCP Server</span>
          </h2>
          <span className="pill">{mcpInfo?.exists ? 'Ready (stdio)' : 'Build phour-mcp.exe'}</span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5, textWrap: 'pretty' }}>
          Let Claude Desktop, Cursor, or Antigravity read and create your local tasks, habits, and Vault notes offline via JSON-RPC stdio. Nothing leaves your PC.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            'phour_list_workspaces',
            'phour_list_tasks',
            'phour_create_task',
            'phour_toggle_task',
            'phour_list_habits',
            'phour_search_notes',
            'phour_create_note',
          ].map((tool) => (
            <span key={tool} className="pill mono" style={{ fontSize: 10.5 }}>
              {tool}
            </span>
          ))}
        </div>
        {mcpInfo && (
          <>
            <pre
              className="mono"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                fontSize: 11.5,
                overflowX: 'auto',
                color: 'var(--text-secondary)',
              }}
            >
              {mcpInfo.configJson}
            </pre>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {mcpInfo.binaryPath}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  void navigator.clipboard.writeText(mcpInfo.configJson).then(() => {
                    setMcpCopied(true)
                    window.setTimeout(() => setMcpCopied(false), 1800)
                  })
                }}
              >
                {mcpCopied ? <Check size={13} /> : <Copy size={13} />}
                <span>{mcpCopied ? 'Copied!' : 'Copy MCP Config JSON'}</span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* 5. Appearance */}
      <section className="card stack" style={{ gap: 12 }}>
        <h2 className="card-title">Appearance</h2>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Theme</span>
          <div className="segmented">
            <button
              type="button"
              className={settings.theme === 'dark' ? 'active' : ''}
              onClick={() => void onUpdateSettings({ ...settings, theme: 'dark' })}
            >
              Dark
            </button>
            <button
              type="button"
              className={settings.theme === 'light' ? 'active' : ''}
              onClick={() => void onUpdateSettings({ ...settings, theme: 'light' })}
            >
              Light
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {ACCENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-sm"
              onClick={() => void onUpdateSettings({ ...settings, accentId: preset.id })}
              style={
                settings.accentId === preset.id
                  ? { borderColor: preset.hex, background: 'var(--accent-soft)' }
                  : undefined
              }
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 99,
                  background: preset.hex,
                }}
              />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 6. Diagnostics & Local Logs */}
      {diagInfo && (
        <section className="card stack" style={{ gap: 10 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              <Terminal size={15} style={{ color: 'var(--cyan)' }} />
              <span>Diagnostics &amp; Local Logs</span>
            </h2>
            <span className="pill mono">
              v{diagInfo.appVersion} · {diagInfo.os}/{diagInfo.arch}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Rotating local operational logs (max 2 MB, never stores note contents or sync tokens).
          </p>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
              {diagInfo.logFile} ({(diagInfo.logSizeBytes / 1024).toFixed(1)} KB)
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void phourApi.openInOs(diagInfo.logDir)}
              >
                <FolderOpen size={13} />
                <span>Open Logs Folder</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const summary = `Phour Desktop v${diagInfo.appVersion} (${diagInfo.os}/${diagInfo.arch})\nLog: ${diagInfo.logFile}`
                  void navigator.clipboard.writeText(summary).then(() => {
                    setDiagCopied(true)
                    window.setTimeout(() => setDiagCopied(false), 1800)
                  })
                }}
              >
                {diagCopied ? <Check size={13} /> : <Copy size={13} />}
                <span>{diagCopied ? 'Copied!' : 'Copy Info'}</span>
              </button>
            </div>
          </div>
        </section>
      )}
      <ConfirmDialog
        open={Boolean(pendingRemoveProfile)}
        title={`Remove "${pendingRemoveProfile?.name ?? ''}" from Phour?`}
        description="Your files on disk will never be deleted — this only removes the workspace bookmark from Phour Desktop."
        confirmLabel="Remove workspace"
        danger
        onCancel={() => setPendingRemoveProfile(null)}
        onConfirm={async () => {
          if (!pendingRemoveProfile) return
          const id = pendingRemoveProfile.id
          setPendingRemoveProfile(null)
          await onRemoveProfile(id)
        }}
      />
    </div>
  )
}
