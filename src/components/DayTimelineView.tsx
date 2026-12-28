import { Check, ChevronLeft, ChevronRight, Clock, Play, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toLocalIsoDate } from '@/lib/note-templates'
import { todayIso } from '@/lib/theme'
import type { Task, UpdateTaskInput } from '@/types/phour'

interface DayTimelineViewProps {
  tasks: Task[]
  onToggleTask: (task: Task) => void
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>
  onOpenTask: (task: Task) => void
  onFocusTask?: (taskId: string) => void
}

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6) // 06:00 to 23:00

function formatHourLabel(h: number): string {
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:00 ${period}`
}

function padHour(h: number): string {
  return `${String(h).padStart(2, '0')}:00`
}

function parseHourFromTime(dueTime?: string | null): number | null {
  if (!dueTime) return null
  const m = dueTime.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  if (Number.isNaN(h) || h < 0 || h > 23) return null
  return h
}

export function DayTimelineView({
  tasks,
  onToggleTask,
  onUpdateTask,
  onOpenTask,
  onFocusTask,
}: DayTimelineViewProps) {
  const today = todayIso()
  const [selectedDate, setSelectedDate] = useState(today)
  const [dragTaskId, setDragTaskId] = useState<string | null>(null)
  const [hoverHour, setHoverHour] = useState<number | null>(null)

  const stepDate = (deltaDays: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number)
    const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays)
    setSelectedDate(toLocalIsoDate(dt))
  }

  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks])

  const scheduledByHour = useMemo(() => {
    const map = new Map<number, Task[]>()
    for (const t of activeTasks) {
      if (t.dueDate !== selectedDate) continue
      const hr = parseHourFromTime(t.dueTime)
      if (hr === null) continue
      const clamped = Math.max(6, Math.min(23, hr))
      const list = map.get(clamped) ?? []
      list.push(t)
      map.set(clamped, list)
    }
    return map
  }, [activeTasks, selectedDate])

  const unscheduled = useMemo(
    () =>
      activeTasks
        .filter((t) => !t.completed && (!t.dueTime || (t.dueDate && t.dueDate !== selectedDate && !t.dueTime)))
        .filter((t) => !t.dueDate || t.dueDate === selectedDate || t.dueDate < today)
        .slice(0, 24),
    [activeTasks, selectedDate, today],
  )

  const now = new Date()
  const currentHour = now.getHours()
  const currentMinPct = Math.round((now.getMinutes() / 60) * 100)
  const isToday = selectedDate === today

  const scheduleAtHour = async (taskId: string, hour: number) => {
    await onUpdateTask({
      id: taskId,
      dueDate: selectedDate,
      dueTime: padHour(hour),
    })
  }

  const unscheduleTask = async (taskId: string) => {
    await onUpdateTask({
      id: taskId,
      dueTime: '',
    })
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '260px minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
      {/* Left: Unscheduled Tasks */}
      <div className="card stack" style={{ gap: 10, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 className="card-title" style={{ margin: 0, fontSize: 13 }}>
            <Clock size={14} style={{ color: 'var(--cyan)' }} />
            <span>Unscheduled ({unscheduled.length})</span>
          </h3>
        </div>
        <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Drag any task onto an hour block, or pick a time slot to time-block your day.
        </p>

        {unscheduled.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '12px 0' }}>
            All open tasks for this day are scheduled.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 540, overflowY: 'auto' }}>
            {unscheduled.map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={() => setDragTaskId(t.id)}
                onDragEnd={() => {
                  setDragTaskId(null)
                  setHoverHour(null)
                }}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  cursor: 'grab',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => onOpenTask(t)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      textAlign: 'left',
                      color: 'var(--text-primary)',
                      fontSize: 12.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {t.title}
                  </button>
                  <span className={`pill pill-${t.priority}`} style={{ fontSize: 10 }}>
                    {t.priority}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    className="select"
                    aria-label={`Schedule ${t.title}`}
                    defaultValue=""
                    onChange={(e) => {
                      const val = Number(e.target.value)
                      if (!Number.isNaN(val) && e.target.value !== '') {
                        void scheduleAtHour(t.id, val)
                        e.target.value = ''
                      }
                    }}
                    style={{ height: 24, fontSize: 11, padding: '0 6px', flex: 1 }}
                  >
                    <option value="">Assign hour…</option>
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {formatHourLabel(h)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: Hourly Day Schedule */}
      <div className="card stack" style={{ gap: 10, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-sm" style={{ padding: '0 7px' }} onClick={() => stepDate(-1)} aria-label="Previous day">
              <ChevronLeft size={14} />
            </button>
            <strong style={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
              {selectedDate === today ? `Today · ${selectedDate}` : selectedDate}
            </strong>
            <button type="button" className="btn btn-sm" style={{ padding: '0 7px' }} onClick={() => stepDate(1)} aria-label="Next day">
              <ChevronRight size={14} />
            </button>
            {!isToday && (
              <button type="button" className="btn btn-sm" onClick={() => setSelectedDate(today)}>
                Today
              </button>
            )}
          </div>
          <span className="pill" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {Array.from(scheduledByHour.values()).reduce((sum, arr) => sum + arr.length, 0)} time-blocked
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 580, overflowY: 'auto' }}>
          {HOURS.map((h) => {
            const slotTasks = scheduledByHour.get(h) ?? []
            const isHover = hoverHour === h
            const showNowLine = isToday && currentHour === h
            return (
              <div
                key={h}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (hoverHour !== h) setHoverHour(h)
                }}
                onDragLeave={() => {
                  if (hoverHour === h) setHoverHour(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setHoverHour(null)
                  if (dragTaskId) {
                    void scheduleAtHour(dragTaskId, h)
                    setDragTaskId(null)
                  }
                }}
                style={{
                  position: 'relative',
                  display: 'grid',
                  gridTemplateColumns: '74px minmax(0, 1fr)',
                  gap: 10,
                  minHeight: 46,
                  padding: '6px 8px',
                  borderRadius: 9,
                  border: `1px solid ${isHover ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  background: isHover ? 'var(--accent-soft)' : 'var(--bg-app)',
                  transition: 'background 140ms ease, border-color 140ms ease',
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    color: showNowLine ? 'var(--accent)' : 'var(--text-muted)',
                    fontWeight: showNowLine ? 700 : 500,
                    fontVariantNumeric: 'tabular-nums',
                    paddingTop: 2,
                  }}
                >
                  {formatHourLabel(h)}
                </span>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  {showNowLine && (
                    <div
                      style={{
                        position: 'absolute',
                        left: 76,
                        right: 10,
                        top: `${Math.max(10, Math.min(88, currentMinPct))}%`,
                        height: 2,
                        background: 'var(--accent)',
                        opacity: 0.75,
                        pointerEvents: 'none',
                        borderRadius: 99,
                      }}
                    />
                  )}
                  {slotTasks.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDragTaskId(t.id)}
                      onDragEnd={() => {
                        setDragTaskId(null)
                        setHoverHour(null)
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        cursor: 'grab',
                      }}
                    >
                      <button
                        type="button"
                        className={`check-btn ${t.completed ? 'checked' : ''}`}
                        onClick={() => onToggleTask(t)}
                        aria-label={t.completed ? 'Reopen task' : 'Complete task'}
                      >
                        {t.completed && <Check size={12} strokeWidth={2.5} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTask(t)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          className={`row-title ${t.completed ? 'done' : ''}`}
                          style={{ fontSize: 13 }}
                        >
                          {t.title}
                        </span>
                      </button>
                      <span className={`pill pill-${t.priority}`} style={{ fontSize: 10 }}>
                        {t.priority}
                      </span>
                      {onFocusTask && !t.completed && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: '0 7px' }}
                          title="Start Focus sprint on this block"
                          onClick={() => onFocusTask(t.id)}
                        >
                          <Play size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="win-btn"
                        style={{ width: 22, height: 22 }}
                        title="Remove time block"
                        aria-label={`Unschedule ${t.title}`}
                        onClick={() => void unscheduleTask(t.id)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
