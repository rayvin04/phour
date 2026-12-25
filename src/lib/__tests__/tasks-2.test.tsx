import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EveningReviewModal } from '@/components/EveningReviewModal'
import { TaskCalendarView } from '@/components/TaskCalendarView'
import { TasksView } from '@/views/TasksView'
import type { FocusSession, Habit, NoteItem, Profile, Task } from '@/types/phour'

const sampleProfile: Profile = {
  id: 'p-1',
  name: 'Personal',
  vaultPath: 'C:\\Users\\Test\\Documents\\Phour\\Personal',
  accentId: 'violet',
  createdAt: '2026-12-01T00:00:00Z',
}

const sampleTasks: Task[] = [
  {
    id: 't-1',
    title: 'Ship weekly report',
    description: 'Send KPI summary',
    completed: false,
    archived: false,
    priority: 'high',
    dueDate: '2026-12-25',
    dueTime: '15:00',
    tagIds: [],
    recurrence: 'weekly',
    linkedNoteId: 'n-1',
    createdAt: '2026-12-25T08:00:00Z',
    updatedAt: '2026-12-25T08:00:00Z',
  },
  {
    id: 't-2',
    title: 'Unscheduled backlog item',
    completed: false,
    archived: false,
    priority: 'medium',
    dueDate: null,
    dueTime: null,
    tagIds: [],
    createdAt: '2026-12-25T08:00:00Z',
    updatedAt: '2026-12-25T08:00:00Z',
  },
]

const sampleNotes: NoteItem[] = [
  {
    id: 'n-1',
    title: 'Welcome to Phour',
    fileName: 'Welcome to Phour.md',
    excerpt: 'Welcome',
    content: '# Welcome',
    extension: 'md',
    folder: '',
    filePath: 'C:\\Users\\Test\\Documents\\Phour\\Personal\\notes\\Welcome to Phour.md',
    color: 'violet',
    pinned: true,
    isSticky: false,
    updatedAt: '2026-12-25T08:00:00Z',
  },
]

const sampleHabits: Habit[] = [
  {
    id: 'h-1',
    title: '25m deep focus block',
    frequency: 'daily',
    streak: 4,
    completedDates: ['2026-12-25'],
    createdAt: '2026-12-20T08:00:00Z',
    updatedAt: '2026-12-25T08:00:00Z',
  },
]

const sampleSessions: FocusSession[] = [
  {
    id: 's-1',
    duration: 1500,
    completed: true,
    startedAt: '2026-12-25T09:00:00Z',
    endedAt: '2026-12-25T09:25:00Z',
    updatedAt: '2026-12-25T09:25:00Z',
  },
]

describe('Tasks 2.0 components render cleanly', () => {
  it('renders TasksView with recurring & linked-note tasks', () => {
    const html = renderToStaticMarkup(
      <TasksView
        profile={sampleProfile}
        customCoverUrl={null}
        tasks={sampleTasks}
        notes={sampleNotes}
        sessions={sampleSessions}
        onCreateTask={() => {}}
        onToggleTask={() => {}}
        onUpdateTask={async () => {}}
        onDeleteTask={() => {}}
        onFocusTask={() => {}}
        onOpenNote={() => {}}
        onOpenEveningReview={() => {}}
      />,
    )
    expect(html).toContain('Ship weekly report')
    expect(html).toContain('Welcome to Phour')
    expect(html).toContain('Evening Review')
    expect(html).toContain('Calendar')
  })

  it('renders TaskCalendarView Week Time-Block grid & unscheduled tray', () => {
    const html = renderToStaticMarkup(
      <TaskCalendarView
        tasks={sampleTasks}
        sessions={sampleSessions}
        onToggleTask={() => {}}
        onSelectTask={() => {}}
        onScheduleTask={async () => {}}
      />,
    )
    expect(html).toContain('Week Time-Block')
    expect(html).toContain('Unscheduled backlog item')
    expect(html).toContain('7 AM')
    expect(html).toContain('9 PM')
  })

  it('renders EveningReviewModal with rollover, habits & reflection', () => {
    const html = renderToStaticMarkup(
      <EveningReviewModal
        open={true}
        tasks={sampleTasks}
        habits={sampleHabits}
        onClose={() => {}}
        onToggleTask={() => {}}
        onUpdateTask={async () => {}}
        onToggleHabitToday={() => {}}
        onSavedReview={() => {}}
      />,
    )
    expect(html).toContain('Evening Review')
    expect(html).toContain('Move all to tomorrow')
    expect(html).toContain('25m deep focus block')
    expect(html).toContain('Complete Review')
  })
})
