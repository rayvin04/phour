import type { NoteItem } from '@/types/phour'

export interface NoteHeading {
  level: number
  text: string
  index: number
}

export interface NoteBacklink {
  noteId: string
  noteTitle: string
  snippet: string
}

function stripCodeBlocks(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, '\n')
}

export function extractHeadings(markdown: string): NoteHeading[] {
  const cleaned = stripCodeBlocks(markdown)
  const headings: NoteHeading[] = []
  let idx = 0
  for (const line of cleaned.split(/\r?\n/)) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (!match) continue
    const level = match[1].length
    const text = match[2]
      .replace(/[*_`~]/g, '')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
      .trim()
    if (text) {
      headings.push({ level, text, index: idx++ })
    }
  }
  return headings
}

export function extractWikilinks(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown)
  const seen = new Set<string>()
  const out: string[] = []
  const re = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(cleaned)) !== null) {
    const target = m[1].trim()
    if (!target) continue
    const key = target.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(target)
    }
  }
  return out
}

export function extractTags(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown)
    // Remove inline code spans
    .replace(/`[^`]+`/g, ' ')
    // Remove URLs so #anchors don't look like tags
    .replace(/https?:\/\/\S+/g, ' ')

  const seen = new Set<string>()
  const tags: string[] = []
  const re = /(?:^|[\s(])#([a-zA-Z][a-zA-Z0-9/_-]{0,39})\b/g
  let m: RegExpExecArray | null
  while ((m = re.exec(cleaned)) !== null) {
    const raw = m[1]
    // Ignore 3/6-char hex color codes that happen to start with a-f
    if (/^[0-9a-fA-F]{6}$/.test(raw) || /^[0-9a-fA-F]{3}$/.test(raw)) continue
    const normalized = raw.toLowerCase()
    if (!seen.has(normalized)) {
      seen.add(normalized)
      tags.push(normalized)
    }
  }
  return tags
}

export function computeBacklinks(
  targetTitle: string,
  allNotes: NoteItem[],
  selfId: string,
): NoteBacklink[] {
  const needle = targetTitle.trim().toLowerCase()
  if (!needle) return []

  const results: NoteBacklink[] = []
  for (const note of allNotes) {
    if (note.id === selfId) continue
    const links = extractWikilinks(note.content)
    const matched = links.some((link) => link.toLowerCase() === needle)
    if (!matched) continue

    const snippetLine =
      note.content
        .split(/\r?\n/)
        .find((line) => line.toLowerCase().includes(`[[${needle}`))
        ?.trim()
        .slice(0, 140) || note.excerpt

    results.push({
      noteId: note.id,
      noteTitle: note.title,
      snippet: snippetLine,
    })
  }
  return results
}

export function estimateReadingMinutes(content: string): number {
  const words = content.trim() ? content.trim().split(/\s+/).length : 0
  if (words === 0) return 0
  return Math.max(1, Math.ceil(words / 220))
}

/**
 * Clean up Markdown serialized by TipTap so files saved on disk stay 100%
 * compatible with Obsidian and plain-text Markdown editors:
 *  - Unescape Obsidian `\[\[Wikilink\]\]` -> `[[Wikilink]]`
 *  - Unescape inline `\#tag` -> `#tag`
 *  - Strip `&nbsp;` / `&#160;` blank-line artifacts
 * Preserves fenced code blocks and inline code spans verbatim.
 */
export function normalizeRichMarkdown(markdown: string): string {
  const segments = markdown.replace(/\r\n/g, '\n').split(/(```[\s\S]*?```)/g)
  const cleaned = segments
    .map((segment, idx) => {
      // Odd segments are fenced code blocks — leave verbatim
      if (idx % 2 === 1) return segment

      // Split by inline code spans so we don't mutate code inside backticks
      const inlineParts = segment.split(/(`[^`\n]+`)/g)
      const processed = inlineParts
        .map((part, pIdx) => {
          if (pIdx % 2 === 1) return part
          return part
            // Unescape Obsidian [[Wikilinks]] (including [[Note|Alias]] and [[Note#Heading]])
            .replace(/\\\[\\\[([^\]\n]+?)\\\]\\\]/g, '[[$1]]')
            // Unescape inline #tags
            .replace(/(^|[\s(])\\#([a-zA-Z][a-zA-Z0-9/_-]{0,39}\b)/g, '$1#$2')
            // Replace standalone &nbsp; / &#160; blank lines with clean empty lines
            .replace(/^[ \t]*(?:&nbsp;|&#160;|\u00a0)[ \t]*$/gm, '')
        })
        .join('')

      return processed
    })
    .join('')

  return cleaned.replace(/\n{3,}/g, '\n\n')
}
