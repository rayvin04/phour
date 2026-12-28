import {
  CalendarDays,
  Check,
  CheckSquare,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  Plus,
  Repeat,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import {
  loadLocalSnippets,
  parseQuickCaptureInput,
  saveLocalSnippets,
  type LocalSnippet,
} from '@/lib/quick-capture'
import type { Habit, MountedFolder, NoteItem, Task } from '@/types/phour'

interface SearchHit {
  id: string
  label: string
  meta: string
  icon: typeof FileText
  accent: string
  run: () => Promise<void>
}

export function QuickCaptureSurface() {
  const [tab, setTab] = useState<'launcher' | 'snippets' | 'clipboard'>('launcher')
  const [input, setInput] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [clipHistory, setClipHistory] = useState<{ id: string; text: string; savedAt: string }[]>(() => {
    try {
      const raw = localStorage.getItem('phour_local_clipboard_v1')
      return raw ? (JSON.parse(raw) as { id: string; text: string; savedAt: string }[]) : []
    } catch {
      return []
    }
  })

  const [notes, setNotes] = useState<NoteItem[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [folders, setFolders] = useState<MountedFolder[]>([])

  const [snippets, setSnippets] = useState<LocalSnippet[]>(() => loadLocalSnippets())
  const [newTrigger, setNewTrigger] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newBody, setNewBody] = useState('')

  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  const refreshData = useCallback(async () => {
    const [nList, tList, hList, fList] = await Promise.all([
      phourApi.listNotes().catch(() => []),
      phourApi.listTasks().catch(() => []),
      phourApi.listHabits().catch(() => []),
      phourApi.listMountedFolders().catch(() => []),
    ])
    setNotes(nList)
    setTasks(tList)
    setHabits(hList)
    setFolders(fList)
  }, [])

  const hideWindow = useCallback(async () => {
    setInput('')
    setFeedback(null)
    setTab('launcher')
    await phourApi.hideQuickCapture()
  }, [])

  useEffect(() => {
    let disposed = false
    void refreshData()
    window.setTimeout(() => inputRef.current?.focus(), 20)

    let unsubData: (() => void) | undefined
    let unsubOpen: (() => void) | undefined

    void phourApi
      .subscribeDataChanges(() => {
        if (!disposed) void refreshData()
      })
      .then((fn) => {
        if (disposed) fn()
        else unsubData = fn
      })

    void phourApi
      .subscribeCaptureOpened(() => {
        if (disposed) return
        setInput('')
        setSelectedIdx(0)
        setFeedback(null)
        setTab('launcher')
        void refreshData()
        window.setTimeout(() => inputRef.current?.focus(), 30)
      })
      .then((fn) => {
        if (disposed) fn()
        else unsubOpen = fn
      })

    return () => {
      disposed = true
      unsubData?.()
      unsubOpen?.()
    }
  }, [refreshData])

  const intent = useMemo(() => parseQuickCaptureInput(input), [input])

  const flashAndHide = useCallback(
    (msg: string, shouldHide = true) => {
      setFeedback(msg)
      setInput('')
      window.setTimeout(() => {
        setFeedback(null)
        if (shouldHide) void hideWindow()
      }, 650)
    },
    [hideWindow],
  )

  const copySnippet = useCallback(
    async (snip: LocalSnippet) => {
      try {
        await navigator.clipboard.writeText(snip.body)
        flashAndHide(`Copied ;${snip.trigger} to clipboard`)
      } catch {
        flashAndHide(`Ready: ;${snip.trigger}`, false)
      }
    },
    [flashAndHide],
  )

  const matchedSnippets = useMemo(() => {
    if (intent.kind !== 'snippet') return snippets
    const q = intent.query
    if (!q) return snippets
    return snippets.filter(
      (s) =>
        s.trigger.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.body.toLowerCase().includes(q),
    )
  }, [intent, snippets])

  const searchHits = useMemo<SearchHit[]>(() => {
    if (intent.kind !== 'search') return []
    const q = intent.query.toLowerCase()
    const matches = (a: string, b = '') =>
      !q || a.toLowerCase().includes(q) || b.toLowerCase().includes(q)

    const hits: SearchHit[] = []

    // Quick actions when input is empty or matches
    const quickActions: SearchHit[] = [
      {
        id: 'qa-daily',
        label: 'Open Today’s Daily Note',
        meta: 'Notes · Daily',
        icon: CalendarDays,
        accent: 'var(--accent)',
        run: async () => {
          await phourApi.navigateInMain('notes')
          await hideWindow()
        },
      },
      {
        id: 'qa-sticky',
        label: 'New Floating Sticky Note',
        meta: 'Desktop · Ctrl+Alt+N',
        icon: StickyNote,
        accent: 'var(--amber)',
        run: async () => {
          await phourApi.openStickyNote()
          await hideWindow()
        },
      },
      {
        id: 'qa-focus',
        label: 'Start 25m Focus Session',
        meta: 'Focus Runway',
        icon: Clock,
        accent: 'var(--cyan)',
        run: async () => {
          await phourApi.launchFocusInMain(25)
          await hideWindow()
        },
      },
    ]
    for (const act of quickActions) {
      if (matches(act.label, act.meta)) hits.push(act)
    }

    for (const n of notes) {
      if (!matches(n.title, `${n.folder} ${n.excerpt}`)) continue
      hits.push({
        id: `note-${n.id}`,
        label: n.title,
        meta: n.folder ? `Note · ${n.folder}` : `Note · .${n.extension}`,
        icon: FileText,
        accent: 'var(--accent)',
        run: async () => {
          await phourApi.openNoteInMain(n.id)
          await hideWindow()
        },
      })
      if (hits.length >= 24) break
    }

    for (const t of tasks.filter((item) => !item.archived)) {
      if (!matches(t.title, t.description ?? '')) continue
      hits.push({
        id: `task-${t.id}`,
        label: t.title,
        meta: t.completed ? 'Task · Done' : `Task · ${t.priority}`,
        icon: CheckSquare,
        accent: 'var(--cyan)',
        run: async () => {
          await phourApi.navigateInMain('tasks')
          await hideWindow()
        },
      })
      if (hits.length >= 32) break
    }

    for (const h of habits) {
      if (!matches(h.title)) continue
      hits.push({
        id: `habit-${h.id}`,
        label: h.title,
        meta: `Habit · ${h.streak}d streak`,
        icon: Repeat,
        accent: 'var(--emerald)',
        run: async () => {
          await phourApi.navigateInMain('habits')
          await hideWindow()
        },
      })
    }

    for (const f of folders) {
      if (!matches(f.label, f.absPath)) continue
      hits.push({
        id: `folder-${f.id}`,
        label: f.label,
        meta: `PC Folder · ${f.absPath}`,
        icon: FolderOpen,
        accent: 'var(--orchid)',
        run: async () => {
          await phourApi.navigateInMain('files')
          await hideWindow()
        },
      })
    }

    return hits.slice(0, 18)
  }, [intent, notes, tasks, habits, folders, hideWindow])

  useEffect(() => {
    setSelectedIdx(0)
  }, [input, tab])

  useEffect(() => {
    const active = listRef.current?.querySelector(`[data-cap-idx="${selectedIdx}"]`) as
      | HTMLElement
      | null
    active?.scrollIntoView({ block: 'nearest' })
  }, [selectedIdx])

  const executeIntent = async () => {
    if (intent.kind === 'task') {
      if (!intent.title) return
      await phourApi.createTask({
        title: intent.title,
        priority: intent.priority,
        dueDate: intent.dueDate ?? undefined,
        dueTime: intent.dueTime ?? undefined,
        recurrence: intent.recurrence ?? undefined,
      })
      await refreshData()
      flashAndHide(`Task added: ${intent.title}`)
      return
    }

    if (intent.kind === 'daily-note') {
      if (!intent.text) return
      await phourApi.appendToDailyNote(intent.text)
      await refreshData()
      flashAndHide('Appended to today’s Daily Note')
      return
    }

    if (intent.kind === 'sticky') {
      await phourApi.createQuickSticky(intent.title, intent.content)
      flashAndHide('Sticky Note popped out')
      return
    }

    if (intent.kind === 'focus') {
      await phourApi.launchFocusInMain(intent.minutes)
      flashAndHide(`Started ${intent.minutes}m Focus session`)
      return
    }

    if (intent.kind === 'snippet') {
      const target = matchedSnippets[selectedIdx] ?? matchedSnippets[0]
      if (target) await copySnippet(target)
      return
    }

    const hit = searchHits[selectedIdx]
    if (hit) {
      await hit.run()
    }
  }

  const handleAddSnippet = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanTrigger = newTrigger.trim().replace(/^;/, '').toLowerCase()
    if (!cleanTrigger || !newBody.trim()) return
    const next: LocalSnippet[] = [
      {
        id: crypto.randomUUID(),
        trigger: cleanTrigger,
        title: newTitle.trim() || `;${cleanTrigger}`,
        body: newBody.trim(),
      },
      ...snippets,
    ]
    setSnippets(next)
    saveLocalSnippets(next)
    setNewTrigger('')
    setNewTitle('')
    setNewBody('')
    setFeedback(`Saved snippet ;${cleanTrigger}`)
    window.setTimeout(() => setFeedback(null), 1600)
  }

  const handleDeleteSnippet = (id: string) => {
    const next = snippets.filter((s) => s.id !== id)
    setSnippets(next)
    saveLocalSnippets(next)
  }

  const modeBadge =
    intent.kind === 'task'
      ? { label: 'Task', color: 'var(--cyan)' }
      : intent.kind === 'daily-note'
        ? { label: 'Daily Note', color: 'var(--emerald)' }
        : intent.kind === 'sticky'
          ? { label: 'Sticky', color: 'var(--amber)' }
          : intent.kind === 'focus'
            ? { label: `Focus ${intent.minutes}m`, color: '#60a5fa' }
            : intent.kind === 'snippet'
              ? { label: 'Snippets', color: 'var(--orchid)' }
              : { label: 'Quick Capture', color: 'var(--accent)' }

  const activeListLen =
    intent.kind === 'snippet' ? matchedSnippets.length : intent.kind === 'search' ? searchHits.length : 0

  return (
    <div className="surface-shell capture-shell">
      {/* Compact Drag Bar + Mode Switch */}
      <header className="capture-top">
        <div
          data-tauri-drag-region
          style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, height: '100%', cursor: 'grab' }}
        >
          <Zap size={13} style={{ color: modeBadge.color, flexShrink: 0 }} />
          <span style={{ fontSize: 12, fontWeight: 600, color: modeBadge.color }}>
            {modeBadge.label}
          </span>
          {feedback && (
            <span className="capture-feedback">
              <Check size={11} />
              <span>{feedback}</span>
            </span>
          )}
        </div>

        <div className="segmented" style={{ padding: 2 }}>
          <button
            type="button"
            className={tab === 'launcher' ? 'active' : ''}
            style={{ height: 22, padding: '0 8px', fontSize: 11 }}
            onClick={() => {
              setTab('launcher')
              window.setTimeout(() => inputRef.current?.focus(), 20)
            }}
          >
            Capture
          </button>
          <button
            type="button"
            className={tab === 'snippets' ? 'active' : ''}
            style={{ height: 22, padding: '0 8px', fontSize: 11 }}
            onClick={() => setTab('snippets')}
          >
            Snippets ({snippets.length})
          </button>
          <button
            type="button"
            className={tab === 'clipboard' ? 'active' : ''}
            style={{ height: 22, padding: '0 8px', fontSize: 11 }}
            onClick={() => setTab('clipboard')}
          >
            Clipboard ({clipHistory.length})
          </button>
        </div>

        <button
          type="button"
          className="win-btn close"
          style={{ width: 24, height: 24, marginLeft: 4 }}
          onClick={() => void hideWindow()}
          title="Hide Quick Capture (Esc)"
          aria-label="Hide Quick Capture"
        >
          <X size={13} />
        </button>
      </header>

      {tab === 'clipboard' ? (
        <div className="capture-body" style={{ padding: '12px 14px', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              100% local opt-in clipboard ring (max 25 items · never uploaded)
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                try {
                  const text = (await navigator.clipboard.readText()).trim()
                  if (!text) return
                  const next = [
                    { id: crypto.randomUUID(), text, savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
                    ...clipHistory.filter((c) => c.text !== text),
                  ].slice(0, 25)
                  setClipHistory(next)
                  localStorage.setItem('phour_local_clipboard_v1', JSON.stringify(next))
                  setFeedback('Saved current clipboard')
                  window.setTimeout(() => setFeedback(null), 1500)
                } catch {
                  setFeedback('Clipboard access unavailable')
                  window.setTimeout(() => setFeedback(null), 1500)
                }
              }}
            >
              <Plus size={12} />
              <span>Save Clipboard</span>
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto', flex: 1 }}>
            {clipHistory.map((clip) => (
              <div key={clip.id} className="row-item" style={{ padding: '7px 10px' }}>
                <button
                  type="button"
                  style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', padding: 0 }}
                  onClick={() => {
                    void navigator.clipboard?.writeText(clip.text)
                    flashAndHide('Copied from clipboard history')
                  }}
                >
                  <div className="row-title" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {clip.text}
                  </div>
                  <div className="row-meta" style={{ fontSize: 10.5 }}>Saved {clip.savedAt}</div>
                </button>
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 22, height: 22 }}
                  aria-label="Remove clip"
                  onClick={() => {
                    const next = clipHistory.filter((c) => c.id !== clip.id)
                    setClipHistory(next)
                    localStorage.setItem('phour_local_clipboard_v1', JSON.stringify(next))
                  }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
            {clipHistory.length === 0 && (
              <div className="empty-state" style={{ padding: 20 }}>
                Click <strong>Save Clipboard</strong> whenever you want to keep a copied snippet locally.
              </div>
            )}
          </div>
        </div>
      ) : tab === 'snippets' ? (
        <div className="capture-body" style={{ padding: '12px 14px', gap: 10 }}>
          <form onSubmit={handleAddSnippet} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: 6 }}>
              <input
                className="input"
                style={{ height: 30, fontSize: 12 }}
                placeholder=";trigger"
                value={newTrigger}
                onChange={(e) => setNewTrigger(e.target.value)}
              />
              <input
                className="input"
                style={{ height: 30, fontSize: 12 }}
                placeholder="Snippet title (e.g., Standup template)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm" style={{ height: 30 }}>
                <Plus size={13} />
                <span>Add</span>
              </button>
            </div>
            <textarea
              className="textarea"
              rows={2}
              style={{ fontSize: 12, padding: '6px 10px', resize: 'none' }}
              placeholder="Snippet text to copy locally (never uploaded)..."
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
            />
          </form>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {snippets.map((snip) => (
              <div key={snip.id} className="capture-snippet-row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="pill mono" style={{ fontSize: 10.5, color: 'var(--orchid)' }}>
                      ;{snip.trigger}
                    </span>
                    <strong style={{ fontSize: 12.5 }}>{snip.title}</strong>
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-muted)',
                      marginTop: 2,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {snip.body.replace(/\n/g, ' ↵ ')}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, padding: '0 8px' }}
                  onClick={() => void copySnippet(snip)}
                  title="Copy snippet to clipboard"
                >
                  <Copy size={12} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  className="win-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => handleDeleteSnippet(snip.id)}
                  aria-label={`Delete snippet ${snip.trigger}`}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Primary Command Input */}
          <div className="capture-input-row">
            <Search size={16} style={{ color: modeBadge.color, flexShrink: 0 }} />
            <input
              ref={inputRef}
              autoFocus
              className="capture-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type t task, n daily note, s sticky, f 25, ;snippet, or search..."
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  void hideWindow()
                } else if (e.key === 'ArrowDown' && activeListLen > 0) {
                  e.preventDefault()
                  setSelectedIdx((i) => Math.min(activeListLen - 1, i + 1))
                } else if (e.key === 'ArrowUp' && activeListLen > 0) {
                  e.preventDefault()
                  setSelectedIdx((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  void executeIntent()
                }
              }}
            />
            {input && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ height: 26, fontSize: 11.5 }}
                onClick={() => void executeIntent()}
              >
                Run ↵
              </button>
            )}
          </div>

          {/* Live Parsed Intent Preview or Search Results */}
          <div ref={listRef} className="capture-body">
            {intent.kind === 'task' && (
              <div className="capture-preview-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckSquare size={15} style={{ color: 'var(--cyan)', flexShrink: 0 }} />
                  <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                    {intent.title || 'Type your task title...'}
                  </strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <span className={`pill pill-${intent.priority}`}>{intent.priority} priority</span>
                  {intent.dueLabel && (
                    <span className="pill" style={{ color: 'var(--cyan)', borderColor: 'rgba(34,211,238,0.35)' }}>
                      Due: {intent.dueLabel}
                    </span>
                  )}
                  {intent.dueTime && (
                    <span className="pill" style={{ color: 'var(--accent)' }}>
                      At {intent.dueTime}
                    </span>
                  )}
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
                    Enter ↵ to save locally
                  </span>
                </div>
              </div>
            )}

            {intent.kind === 'daily-note' && (
              <div className="capture-preview-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CalendarDays size={15} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
                  <strong style={{ fontSize: 13.5 }}>Append to Today’s Daily Note</strong>
                </div>
                <p style={{ margin: '7px 0 0', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  &ldquo;{intent.text}&rdquo;
                </p>
              </div>
            )}

            {intent.kind === 'sticky' && (
              <div className="capture-preview-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StickyNote size={15} style={{ color: 'var(--amber)', flexShrink: 0 }} />
                  <strong style={{ fontSize: 13.5 }}>Pop out Floating Sticky Note</strong>
                </div>
                <p style={{ margin: '7px 0 0', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {intent.content}
                </p>
              </div>
            )}

            {intent.kind === 'focus' && (
              <div className="capture-preview-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={15} style={{ color: '#60a5fa', flexShrink: 0 }} />
                  <strong style={{ fontSize: 13.5 }}>
                    Start {intent.minutes}-minute Focus Runway session
                  </strong>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                  Opens Phour and begins a {intent.minutes}m deep work block immediately.
                </p>
              </div>
            )}

            {intent.kind === 'snippet' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {matchedSnippets.map((snip, idx) => (
                  <button
                    key={snip.id}
                    data-cap-idx={idx}
                    type="button"
                    className={`capture-hit ${idx === selectedIdx ? 'selected' : ''}`}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => void copySnippet(snip)}
                  >
                    <Sparkles size={13} style={{ color: 'var(--orchid)', flexShrink: 0 }} />
                    <span className="pill mono" style={{ fontSize: 10.5, color: 'var(--orchid)' }}>
                      ;{snip.trigger}
                    </span>
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{snip.title}</span>
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: 200,
                      }}
                    >
                      Copy ↵
                    </span>
                  </button>
                ))}
                {matchedSnippets.length === 0 && (
                  <div className="empty-state" style={{ border: 'none' }}>
                    No matching snippet. Open the Snippets tab to create one.
                  </div>
                )}
              </div>
            )}

            {intent.kind === 'search' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {searchHits.map((hit, idx) => {
                  const Icon = hit.icon
                  return (
                    <button
                      key={hit.id}
                      data-cap-idx={idx}
                      type="button"
                      className={`capture-hit ${idx === selectedIdx ? 'selected' : ''}`}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => void hit.run()}
                    >
                      <Icon size={14} style={{ color: hit.accent, flexShrink: 0 }} />
                      <span
                        style={{
                          fontWeight: 500,
                          fontSize: 13,
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          flex: 1,
                        }}
                      >
                        {hit.label}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                        {hit.meta}
                      </span>
                    </button>
                  )
                })}
                {searchHits.length === 0 && (
                  <div className="empty-state" style={{ border: 'none' }}>
                    No matches for &ldquo;{intent.query}&rdquo; — prefix with <span className="mono">t </span>,{' '}
                    <span className="mono">n </span>, or <span className="mono">s </span> to capture.
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Subtle Prefix Guide Footer */}
      <footer className="capture-footer">
        <span><kbd>t</kbd> Task</span>
        <span><kbd>n</kbd> Daily</span>
        <span><kbd>s</kbd> Sticky</span>
        <span><kbd>f 25</kbd> Focus</span>
        <span><kbd>;</kbd> Snippet</span>
        <span style={{ marginLeft: 'auto' }}><kbd>Esc</kbd> Hide</span>
      </footer>
    </div>
  )
}
