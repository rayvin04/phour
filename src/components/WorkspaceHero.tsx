import type { ReactNode } from 'react'
import { getProfileCoverStyle } from '@/lib/covers'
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

  return (
    <div
      className={`hero-banner ${hasCustomBg ? 'has-cover' : ''}`}
      style={coverStyle}
    >
      <div style={{ position: 'relative', zIndex: 1, minWidth: 0 }}>
        <h1 className="pixel-heading">{title}</h1>
        <p className="banner-sub">{subtitle}</p>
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
