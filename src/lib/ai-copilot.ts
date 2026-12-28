import type { AiCopilotConfig, NoteItem } from '@/types/phour'

const STORAGE_KEY = 'phour_ai_copilot_config_v1'

export const DEFAULT_AI_CONFIG: AiCopilotConfig = {
  provider: 'ollama',
  endpoint: 'http://127.0.0.1:11434',
  model: 'llama3.2',
}

export function loadAiCopilotConfig(): AiCopilotConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiCopilotConfig>
      return {
        provider: parsed.provider === 'openai' ? 'openai' : 'ollama',
        endpoint: parsed.endpoint?.trim() || DEFAULT_AI_CONFIG.endpoint,
        model: parsed.model?.trim() || DEFAULT_AI_CONFIG.model,
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_AI_CONFIG }
}

export function saveAiCopilotConfig(config: AiCopilotConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {
    // ignore
  }
}

/**
 * Selects up to `limit` most relevant local vault notes for a question using fast offline keyword scoring.
 */
export function selectRelevantVaultNotes(
  notes: NoteItem[],
  question: string,
  limit = 4,
): NoteItem[] {
  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3)

  if (tokens.length === 0) return notes.slice(0, limit)

  const scored = notes
    .map((n) => {
      const titleLower = n.title.toLowerCase()
      const bodyLower = n.content.toLowerCase()
      let score = 0
      for (const tok of tokens) {
        if (titleLower.includes(tok)) score += 4
        if (bodyLower.includes(tok)) score += 1
      }
      return { note: n, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scored.length === 0) return notes.slice(0, limit)
  return scored.slice(0, limit).map((x) => x.note)
}

/**
 * Parses bulleted / numbered action items returned by the AI Copilot into clean task titles.
 */
export function extractTaskLinesFromAiOutput(text: string): string[] {
  const out: string[] = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine
      .trim()
      .replace(/^(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/^\[[ xX]?\]\s*/, '')
      .replace(/^\*\*(.+?)\*\*/, '$1')
      .trim()
    if (line.length >= 3 && line.length <= 180) {
      out.push(line)
    }
  }
  return out.slice(0, 15)
}
