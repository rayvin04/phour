import { Check, CheckSquare, Copy, FileText, Loader2, Send, Sparkles, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useState } from 'react'
import {
  extractTaskLinesFromAiOutput,
  loadAiCopilotConfig,
  selectRelevantVaultNotes,
} from '@/lib/ai-copilot'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { CreateTaskInput, NoteItem } from '@/types/phour'

type CopilotMode = 'summarize' | 'tasks' | 'ask-vault' | 'polish'

interface AiCopilotModalProps {
  open: boolean
  notes: NoteItem[]
  activeNote: NoteItem | null
  onClose: () => void
  onCreateTasks: (inputs: CreateTaskInput[]) => Promise<void>
  onOpenSettings: () => void
  onToast: (msg: string) => void
}

export function AiCopilotModal({
  open,
  notes,
  activeNote,
  onClose,
  onCreateTasks,
  onOpenSettings,
  onToast,
}: AiCopilotModalProps) {
  const [mode, setMode] = useState<CopilotMode>(activeNote ? 'summarize' : 'ask-vault')
  const [question, setQuestion] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [open, onClose])

  if (!open) return null

  const cfg = loadAiCopilotConfig()
  const extractedTasks = mode === 'tasks' && output ? extractTaskLinesFromAiOutput(output) : []

  const runAction = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError(null)
    setBusy(true)
    try {
      let systemPrompt =
        'You are Phour Local Copilot, a calm, concise productivity assistant. Keep answers clear, direct, and grounded in the user notes.'
      let userPrompt = ''

      if (mode === 'summarize') {
        if (!activeNote) throw new Error('Open a note first to summarize it, or switch to Ask Vault.')
        userPrompt = `Summarize this note in 4-6 crisp bullet points:\n\nTitle: ${activeNote.title}\n\n${activeNote.content.slice(0, 12000)}`
      } else if (mode === 'tasks') {
        if (!activeNote) throw new Error('Open a note first to extract action items.')
        systemPrompt =
          'Extract concrete, actionable tasks from the note. Return ONLY a plain bullet list starting with "- ", one task per line, no headings or extra commentary.'
        userPrompt = `Note: ${activeNote.title}\n\n${activeNote.content.slice(0, 12000)}`
      } else if (mode === 'polish') {
        if (!activeNote) throw new Error('Open a note first to polish its writing.')
        userPrompt = `Tighten and polish this Markdown note for clarity while preserving its structure and meaning:\n\n${activeNote.content.slice(0, 12000)}`
      } else {
        const q = question.trim()
        if (!q) throw new Error('Type a question to ask across your local vault.')
        const topNotes = selectRelevantVaultNotes(notes, q, 4)
        const context = topNotes
          .map((n) => `--- Note: ${n.title} ---\n${n.content.slice(0, 3000)}`)
          .join('\n\n')
        userPrompt = `Using ONLY the local vault notes below, answer the question concisely and cite the note title(s).\n\n${context}\n\nQuestion: ${q}`
      }

      const res = await phourApi.runAiCopilot({
        provider: cfg.provider,
        endpoint: cfg.endpoint,
        model: cfg.model,
        systemPrompt,
        userPrompt,
      })
      setOutput(res.content || 'No response returned.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local AI Copilot"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 255,
        background: 'rgba(5, 8, 13, 0.66)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        className="card stack"
        style={{
          width: 'min(620px, 100%)',
          maxHeight: '85vh',
          overflowY: 'auto',
          gap: 14,
          padding: 18,
          background: 'var(--bg-elevated)',
          boxShadow: 'var(--shadow-pop)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 600 }}>Local AI Copilot (Opt-In)</h2>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {cfg.provider === 'ollama' ? 'Ollama (100% Offline)' : 'OpenAI-Compatible BYOK'} ·{' '}
                <span className="mono">{cfg.model}</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose()
                onOpenSettings()
              }}
            >
              Configure
            </button>
            <button type="button" className="win-btn" onClick={onClose} aria-label="Close AI Copilot">
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="segmented" style={{ width: 'fit-content' }}>
          <button type="button" className={mode === 'summarize' ? 'active' : ''} onClick={() => setMode('summarize')}>
            Summarize Note
          </button>
          <button type="button" className={mode === 'tasks' ? 'active' : ''} onClick={() => setMode('tasks')}>
            Extract Tasks
          </button>
          <button type="button" className={mode === 'ask-vault' ? 'active' : ''} onClick={() => setMode('ask-vault')}>
            Ask Vault
          </button>
          <button type="button" className={mode === 'polish' ? 'active' : ''} onClick={() => setMode('polish')}>
            Polish Writing
          </button>
        </div>

        {mode !== 'ask-vault' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}>
            <FileText size={13} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
            <span>
              Active note:{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {activeNote ? activeNote.title : 'None selected (open a note in Notes first)'}
              </strong>
            </span>
          </div>
        )}

        <form onSubmit={(e) => void runAction(e)} style={{ display: 'flex', gap: 8 }}>
          {mode === 'ask-vault' && (
            <input
              autoFocus
              className="input"
              placeholder="Ask anything across your local vault notes..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || (mode !== 'ask-vault' && !activeNote)}
            style={mode !== 'ask-vault' ? { width: '100%', justifyContent: 'center' } : undefined}
          >
            {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
            <span>
              {busy
                ? 'Thinking locally...'
                : mode === 'summarize'
                  ? 'Summarize active note'
                  : mode === 'tasks'
                    ? 'Extract action items'
                    : mode === 'polish'
                      ? 'Polish active note'
                      : 'Ask'}
            </span>
          </button>
        </form>

        {error && (
          <div style={{ padding: '9px 12px', borderRadius: 9, border: '1px solid rgba(251,113,133,0.35)', background: 'rgba(251,113,133,0.08)', color: 'var(--rose)', fontSize: 12.5 }}>
            {error}
          </div>
        )}

        {output && (
          <div className="stack" style={{ gap: 10 }}>
            <pre
              className="selectable"
              style={{
                margin: 0,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                fontSize: 13,
                lineHeight: 1.6,
                whiteSpace: 'pre-wrap',
                fontFamily: 'var(--font-ui)',
                color: 'var(--text-primary)',
                maxHeight: 280,
                overflowY: 'auto',
              }}
            >
              {output}
            </pre>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              {extractedTasks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    await onCreateTasks(
                      extractedTasks.map((title) => ({
                        title,
                        dueDate: todayIso(),
                        priority: 'medium',
                        linkedNoteId: activeNote?.id,
                      })),
                    )
                    onToast(`Added ${extractedTasks.length} task(s) from Copilot`)
                    onClose()
                  }}
                >
                  <CheckSquare size={13} />
                  <span>Add {extractedTasks.length} to Phour Tasks</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(output)
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1600)
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy output'}</span>
              </button>
            </div>
          </div>
        )}
      </m.div>
    </div>
  )
}
