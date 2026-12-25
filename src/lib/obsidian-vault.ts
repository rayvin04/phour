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
      .replace(/<\/?u>/gi, '')
      .replace(/\+\+|==|~~/g, '')
      .replace(/[*_`~]/g, '')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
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

export interface VaultGraphNode {
  id: string
  label: string
  kind: 'note' | 'ghost' | 'tag'
  noteId?: string
  folder?: string
  degree: number
  isOrphan: boolean
}

export interface VaultGraphEdge {
  source: string
  target: string
  kind: 'wikilink' | 'tag'
}

export interface VaultGraphData {
  nodes: VaultGraphNode[]
  edges: VaultGraphEdge[]
}

export function buildVaultGraph(
  notes: NoteItem[],
  options: { includeTags?: boolean; includeGhosts?: boolean; includeOrphans?: boolean } = {},
): VaultGraphData {
  const includeTags = options.includeTags ?? true
  const includeGhosts = options.includeGhosts ?? true
  const includeOrphans = options.includeOrphans ?? true

  const nodeMap = new Map<string, VaultGraphNode>()
  const titleToNodeId = new Map<string, string>()
  const edges: VaultGraphEdge[] = []
  const edgeKeys = new Set<string>()

  for (const n of notes) {
    const id = `note:${n.id}`
    nodeMap.set(id, {
      id,
      label: n.title || 'Untitled',
      kind: 'note',
      noteId: n.id,
      folder: n.folder || '',
      degree: 0,
      isOrphan: true,
    })
    titleToNodeId.set(n.title.trim().toLowerCase(), id)
  }

  const addEdge = (source: string, target: string, kind: 'wikilink' | 'tag') => {
    if (source === target) return
    const key = `${source}->${target}:${kind}`
    if (edgeKeys.has(key)) return
    edgeKeys.add(key)
    edges.push({ source, target, kind })
    const s = nodeMap.get(source)
    const t = nodeMap.get(target)
    if (s) {
      s.degree += 1
      s.isOrphan = false
    }
    if (t) {
      t.degree += 1
      t.isOrphan = false
    }
  }

  for (const n of notes) {
    const sourceId = `note:${n.id}`
    for (const targetTitle of extractWikilinks(n.content)) {
      const key = targetTitle.trim().toLowerCase()
      let targetId = titleToNodeId.get(key)
      if (!targetId && includeGhosts) {
        targetId = `ghost:${key}`
        if (!nodeMap.has(targetId)) {
          nodeMap.set(targetId, {
            id: targetId,
            label: targetTitle.trim(),
            kind: 'ghost',
            degree: 0,
            isOrphan: false,
          })
        }
      }
      if (targetId) {
        addEdge(sourceId, targetId, 'wikilink')
      }
    }

    if (includeTags) {
      for (const tag of extractTags(n.content)) {
        const tagId = `tag:${tag}`
        if (!nodeMap.has(tagId)) {
          nodeMap.set(tagId, {
            id: tagId,
            label: `#${tag}`,
            kind: 'tag',
            degree: 0,
            isOrphan: false,
          })
        }
        addEdge(sourceId, tagId, 'tag')
      }
    }
  }

  const nodes = [...nodeMap.values()].filter((node) => includeOrphans || !node.isOrphan)
  const keptIds = new Set(nodes.map((n) => n.id))
  const keptEdges = edges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target))

  return { nodes, edges: keptEdges }
}

export interface VaultSearchLineHit {
  lineNumber: number
  text: string
  matchStart: number
  matchEnd: number
}

export interface VaultSearchResult {
  note: NoteItem
  titleMatched: boolean
  folderMatched: boolean
  hits: VaultSearchLineHit[]
  score: number
}

export function searchVaultFullText(notes: NoteItem[], rawQuery: string): VaultSearchResult[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return []

  const results: VaultSearchResult[] = []
  for (const note of notes) {
    const titleLower = note.title.toLowerCase()
    const folderLower = (note.folder || '').toLowerCase()
    const titleMatched = titleLower.includes(q)
    const folderMatched = folderLower.includes(q)

    const hits: VaultSearchLineHit[] = []
    const lines = note.content.replace(/\r\n/g, '\n').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const idx = line.toLowerCase().indexOf(q)
      if (idx !== -1) {
        hits.push({
          lineNumber: i + 1,
          text: line.trim(),
          matchStart: idx,
          matchEnd: idx + q.length,
        })
        if (hits.length >= 6) break
      }
    }

    if (titleMatched || folderMatched || hits.length > 0) {
      const score = (titleMatched ? 10 : 0) + (folderMatched ? 3 : 0) + hits.length * 2
      results.push({ note, titleMatched, folderMatched, hits, score })
    }
  }

  return results.sort((a, b) => b.score - a.score || b.note.updatedAt.localeCompare(a.note.updatedAt))
}
