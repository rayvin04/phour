export interface AccentPreset {
  id: string
  label: string
  hex: string
  softDark: string
  softLight: string
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'violet',
    label: 'Phour violet',
    hex: '#6D4AFF',
    softDark: 'rgba(109, 74, 255, 0.16)',
    softLight: 'rgba(109, 74, 255, 0.11)',
  },
  {
    id: 'ocean',
    label: 'Ocean blue',
    hex: '#2563EB',
    softDark: 'rgba(37, 99, 235, 0.18)',
    softLight: 'rgba(37, 99, 235, 0.11)',
  },
  {
    id: 'moss',
    label: 'Moss green',
    hex: '#16A34A',
    softDark: 'rgba(22, 163, 74, 0.18)',
    softLight: 'rgba(22, 163, 74, 0.11)',
  },
  {
    id: 'rose',
    label: 'Muted rose',
    hex: '#E11D48',
    softDark: 'rgba(225, 29, 72, 0.17)',
    softLight: 'rgba(225, 29, 72, 0.10)',
  },
  {
    id: 'amber',
    label: 'Soft amber',
    hex: '#D97706',
    softDark: 'rgba(217, 119, 6, 0.18)',
    softLight: 'rgba(217, 119, 6, 0.11)',
  },
  {
    id: 'slate',
    label: 'Blue slate',
    hex: '#475569',
    softDark: 'rgba(148, 163, 184, 0.16)',
    softLight: 'rgba(71, 85, 105, 0.11)',
  },
]

export function applyTheme(theme: 'dark' | 'light', accentId: string) {
  const root = document.documentElement
  root.dataset.theme = theme
  const preset = ACCENT_PRESETS.find((a) => a.id === accentId) ?? ACCENT_PRESETS[0]
  root.style.setProperty('--accent', preset.hex)
  root.style.setProperty(
    '--accent-soft',
    theme === 'dark' ? preset.softDark : preset.softLight,
  )
}

export function todayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function lastNDates(n: number): string[] {
  const out: string[] = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(now)
    dt.setDate(now.getDate() - i)
    const y = dt.getFullYear()
    const m = String(dt.getMonth() + 1).padStart(2, '0')
    const d = String(dt.getDate()).padStart(2, '0')
    out.push(`${y}-${m}-${d}`)
  }
  return out
}
