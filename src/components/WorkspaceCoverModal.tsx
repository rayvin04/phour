import { Check, Image as ImageIcon, Palette, RotateCcw, Smile, Sparkles, Upload, X } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { useEffect, useState } from 'react'
import {
  getProfileCoverStyle,
  getWorkspaceIconAsset,
  GRADIENT_COVERS,
  PIXEL_COVERS,
  SOLID_COVERS,
  WORKSPACE_ICON_PRESETS,
} from '@/lib/covers'
import { phourApi } from '@/lib/phour-bridge'
import type { Profile } from '@/types/phour'

type CoverTab = 'pixel' | 'gradient' | 'solid' | 'image' | 'icon'

interface WorkspaceCoverModalProps {
  open: boolean
  profile: Profile | undefined
  onClose: () => void
  onUpdated: () => Promise<void>
}

export function WorkspaceCoverModal({
  open,
  profile,
  onClose,
  onUpdated,
}: WorkspaceCoverModalProps) {
  const [tab, setTab] = useState<CoverTab>('pixel')
  const [customHex, setCustomHex] = useState('#7154d8')
  const [customDataUrl, setCustomDataUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Only initialize the active tab when the modal opens or targets a different workspace,
  // never when previewing icons/colors/covers on the same workspace.
  useEffect(() => {
    if (!open || !profile) return
    setError(null)
    if (profile.coverImagePath) {
      setTab('image')
    } else if (profile.coverColor && /^#[0-9a-f]{6}$/i.test(profile.coverColor)) {
      setCustomHex(profile.coverColor)
      setTab('solid')
    } else if (profile.coverPreset?.startsWith('gradient-')) {
      setTab('gradient')
    } else if (profile.coverPreset?.startsWith('solid-')) {
      setTab('solid')
    } else {
      setTab('pixel')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile?.id])

  // Keep custom cover image preview synced without resetting the active tab
  useEffect(() => {
    if (!open || !profile?.coverImagePath) {
      setCustomDataUrl(null)
      return
    }
    let cancelled = false
    void phourApi
      .readFileDataUrl(profile.coverImagePath)
      .then((url) => {
        if (!cancelled) setCustomDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setCustomDataUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [open, profile?.coverImagePath])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || !profile) return null

  const { style: previewStyle, hasCustomBg } = getProfileCoverStyle(profile, customDataUrl)
  const previewIconAsset = getWorkspaceIconAsset(profile.iconPreset)
  const previewCoverKey = customDataUrl
    ? `img:${profile.coverImagePath ?? 'custom'}`
    : profile.coverPreset
      ? `preset:${profile.coverPreset}`
      : profile.coverColor
        ? `color:${profile.coverColor}`
        : 'default'

  const applyIcon = async (iconPreset: string | null) => {
    setBusy(true)
    setError(null)
    try {
      await phourApi.updateProfileIcon(profile.id, iconPreset)
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const applyPreset = async (presetId: string) => {
    setBusy(true)
    setError(null)
    try {
      await phourApi.updateProfileCover({
        profileId: profile.id,
        coverPreset: presetId,
        coverColor: null,
        clearImage: true,
      })
      setCustomDataUrl(null)
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const applyCustomColor = async (hex: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) {
      setError('Enter a valid 6-digit hex color like #7154d8.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await phourApi.updateProfileCover({
        profileId: profile.id,
        coverPreset: null,
        coverColor: hex,
        clearImage: true,
      })
      setCustomDataUrl(null)
      await onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handlePickImage = async () => {
    setError(null)
    const picked = await phourApi.pickImageDialog()
    if (!picked) return
    setBusy(true)
    try {
      await phourApi.updateProfileCover({
        profileId: profile.id,
        sourceImagePath: picked,
      })
      await onUpdated()
      const dataUrl = await phourApi.readFileDataUrl(picked).catch(() => null)
      setCustomDataUrl(dataUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    setBusy(true)
    setError(null)
    try {
      await phourApi.updateProfileCover({
        profileId: profile.id,
        coverPreset: null,
        coverColor: null,
        clearImage: true,
      })
      setCustomDataUrl(null)
      await onUpdated()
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
      aria-label="Customize workspace cover"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 230,
        background: 'rgba(5, 8, 13, 0.68)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(580px, 100%)',
          maxHeight: 'calc(100vh - 48px)',
          overflowY: 'auto',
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Workspace Cover</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Personalize <strong style={{ color: 'var(--text-primary)' }}>{profile.name}</strong> with pixel art, gradients, colors, or your own image.
            </p>
          </div>
          <button type="button" className="win-btn" onClick={onClose} aria-label="Close cover dialog">
            <X size={15} />
          </button>
        </div>

        {/* Live Preview */}
        <div
          className={`hero-banner ${hasCustomBg ? 'has-cover' : ''}`}
          style={{ minHeight: 92, padding: '18px 20px' }}
        >
          <AnimatePresence initial={false}>
            {hasCustomBg && (
              <m.div
                key={previewCoverKey}
                className="hero-cover-layer"
                style={previewStyle}
                initial={{ opacity: 0, scale: 1.035 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              />
            )}
          </AnimatePresence>
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 12 }}>
            <AnimatePresence mode="wait" initial={false}>
              {previewIconAsset && (
                <m.div
                  key={profile.iconPreset ?? 'icon'}
                  initial={{ opacity: 0, scale: 0.72, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.78, y: -3 }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    padding: 4,
                    background: hasCustomBg ? 'rgba(15, 20, 30, 0.45)' : 'var(--bg-surface)',
                    border: hasCustomBg ? '1px solid rgba(255, 255, 255, 0.24)' : '1px solid var(--border-subtle)',
                  }}
                >
                  <img
                    src={previewIconAsset}
                    alt=""
                    width={24}
                    height={24}
                    className="ws-icon-img"
                    style={{ width: 24, height: 24, objectFit: 'contain' }}
                  />
                </m.div>
              )}
            </AnimatePresence>
            <div>
              <div className="pixel-heading" style={{ fontSize: 14 }}>
                Good morning
              </div>
              <div className="banner-sub">{profile.name} · offline local vault</div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: 4,
            borderRadius: 10,
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {(
            [
              { id: 'pixel', label: 'Scenes', icon: Sparkles },
              { id: 'gradient', label: 'Gradients', icon: Palette },
              { id: 'solid', label: 'Colors', icon: Palette },
              { id: 'image', label: 'Image', icon: ImageIcon },
              { id: 'icon', label: 'Icon', icon: Smile },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  height: 30,
                  borderRadius: 7,
                  border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                  background: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                <Icon size={13} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>

        {/* Animated Tab Panel */}
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={tab}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
        {/* Pixel Scenes */}
        {tab === 'pixel' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
            }}
          >
            {PIXEL_COVERS.map((scene) => {
              const selected = !profile.coverImagePath && profile.coverPreset === scene.id
              return (
                <button
                  key={scene.id}
                  type="button"
                  className="cover-option-btn"
                  disabled={busy}
                  onClick={() => void applyPreset(scene.id)}
                  style={{
                    position: 'relative',
                    height: 68,
                    borderRadius: 11,
                    overflow: 'hidden',
                    border: selected ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                    backgroundImage: `url("${scene.image}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    imageRendering: 'pixelated',
                    cursor: 'pointer',
                    padding: 0,
                    textAlign: 'left',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(180deg, rgba(11,16,24,0.08) 0%, rgba(11,16,24,0.68) 100%)',
                      display: 'flex',
                      alignItems: 'flex-end',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#ffffff' }}>{scene.name}</span>
                    {selected && <Check size={14} color="#ffffff" />}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* Gradients */}
        {tab === 'gradient' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
            }}
          >
            {GRADIENT_COVERS.map((grad) => {
              const selected = !profile.coverImagePath && profile.coverPreset === grad.id
              return (
                <button
                  key={grad.id}
                  type="button"
                  className="cover-option-btn"
                  disabled={busy}
                  onClick={() => void applyPreset(grad.id)}
                  style={{
                    position: 'relative',
                    height: 54,
                    borderRadius: 10,
                    border: selected ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                    backgroundImage: grad.backgroundImage,
                    cursor: 'pointer',
                    padding: '0 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#ffffff',
                      textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                    }}
                  >
                    {grad.name}
                  </span>
                  {selected && <Check size={14} color="#ffffff" />}
                </button>
              )
            })}
          </div>
        )}

        {/* Solid Colors + Custom Hex */}
        {tab === 'solid' && (
          <div className="stack" style={{ gap: 12 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 9,
              }}
            >
              {SOLID_COVERS.map((swatch) => {
                const selected = !profile.coverImagePath && profile.coverPreset === swatch.id
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    className="cover-option-btn"
                    disabled={busy}
                    onClick={() => void applyPreset(swatch.id)}
                    style={{
                      height: 52,
                      borderRadius: 10,
                      border: selected ? '2px solid var(--text-primary)' : '1px solid var(--border-subtle)',
                      backgroundColor: swatch.backgroundColor,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 2,
                      color: '#ffffff',
                      fontSize: 11.5,
                      fontWeight: 600,
                      textShadow: '0 1px 3px rgba(0,0,0,0.4)',
                    }}
                  >
                    <span>{swatch.name}</span>
                    {selected && <Check size={12} />}
                  </button>
                )
              })}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(customHex) ? customHex : '#7154d8'}
                onChange={(e) => setCustomHex(e.target.value)}
                aria-label="Pick custom cover color"
                style={{
                  width: 34,
                  height: 30,
                  border: 'none',
                  borderRadius: 6,
                  padding: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                }}
              />
              <input
                className="input mono"
                style={{ height: 32, maxWidth: 140 }}
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                placeholder="#7154d8"
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void applyCustomColor(customHex)}
              >
                Apply Color
              </button>
            </div>
          </div>
        )}

        {/* Custom Image */}
        {tab === 'image' && (
          <div
            style={{
              padding: 20,
              borderRadius: 12,
              border: '1px dashed var(--border-strong)',
              background: 'var(--bg-input)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 10,
            }}
          >
            <Upload size={20} style={{ color: 'var(--accent)' }} />
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>Choose a cover image from your PC</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 380 }}>
              Supports PNG, JPG, WebP, or GIF. Phour safely copies it into your workspace vault folder — your original file is never moved or deleted.
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => void handlePickImage()}
            >
              <ImageIcon size={14} />
              <span>{profile.coverImagePath ? 'Replace cover image' : 'Choose image...'}</span>
            </button>
            {profile.coverImagePath && (
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                {profile.coverImagePath}
              </div>
            )}
          </div>
        )}

        {/* Workspace Icon Picker */}
        {tab === 'icon' && (
          <div className="stack" style={{ gap: 10 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {WORKSPACE_ICON_PRESETS.map((ic) => {
                const selected = profile.iconPreset === ic.id
                return (
                  <button
                    key={ic.id}
                    type="button"
                    className="cover-option-btn"
                    disabled={busy}
                    title={ic.name}
                    aria-label={`Set workspace icon ${ic.name}`}
                    onClick={() => void applyIcon(ic.id)}
                    style={{
                      height: 52,
                      borderRadius: 10,
                      border: selected ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                      background: selected ? 'var(--accent-soft)' : 'var(--bg-input)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <img src={ic.asset} alt={ic.name} width={26} height={26} className="ws-icon-img" style={{ width: 26, height: 26, objectFit: 'contain' }} />
                  </button>
                )
              })}
            </div>
            {profile.iconPreset && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void applyIcon(null)}>
                  Remove icon
                </button>
              </div>
            )}
          </div>
        )}
          </m.div>
        </AnimatePresence>

        {error && <div style={{ fontSize: 12.5, color: 'var(--rose)' }}>{error}</div>}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleReset()}>
            <RotateCcw size={13} />
            <span>Reset to default</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </m.div>
    </div>
  )
}
