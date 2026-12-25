import { ArrowRight, Check, Flame, MoonStar, Sparkles, X } from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { toLocalIsoDate } from '@/lib/note-templates'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { Habit, Task, UpdateTaskInput } from '@/types/phour'

interface EveningReviewModalProps {
  open: boolean
  tasks: Task[]
  habits: Habit[]
  onClose: () => void
  onToggleTask: (task: Task) => void
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>
  onToggleHabitToday: (habit: Habit) => void
  onSavedReview: (message: string) => void
}

export function EveningReviewModal({
  open,
  tasks,
  habits,
  onClose,
  onToggleTask,
  onUpdateTask,
  onToggleHabitToday,
  onSavedReview,
}: EveningReviewModalProps) {
  const [reflection, setReflection] = useState('')
  const [busy, setBusy] = useState(false)

  const today = todayIso()
  const tomorrow = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return toLocalIsoDate(d)
  }, [])

  const unfinishedToday = useMemo(
    () =>
      tasks.filter(
        (t) => !t.archived && !t.completed && (!t.dueDate || t.dueDate <= today),
      ),
    [tasks, today],
  )

  const completedTodayCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.archived &&
          t.completed &&
          (t.completedAt?.startsWith(today) || t.updatedAt.startsWith(today)),
      ).length,
    [tasks, today],
  )

  useEffect(() => {
    if (!open) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [open, onClose])

  if (!open) return null

  const rollAllToTomorrow = async () => {
    setBusy(true)
    try {
      for (const t of unfinishedToday) {
        await onUpdateTask({ id: t.id, dueDate: tomorrow })
      }
      onSavedReview(`Rolled ${unfinishedToday.length} task(s) cleanly to tomorrow`)
    } finally {
      setBusy(false)
    }
  }

  const finishReview = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (reflection.trim()) {
        await phourApi.appendToDailyNote(`Evening Review: ${reflection.trim()}`)
      }
      setReflection('')
      onSavedReview('Evening Review saved to your Daily Note')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Evening Review"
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
      <m.form
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void finishReview(e)}
        className="card stack"
        style={{
          width: 'min(560px, 100%)',
          maxHeight: '85vh',
          overflowY: 'auto',
          gap: 16,
          padding: 20,
          background: 'var(--bg-elevated)',
          boxShadow: 'var(--shadow-pop)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <MoonStar size={17} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Evening Review</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {completedTodayCount} task{completedTodayCount === 1 ? '' : 's'} finished today · wrap up calmly
              </div>
            </div>
          </div>
          <button type="button" className="win-btn" onClick={onClose} aria-label="Close evening review">
            <X size={15} />
          </button>
        </div>

        {/* Step 1: Unfinished Tasks */}
        <div className="stack" style={{ gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              1. Unfinished today &amp; overdue ({unfinishedToday.length})
            </span>
            {unfinishedToday.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void rollAllToTomorrow()}
              >
                <span>Move all to tomorrow</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>
          {unfinishedToday.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
              {unfinishedToday.map((t) => (
                <div key={t.id} className="row-item" style={{ padding: '7px 10px' }}>
                  <button
                    type="button"
                    className={`check-btn ${t.completed ? 'checked' : ''}`}
                    onClick={() => onToggleTask(t)}
                    aria-label={`Complete ${t.title}`}
                  >
                    {t.completed && <Check size={12} strokeWidth={2.5} />}
                  </button>
                  <span className="row-title" style={{ flex: 1, fontSize: 12.5 }}>{t.title}</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                    disabled={busy}
                    onClick={() => void onUpdateTask({ id: t.id, dueDate: tomorrow })}
                  >
                    Tomorrow
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state" style={{ padding: '12px 14px' }}>
              All clear for today.
            </div>
          )}
        </div>

        {/* Step 2: Habits Check-In */}
        {habits.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              2. Today’s habits ({habits.filter((h) => h.completedDates.includes(today)).length}/{habits.length})
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {habits.map((h) => {
                const done = h.completedDates.includes(today)
                return (
                  <button
                    key={h.id}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onToggleHabitToday(h)}
                    style={
                      done
                        ? {
                            borderColor: 'var(--emerald)',
                            background: 'rgba(52, 211, 153, 0.14)',
                            color: 'var(--text-primary)',
                          }
                        : undefined
                    }
                  >
                    {done ? <Check size={12} style={{ color: 'var(--emerald)' }} /> : <Flame size={12} style={{ color: 'var(--amber)' }} />}
                    <span>{h.title}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Step 3: 1-Line Daily Reflection */}
        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="evening-reflection" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
            3. One win or thought to save in today’s Daily Note
          </label>
          <input
            id="evening-reflection"
            className="input"
            placeholder="What went well today? (optional)"
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Skip
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
            <Sparkles size={13} />
            <span>Complete Review</span>
          </button>
        </div>
      </m.form>
    </div>
  )
}
