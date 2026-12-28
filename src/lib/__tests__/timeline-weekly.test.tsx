import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DayTimelineView } from '@/components/DayTimelineView'
import { WeeklyReviewModal } from '@/components/WeeklyReviewModal'
import { todayIso } from '@/lib/theme'
import type { Task } from '@/types/phour'

const sampleTasks: Task[] = [
  {
    id: 't1',
    title: 'Deep work architecture',
    completed: false,
    archived: false,
    priority: 'high',
    dueDate: todayIso(),
    dueTime: '09:00',
    tagIds: [],
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-28T08:00:00Z',
  },
  {
    id: 't2',
    title: 'Unscheduled inbox item',
    completed: false,
    archived: false,
    priority: 'medium',
    tagIds: [],
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-28T08:00:00Z',
  },
]

describe('Phase C v2.4.0 — DayTimelineView & WeeklyReviewModal', () => {
  it('renders DayTimelineView with scheduled and unscheduled tasks', () => {
    const html = renderToStaticMarkup(
      <DayTimelineView
        tasks={sampleTasks}
        onToggleTask={() => {}}
        onUpdateTask={async () => {}}
        onOpenTask={() => {}}
      />,
    )
    expect(html).toContain('Deep work architecture')
    expect(html).toContain('Unscheduled inbox item')
    expect(html).toContain('9:00 AM')
    expect(html).toContain('1 time-blocked')
  })

  it('renders WeeklyReviewModal with 7-day metrics', () => {
    const html = renderToStaticMarkup(
      <WeeklyReviewModal
        open={true}
        tasks={sampleTasks}
        habits={[]}
        sessions={[]}
        notes={[]}
        onClose={() => {}}
        onSavedReview={() => {}}
      />,
    )
    expect(html).toContain('Weekly Review')
    expect(html).toContain('Save Weekly Review Note')
  })
})
