import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  defaultDirForSort,
  matchesSmartFileFilter,
  naturalCompare,
  parseSmartFileFilter,
  sortEntries,
  ThumbnailLruCache,
} from '@/lib/files-explorer'
import type { FsEntry, Profile } from '@/types/phour'
import { FilesView } from '@/views/FilesView'

const sampleProfile: Profile = {
  id: 'p-1',
  name: 'Personal',
  vaultPath: 'C:\\Users\\Test\\Documents\\Phour\\Personal',
  accentId: 'violet',
  createdAt: '2026-12-01T00:00:00Z',
}

describe('Files Explorer 2.0 (RustyFiles patterns)', () => {
  it('sorts names naturally and applies smart default sort directions', () => {
    expect(naturalCompare('Chapter 2.md', 'Chapter 10.md')).toBeLessThan(0)
    expect(defaultDirForSort('name')).toBe('asc')
    expect(defaultDirForSort('size')).toBe('desc')
    expect(defaultDirForSort('modified')).toBe('desc')

    const entries: FsEntry[] = [
      { name: 'Chapter 10.md', path: 'c10', isDir: false, extension: 'md', size: 100, editableInPhour: true, readableDocx: false },
      { name: 'Chapter 2.md', path: 'c2', isDir: false, extension: 'md', size: 200, editableInPhour: true, readableDocx: false },
      { name: 'Archive', path: 'dir', isDir: true, extension: '', size: 0, editableInPhour: false, readableDocx: false },
    ]
    const sorted = sortEntries(entries, 'name', 'asc')
    expect(sorted.map((e) => e.name)).toEqual(['Archive', 'Chapter 2.md', 'Chapter 10.md'])
  })

  it('parses ext:, -ext:, kind:, and wildcard queries cleanly', () => {
    const f = parseSmartFileFilter('report* ext:pdf,docx -ext:tmp')
    expect(f.exts).toEqual(['pdf', 'docx'])
    expect(f.notExts).toEqual(['tmp'])
    expect(matchesSmartFileFilter(f, { name: 'report-2026.pdf', extension: 'pdf', isDir: false })).toBe(true)
    expect(matchesSmartFileFilter(f, { name: 'report-2026.txt', extension: 'txt', isDir: false })).toBe(false)

    const imgFilter = parseSmartFileFilter('kind:image')
    expect(matchesSmartFileFilter(imgFilter, { name: 'hero.webp', extension: 'webp', isDir: false })).toBe(true)
    expect(matchesSmartFileFilter(imgFilter, { name: 'notes.md', extension: 'md', isDir: false })).toBe(false)
  })

  it('bounds thumbnail memory with LRU eviction', () => {
    const cache = new ThumbnailLruCache(256 * 1024)
    const bigPayload = 'x'.repeat(100 * 1024)
    cache.set('a', bigPayload)
    cache.set('b', bigPayload)
    // Access 'a' so 'b' becomes least-recently-used
    expect(cache.get('a')).toBe(bigPayload)
    cache.set('c', bigPayload)
    expect(cache.has('b')).toBe(false)
    expect(cache.has('a')).toBe(true)
    expect(cache.has('c')).toBe(true)
    expect(cache.bytesUsed).toBeLessThanOrEqual(256 * 1024)
  })

  it('renders FilesView 2.0 with tabs, Split toggle, Usage & smart filter bar', () => {
    const html = renderToStaticMarkup(
      <FilesView
        profile={sampleProfile}
        customCoverUrl={null}
        folders={[]}
        vaultPath={sampleProfile.vaultPath}
        onFoldersChanged={() => {}}
        onImportedNote={() => {}}
      />,
    )
    expect(html).toContain('Local Files')
    expect(html).toContain('Split')
    expect(html).toContain('Usage')
    expect(html).toContain('New Folder')
    expect(html).toContain('Subfolders')
  })
})
