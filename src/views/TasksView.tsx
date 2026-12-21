import { Check, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { todayIso } from '@/lib/theme'
import type { CreateTaskInput, Task, TaskPriority } from '@/types/phour'

interface TasksViewProps {
  tasks: Task[]
  onCreateTask: (input: CreateTaskInput) => void
  onToggleTask: (task: Task) => void
  onDeleteTask: (id: string) => void
}

export function TasksView({
  tasks,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
}: TasksViewProps) {
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board')
  const [tab, setTab] = useState<'all' | 'today' | 'open' | 'completed'>('all')
  const [search, setSearch] = useState('')

  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [dueDate, setDueDate] = useState(todayIso())

  const today = todayIso()
  const active = useMemo(() => tasks.filter((t) => !t.archived), [tasks])

  const stats = useMemo(() => {
    const remaining = active.filter((t) => !t.completed).length
    const doneToday = active.filter(
      (t) => t.completed && (t.completedAt?.startsWith(today) || t.updatedAt.startsWith(today)),
    ).length
    const overdue = active.filter(
      (t) => !t.completed && t.dueDate && t.dueDate < today,
    ).length
    const highPriority = active.filter(
      (t) => !t.completed && t.priority === 'high',
    ).length
    return { remaining, doneToday, overdue, highPriority }
  }, [active, today])

  const filtered = useMemo(() => {
    return active.filter((t) => {
      if (tab === 'today' && t.dueDate !== today) return false
      if (tab === 'open' && t.completed) return false
      if (tab === 'completed' && !t.completed) return false
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description ?? '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [active, tab, search, today])

  const openList = filtered.filter((t) => !t.completed)
  const completedList = filtered.filter((t) => t.completed)

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onCreateTask({
      title: title.trim(),
      priority,
      dueDate: dueDate || undefined,
    })
    setTitle('')
  }

  const renderTaskRow = (task: Task) => (
    <div key={task.id} className="row-item">
      <button
        type="button"
        className={`check-btn ${task.completed ? 'checked' : ''}`}
        onClick={() => onToggleTask(task)}
        aria-label={task.completed ? 'Reopen task' : 'Complete task'}
      >
        {task.completed && <Check size={13} strokeWidth={2.5} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className={`row-title ${task.completed ? 'done' : ''}`}>{task.title}</div>
        <div className="row-meta">
          {task.dueDate && (
            <span
              style={{
                color:
                  !task.completed && task.dueDate < today
                    ? 'var(--rose)'
                    : 'var(--text-muted)',
              }}
            >
              {task.dueDate === today ? 'Today' : task.dueDate}
            </span>
          )}
          {task.description && <span>· {task.description}</span>}
        </div>
      </div>
      <span className={`pill pill-${task.priority}`}>{task.priority}</span>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => onDeleteTask(task.id)}
        aria-label="Delete task"
        style={{ padding: '0 7px', color: 'var(--text-muted)' }}
      >
        <Trash2 size={13} />
      </button>
    </div>
  )

  return (
    <div className="workspace-inner">
      <div className="hero-banner">
        <div>
          <h1 className="pixel-heading">Tasks</h1>
          <p className="banner-sub">Instant local SQLite storage · zero latency</p>
        </div>
        <div className="segmented">
          <button
            type="button"
            className={viewMode === 'board' ? 'active' : ''}
            onClick={() => setViewMode('board')}
          >
            Board
          </button>
          <button
            type="button"
            className={viewMode === 'list' ? 'active' : ''}
            onClick={() => setViewMode('list')}
          >
            List
          </button>
        </div>
      </div>

      {/* Signature Phour Colored Pixel Counters */}
      <div className="stat-grid-4">
        <div className="stat-tile">
          <span className="stat-tile-label">Remaining</span>
          <span className="stat-tile-value" style={{ color: 'var(--cyan)' }}>
            {stats.remaining}
          </span>
          <span className="stat-bar" style={{ background: 'var(--cyan)' }} />
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">Done today</span>
          <span className="stat-tile-value" style={{ color: 'var(--emerald)' }}>
            {stats.doneToday}
          </span>
          <span className="stat-bar" style={{ background: 'var(--emerald)' }} />
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">Overdue</span>
          <span className="stat-tile-value" style={{ color: 'var(--rose)' }}>
            {stats.overdue}
          </span>
          <span className="stat-bar" style={{ background: 'var(--rose)' }} />
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">High priority</span>
          <span className="stat-tile-value" style={{ color: 'var(--amber)' }}>
            {stats.highPriority}
          </span>
          <span className="stat-bar" style={{ background: 'var(--amber)' }} />
        </div>
      </div>

      {/* Quick Create Bar */}
      <form
        onSubmit={handleAdd}
        className="card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 120px 145px auto',
          gap: 8,
          padding: 12,
        }}
      >
        <input
          className="input"
          placeholder="Add a task..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          className="select"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        <input
          type="date"
          className="input"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          <Plus size={14} />
          <span>Add</span>
        </button>
      </form>

      {/* Filter & Search Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div className="segmented">
          {(['all', 'today', 'open', 'completed'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className={tab === t ? 'active' : ''}
              onClick={() => setTab(t)}
              style={{ textTransform: 'capitalize' }}
            >
              {t}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative', width: 240 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 31, height: 32 }}
            placeholder="Filter tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Board or List */}
      {viewMode === 'board' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'start' }}>
          <div className="card stack" style={{ gap: 8 }}>
            <div className="card-header" style={{ marginBottom: 4 }}>
              <h2 className="card-title" style={{ fontFamily: 'var(--font-pixel)', fontSize: 13 }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, background: 'var(--cyan)' }} />
                Open
              </h2>
              <span className="pill">{openList.length}</span>
            </div>
            {openList.map(renderTaskRow)}
            {openList.length === 0 && <div className="empty-state">All clear.</div>}
          </div>

          <div className="card stack" style={{ gap: 8 }}>
            <div className="card-header" style={{ marginBottom: 4 }}>
              <h2 className="card-title" style={{ fontFamily: 'var(--font-pixel)', fontSize: 13 }}>
                <span style={{ width: 7, height: 7, borderRadius: 99, background: 'var(--emerald)' }} />
                Completed
              </h2>
              <span className="pill">{completedList.length}</span>
            </div>
            {completedList.map(renderTaskRow)}
            {completedList.length === 0 && <div className="empty-state">Nothing completed yet.</div>}
          </div>
        </div>
      ) : (
        <div className="card stack" style={{ gap: 8 }}>
          {filtered.map(renderTaskRow)}
          {filtered.length === 0 && <div className="empty-state">No tasks match this filter.</div>}
        </div>
      )}
    </div>
  )
}
