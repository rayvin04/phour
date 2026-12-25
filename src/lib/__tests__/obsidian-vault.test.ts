import { describe, expect, it } from 'vitest'
import type { NoteItem } from '@/types/phour'
import {
  buildVaultGraph,
  computeBacklinks,
  estimateReadingMinutes,
  extractHeadings,
  extractTags,
  extractWikilinks,
  normalizeRichMarkdown,
  searchVaultFullText,
} from '../obsidian-vault'
import { buildDailyNoteDraft, buildPrintableNoteHtml } from '../note-templates'
import { parseMarkdownBlocks, tokenizeInline } from '../markdown'

describe('obsidian-vault knowledge graph helpers', () => {
  it('extracts headings while ignoring fenced code blocks', () => {
    const md = [
      '# Architecture',
      '```bash',
      '# not a heading',
      '```',
      '## [[Sync Engine|Sync]] Details',
      '### **++Storage++** ==Layer== &amp; Cache',
    ].join('\n')

    expect(extractHeadings(md)).toEqual([
      { level: 1, text: 'Architecture', index: 0 },
      { level: 2, text: 'Sync Details', index: 1 },
      { level: 3, text: 'Storage Layer & Cache', index: 2 },
    ])
  })

  it('extracts deduplicated wikilinks and handles aliases/anchors', () => {
    const md = 'See [[Roadmap]], [[Roadmap|the plan]], [[Design#Colors]], and ```[[Ignored]]```.'
    expect(extractWikilinks(md)).toEqual(['Roadmap', 'Design'])
  })

  it('extracts #tags while ignoring hex colors, urls, and code blocks', () => {
    const md = 'Working on #phour and #deep-work/v2 with color #7154d8 and https://r4yv.tech/#top and `#not-a-tag`'
    expect(extractTags(md)).toEqual(['phour', 'deep-work/v2'])
  })

  it('computes backlinks across other notes with context snippets', () => {
    const mk = (id: string, title: string, content: string): NoteItem => ({
      id,
      title,
      fileName: `${title}.md`,
      filePath: `/vault/${title}.md`,
      extension: 'md',
      content,
      excerpt: content.slice(0, 40),
      color: 'default',
      folder: '',
      pinned: false,
      isSticky: false,
      updatedAt: '2026-12-25T00:00:00Z',
    })

    const notes = [
      mk('1', 'Phour Launch', 'Main launch doc linking [[Phour Launch]] to self.'),
      mk('2', 'Weekly Plan', 'Prep checklist for [[Phour Launch]] this Friday.'),
      mk('3', 'Random Idea', 'No links here.'),
    ]

    const backlinks = computeBacklinks('Phour Launch', notes, '1')
    expect(backlinks).toHaveLength(1)
    expect(backlinks[0].noteId).toBe('2')
    expect(backlinks[0].snippet).toContain('[[Phour Launch]]')
  })

  it('estimates reading time accurately', () => {
    expect(estimateReadingMinutes('')).toBe(0)
    expect(estimateReadingMinutes('Quick short note')).toBe(1)
    expect(estimateReadingMinutes('word '.repeat(500))).toBe(3)
  })

  it('normalizes TipTap escaped wikilinks, tags, and &nbsp; lines while keeping code intact', () => {
    const raw = [
      'Link to \\[\\[Desk scratchpad\\]\\] and \\#roadmap',
      '',
      '&nbsp;',
      '',
      'Inline `\\[\\[KeepEscaped\\]\\]` stays intact.',
      '```md',
      '\\[\\[InsideFence\\]\\]',
      '&nbsp;',
      '```',
    ].join('\n')

    const clean = normalizeRichMarkdown(raw)
    expect(clean).toContain('Link to [[Desk scratchpad]] and #roadmap')
    expect(clean.split('```md')[0]).not.toContain('&nbsp;')
    expect(clean).toContain('`\\[\\[KeepEscaped\\]\\]`')
    expect(clean).toContain('```md\n\\[\\[InsideFence\\]\\]\n&nbsp;\n```')
    expect(extractWikilinks(clean)).toEqual(['Desk scratchpad'])
    expect(extractTags(clean)).toEqual(['roadmap'])
  })

  it('parses underline, highlight, strikethrough, and ignores &nbsp; in Split preview', () => {
    const blocks = parseMarkdownBlocks('#### Sub\n&nbsp;\n1. First\n++Under++ ==Mark== ~~Del~~')
    expect(blocks.map((b) => b.type)).toEqual(['h4', 'ordered', 'paragraph'])
    const tokens = tokenizeInline('++Under++ ==Mark== ~~Del~~ [Site](https://phour.r4yv.tech)')
    expect(tokens.filter((t) => t.type !== 'text')).toEqual([
      { type: 'underline', value: 'Under' },
      { type: 'highlight', value: 'Mark' },
      { type: 'strike', value: 'Del' },
      { type: 'link', label: 'Site', href: 'https://phour.r4yv.tech' },
    ])
  })

  it('builds a vault knowledge graph with note, tag, ghost, and orphan nodes', () => {
    const mk = (id: string, title: string, content: string): NoteItem => ({
      id,
      title,
      fileName: `${title}.md`,
      filePath: `/vault/${title}.md`,
      extension: 'md',
      content,
      excerpt: content.slice(0, 40),
      color: 'default',
      folder: '',
      pinned: false,
      isSticky: false,
      updatedAt: '2026-12-25T00:00:00Z',
    })

    const notes = [
      mk('1', 'Hub', 'Links to [[Spoke]] and [[Uncreated]] with #architecture'),
      mk('2', 'Spoke', 'Back to [[Hub]]'),
      mk('3', 'Lonely', 'No links or tags'),
    ]

    const full = buildVaultGraph(notes, { includeTags: true, includeGhosts: true, includeOrphans: true })
    expect(full.nodes.map((n) => n.label).sort()).toEqual(['#architecture', 'Hub', 'Lonely', 'Spoke', 'Uncreated'])
    expect(full.edges.some((e) => e.source === 'note:1' && e.target === 'ghost:uncreated')).toBe(true)

    const noOrphans = buildVaultGraph(notes, { includeTags: false, includeGhosts: false, includeOrphans: false })
    expect(noOrphans.nodes.map((n) => n.label).sort()).toEqual(['Hub', 'Spoke'])
  })

  it('searches full text across vault notes with ranked line hits', () => {
    const mk = (id: string, title: string, content: string): NoteItem => ({
      id,
      title,
      fileName: `${title}.md`,
      filePath: `/vault/${title}.md`,
      extension: 'md',
      content,
      excerpt: '',
      color: 'default',
      folder: 'Engineering',
      pinned: false,
      isSticky: false,
      updatedAt: '2026-12-25T00:00:00Z',
    })

    const results = searchVaultFullText(
      [
        mk('1', 'Database Guide', 'Line 1\nSQLite WAL mode is fast\nLine 3'),
        mk('2', 'SQLite Checklist', 'Quick notes'),
      ],
      'sqlite',
    )
    expect(results).toHaveLength(2)
    expect(results[0].note.id).toBe('2') // title match ranks first
    expect(results[1].hits[0].lineNumber).toBe(2)
  })

  it('builds a Daily Note draft with open tasks and clean printable HTML', () => {
    const draft = buildDailyNoteDraft(
      [
        {
          id: 't1',
          title: 'Ship v1.3.0',
          description: null,
          completed: false,
          archived: false,
          priority: 'high',
          dueDate: null,
          dueTime: null,
          tagIds: [],
          estimatedDuration: null,
          notes: null,
          createdAt: '2026-12-25T00:00:00Z',
          updatedAt: '2026-12-25T00:00:00Z',
        },
      ],
      new Date(2026, 11, 25),
    )
    expect(draft.title).toBe('2026-12-25')
    expect(draft.folder).toBe('Daily')
    expect(draft.content).toContain('- [ ] Ship v1.3.0')
    expect(draft.content).toContain('#daily')

    const html = buildPrintableNoteHtml('My <Spec>', '<p>Hello</p>')
    expect(html).toContain('<title>My &lt;Spec&gt;</title>')
    expect(html).toContain('<p>Hello</p>')
  })
})
