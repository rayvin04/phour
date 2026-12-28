import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderDown,
  FolderOpen,
  GitMerge,
  KeyRound,
  LayoutGrid,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  StickyNote,
  Terminal,
  Trash2,
  Unlink,
  Upload,
  Wifi,
} from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { loadAiCopilotConfig, saveAiCopilotConfig } from '@/lib/ai-copilot'
import { applyCssSnippets, getEnabledSnippetNames, saveEnabledSnippetNames } from '@/lib/css-snippets'
import { phourApi } from '@/lib/phour-bridge'
import { ACCENT_PRESETS } from '@/lib/theme'
import type {
  AiCopilotConfig,
  AppSettings,
  CssSnippet,
  LanSyncStatus,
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
  onNotesImported?: () => void
  onVaultRestored?: () => void
  onOpenAiCopilot?: () => void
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
  onNotesImported,
  onVaultRestored,
  onOpenAiCopilot,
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
  const [importTargetFolder, setImportTargetFolder] = useState('')
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const [busyImport, setBusyImport] = useState(false)
  const [aiConfig, setAiConfig] = useState<AiCopilotConfig>(() => loadAiCopilotConfig())
  const [aiApiKeyDraft, setAiApiKeyDraft] = useState('')
  const [hasAiKey, setHasAiKey] = useState(false)
  const [ollamaModels, setOllamaModels] = useState<string[]>([])
  const [aiMessage, setAiMessage] = useState<string | null>(null)
  const [busyOllama, setBusyOllama] = useState(false)
  const [lanStatus, setLanStatus] = useState<LanSyncStatus>({
    running: false,
    url: '',
    pin: '',
    workspaceName: '',
    pairingUri: '',
  })
  const [lanCopied, setLanCopied] = useState(false)
  const [lanQrDataUrl, setLanQrDataUrl] = useState<string | null>(null)
  const [zipBackupBusy, setZipBackupBusy] = useState(false)
  const [zipBackupMessage, setZipBackupMessage] = useState<string | null>(null)
  const [cssSnippets, setCssSnippets] = useState<CssSnippet[]>([])
  const [enabledSnippets, setEnabledSnippets] = useState<string[]>(() => getEnabledSnippetNames())

  const refreshSnippets = async () => {
    const list = await phourApi.listCssSnippets().catch(() => [])
    setCssSnippets(list)
    applyCssSnippets(list)
  }

  useEffect(() => {
    if (!lanStatus.running || !lanStatus.pairingUri) {
      setLanQrDataUrl(null)
      return
    }
    let cancelled = false
    void QRCode.toDataURL(lanStatus.pairingUri, {
      width: 144,
      margin: 1,
      color: { dark: '#111827', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setLanQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setLanQrDataUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [lanStatus.running, lanStatus.pairingUri])

  const refreshTrash = async () => {
    const list = await phourApi.listTrashedNotes().catch(() => [])
    setTrashedNotes(list)
  }

  useEffect(() => {
    void phourApi.getMcpServerInfo().then(setMcpInfo).catch(() => setMcpInfo(null))
    void phourApi.getDiagnosticsInfo().then(setDiagInfo).catch(() => setDiagInfo(null))
    void phourApi.hasAiApiKey().then(setHasAiKey).catch(() => setHasAiKey(false))
    void phourApi.getLanSyncStatus().then(setLanStatus).catch(() => undefined)
  }, [])

  useEffect(() => {
    void refreshTrash()
    void refreshSnippets()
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

      {/* 4b. Obsidian / Notion Vault Importer */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <FolderDown size={15} style={{ color: 'var(--emerald)' }} />
            <span>Obsidian &amp; Notion Vault Importer</span>
          </h2>
          <span className="pill">Read-only on source · cleans Notion UUIDs</span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Pick any local Obsidian vault folder or Notion Markdown export folder. Phour copies up to 500 Markdown/text notes and images into your local vault while preserving folder hierarchy — your original files are never modified.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Destination folder in Phour (optional, e.g. Obsidian)"
            value={importTargetFolder}
            onChange={(e) => setImportTargetFolder(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busyImport}
            onClick={async () => {
              const picked = await phourApi.pickFolderDialog()
              if (!picked) return
              setBusyImport(true)
              setImportMessage(null)
              try {
                const res = await phourApi.importMarkdownVault(picked, importTargetFolder.trim() || undefined)
                setImportMessage(
                  `Imported ${res.importedNotes} note(s) and ${res.importedAssets} image asset(s) into "${res.targetFolder}" (${res.skippedFiles} skipped).`,
                )
                onNotesImported?.()
              } catch (err) {
                setImportMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setBusyImport(false)
              }
            }}
          >
            <FolderDown size={13} />
            <span>{busyImport ? 'Importing...' : 'Choose Vault / Export Folder'}</span>
          </button>
        </div>
        {importMessage && (
          <div style={{ fontSize: 12, color: 'var(--emerald)' }}>{importMessage}</div>
        )}
      </section>

      {/* 4c. Opt-In Local AI Copilot (Ollama / BYOK) */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Sparkles size={15} style={{ color: 'var(--accent)' }} />
            <span>Local AI Copilot (Opt-In)</span>
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="pill">100% opt-in · zero background calls</span>
            {onOpenAiCopilot && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAiCopilot}>
                <Sparkles size={12} />
                <span>Open Copilot</span>
              </button>
            )}
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Summarize notes, extract action items into Phour Tasks, or ask questions across your local vault using local <strong>Ollama</strong> (100% offline) or your own OpenAI-compatible API key stored securely in Windows Credential Manager.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div className="segmented">
            <button
              type="button"
              className={aiConfig.provider === 'ollama' ? 'active' : ''}
              onClick={() => {
                const next: AiCopilotConfig = {
                  provider: 'ollama',
                  endpoint: 'http://127.0.0.1:11434',
                  model: aiConfig.provider === 'ollama' ? aiConfig.model : 'llama3.2',
                }
                setAiConfig(next)
                saveAiCopilotConfig(next)
              }}
            >
              Ollama (Offline)
            </button>
            <button
              type="button"
              className={aiConfig.provider === 'openai' ? 'active' : ''}
              onClick={() => {
                const next: AiCopilotConfig = {
                  provider: 'openai',
                  endpoint: 'https://api.openai.com/v1',
                  model: aiConfig.provider === 'openai' ? aiConfig.model : 'gpt-4o-mini',
                }
                setAiConfig(next)
                saveAiCopilotConfig(next)
              }}
            >
              OpenAI-Compatible BYOK
            </button>
          </div>

          {aiConfig.provider === 'ollama' && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={busyOllama}
              onClick={async () => {
                setBusyOllama(true)
                setAiMessage(null)
                try {
                  const list = await phourApi.listOllamaModels(aiConfig.endpoint)
                  setOllamaModels(list)
                  if (list.length > 0) {
                    const next = { ...aiConfig, model: list[0] }
                    setAiConfig(next)
                    saveAiCopilotConfig(next)
                    setAiMessage(`Found ${list.length} local Ollama model(s).`)
                  } else {
                    setAiMessage('Ollama responded, but no models are pulled yet (run: ollama pull llama3.2).')
                  }
                } catch (err) {
                  setAiMessage(err instanceof Error ? err.message : String(err))
                } finally {
                  setBusyOllama(false)
                }
              }}
            >
              <RefreshCw size={12} />
              <span>{busyOllama ? 'Checking...' : 'Detect Ollama Models'}</span>
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <input
            className="input"
            placeholder="Endpoint URL"
            value={aiConfig.endpoint}
            onChange={(e) => {
              const next = { ...aiConfig, endpoint: e.target.value }
              setAiConfig(next)
              saveAiCopilotConfig(next)
            }}
          />
          {ollamaModels.length > 0 && aiConfig.provider === 'ollama' ? (
            <select
              className="select"
              value={aiConfig.model}
              onChange={(e) => {
                const next = { ...aiConfig, model: e.target.value }
                setAiConfig(next)
                saveAiCopilotConfig(next)
              }}
            >
              {ollamaModels.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          ) : (
            <input
              className="input"
              placeholder="Model name (e.g. llama3.2 or gpt-4o-mini)"
              value={aiConfig.model}
              onChange={(e) => {
                const next = { ...aiConfig, model: e.target.value }
                setAiConfig(next)
                saveAiCopilotConfig(next)
              }}
            />
          )}
        </div>

        {aiConfig.provider === 'openai' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="password"
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              placeholder={hasAiKey ? 'API key saved in Windows Credential Manager (paste to replace)' : 'Paste API key (stored in Windows Credential Manager)'}
              value={aiApiKeyDraft}
              onChange={(e) => setAiApiKeyDraft(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!aiApiKeyDraft.trim()}
              onClick={async () => {
                await phourApi.saveAiApiKey(aiApiKeyDraft.trim())
                setAiApiKeyDraft('')
                setHasAiKey(true)
                setAiMessage('API key saved securely in Windows Credential Manager.')
              }}
            >
              Save Key
            </button>
            {hasAiKey && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  await phourApi.clearAiApiKey()
                  setHasAiKey(false)
                  setAiMessage('API key removed from Credential Manager.')
                }}
              >
                Clear Key
              </button>
            )}
          </div>
        )}

        {aiMessage && (
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{aiMessage}</div>
        )}
      </section>

      {/* 4d. Zero-Cloud Local Wi-Fi Sync (Desktop <-> Mobile) */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Wifi size={15} style={{ color: 'var(--cyan)' }} />
            <span>Zero-Cloud Local Wi-Fi Sync (Desktop ↔ Mobile)</span>
          </h2>
          <span className="pill" style={lanStatus.running ? { color: 'var(--emerald)', borderColor: 'rgba(52,211,153,0.4)' } : undefined}>
            {lanStatus.running ? 'Listening on LAN' : 'Off'}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Sync tasks, habits, focus sessions, and notes directly with <strong>Phour Mobile</strong> over your home Wi-Fi using a 6-digit pairing PIN — zero cloud servers or accounts required.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {lanStatus.running ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={async () => {
                setLanStatus(await phourApi.stopLanSyncServer())
              }}
            >
              Stop Wi-Fi Sync Server
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={async () => {
                setLanStatus(await phourApi.startLanSyncServer())
              }}
            >
              <Wifi size={13} />
              <span>Start Local Wi-Fi Sync</span>
            </button>
          )}
        </div>

        {lanStatus.running && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            {lanQrDataUrl && (
              <img
                src={lanQrDataUrl}
                alt="Phour Wi-Fi Sync QR Code"
                width={116}
                height={116}
                style={{
                  borderRadius: 10,
                  background: '#ffffff',
                  padding: 4,
                  border: '1px solid var(--border-strong)',
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    LAN Endpoint
                  </div>
                  <div className="mono" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--cyan)', marginTop: 2 }}>
                    {lanStatus.url}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    6-Digit Pairing PIN
                  </div>
                  <div style={{ fontFamily: 'var(--font-pixel)', fontSize: 16, color: 'var(--emerald)', marginTop: 2, letterSpacing: '0.08em' }}>
                    {lanStatus.pin}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(lanStatus.pairingUri)
                    setLanCopied(true)
                    window.setTimeout(() => setLanCopied(false), 1800)
                  }}
                >
                  {lanCopied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{lanCopied ? 'Copied URI' : 'Copy Pairing URI'}</span>
                </button>
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                {lanStatus.pairingUri}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4e. 1-Click Full Vault .zip Backup & Safe Restore */}
      <section className="card stack" style={{ gap: 12 }}>
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2 className="card-title">
            <Archive size={15} style={{ color: 'var(--emerald)' }} />
            <span>Full Vault .zip Backup &amp; Safe Restore</span>
          </h2>
          <span className="pill">100% Portable</span>
        </div>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Export your entire active workspace (<code>phour.db</code>, Markdown notes, stickies, and canvas assets) into a single portable <code>.zip</code> archive. Restoring a backup always creates a <strong>new workspace</strong> so your existing files are never overwritten.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={zipBackupBusy}
            onClick={async () => {
              setZipBackupBusy(true)
              setZipBackupMessage(null)
              try {
                const { save } = await import('@tauri-apps/plugin-dialog')
                const safeName = (activeProfile?.name || 'Phour').replace(/[^a-zA-Z0-9_-]+/g, '-')
                const dateStamp = new Date().toISOString().slice(0, 10)
                const dest = await save({
                  title: 'Export Phour Vault Backup (.zip)',
                  defaultPath: `Phour-${safeName}-${dateStamp}.zip`,
                  filters: [{ name: 'Phour Vault Backup (.zip)', extensions: ['zip'] }],
                })
                if (!dest) return
                const res = await phourApi.exportVaultBackupZip(dest)
                const kb = Math.max(1, Math.round(res.totalBytes / 1024))
                setZipBackupMessage(`Exported ${res.fileCount} files (${kb} KB) to ${res.zipPath}`)
              } catch (err) {
                setZipBackupMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setZipBackupBusy(false)
              }
            }}
          >
            <Download size={13} />
            <span>{zipBackupBusy ? 'Working…' : 'Export Vault .zip'}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={zipBackupBusy}
            onClick={async () => {
              setZipBackupBusy(true)
              setZipBackupMessage(null)
              try {
                const { open } = await import('@tauri-apps/plugin-dialog')
                const selected = await open({
                  title: 'Restore Phour Vault Backup (.zip)',
                  multiple: false,
                  filters: [{ name: 'Phour Vault Backup (.zip)', extensions: ['zip'] }],
                })
                if (!selected || Array.isArray(selected)) return
                const restored = await phourApi.restoreVaultBackupZip(selected)
                onVaultRestored?.()
                setZipBackupMessage(`Restored backup into new workspace "${restored.name}" (${restored.vaultPath})`)
              } catch (err) {
                setZipBackupMessage(err instanceof Error ? err.message : String(err))
              } finally {
                setZipBackupBusy(false)
              }
            }}
          >
            <Upload size={13} />
            <span>Restore .zip into New Workspace</span>
          </button>
        </div>
        {zipBackupMessage && (
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
            {zipBackupMessage}
          </div>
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

        {/* Obsidian-style Local CSS Snippets (<vault>/snippets/*.css) */}
        <div
          style={{
            marginTop: 6,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Custom CSS Snippets</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Drop <code>.css</code> files in <code>snippets/</code> inside your vault and toggle them live.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void refreshSnippets()}
                title="Reload snippets folder"
              >
                <RefreshCw size={12} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  await phourApi.openSnippetsFolder()
                  await refreshSnippets()
                }}
              >
                <FolderOpen size={12} />
                <span>Open Folder</span>
              </button>
            </div>
          </div>

          {cssSnippets.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              No `.css` snippets found yet in this workspace’s `snippets/` folder.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {cssSnippets.map((snip) => {
                const isOn = enabledSnippets.includes(snip.name)
                return (
                  <label
                    key={snip.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-app)',
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                    }}
                  >
                    <span className="mono" style={{ fontSize: 12.5 }}>{snip.name}</span>
                    <input
                      type="checkbox"
                      checked={isOn}
                      onChange={() => {
                        const next = isOn
                          ? enabledSnippets.filter((n) => n !== snip.name)
                          : [...enabledSnippets, snip.name]
                        setEnabledSnippets(next)
                        saveEnabledSnippetNames(next)
                        applyCssSnippets(cssSnippets, next)
                      }}
                    />
                  </label>
                )
              })}
            </div>
          )}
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
