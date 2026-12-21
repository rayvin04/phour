import { Check, Flame, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { lastNDates, todayIso } from '@/lib/theme'
import type { Habit } from '@/types/phour'

interface HabitsViewProps {
  habits: Habit[]
  onCreateHabit: (title: string, frequency: Habit['frequency']) => void
  onToggleDate: (habitId: string, dateIso: string) => void
  onDeleteHabit: (habitId: string) => void
}

export function HabitsView({
  habits,
  onCreateHabit,
  onToggleDate,
  onDeleteHabit,
}: HabitsViewProps) {
  const [title, setTitle] = useState('')
  const [frequency, setFrequency] = useState<Habit['frequency']>('daily')

  const days = lastNDates(7)
  const today = todayIso()

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onCreateHabit(title.trim(), frequency)
    setTitle('')
  }

  return (
    <div className="workspace-inner">
      <div className="hero-banner">
        <div>
          <h1 className="pixel-heading">Habits</h1>
          <p className="banner-sub">Weekly consistency, zero streak guilt</p>
        </div>
        <span className="pill">
          {habits.filter((h) => h.completedDates.includes(today)).length} / {habits.length} today
        </span>
      </div>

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
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Weekly</option>
        </select>
        <button type="submit" className="btn btn-primary">
          <Plus size={14} />
          <span>Add habit</span>
        </button>
      </form>

      <div className="stack" style={{ gap: 10 }}>
        {habits.map((habit) => (
          <div
            key={habit.id}
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              padding: '14px 16px',
            }}
          >
            <div style={{ minWidth: 180 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{habit.title}</div>
              <div className="row-meta" style={{ marginTop: 4 }}>
                <span style={{ textTransform: 'capitalize' }}>{habit.frequency}</span>
                <span>·</span>
                <span style={{ color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Flame size={12} />
                  <strong style={{ fontFamily: 'var(--font-pixel)', fontSize: 13 }}>
                    {habit.streak}d
                  </strong>
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                    <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{label}</span>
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
                onClick={() => onDeleteHabit(habit.id)}
                aria-label="Delete habit"
                style={{ marginLeft: 4, padding: '0 7px', color: 'var(--text-muted)' }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}

        {habits.length === 0 && (
          <div className="empty-state">No habits yet. Start with one small daily ritual above.</div>
        )}
      </div>
    </div>
  )
}
