import { AnimatePresence, m } from 'motion/react'
import type { ReactNode } from 'react'
import { getProfileCoverStyle, getWorkspaceIconAsset } from '@/lib/covers'
import type { Profile } from '@/types/phour'

interface WorkspaceHeroProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  title: string
  subtitle: string
  actions?: ReactNode
}

export function WorkspaceHero({
  profile,
  customCoverUrl,
  title,
  subtitle,
  actions,
}: WorkspaceHeroProps) {
  const { style: coverStyle, hasCustomBg } = getProfileCoverStyle(profile, customCoverUrl)
  const iconAsset = getWorkspaceIconAsset(profile?.iconPreset)
  const coverKey = customCoverUrl
    ? `img:${profile?.coverImagePath ?? 'custom'}`
    : profile?.coverPreset
      ? `preset:${profile.coverPreset}`
      : profile?.coverColor
        ? `color:${profile.coverColor}`
        : 'default'

  return (
    <div className={`hero-banner ${hasCustomBg ? 'has-cover' : ''}`}>
      <AnimatePresence initial={false}>
        {hasCustomBg && (
          <m.div
            key={coverKey}
            className="hero-cover-layer"
            style={coverStyle}
            initial={{ opacity: 0, scale: 1.035 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </AnimatePresence>

      <div style={{ position: 'relative', zIndex: 2, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
        <AnimatePresence mode="wait" initial={false}>
          {iconAsset && (
            <m.div
              key={profile?.iconPreset ?? 'icon'}
              initial={{ opacity: 0, scale: 0.72, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.78, y: -3 }}
              transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: hasCustomBg ? 'rgba(15, 20, 30, 0.42)' : 'var(--bg-surface)',
                padding: 4,
                border: hasCustomBg ? '1px solid rgba(255, 255, 255, 0.22)' : '1px solid var(--border-subtle)',
              }}
            >
              <img
                src={iconAsset}
                alt=""
                width={24}
                height={24}
                className="ws-icon-img"
                style={{ width: 24, height: 24, objectFit: 'contain' }}
              />
            </m.div>
          )}
        </AnimatePresence>
        <div style={{ minWidth: 0 }}>
          <h1 className="pixel-heading">{title}</h1>
          <p className="banner-sub">{subtitle}</p>
        </div>
      </div>
      {actions && (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          {actions}
        </div>
      )}
    </div>
  )
}
