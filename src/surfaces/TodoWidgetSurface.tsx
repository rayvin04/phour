import { Check, Pin, PinOff, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { phourApi } from '@/lib/phour-bridge'
import { todayIso } from '@/lib/theme'
import type { Task } from '@/types/phour'

export function TodoWidgetSurface() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [quickTitle, setQuickTitle] = useState('')
  const [pinned, setPinned] = useState(true)

  const refresh = async () => {
    const all = await phourApi.listTasks()
    setTasks(all.filter((t) => !t.archived))
  }

  useEffect(() => {
    let disposed = false
    void refresh()
    let unsub: (() => void) | undefined
    void phourApi.subscribeDataChanges(() => void refresh()).then((fn) => {
      if (disposed) fn()
      else unsub = fn
    })
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        void phourApi.closeWindow()
      } else if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          void phourApi.closeWindow()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      disposed = true
      unsub?.()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickTitle.trim()) return
    await phourApi.createTask({ title: quickTitle.trim(), dueDate: todayIso() })
    setQuickTitle('')
    await refresh()
  }

  const toggle = async (task: Task) => {
    await phourApi.updateTask({ id: task.id, completed: !task.completed })
    await refresh()
  }

  const openCount = tasks.filter((t) => !t.completed).length

  return (
    <div className="surface-shell">
      <header className="surface-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: 'var(--font-pixel)', fontSize: 12 }}>Today</span>
          <span className="pill" style={{ fontSize: 10, padding: '1px 6px' }}>
            {openCount} open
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
            aria-label={pinned ? 'Unpin Today widget' : 'Pin Today widget always on top'}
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
        <form onSubmit={handleAdd} style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            style={{ height: 30, fontSize: 12.5 }}
            placeholder="Quick add..."
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" style={{ height: 30 }} aria-label="Add task">
            <Plus size={13} />
          </button>
        </form>

        {tasks.map((task) => (
          <div key={task.id} className="row-item" style={{ padding: '8px 10px' }}>
            <button
              type="button"
              className={`check-btn ${task.completed ? 'checked' : ''}`}
              aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
              onClick={() => void toggle(task)}
            >
              {task.completed && <Check size={12} strokeWidth={2.5} />}
            </button>
            <span className={`row-title ${task.completed ? 'done' : ''}`} style={{ fontSize: 12.5 }}>
              {task.title}
            </span>
          </div>
        ))}
        {tasks.length === 0 && <div className="empty-state">All done for today.</div>}
      </div>
    </div>
  )
}
