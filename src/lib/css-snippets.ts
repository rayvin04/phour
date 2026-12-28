import type { CssSnippet } from '@/types/phour'

const STORAGE_KEY = 'phour_enabled_css_snippets'
const STYLE_EL_ID = 'phour-user-css-snippets'

export function getEnabledSnippetNames(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function saveEnabledSnippetNames(names: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(names))
  } catch {
    // ignore
  }
}

export function applyCssSnippets(snippets: CssSnippet[], enabledNames?: string[]) {
  if (typeof document === 'undefined') return
  const enabled = new Set(enabledNames ?? getEnabledSnippetNames())
  const combined = snippets
    .filter((s) => enabled.has(s.name))
    .map((s) => `/* ${s.name} */\n${s.content}`)
    .join('\n\n')

  let styleEl = document.getElementById(STYLE_EL_ID) as HTMLStyleElement | null
  if (!combined.trim()) {
    styleEl?.remove()
    return
  }
  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = STYLE_EL_ID
    document.head.appendChild(styleEl)
  }
  styleEl.textContent = combined
}
