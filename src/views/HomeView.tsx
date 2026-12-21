import { ArrowRight, Check, Flame, Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { todayIso } from '@/lib/theme'
import type { Habit, NavSection, Task } from '@/types/phour'

interface HomeViewProps {
  profileName: string
  tasks: Task[]
  habits: Habit[]
  onToggleTask: (task: Task) => void
  onQuickAddTask: (title: string) => void
  onToggleHabitToday: (habit: Habit) => void
  onNavigate: (section: NavSection) => void
  onLaunchFocus: (minutes: number) => void
}

export function HomeView({
  profileName,
  tasks,
  habits,
  onToggleTask,
  onQuickAddTask,
  onToggleHabitToday,
  onNavigate,
  onLaunchFocus,
}: HomeViewProps) {
  const [quickTitle, setQuickTitle] = useState('')
  const [focusPreset, setFocusPreset] = useState(25)

  const today = todayIso()
  const activeTasks = tasks.filter((t) => !t.archived)
  const openCount = activeTasks.filter((t) => !t.completed).length
  const doneCount = activeTasks.filter((t) => t.completed).length
  const totalCount = activeTasks.length
  const pct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100)

  const hour = new Date().getHours()
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const weekday = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickTitle.trim()) return
    onQuickAddTask(quickTitle.trim())
    setQuickTitle('')
  }

  return (
    <div className="workspace-inner">
      <div className="hero-banner">
        <div>
          <h1 className="pixel-heading">{greeting}</h1>
          <p className="banner-sub">
            {weekday} · {profileName} (offline local vault)
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onNavigate('notes')}
        >
          <span>Open Vault</span>
          <ArrowRight size={13} />
        </button>
      </div>

      <div className="grid-home">
        {/* Left: Today's Tasks */}
        <div className="card stack" style={{ gap: 12 }}>
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">Today</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('tasks')}
            >
              All tasks
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '13px 16px',
              borderRadius: 12,
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {/* Circular SVG Progress Ring */}
            <div style={{ position: 'relative', width: 48, height: 48, flexShrink: 0 }}>
              <svg width="48" height="48" viewBox="0 0 48 48" style={{ transform: 'rotate(-90deg)' }}>
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="4.5"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 19}
                  strokeDashoffset={2 * Math.PI * 19 * (1 - pct / 100)}
                  style={{ transition: 'stroke-dashoffset 260ms ease' }}
                />
              </svg>
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10.5,
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--text-primary)',
                }}
              >
                {pct}%
              </span>
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 600,
                  marginBottom: 8,
                  color: 'var(--text-primary)',
                }}
              >
                {doneCount} / {totalCount} done
              </div>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'var(--border-subtle)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: 'var(--accent)',
                    transition: 'width 260ms ease',
                  }}
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 18,
                paddingLeft: 16,
                borderLeft: '1px solid var(--border-subtle)',
                flexShrink: 0,
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-pixel)',
                    fontSize: 20,
                    lineHeight: 1.1,
                    color: 'var(--cyan)',
                  }}
                >
                  {openCount}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  Open
                </div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-pixel)',
                    fontSize: 20,
                    lineHeight: 1.1,
                    color: 'var(--emerald)',
                  }}
                >
                  {doneCount}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  Done
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              placeholder="Quick add a task for today..."
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" aria-label="Add task">
              <Plus size={15} />
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activeTasks.slice(0, 6).map((task) => (
              <div key={task.id} className="row-item">
                <button
                  type="button"
                  className={`check-btn ${task.completed ? 'checked' : ''}`}
                  onClick={() => onToggleTask(task)}
                  aria-label={task.completed ? 'Mark open' : 'Mark complete'}
                >
                  {task.completed && <Check size={13} strokeWidth={2.5} />}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className={`row-title ${task.completed ? 'done' : ''}`}>
                    {task.title}
                  </div>
                </div>
                <span className={`pill pill-${task.priority}`}>{task.priority}</span>
              </div>
            ))}
            {activeTasks.length === 0 && (
              <div className="empty-state">No tasks yet. Add your first focus item above.</div>
            )}
          </div>
        </div>

        {/* Right: Focus Runway + Today's Habits */}
        <div className="stack">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Focus session</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Runway</span>
            </div>

            <div style={{ textAlign: 'center', padding: '10px 0 14px' }}>
              <div className="pixel-clock">
                {String(focusPreset).padStart(2, '0')}:00
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                deep work block
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 14 }}>
              {[15, 25, 45].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setFocusPreset(mins)}
                  style={
                    focusPreset === mins
                      ? {
                          borderColor: 'var(--accent)',
                          background: 'var(--accent-soft)',
                          color: 'var(--text-primary)',
                        }
                      : undefined
                  }
                >
                  {mins}m
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={() => onLaunchFocus(focusPreset)}
            >
              <Play size={14} />
              <span>Start focus</span>
            </button>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Habits</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                {habits.filter((h) => h.completedDates.includes(today)).length}/{habits.length}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {habits.map((habit) => {
                const doneToday = habit.completedDates.includes(today)
                return (
                  <div key={habit.id} className="row-item">
                    <button
                      type="button"
                      className={`check-btn round ${doneToday ? 'checked' : ''}`}
                      onClick={() => onToggleHabitToday(habit)}
                      aria-label={`Toggle ${habit.title}`}
                    >
                      {doneToday && <Check size={12} strokeWidth={2.5} />}
                    </button>
                    <span
                      className={`row-title ${doneToday ? 'done' : ''}`}
                      style={{ flex: 1 }}
                    >
                      {habit.title}
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 12,
                        color: 'var(--amber)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Flame size={13} />
                      {habit.streak}d
                    </span>
                  </div>
                )
              })}
              {habits.length === 0 && (
                <div className="empty-state">Add daily habits in the Habits tab.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
