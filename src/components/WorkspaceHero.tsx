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

  return (
    <div
      className={`hero-banner ${hasCustomBg ? 'has-cover' : ''}`}
      style={coverStyle}
    >
      <div style={{ position: 'relative', zIndex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
        {iconAsset && (
          <img
            src={iconAsset}
            alt=""
            width={34}
            height={34}
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              objectFit: 'contain',
              flexShrink: 0,
              background: hasCustomBg ? 'rgba(15, 20, 30, 0.42)' : 'var(--bg-surface)',
              padding: 4,
              border: hasCustomBg ? '1px solid rgba(255, 255, 255, 0.22)' : '1px solid var(--border-subtle)',
            }}
          />
        )}
        <div style={{ minWidth: 0 }}>
          <h1 className="pixel-heading">{title}</h1>
          <p className="banner-sub">{subtitle}</p>
        </div>
      </div>
      {actions && (
        <div
          style={{
            position: 'relative',
            zIndex: 1,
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
