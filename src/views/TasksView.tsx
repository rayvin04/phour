import {
  Calendar,
  CalendarRange,
  Check,
  CheckSquare,
  Clock,
  FileText,
  MoonStar,
  Play,
  Plus,
  Repeat,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { m } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { DayTimelineView } from '@/components/DayTimelineView'
import { TaskCalendarView } from '@/components/TaskCalendarView'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import { toLocalIsoDate } from '@/lib/note-templates'
import { phourApi } from '@/lib/phour-bridge'
import { parseNaturalTask } from '@/lib/quick-capture'
import { todayIso } from '@/lib/theme'
import type {
  CreateTaskInput,
  FocusSession,
  NoteItem,
  Profile,
  Subtask,
  Task,
  TaskPriority,
  TaskRecurrence,
  UpdateTaskInput,
} from '@/types/phour'

interface TasksViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  tasks: Task[]
  notes: NoteItem[]
  sessions: FocusSession[]
  onCreateTask: (input: CreateTaskInput) => void
  onToggleTask: (task: Task) => void
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>
  onDeleteTask: (id: string) => void
  onFocusTask?: (taskId: string) => void
  onOpenNote?: (noteId: string) => void
  onOpenEveningReview?: () => void
  onOpenWeeklyReview?: () => void
}

export function TasksView({
  profile,
  customCoverUrl,
  tasks,
  notes,
  sessions,
  onCreateTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onFocusTask,
  onOpenNote,
  onOpenEveningReview,
  onOpenWeeklyReview,
}: TasksViewProps) {
  const [viewMode, setViewMode] = useState<'board' | 'list' | 'timeline' | 'calendar'>('board')
  const [tab, setTab] = useState<'all' | 'today' | 'overdue' | 'unscheduled' | 'open' | 'completed'>('all')
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkIds, setBulkIds] = useState<string[]>([])
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all')
  const [sortBy, setSortBy] = useState<'attention' | 'due' | 'newest'>('attention')
  const [search, setSearch] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editPriority, setEditPriority] = useState<TaskPriority>('medium')
  const [editDueDate, setEditDueDate] = useState('')
  const [editDueTime, setEditDueTime] = useState('')
  const [editRecurrence, setEditRecurrence] = useState<TaskRecurrence | ''>('')
  const [editLinkedNoteId, setEditLinkedNoteId] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [savingDetail, setSavingDetail] = useState(false)
  const [subtasks, setSubtasks] = useState<Subtask[]>([])
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')

  useEffect(() => {
    if (!selectedTaskId) {
      setSubtasks([])
      return
    }
    void phourApi.listSubtasks(selectedTaskId).then(setSubtasks)
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedTaskId(null)
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [selectedTaskId])

  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [dueDate, setDueDate] = useState(todayIso())
  const [recurrence, setRecurrence] = useState<TaskRecurrence | ''>('')

  const parsedQuick = useMemo(() => parseNaturalTask(title), [title])
  const hasNaturalTokens =
    Boolean(parsedQuick.dueDate || parsedQuick.dueTime || parsedQuick.recurrence) ||
    /(!high|!h|!!|!medium|!med|!m|!low|!l)/i.test(title)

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
    const prioWeight: Record<TaskPriority, number> = { high: 3, medium: 2, low: 1 }
    const list = active.filter((t) => {
      if (tab === 'today' && t.dueDate !== today) return false
      if (tab === 'overdue' && (t.completed || !t.dueDate || t.dueDate >= today)) return false
      if (tab === 'unscheduled' && (t.completed || Boolean(t.dueDate))) return false
      if (tab === 'open' && t.completed) return false
      if (tab === 'completed' && !t.completed) return false
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
      if (search.trim()) {
        const q = search.trim().toLowerCase()
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description ?? '').toLowerCase().includes(q)
        )
      }
      return true
    })
    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return b.createdAt.localeCompare(a.createdAt)
      if (sortBy === 'due') {
        const ad = a.dueDate || '9999-12-31'
        const bd = b.dueDate || '9999-12-31'
        return ad.localeCompare(bd)
      }
      // attention: overdue/open high priority first
      if (a.completed !== b.completed) return a.completed ? 1 : -1
      const pDiff = prioWeight[b.priority] - prioWeight[a.priority]
      if (pDiff !== 0) return pDiff
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')
    })
  }, [active, tab, priorityFilter, sortBy, search, today])

  const openList = filtered.filter((t) => !t.completed)
  const completedList = filtered.filter((t) => t.completed)

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const parsed = parseNaturalTask(title)
    const explicitPrio = /(!high|!h|!!|!medium|!med|!m|!low|!l)/i.test(title)
    onCreateTask({
      title: parsed.title || title.trim(),
      priority: explicitPrio ? parsed.priority : priority,
      dueDate: parsed.dueDate ?? (dueDate || undefined),
      dueTime: parsed.dueTime ?? undefined,
      recurrence: parsed.recurrence ?? (recurrence || undefined),
    })
    setTitle('')
    setRecurrence('')
  }

  const openEditor = (task: Task) => {
    setSelectedTaskId(task.id)
    setEditTitle(task.title)
    setEditDescription(task.description ?? '')
    setEditPriority(task.priority)
    setEditDueDate(task.dueDate ?? '')
    setEditDueTime(task.dueTime ?? '')
    setEditRecurrence(task.recurrence ?? '')
    setEditLinkedNoteId(task.linkedNoteId ?? '')
    setEditNotes(task.notes ?? '')
  }

  const handleSaveDetail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTaskId || !editTitle.trim()) return
    setSavingDetail(true)
    try {
      await onUpdateTask({
        id: selectedTaskId,
        title: editTitle.trim(),
        description: editDescription,
        priority: editPriority,
        dueDate: editDueDate,
        dueTime: editDueTime,
        recurrence: editRecurrence,
        linkedNoteId: editLinkedNoteId,
        notes: editNotes,
      })
      setSelectedTaskId(null)
    } finally {
      setSavingDetail(false)
    }
  }

  const toggleBulkId = (id: string) => {
    setBulkIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const runBulkAction = async (kind: 'complete' | 'tomorrow' | 'high') => {
    const targets = active.filter((t) => bulkIds.includes(t.id))
    const tom = new Date()
    tom.setDate(tom.getDate() + 1)
    const tomIso = toLocalIsoDate(tom)
    for (const t of targets) {
      if (kind === 'complete' && !t.completed) {
        onToggleTask(t)
      } else if (kind === 'tomorrow') {
        await onUpdateTask({ id: t.id, dueDate: tomIso })
      } else if (kind === 'high') {
        await onUpdateTask({ id: t.id, priority: 'high' })
      }
    }
    setBulkIds([])
    setBulkMode(false)
  }

  const renderTaskRow = (task: Task) => {
    const isBulkSelected = bulkIds.includes(task.id)
    return (
    <div
      key={task.id}
      className="row-item"
      style={
        isBulkSelected
          ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
          : selectedTaskId === task.id
            ? { borderColor: 'var(--accent)' }
            : undefined
      }
    >
      {bulkMode && (
        <input
          type="checkbox"
          checked={isBulkSelected}
          onChange={() => toggleBulkId(task.id)}
          aria-label={`Select ${task.title}`}
          style={{ width: 15, height: 15, accentColor: 'var(--accent)', cursor: 'pointer', flexShrink: 0 }}
        />
      )}
      <button
        type="button"
        className={`check-btn ${task.completed ? 'checked' : ''}`}
        onClick={() => onToggleTask(task)}
        aria-label={task.completed ? 'Reopen task' : 'Complete task'}
      >
        {task.completed && <Check size={13} strokeWidth={2.5} />}
      </button>
      <button
        type="button"
        onClick={() => openEditor(task)}
        style={{
          flex: 1,
          minWidth: 0,
          border: 'none',
          background: 'transparent',
          padding: 0,
          textAlign: 'left',
          cursor: 'pointer',
        }}
        title="Click to edit task details"
      >
        <div className={`row-title ${task.completed ? 'done' : ''}`}>{task.title}</div>
        <div className="row-meta">
          {task.dueDate && (
            <span
              style={{
                whiteSpace: 'nowrap',
                flexShrink: 0,
                color:
                  !task.completed && task.dueDate < today
                    ? 'var(--rose)'
                    : 'var(--text-muted)',
              }}
            >
              {task.dueDate === today ? 'Today' : task.dueDate}
              {task.dueTime ? ` · ${task.dueTime}` : ''}
            </span>
          )}
          {task.recurrence && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                color: 'var(--accent)',
                textTransform: 'capitalize',
                whiteSpace: 'nowrap',
              }}
            >
              <Repeat size={10} />
              {task.recurrence}
            </span>
          )}
          {task.description && <span>· {task.description}</span>}
        </div>
      </button>
      {task.linkedNoteId && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            if (task.linkedNoteId) onOpenNote?.(task.linkedNoteId)
          }}
          style={{
            height: 24,
            padding: '0 8px',
            fontSize: 11,
            color: 'var(--cyan)',
            flexShrink: 0,
            maxWidth: 150,
          }}
          title="Open linked vault note"
        >
          <FileText size={11} style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {notes.find((n) => n.id === task.linkedNoteId)?.title ?? 'Note'}
          </span>
        </button>
      )}
      <span className={`pill pill-${task.priority}`}>{task.priority}</span>
      <button
        type="button"
        className="btn btn-sm row-delete"
        onClick={() => {
          if (selectedTaskId === task.id) setSelectedTaskId(null)
          onDeleteTask(task.id)
        }}
        aria-label="Delete task"
        style={{ padding: '0 7px', color: 'var(--text-muted)', background: 'transparent', borderColor: 'transparent', boxShadow: 'none' }}
      >
        <Trash2 size={13} />
      </button>
    </div>
    )
  }

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Tasks"
        subtitle="Natural-language capture, recurring schedules & calendar time-blocking"
        actions={
          <>
            {onOpenEveningReview && (
              <button
                type="button"
                className="btn btn-sm hero-btn"
                onClick={onOpenEveningReview}
                title="Calm Evening Review: rollover unfinished tasks, check habits & log reflection"
              >
                <MoonStar size={13} />
                <span>Evening</span>
              </button>
            )}
            {onOpenWeeklyReview && (
              <button
                type="button"
                className="btn btn-sm hero-btn"
                onClick={onOpenWeeklyReview}
                title="Weekly Review: 7-day summary & save Markdown review note"
              >
                <CalendarRange size={13} />
                <span>Weekly</span>
              </button>
            )}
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
              <button
                type="button"
                className={viewMode === 'timeline' ? 'active' : ''}
                onClick={() => setViewMode('timeline')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <Clock size={12} />
                <span>Timeline</span>
              </button>
              <button
                type="button"
                className={viewMode === 'calendar' ? 'active' : ''}
                onClick={() => setViewMode('calendar')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <Calendar size={12} />
                <span>Calendar</span>
              </button>
            </div>
          </>
        }
      />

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

      {/* Natural-Language Quick Create Bar */}
      <form
        onSubmit={handleAdd}
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: 12,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <input
            className="input"
            style={{ flex: '1 1 280px', minWidth: 220 }}
            placeholder="Add a task (try: Pay rent tomorrow 3pm !high every month)..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select
            className="select"
            style={{ width: 108, flexShrink: 0 }}
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            aria-label="Task priority"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <input
            type="date"
            className="input"
            style={{ width: 136, flexShrink: 0 }}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Task due date"
          />
          <select
            className="select"
            style={{ width: 118, flexShrink: 0 }}
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as TaskRecurrence | '')}
            aria-label="Task recurrence"
          >
            <option value="">No repeat</option>
            <option value="daily">Daily</option>
            <option value="weekdays">Weekdays</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
          <button type="submit" className="btn btn-primary">
            <Plus size={14} />
            <span>Add</span>
          </button>
        </div>

        {hasNaturalTokens && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
            <span style={{ color: 'var(--text-muted)' }}>Detected:</span>
            <strong style={{ color: 'var(--text-primary)' }}>{parsedQuick.title || 'Untitled'}</strong>
            {/(!high|!h|!!|!medium|!med|!m|!low|!l)/i.test(title) && (
              <span className={`pill pill-${parsedQuick.priority}`}>{parsedQuick.priority}</span>
            )}
            {parsedQuick.dueLabel && (
              <span className="pill" style={{ color: 'var(--cyan)' }}>
                {parsedQuick.dueLabel}
              </span>
            )}
            {parsedQuick.dueTime && (
              <span className="pill" style={{ color: 'var(--accent)' }}>
                {parsedQuick.dueTime}
              </span>
            )}
            {parsedQuick.recurrence && (
              <span className="pill" style={{ color: 'var(--emerald)', textTransform: 'capitalize' }}>
                <Repeat size={10} />
                {parsedQuick.recurrence}
              </span>
            )}
          </div>
        )}
      </form>

      {/* Filter & Search Row (only for Board & List views) */}
      {(viewMode === 'board' || viewMode === 'list') && (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="segmented">
            {(['all', 'today', 'overdue', 'unscheduled', 'open', 'completed'] as const).map((t) => (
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
          {(viewMode === 'board' || viewMode === 'list') && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setBulkMode((b) => {
                  if (b) setBulkIds([])
                  return !b
                })
              }}
              style={
                bulkMode
                  ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--text-primary)' }
                  : undefined
              }
            >
              <CheckSquare size={12} />
              <span>{bulkMode ? `Select (${bulkIds.length})` : 'Bulk'}</span>
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <select
            className="select"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            style={{ width: 120, height: 32, padding: '0 8px', fontSize: 12 }}
          >
            <option value="all">Any priority</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            className="select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'attention' | 'due' | 'newest')}
            style={{ width: 136, height: 32, padding: '0 8px', fontSize: 12 }}
          >
            <option value="attention">Sort: Attention</option>
            <option value="due">Sort: Due date</option>
            <option value="newest">Sort: Newest</option>
          </select>

          <div style={{ position: 'relative', width: 200 }}>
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
      </div>
      )}

      {/* Bulk Actions Bar (v2.4.0) */}
      {bulkMode && bulkIds.length > 0 && (
        <div
          className="card"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            borderColor: 'var(--accent)',
            background: 'var(--accent-soft)',
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>
            {bulkIds.length} task{bulkIds.length === 1 ? '' : 's'} selected
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void runBulkAction('complete')}>
              <Check size={12} />
              <span>Mark Done</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void runBulkAction('tomorrow')}>
              <span>Move to Tomorrow</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void runBulkAction('high')}>
              <span>Set High Priority</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setBulkIds([])}>
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Board, List, Hourly Timeline, or Calendar Time-Blocking */}
      {viewMode === 'timeline' ? (
        <DayTimelineView
          tasks={tasks}
          onToggleTask={onToggleTask}
          onUpdateTask={onUpdateTask}
          onOpenTask={openEditor}
          onFocusTask={onFocusTask}
        />
      ) : viewMode === 'calendar' ? (
        <TaskCalendarView
          tasks={tasks}
          sessions={sessions}
          onToggleTask={onToggleTask}
          onSelectTask={openEditor}
          onScheduleTask={onUpdateTask}
        />
      ) : viewMode === 'board' ? (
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

      {selectedTaskId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit task details"
          onClick={() => setSelectedTaskId(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 245,
            background: 'rgba(5, 8, 13, 0.62)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <m.form
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0, duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSaveDetail(e)}
            className="card stack"
            style={{
              gap: 12,
              width: 'min(540px, 100%)',
              maxHeight: '84vh',
              overflowY: 'auto',
              background: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow-pop)',
            }}
          >
            <div className="card-header" style={{ marginBottom: 0 }}>
              <h2 className="card-title">Edit task details</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {onFocusTask && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const id = selectedTaskId
                      setSelectedTaskId(null)
                      onFocusTask(id)
                    }}
                    title="Start a Focus session linked to this task"
                  >
                    <Play size={12} style={{ color: 'var(--cyan)' }} />
                    <span>Focus</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelectedTaskId(null)}
                  aria-label="Close editor"
                  style={{ padding: '0 7px' }}
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <input
              autoFocus
              className="input"
              placeholder="Task title"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />

            <input
              className="input"
              placeholder="Short summary or context (optional)"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <select
                className="select"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
              </select>
              <input
                type="date"
                className="input"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
              />
              <input
                type="time"
                className="input"
                value={editDueTime}
                onChange={(e) => setEditDueTime(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select
                className="select"
                value={editRecurrence}
                onChange={(e) => setEditRecurrence(e.target.value as TaskRecurrence | '')}
                aria-label="Repeat schedule"
              >
                <option value="">Repeat: None</option>
                <option value="daily">Repeat: Daily</option>
                <option value="weekdays">Repeat: Weekdays (Mon–Fri)</option>
                <option value="weekly">Repeat: Weekly</option>
                <option value="monthly">Repeat: Monthly</option>
              </select>

              <div style={{ display: 'flex', gap: 6 }}>
                <select
                  className="select"
                  value={editLinkedNoteId}
                  onChange={(e) => setEditLinkedNoteId(e.target.value)}
                  aria-label="Linked vault note"
                >
                  <option value="">Linked note: None</option>
                  {notes.map((n) => (
                    <option key={n.id} value={n.id}>
                      Note: {n.title}
                    </option>
                  ))}
                </select>
                {editLinkedNoteId && onOpenNote && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flexShrink: 0 }}
                    onClick={() => {
                      const nid = editLinkedNoteId
                      setSelectedTaskId(null)
                      onOpenNote(nid)
                    }}
                    title="Open linked note"
                  >
                    <FileText size={12} />
                  </button>
                )}
              </div>
            </div>

            <textarea
              className="textarea"
              rows={3}
              placeholder="Extra notes..."
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              style={{ resize: 'vertical' }}
            />

            {/* Subtasks Checklist */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                Subtasks ({subtasks.filter((s) => s.completed).length}/{subtasks.length})
              </div>
              {subtasks.map((st) => (
                <div key={st.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className={`check-btn ${st.completed ? 'checked' : ''}`}
                    style={{ width: 17, height: 17 }}
                    aria-label={st.completed ? `Reopen subtask ${st.title}` : `Complete subtask ${st.title}`}
                    onClick={async () => {
                      await phourApi.toggleSubtask(st.id, !st.completed)
                      setSubtasks((prev) =>
                        prev.map((item) =>
                          item.id === st.id ? { ...item, completed: !item.completed } : item,
                        ),
                      )
                    }}
                  >
                    {st.completed && <Check size={11} strokeWidth={2.5} />}
                  </button>
                  <span className={`row-title ${st.completed ? 'done' : ''}`} style={{ flex: 1, fontSize: 12.5 }}>
                    {st.title}
                  </span>
                  <button
                    type="button"
                    className="win-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={async () => {
                      await phourApi.deleteSubtask(st.id)
                      setSubtasks((prev) => prev.filter((item) => item.id !== st.id))
                    }}
                    aria-label="Delete subtask"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input"
                  style={{ height: 30, fontSize: 12.5 }}
                  placeholder="Add a subtask step..."
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      if (!newSubtaskTitle.trim() || !selectedTaskId) return
                      const created = await phourApi.createSubtask(selectedTaskId, newSubtaskTitle.trim())
                      setSubtasks((prev) => [...prev, created])
                      setNewSubtaskTitle('')
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    if (!newSubtaskTitle.trim() || !selectedTaskId) return
                    const created = await phourApi.createSubtask(selectedTaskId, newSubtaskTitle.trim())
                    setSubtasks((prev) => [...prev, created])
                    setNewSubtaskTitle('')
                  }}
                >
                  <Plus size={13} />
                  <span>Add</span>
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setSelectedTaskId(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingDetail}>
                <Save size={13} />
                <span>{savingDetail ? 'Saving...' : 'Save changes'}</span>
              </button>
            </div>
          </m.form>
        </div>
      )}
    </div>
  )
}
