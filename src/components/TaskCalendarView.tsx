import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  Repeat,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toLocalIsoDate } from '@/lib/note-templates'
import { todayIso } from '@/lib/theme'
import type { FocusSession, Task, UpdateTaskInput } from '@/types/phour'

interface TaskCalendarViewProps {
  tasks: Task[]
  sessions: FocusSession[]
  onToggleTask: (task: Task) => void
  onSelectTask: (task: Task) => void
  onScheduleTask: (input: UpdateTaskInput) => Promise<void>
}

const HOURS = Array.from({ length: 15 }, (_, idx) => idx + 7) // 07:00 .. 21:00

function startOfWeekMonday(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
}

function formatHour(hour: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM'
  const h12 = hour % 12 === 0 ? 12 : hour % 12
  return `${h12} ${suffix}`
}

export function TaskCalendarView({
  tasks,
  sessions,
  onToggleTask,
  onSelectTask,
  onScheduleTask,
}: TaskCalendarViewProps) {
  const [calMode, setCalMode] = useState<'week' | 'month'>('week')
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date())
  const [dragTaskId, setDragTaskId] = useState<string | null>(null)
  const [dropSlotKey, setDropSlotKey] = useState<string | null>(null)

  const today = todayIso()
  const active = useMemo(() => tasks.filter((t) => !t.archived), [tasks])

  const focusMinutesByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of sessions) {
      const d = s.startedAt.slice(0, 10)
      map.set(d, (map.get(d) ?? 0) + Math.round(s.duration / 60))
    }
    return map
  }, [sessions])

  const weekDays = useMemo(() => {
    const mon = startOfWeekMonday(anchorDate)
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i)
      return {
        date: d,
        iso: toLocalIsoDate(d),
        weekday: d.toLocaleDateString(undefined, { weekday: 'short' }),
        dayNum: d.getDate(),
      }
    })
  }, [anchorDate])

  const monthCells = useMemo(() => {
    const first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
    const start = startOfWeekMonday(first)
    return Array.from({ length: 42 }, (_, i) => {
      const d = addDays(start, i)
      return {
        date: d,
        iso: toLocalIsoDate(d),
        inMonth: d.getMonth() === anchorDate.getMonth(),
        dayNum: d.getDate(),
      }
    })
  }, [anchorDate])

  const unscheduledTasks = useMemo(
    () => active.filter((t) => !t.completed && (!t.dueDate || !t.dueTime)),
    [active],
  )

  const stepRange = (dir: -1 | 1) => {
    setAnchorDate((prev) => {
      if (calMode === 'week') return addDays(prev, dir * 7)
      return new Date(prev.getFullYear(), prev.getMonth() + dir, 1)
    })
  }

  const handleDropToSlot = async (dateIso: string, hour?: number) => {
    const id = dragTaskId
    setDragTaskId(null)
    setDropSlotKey(null)
    if (!id) return
    const dueTime = hour !== undefined ? `${String(hour).padStart(2, '0')}:00` : undefined
    await onScheduleTask({
      id,
      dueDate: dateIso,
      ...(dueTime ? { dueTime } : {}),
    })
  }

  const headerTitle =
    calMode === 'week'
      ? `${weekDays[0].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekDays[6].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : anchorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return (
    <div className="stack" style={{ gap: 12 }}>
      {/* Calendar Header Bar */}
      <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CalendarIcon size={15} style={{ color: 'var(--accent)' }} />
          <strong style={{ fontSize: 14 }}>{headerTitle}</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 6 }}>
            <button type="button" className="btn btn-sm" style={{ padding: '0 7px' }} onClick={() => stepRange(-1)} aria-label="Previous period">
              <ChevronLeft size={14} />
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setAnchorDate(new Date())}>
              Today
            </button>
            <button type="button" className="btn btn-sm" style={{ padding: '0 7px' }} onClick={() => stepRange(1)} aria-label="Next period">
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="segmented">
          <button type="button" className={calMode === 'week' ? 'active' : ''} onClick={() => setCalMode('week')}>
            Week Time-Block
          </button>
          <button type="button" className={calMode === 'month' ? 'active' : ''} onClick={() => setCalMode('month')}>
            Month
          </button>
        </div>
      </div>

      {/* Draggable Unscheduled Tray */}
      {unscheduledTasks.length > 0 && (
        <div className="card" style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
            <span>DRAG ONTO ANY DAY OR HOUR SLOT TO TIME-BLOCK</span>
            <span className="pill">{unscheduledTasks.length} unscheduled</span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {unscheduledTasks.slice(0, 12).map((t) => (
              <div
                key={t.id}
                draggable
                onDragStart={() => setDragTaskId(t.id)}
                onDragEnd={() => {
                  setDragTaskId(null)
                  setDropSlotKey(null)
                }}
                onClick={() => onSelectTask(t)}
                className="cal-drag-chip"
                title="Drag to schedule on calendar · Click to edit"
              >
                <GripVertical size={11} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <span className={`cal-prio-dot prio-${t.priority}`} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 190 }}>
                  {t.title}
                </span>
                {t.recurrence && <Repeat size={10} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
              </div>
            ))}
          </div>
        </div>
      )}

      {calMode === 'week' ? (
        <div className="card cal-week-wrap">
          {/* Day Headers */}
          <div className="cal-week-grid cal-week-head">
            <div className="cal-hour-gutter" />
            {weekDays.map((day) => {
              const isToday = day.iso === today
              const focusMins = focusMinutesByDate.get(day.iso) ?? 0
              return (
                <div key={day.iso} className={`cal-day-header ${isToday ? 'today' : ''}`}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', color: isToday ? 'var(--accent)' : 'var(--text-muted)' }}>
                      {day.weekday}
                    </span>
                    {focusMins > 0 && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color: 'var(--cyan)', fontVariantNumeric: 'tabular-nums' }}>
                        <Clock size={9} />
                        {focusMins}m
                      </span>
                    )}
                  </div>
                  <div className="cal-day-num">{day.dayNum}</div>
                </div>
              )
            })}
          </div>

          {/* All-Day (Date set, no time set) Strip */}
          <div className="cal-week-grid cal-allday-row">
            <div className="cal-hour-gutter" style={{ fontSize: 10, color: 'var(--text-muted)', paddingTop: 6 }}>
              Anytime
            </div>
            {weekDays.map((day) => {
              const key = `allday:${day.iso}`
              const dayTasks = active.filter((t) => t.dueDate === day.iso && !t.dueTime)
              return (
                <div
                  key={day.iso}
                  className={`cal-slot ${dropSlotKey === key ? 'drop-over' : ''}`}
                  style={{ minHeight: 42, padding: 4, display: 'flex', flexDirection: 'column', gap: 3 }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDropSlotKey(key)
                  }}
                  onDragLeave={() => setDropSlotKey((cur) => (cur === key ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault()
                    void handleDropToSlot(day.iso)
                  }}
                >
                  {dayTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      draggable
                      onDragStart={() => setDragTaskId(t.id)}
                      onClick={() => onSelectTask(t)}
                      className={`cal-task-pill ${t.completed ? 'done' : ''} prio-${t.priority}`}
                    >
                      <span
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleTask(t)
                        }}
                        style={{ display: 'inline-flex', alignItems: 'center' }}
                      >
                        <Check size={10} style={{ opacity: t.completed ? 1 : 0.35 }} />
                      </span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {t.title}
                      </span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>

          {/* Hourly Time-Block Grid */}
          <div className="cal-week-scroll">
            {HOURS.map((hour) => (
              <div key={hour} className="cal-week-grid cal-hour-row">
                <div className="cal-hour-gutter">{formatHour(hour)}</div>
                {weekDays.map((day) => {
                  const key = `${day.iso}:${hour}`
                  const slotTasks = active.filter((t) => {
                    if (t.dueDate !== day.iso || !t.dueTime) return false
                    const h = Number(t.dueTime.split(':')[0])
                    return h === hour
                  })
                  return (
                    <div
                      key={day.iso}
                      className={`cal-slot ${dropSlotKey === key ? 'drop-over' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDropSlotKey(key)
                      }}
                      onDragLeave={() => setDropSlotKey((cur) => (cur === key ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault()
                        void handleDropToSlot(day.iso, hour)
                      }}
                    >
                      {slotTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          draggable
                          onDragStart={() => setDragTaskId(t.id)}
                          onClick={() => onSelectTask(t)}
                          className={`cal-task-pill ${t.completed ? 'done' : ''} prio-${t.priority}`}
                        >
                          <span style={{ fontSize: 10, opacity: 0.8, fontVariantNumeric: 'tabular-nums' }}>
                            {t.dueTime}
                          </span>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Month Overview Grid */
        <div className="card" style={{ padding: 12 }}>
          <div className="cal-month-grid cal-month-weekdays">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', padding: '4px 6px' }}>
                {d}
              </div>
            ))}
          </div>
          <div className="cal-month-grid">
            {monthCells.map((cell) => {
              const key = `month:${cell.iso}`
              const dayTasks = active.filter((t) => t.dueDate === cell.iso)
              const isToday = cell.iso === today
              return (
                <div
                  key={cell.iso}
                  className={`cal-month-cell ${!cell.inMonth ? 'outside' : ''} ${isToday ? 'today' : ''} ${dropSlotKey === key ? 'drop-over' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDropSlotKey(key)
                  }}
                  onDragLeave={() => setDropSlotKey((cur) => (cur === key ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault()
                    void handleDropToSlot(cell.iso)
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="cal-month-day">{cell.dayNum}</span>
                    {(focusMinutesByDate.get(cell.iso) ?? 0) > 0 && (
                      <span style={{ fontSize: 9.5, color: 'var(--cyan)', fontVariantNumeric: 'tabular-nums' }}>
                        {focusMinutesByDate.get(cell.iso)}m
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                    {dayTasks.slice(0, 3).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        draggable
                        onDragStart={() => setDragTaskId(t.id)}
                        onClick={() => onSelectTask(t)}
                        className={`cal-task-pill ${t.completed ? 'done' : ''} prio-${t.priority}`}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.title}
                        </span>
                      </button>
                    ))}
                    {dayTasks.length > 3 && (
                      <span style={{ fontSize: 10, color: 'var(--text-muted)', paddingLeft: 4 }}>
                        +{dayTasks.length - 3} more
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
