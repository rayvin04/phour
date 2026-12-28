import { ArrowRight, BarChart3, CalendarRange, Check, CheckCircle2, Flame, MoonStar, Palette, Play, Plus, Timer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CalmAnalyticsCard } from '@/components/CalmAnalyticsCard'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { todayIso } from '@/lib/theme'
import type { FocusSession, Habit, NavSection, Profile, Task } from '@/types/phour'

interface HomeViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  tasks: Task[]
  habits: Habit[]
  sessions: FocusSession[]
  focusRunning: boolean
  focusSecondsLeft: number
  focusMinutes: number
  onToggleTask: (task: Task) => void
  onQuickAddTask: (title: string) => void
  onToggleHabitToday: (habit: Habit) => void
  onNavigate: (section: NavSection) => void
  onLaunchFocus: (minutes: number) => void
  onOpenCoverModal: () => void
  onOpenEveningReview?: () => void
  onOpenWeeklyReview?: () => void
}

export function HomeView({
  profile,
  customCoverUrl,
  tasks,
  habits,
  sessions,
  focusRunning,
  focusSecondsLeft,
  focusMinutes,
  onToggleTask,
  onQuickAddTask,
  onToggleHabitToday,
  onNavigate,
  onLaunchFocus,
  onOpenCoverModal,
  onOpenEveningReview,
  onOpenWeeklyReview,
}: HomeViewProps) {
  const [quickTitle, setQuickTitle] = useState('')
  const [focusPreset, setFocusPreset] = useState(25)
  const [showAnalytics, setShowAnalytics] = useState(false)
  const [nowTick, setNowTick] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const profileName = profile?.name ?? 'Personal'

  const nowDate = new Date(nowTick)
  const today = todayIso()
  const activeTasks = tasks.filter((t) => !t.archived)
  const openCount = activeTasks.filter((t) => !t.completed).length
  const doneCount = activeTasks.filter((t) => t.completed).length
  const totalCount = activeTasks.length
  const pct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100)

  // Local Weekly Insights (last 7 days, computed offline from SQLite rows)
  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000
  const weeklyDoneTasks = tasks.filter((t) => {
    if (!t.completed) return false
    const stamp = t.completedAt || t.updatedAt
    const ms = Date.parse(stamp)
    return Number.isFinite(ms) ? ms >= weekAgoMs : false
  }).length
  const weeklyFocusMins = Math.round(
    sessions
      .filter((s) => {
        const ms = Date.parse(s.startedAt)
        return Number.isFinite(ms) ? ms >= weekAgoMs : true
      })
      .reduce((acc, s) => acc + s.duration, 0) / 60,
  )
  const bestStreak = habits.reduce((max, h) => Math.max(max, h.streak), 0)

  const hour = nowDate.getHours()
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const weekday = nowDate.toLocaleDateString(undefined, {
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
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title={greeting}
        subtitle={`${weekday} · ${profileName} (offline local vault)`}
        actions={
          <>
            {onOpenEveningReview && (
              <button
                type="button"
                className="btn btn-sm hero-btn"
                onClick={onOpenEveningReview}
              >
                <MoonStar size={13} />
                <span>Review</span>
              </button>
            )}
            {onOpenWeeklyReview && (
              <button
                type="button"
                className="btn btn-sm hero-btn"
                onClick={onOpenWeeklyReview}
                title="Weekly Review: 7-day summary & Markdown vault note"
              >
                <CalendarRange size={13} />
                <span>Weekly</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm hero-btn"
              onClick={() => setShowAnalytics((v) => !v)}
              style={showAnalytics ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}
            >
              <BarChart3 size={13} />
              <span>Insights</span>
            </button>
            <button
              type="button"
              className="btn btn-sm hero-btn"
              onClick={onOpenCoverModal}
            >
              <Palette size={13} />
              <span>Cover</span>
            </button>
            <button
              type="button"
              className="btn btn-sm hero-btn"
              onClick={() => onNavigate('notes')}
            >
              <span>Open Vault</span>
              <ArrowRight size={13} />
            </button>
          </>
        }
      />

      {/* Local Weekly Insights Strip */}
      <div className="insights-strip">
        <div className="insight-cell">
          <div className="stat-tile-label">
            <CheckCircle2 size={13} style={{ color: 'var(--emerald)' }} />
            <span>Completed this week</span>
          </div>
          <div className="insight-val" style={{ color: 'var(--emerald)' }}>
            {weeklyDoneTasks}
          </div>
        </div>
        <div className="insight-cell">
          <div className="stat-tile-label">
            <Timer size={13} style={{ color: 'var(--cyan)' }} />
            <span>Focus minutes</span>
          </div>
          <div className="insight-val" style={{ color: 'var(--cyan)' }}>
            {weeklyFocusMins}
          </div>
        </div>
        <div className="insight-cell">
          <div className="stat-tile-label">
            <Flame size={13} style={{ color: 'var(--amber)' }} />
            <span>Best habit streak</span>
          </div>
          <div className="insight-val" style={{ color: 'var(--amber)' }}>
            {bestStreak}d
          </div>
        </div>
      </div>

      {showAnalytics && (
        <CalmAnalyticsCard tasks={tasks} habits={habits} sessions={sessions} />
      )}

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
                {focusRunning
                  ? `${String(Math.floor(focusSecondsLeft / 60)).padStart(2, '0')}:${String(focusSecondsLeft % 60).padStart(2, '0')}`
                  : `${String(focusPreset).padStart(2, '0')}:00`}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {focusRunning ? `${focusMinutes}m block in progress` : 'deep work block'}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 14 }}>
              {[15, 25, 45].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className="btn btn-sm"
                  disabled={focusRunning}
                  onClick={() => setFocusPreset(mins)}
                  style={{
                    opacity: focusRunning ? 0.55 : 1,
                    ...((focusRunning ? focusMinutes === mins : focusPreset === mins)
                      ? {
                          borderColor: 'var(--accent)',
                          background: 'var(--accent-soft)',
                          color: 'var(--text-primary)',
                        }
                      : {}),
                  }}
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
              <span>{focusRunning ? 'In focus · Open timer' : 'Start focus'}</span>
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
