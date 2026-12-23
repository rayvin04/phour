import { Check, Flame, Pin, PinOff, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { Habit } from '@/types/phour'

export function HabitsWidgetSurface() {
  const [habits, setHabits] = useState<Habit[]>([])
  const [pinned, setPinned] = useState(true)
  const [today, setToday] = useState(() => todayIso())

  const refresh = async () => {
    setToday(todayIso())
    const list = await phourApi.listHabits()
    setHabits(list)
  }

  useEffect(() => {
    let disposed = false
    void refresh()
    let unsub: (() => void) | undefined
    void phourApi.subscribeDataChanges(() => void refresh()).then((fn) => {
      if (disposed) fn()
      else unsub = fn
    })
    const midnightTimer = window.setInterval(() => {
      const next = todayIso()
      setToday((prev) => (prev === next ? prev : next))
    }, 60_000)
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        void phourApi.closeWindow()
      } else if (e.key === 'Escape') {
        void phourApi.closeWindow()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      disposed = true
      unsub?.()
      window.clearInterval(midnightTimer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const doneCount = habits.filter((h) => h.completedDates.includes(today)).length

  return (
    <div className="surface-shell">
      <header className="surface-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-pixel)', fontSize: 12 }}>Habits</span>
          <span className="pill" style={{ fontSize: 10, padding: '1px 6px' }}>
            {doneCount}/{habits.length}
          </span>
        </div>
        <div data-tauri-drag-region style={{ flex: 1, height: '100%', cursor: 'grab', minWidth: 24 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="win-btn"
            style={{ width: 26, height: 24, color: pinned ? 'var(--accent)' : 'var(--text-muted)' }}
            onClick={async () => {
              const next = !pinned
              setPinned(next)
              await phourApi.setWindowPin(next)
            }}
            title="Toggle always on top"
            aria-label={pinned ? 'Unpin Habits widget' : 'Pin Habits widget always on top'}
          >
            {pinned ? <Pin size={12} /> : <PinOff size={12} />}
          </button>
          <button
            type="button"
            className="win-btn close"
            style={{ width: 26, height: 24 }}
            onClick={() => void phourApi.closeWindow()}
            aria-label="Hide widget"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      <div className="surface-body">
        {habits.map((habit) => {
          const done = habit.completedDates.includes(today)
          return (
            <div key={habit.id} className="row-item" style={{ padding: '9px 10px' }}>
              <button
                type="button"
                className={`check-btn round ${done ? 'checked' : ''}`}
                aria-label={`Toggle ${habit.title} for today`}
                onClick={async () => {
                  await phourApi.toggleHabitDate(habit.id, today)
                  await refresh()
                }}
              >
                {done && <Check size={12} strokeWidth={2.5} />}
              </button>
              <span className={`row-title ${done ? 'done' : ''}`} style={{ flex: 1, fontSize: 12.5 }}>
                {habit.title}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  color: 'var(--amber)',
                  fontFamily: 'var(--font-pixel)',
                  fontSize: 11.5,
                }}
              >
                <Flame size={12} />
                {habit.streak}d
              </span>
            </div>
          )
        })}
        {habits.length === 0 && <div className="empty-state">No habits tracked yet.</div>}
      </div>
    </div>
  )
}
