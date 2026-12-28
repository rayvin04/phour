import type { FsEntry } from '@/types/phour'

export type SortKey = 'name' | 'type' | 'size' | 'modified'
export type SortDir = 'asc' | 'desc'

/**
 * Natural alphanumeric comparator inspired by rustyfiles (rf-core/src/sort.rs).
 * Orders "Chapter 2.md" before "Chapter 10.md" case-insensitively.
 */
const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

export function naturalCompare(a: string, b: string): number {
  return naturalCollator.compare(a, b)
}

export function defaultDirForSort(key: SortKey): SortDir {
  return key === 'size' || key === 'modified' ? 'desc' : 'asc'
}

export function sortEntries(
  entries: FsEntry[],
  sortBy: SortKey,
  dir: SortDir,
): FsEntry[] {
  const mult = dir === 'asc' ? 1 : -1
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
    let cmp = 0
    if (sortBy === 'size') {
      cmp = a.size - b.size
    } else if (sortBy === 'type') {
      cmp = a.extension.localeCompare(b.extension)
    } else if (sortBy === 'modified') {
      cmp = (a.modifiedAt ?? '').localeCompare(b.modifiedAt ?? '')
    }
    if (cmp !== 0) return cmp * mult
    return naturalCompare(a.name, b.name) * (sortBy === 'name' ? mult : 1)
  })
}

const KIND_EXTS: Record<string, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'],
  images: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'],
  img: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'],
  photo: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico', 'avif'],
  doc: ['md', 'markdown', 'txt', 'pdf', 'docx', 'doc', 'csv', 'xlsx'],
  docs: ['md', 'markdown', 'txt', 'pdf', 'docx', 'doc', 'csv', 'xlsx'],
  document: ['md', 'markdown', 'txt', 'pdf', 'docx', 'doc', 'csv', 'xlsx'],
  code: [
    'ts', 'tsx', 'js', 'jsx', 'rs', 'py', 'go', 'java', 'c', 'cpp', 'h',
    'css', 'scss', 'html', 'json', 'toml', 'yaml', 'yml', 'sql', 'sh', 'ps1',
  ],
  media: ['mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a', 'flac'],
  video: ['mp4', 'webm', 'mov'],
  audio: ['mp3', 'wav', 'ogg', 'm4a', 'flac'],
  archive: ['zip', '7z', 'tar', 'gz', 'rar'],
  zip: ['zip', '7z', 'tar', 'gz', 'rar'],
}

export interface SmartFileFilter {
  terms: string[]
  exts: string[]
  notExts: string[]
}

/**
 * Parses rustyfiles-style smart queries (`rf-core/src/namefilter.rs`):
 *   "report ext:pdf,docx -ext:tmp"
 *   "kind:image *.png"
 */
export function parseSmartFileFilter(raw: string): SmartFileFilter {
  const exts: string[] = []
  const notExts: string[] = []
  const terms: string[] = []

  for (const token of raw.trim().split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase()
    if (lower.startsWith('-ext:') && lower.length > 5) {
      for (const e of lower.slice(5).replace(/^=/, '').split(/[,;]/)) {
        const clean = e.trim().replace(/^[*\.]+/, '')
        if (clean && !notExts.includes(clean)) notExts.push(clean)
      }
      continue
    }
    if (lower.startsWith('ext:') && lower.length > 4) {
      for (const e of lower.slice(4).replace(/^=/, '').split(/[,;]/)) {
        const clean = e.trim().replace(/^[*\.]+/, '')
        if (clean && !exts.includes(clean)) exts.push(clean)
      }
      continue
    }
    if (lower.startsWith('kind:') && lower.length > 5) {
      for (const k of lower.slice(5).split(/[,;]/)) {
        for (const ext of KIND_EXTS[k.trim()] ?? []) {
          if (!exts.includes(ext)) exts.push(ext)
        }
      }
      continue
    }
    terms.push(lower)
  }

  return { terms, exts, notExts }
}

function wildcardMatch(pattern: string, text: string): boolean {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`, 'i').test(text)
}

export function matchesSmartFileFilter(
  filter: SmartFileFilter,
  entry: Pick<FsEntry, 'name' | 'extension' | 'isDir'>,
): boolean {
  const ext = entry.extension.toLowerCase()
  if (filter.notExts.length > 0 && !entry.isDir && filter.notExts.includes(ext)) {
    return false
  }
  if (filter.exts.length > 0 && (entry.isDir || !filter.exts.includes(ext))) {
    return false
  }
  if (filter.terms.length === 0) return true
  const lowerName = entry.name.toLowerCase()
  return filter.terms.every((t) =>
    t.includes('*') || t.includes('?') ? wildcardMatch(t, lowerName) : lowerName.includes(t),
  )
}

/**
 * Byte-budgeted LRU thumbnail cache inspired by rustyfiles (`rf-core/src/thumbcache.rs`).
 * Prevents unbounded base64 growth in Grid/Gallery views and evicts oldest entries down to 85%.
 */
export class ThumbnailLruCache {
  private map = new Map<string, { url: string; bytes: number }>()
  private totalBytes = 0
  private readonly budgetBytes: number

  constructor(budgetBytes = 32 * 1024 * 1024) {
    this.budgetBytes = Math.max(256 * 1024, budgetBytes)
  }

  get(key: string): string | undefined {
    const item = this.map.get(key)
    if (!item) return undefined
    // Refresh recency
    this.map.delete(key)
    this.map.set(key, item)
    return item.url
  }

  set(key: string, url: string): void {
    const existing = this.map.get(key)
    if (existing) {
      this.totalBytes -= existing.bytes
      this.map.delete(key)
    }
    const bytes = Math.max(16 * 1024, url.length)
    this.map.set(key, { url, bytes })
    this.totalBytes += bytes

    if (this.totalBytes > this.budgetBytes) {
      const target = Math.floor(this.budgetBytes * 0.85)
      for (const [oldKey, entry] of this.map) {
        if (this.totalBytes <= target) break
        this.map.delete(oldKey)
        this.totalBytes -= entry.bytes
      }
    }
  }

  has(key: string): boolean {
    return this.map.has(key)
  }

  get size(): number {
    return this.map.size
  }

  get bytesUsed(): number {
    return this.totalBytes
  }
}
