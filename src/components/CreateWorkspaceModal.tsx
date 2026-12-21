import { FolderOpen, Plus, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import { ACCENT_PRESETS } from '@/lib/theme'

interface CreateWorkspaceModalProps {
  open: boolean
  onClose: () => void
  onCreate: (name: string, customPath?: string, accentId?: string) => Promise<void>
}

export function CreateWorkspaceModal({
  open,
  onClose,
  onCreate,
}: CreateWorkspaceModalProps) {
  const [name, setName] = useState('')
  const [accentId, setAccentId] = useState('violet')
  const [customPath, setCustomPath] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Give your workspace a name first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onCreate(name.trim(), customPath.trim() || undefined, accentId)
      setName('')
      setCustomPath('')
      setAccentId('violet')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create new local workspace"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 220,
        background: 'rgba(5, 8, 13, 0.66)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <m.form
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(440px, 100%)',
          borderRadius: 16,
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-pop)',
          padding: 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>New Local Workspace</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Completely separate tasks, habits, notes, and PC folders — 100% offline.
            </p>
          </div>
          <button
            type="button"
            className="win-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-secondary)' }}>
            Workspace name
          </span>
          <input
            autoFocus
            className="input"
            placeholder="e.g. School, Client Work, Side Project"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-secondary)' }}>
            Color badge
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn btn-sm"
                onClick={() => setAccentId(preset.id)}
                style={
                  accentId === preset.id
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
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-secondary)' }}>
            Storage folder (optional)
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="Default: Documents\Phour\<Workspace>"
              value={customPath}
              onChange={(e) => setCustomPath(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 36, flexShrink: 0 }}
              onClick={async () => {
                const picked = await phourApi.pickFolderDialog()
                if (picked) setCustomPath(picked)
              }}
            >
              <FolderOpen size={13} />
              <span>Browse</span>
            </button>
          </div>
        </div>

        {error && <div style={{ fontSize: 12.5, color: 'var(--rose)' }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            <Plus size={14} />
            <span>{busy ? 'Creating...' : 'Create workspace'}</span>
          </button>
        </div>
      </m.form>
    </div>
  )
}
