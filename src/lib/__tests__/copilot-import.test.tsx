import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AiCopilotModal } from '@/components/AiCopilotModal'
import { extractTaskLinesFromAiOutput, selectRelevantVaultNotes } from '@/lib/ai-copilot'
import type { NoteItem } from '@/types/phour'

const sampleNotes: NoteItem[] = [
  {
    id: 'n-1',
    title: 'Rust Performance Notes',
    fileName: 'Rust Performance Notes.md',
    excerpt: 'SQLite WAL mode and thin LTO',
    content: '# Rust Perf\nUse SQLite WAL mode and thin LTO for smaller installers.',
    extension: 'md',
    folder: 'Engineering',
    filePath: 'C:\\Vault\\notes\\Rust Performance Notes.md',
    color: 'violet',
    pinned: false,
    isSticky: false,
    updatedAt: '2026-12-28T10:00:00Z',
  },
  {
    id: 'n-2',
    title: 'Grocery List',
    fileName: 'Grocery List.md',
    excerpt: 'Coffee and milk',
    content: '- Coffee\n- Milk',
    extension: 'md',
    folder: 'Personal',
    filePath: 'C:\\Vault\\notes\\Grocery List.md',
    color: 'default',
    pinned: false,
    isSticky: false,
    updatedAt: '2026-12-28T09:00:00Z',
  },
]

describe('Phase 6: Local AI Copilot & Vault Import helpers', () => {
  it('ranks relevant local vault notes by title and body keyword matches', () => {
    const picked = selectRelevantVaultNotes(sampleNotes, 'How do we tune SQLite WAL performance?', 2)
    expect(picked[0].id).toBe('n-1')
  })

  it('extracts clean task titles from bulleted and numbered AI output', () => {
    const raw = `
- [ ] Ship v1.9 Windows installer
2. Test Ollama llama3.2 locally
* **Update** README badges
`
    expect(extractTaskLinesFromAiOutput(raw)).toEqual([
      'Ship v1.9 Windows installer',
      'Test Ollama llama3.2 locally',
      'Update README badges',
    ])
  })

  it('renders AiCopilotModal cleanly when open', () => {
    const html = renderToStaticMarkup(
      <AiCopilotModal
        open={true}
        notes={sampleNotes}
        activeNote={sampleNotes[0]}
        onClose={() => {}}
        onCreateTasks={async () => {}}
        onOpenSettings={() => {}}
        onToast={() => {}}
      />,
    )
    expect(html).toContain('Local AI Copilot (Opt-In)')
    expect(html).toContain('Summarize Note')
    expect(html).toContain('Extract Tasks')
    expect(html).toContain('Ask Vault')
    expect(html).toContain('Rust Performance Notes')
  })
})
