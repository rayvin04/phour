import { describe, expect, it } from 'vitest'
import { countWords, parseMarkdownBlocks, tokenizeInline } from '../markdown'

describe('parseMarkdownBlocks', () => {
  it('parses headings, checklists, bullets, blockquotes, hr, and code fences', () => {
    const md = [
      '# Title',
      '## Subtitle',
      '### Detail',
      '- [x] Done task',
      '- [ ] Open task',
      '- Bullet item',
      '> Quoted line',
      '---',
      '```ts',
      'const x = 1',
      '```',
      'Plain paragraph',
    ].join('\n')

    const blocks = parseMarkdownBlocks(md)
    expect(blocks).toEqual([
      { type: 'h1', text: 'Title' },
      { type: 'h2', text: 'Subtitle' },
      { type: 'h3', text: 'Detail' },
      { type: 'checklist', checked: true, text: 'Done task' },
      { type: 'checklist', checked: false, text: 'Open task' },
      { type: 'bullet', text: 'Bullet item' },
      { type: 'blockquote', text: 'Quoted line' },
      { type: 'hr' },
      { type: 'code', lang: 'ts', content: 'const x = 1' },
      { type: 'paragraph', text: 'Plain paragraph' },
    ])
  })
})

describe('tokenizeInline & countWords', () => {
  it('tokenizes bold, italic, and inline code spans', () => {
    const tokens = tokenizeInline('Run `pnpm test` for **fast** *safety*')
    expect(tokens).toEqual([
      { type: 'text', value: 'Run ' },
      { type: 'code', value: 'pnpm test' },
      { type: 'text', value: ' for ' },
      { type: 'bold', value: 'fast' },
      { type: 'text', value: ' ' },
      { type: 'italic', value: 'safety' },
    ])
  })

  it('counts words cleanly across blank lines', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   \n\t  ')).toBe(0)
    expect(countWords('Hello world\nfrom Phour')).toBe(4)
  })
})
