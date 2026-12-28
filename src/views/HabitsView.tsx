import { CalendarDays, Check, ChevronDown, ChevronUp, Flame, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { lastNDates, todayIso } from '@/lib/theme'
import type { Habit, Profile } from '@/types/phour'

interface HabitsViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  habits: Habit[]
  onCreateHabit: (title: string, frequency: Habit['frequency']) => void
  onToggleDate: (habitId: string, dateIso: string) => void
  onDeleteHabit: (habitId: string) => void
}

export function HabitsView({
  profile,
  customCoverUrl,
  habits,
  onCreateHabit,
  onToggleDate,
  onDeleteHabit,
}: HabitsViewProps) {
  const [title, setTitle] = useState('')
  const [frequency, setFrequency] = useState<Habit['frequency']>('daily')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Habit | null>(null)

  const days = lastNDates(7)
  const monthDays = lastNDates(28)
  const today = todayIso()

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onCreateHabit(title.trim(), frequency)
    setTitle('')
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Habits"
        subtitle="Weekly consistency & 28-day heatmap · zero streak guilt"
        actions={
          <span className="pill" style={{ fontWeight: 600 }}>
            {habits.filter((h) => h.completedDates.includes(today)).length} / {habits.length} today
          </span>
        }
      />

      <form
        onSubmit={handleAdd}
        className="card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 130px auto',
          gap: 8,
          padding: 12,
        }}
      >
        <input
          className="input"
          placeholder="Add a daily or weekly habit..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          className="select"
          value={frequency}
          onChange={(e) => setFrequency(e.target.value as Habit['frequency'])}
        >
          <option value="daily">Daily</option>
          <option value="weekdays">Weekdays (5×/wk)</option>
          <option value="5x_week">5× / week</option>
          <option value="3x_week">3× / week</option>
          <option value="weekly">1× / week</option>
        </select>
        <button type="submit" className="btn btn-primary">
          <Plus size={14} />
          <span>Add habit</span>
        </button>
      </form>

      <div className="stack" style={{ gap: 10 }}>
        {habits.map((habit) => {
          const isExpanded = expandedId === habit.id
          const weeklyHits = days.filter((d) => habit.completedDates.includes(d)).length
          const weeklyTarget =
            habit.frequency === '3x_week'
              ? 3
              : habit.frequency === '5x_week' || habit.frequency === 'weekdays'
                ? 5
                : habit.frequency === 'weekly'
                  ? 1
                  : 7
          const freqLabel =
            habit.frequency === '3x_week'
              ? '3× / week'
              : habit.frequency === '5x_week'
                ? '5× / week'
                : habit.frequency
          const targetMet = weeklyHits >= weeklyTarget
          return (
            <div key={habit.id} className="card" style={{ padding: '14px 16px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 180 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{habit.title}</div>
                  <div className="row-meta" style={{ marginTop: 4 }}>
                    <span style={{ textTransform: 'capitalize' }}>{freqLabel}</span>
                    <span>·</span>
                    <span
                      className="mono"
                      style={{
                        color: targetMet ? 'var(--emerald)' : 'var(--text-secondary)',
                        fontWeight: targetMet ? 600 : 400,
                      }}
                    >
                      {weeklyHits}/{weeklyTarget} wk
                    </span>
                    <span>·</span>
                    <span style={{ color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Flame size={12} />
                      <strong style={{ fontFamily: 'var(--font-pixel)', fontSize: 12 }}>
                        {habit.streak}d
                      </strong>
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  {days.map((d) => {
                    const checked = habit.completedDates.includes(d)
                    const label = new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: 'short',
                    })
                    const isToday = d === today
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onToggleDate(habit.id, d)}
                        title={d}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 5,
                          padding: '6px 8px',
                          borderRadius: 9,
                          border: `1px solid ${
                            checked
                              ? 'var(--accent)'
                              : isToday
                                ? 'var(--border-strong)'
                                : 'var(--border-subtle)'
                          }`,
                          background: checked ? 'var(--accent-soft)' : 'var(--bg-app)',
                          cursor: 'pointer',
                          minWidth: 42,
                        }}
                      >
                        <span style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--text-muted)' }}>
                          {label}
                        </span>
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 99,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: checked ? 'var(--accent)' : 'transparent',
                            border: checked ? 'none' : '1.5px solid var(--border-strong)',
                            color: '#fff',
                          }}
                        >
                          {checked && <Check size={11} strokeWidth={2.5} />}
                        </span>
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setExpandedId(isExpanded ? null : habit.id)}
                    title="Expand 28-day calendar"
                    style={{ marginLeft: 4, padding: '0 8px' }}
                  >
                    <CalendarDays size={13} />
                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPendingDelete(habit)}
                    aria-label="Delete habit"
                    style={{ padding: '0 7px', color: 'var(--text-muted)' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--text-muted)', marginBottom: 8 }}>
                    Last 28 days — click any day to toggle
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(14, minmax(0, 1fr))', gap: 6 }}>
                    {monthDays.map((d) => {
                      const checked = habit.completedDates.includes(d)
                      const dayNum = d.slice(8)
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onToggleDate(habit.id, d)}
                          title={d}
                          style={{
                            height: 30,
                            borderRadius: 7,
                            border: `1px solid ${checked ? 'var(--accent)' : d === today ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                            background: checked ? 'var(--accent)' : 'var(--bg-app)',
                            color: checked ? '#ffffff' : 'var(--text-secondary)',
                            fontSize: 11.5,
                            fontWeight: 500,
                            fontVariantNumeric: 'tabular-nums',
                            cursor: 'pointer',
                          }}
                        >
                          {dayNum}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )
        })}

        {habits.length === 0 && (
          <div className="empty-state">No habits yet. Start with one small daily ritual above.</div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete habit "${pendingDelete?.title ?? ''}"?`}
        description="This removes the habit and its local check-in history from this workspace."
        confirmLabel="Delete habit"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return
          const id = pendingDelete.id
          setPendingDelete(null)
          onDeleteHabit(id)
        }}
      />
    </div>
  )
}
