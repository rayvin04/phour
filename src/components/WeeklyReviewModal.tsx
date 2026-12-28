import { CalendarRange, Check, Clock, Flame, FileText, Sparkles, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { toLocalIsoDate } from '@/lib/note-templates'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { FocusSession, Habit, NoteItem, Task } from '@/types/phour'

interface WeeklyReviewModalProps {
  open: boolean
  tasks: Task[]
  habits: Habit[]
  sessions: FocusSession[]
  notes: NoteItem[]
  onClose: () => void
  onSavedReview: (message: string) => void
}

function getIsoWeekLabel(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

export function WeeklyReviewModal({
  open,
  tasks,
  habits,
  sessions,
  notes,
  onClose,
  onSavedReview,
}: WeeklyReviewModalProps) {
  const [wins, setWins] = useState('')
  const [friction, setFriction] = useState('')
  const [nextPriorities, setNextPriorities] = useState('')
  const [busy, setBusy] = useState(false)

  const weekLabel = useMemo(() => getIsoWeekLabel(), [])
  const cutoffIso = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 6)
    return toLocalIsoDate(d)
  }, [])

  const stats = useMemo(() => {
    const completedTasks7d = tasks.filter(
      (t) => !t.archived && t.completed && (t.completedAt || t.updatedAt).slice(0, 10) >= cutoffIso,
    ).length
    const openHighPriority = tasks.filter((t) => !t.archived && !t.completed && t.priority === 'high')
    const focusMins7d = Math.round(
      sessions
        .filter((s) => (s.endedAt || s.startedAt).slice(0, 10) >= cutoffIso)
        .reduce((acc, s) => acc + s.duration, 0) / 60,
    )
    const habitCheckIns7d = habits.reduce(
      (acc, h) => acc + h.completedDates.filter((d) => d >= cutoffIso).length,
      0,
    )
    const notesTouched7d = notes.filter((n) => n.updatedAt.slice(0, 10) >= cutoffIso).length
    return {
      completedTasks7d,
      openHighPriority,
      focusMins7d,
      habitCheckIns7d,
      notesTouched7d,
    }
  }, [tasks, habits, sessions, notes, cutoffIso])

  useEffect(() => {
    if (!open) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [open, onClose])

  if (!open) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const today = todayIso()
      const md = [
        `# Weekly Review — ${weekLabel}`,
        '',
        `> Reviewed on ${today} · #weekly-review`,
        '',
        '## 7-Day Snapshot',
        `- **Tasks completed:** ${stats.completedTasks7d}`,
        `- **Deep focus:** ${stats.focusMins7d} min`,
        `- **Habit check-ins:** ${stats.habitCheckIns7d}`,
        `- **Notes updated:** ${stats.notesTouched7d}`,
        '',
        '## Biggest Wins',
        wins.trim() || '- ',
        '',
        '## What Slowed Me Down',
        friction.trim() || '- ',
        '',
        '## Top 3 Priorities for Next Week',
        nextPriorities.trim() || '- [ ] ',
        '',
      ].join('\n')

      await phourApi.createNote({
        title: `Weekly Review — ${weekLabel}`,
        content: md,
        extension: 'md',
        folder: 'Reviews',
      })
      setWins('')
      setFriction('')
      setNextPriorities('')
      onSavedReview(`Saved Weekly Review — ${weekLabel}.md in Reviews/`)
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Weekly Review"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 256,
        background: 'rgba(5, 8, 13, 0.68)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <m.form
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSave(e)}
        className="card stack"
        style={{
          width: 'min(600px, 100%)',
          maxHeight: '88vh',
          overflowY: 'auto',
          gap: 14,
          padding: 22,
          background: 'var(--bg-elevated)',
          boxShadow: 'var(--shadow-pop)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarRange size={17} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Weekly Review · {weekLabel}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Reflect on the last 7 days and save a clean Markdown summary to Reviews/
              </div>
            </div>
          </div>
          <button type="button" className="win-btn" onClick={onClose} aria-label="Close weekly review">
            <X size={15} />
          </button>
        </div>

        {/* 7-Day Metrics Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
          {[
            { label: 'Tasks Done', value: String(stats.completedTasks7d), icon: Check, color: 'var(--emerald)' },
            { label: 'Focus Min', value: `${stats.focusMins7d}m`, icon: Clock, color: 'var(--cyan)' },
            { label: 'Habits', value: String(stats.habitCheckIns7d), icon: Flame, color: 'var(--amber)' },
            { label: 'Notes', value: String(stats.notesTouched7d), icon: FileText, color: 'var(--accent)' },
          ].map((stat) => {
            const Icon = stat.icon
            return (
              <div
                key={stat.label}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'var(--text-muted)' }}>
                  <Icon size={12} style={{ color: stat.color }} />
                  <span>{stat.label}</span>
                </div>
                <strong style={{ fontSize: 17, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
                  {stat.value}
                </strong>
              </div>
            )
          })}
        </div>

        <label className="stack" style={{ gap: 5 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
            Biggest wins this week
          </span>
          <textarea
            className="input"
            rows={2}
            placeholder="Shipped a milestone, stayed consistent on habits..."
            value={wins}
            onChange={(e) => setWins(e.target.value)}
            style={{ resize: 'vertical', minHeight: 56 }}
          />
        </label>

        <label className="stack" style={{ gap: 5 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
            What slowed you down or felt noisy?
          </span>
          <textarea
            className="input"
            rows={2}
            placeholder="Too many context switches, unclear task scope..."
            value={friction}
            onChange={(e) => setFriction(e.target.value)}
            style={{ resize: 'vertical', minHeight: 56 }}
          />
        </label>

        <label className="stack" style={{ gap: 5 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
            Top 3 priorities for next week
          </span>
          <textarea
            className="input"
            rows={3}
            placeholder="- [ ] Finish core feature&#10;- [ ] Deep work block every morning"
            value={nextPriorities}
            onChange={(e) => setNextPriorities(e.target.value)}
            style={{ resize: 'vertical', minHeight: 72 }}
          />
        </label>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            <Sparkles size={13} />
            <span>{busy ? 'Saving…' : 'Save Weekly Review Note'}</span>
          </button>
        </div>
      </m.form>
    </div>
  )
}
