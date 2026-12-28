import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CalmAnalyticsCard } from '@/components/CalmAnalyticsCard'
import { findDueTaskReminders } from '@/lib/desktop-notify'
import { DEFAULT_SOUNDSCAPE_MIX, hasActiveSoundscape, SOUNDSCAPE_PRESETS } from '@/lib/focus-audio'
import { computeCalmAnalytics } from '@/lib/local-analytics'
import type { FocusSession, Habit, Profile, Task } from '@/types/phour'
import { FocusView } from '@/views/FocusView'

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
    title: 'Write v1.8 release notes',
    completed: true,
    archived: false,
    priority: 'high',
    dueDate: '2026-12-28',
    tagIds: [],
    completedAt: '2026-12-28T09:00:00Z',
    createdAt: '2026-12-27T08:00:00Z',
    updatedAt: '2026-12-28T09:00:00Z',
  },
  {
    id: 't-2',
    title: 'Design sync call',
    completed: false,
    archived: false,
    priority: 'medium',
    dueDate: '2026-12-28',
    dueTime: '14:30',
    tagIds: [],
    createdAt: '2026-12-28T08:00:00Z',
    updatedAt: '2026-12-28T08:00:00Z',
  },
]

const sampleHabits: Habit[] = [
  {
    id: 'h-1',
    title: 'Deep focus',
    frequency: 'daily',
    streak: 5,
    completedDates: ['2026-12-28', '2026-12-27', '2026-12-26'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-28T00:00:00Z',
  },
]

const sampleSessions: FocusSession[] = [
  {
    id: 's-1',
    duration: 1500,
    completed: true,
    startedAt: '2026-12-28T09:30:00',
    endedAt: '2026-12-28T09:55:00',
    updatedAt: '2026-12-28T09:55:00',
  },
  {
    id: 's-2',
    duration: 2700,
    completed: true,
    startedAt: '2026-12-27T10:00:00',
    endedAt: '2026-12-27T10:45:00',
    updatedAt: '2026-12-27T10:45:00',
  },
]

describe('Phase 5: Focus Soundscape Mixer, Notifications & Calm Local Analytics', () => {
  it('computes 14-day focus series, weekly velocity, habit consistency & peak rhythm', () => {
    const fixedNow = new Date(2026, 11, 28, 12, 0, 0)
    const summary = computeCalmAnalytics(sampleTasks, sampleHabits, sampleSessions, fixedNow)

    expect(summary.dailyFocus14).toHaveLength(14)
    expect(summary.totalFocus14Minutes).toBe(70)
    expect(summary.maxDailyFocusMinutes).toBe(45)
    expect(summary.tasksCompletedThisWeek).toBe(1)
    expect(summary.bestStreak).toBe(5)
    expect(summary.habitConsistency7dPct).toBe(43)
    expect(summary.peakRhythmLabel).toBe('Morning (5–12)')
  })

  it('matches due task reminders exactly once per task/minute', () => {
    const fired = new Set<string>()
    const first = findDueTaskReminders(sampleTasks, '2026-12-28', '14:30', fired)
    expect(first).toHaveLength(1)
    expect(first[0].task.id).toBe('t-2')

    fired.add(first[0].key)
    const second = findDueTaskReminders(sampleTasks, '2026-12-28', '14:30', fired)
    expect(second).toHaveLength(0)
  })

  it('detects active soundscapes and presets cleanly', () => {
    expect(hasActiveSoundscape(DEFAULT_SOUNDSCAPE_MIX)).toBe(false)
    expect(hasActiveSoundscape(SOUNDSCAPE_PRESETS[1].mix)).toBe(true)
  })

  it('renders FocusView with 4-channel Soundscape Mixer & CalmAnalyticsCard', () => {
    const html = renderToStaticMarkup(
      <FocusView
        profile={sampleProfile}
        customCoverUrl={null}
        minutes={25}
        secondsLeft={1500}
        running={false}
        soundEnabled={true}
        soundscapeMix={SOUNDSCAPE_PRESETS[1].mix}
        notificationsEnabled={true}
        linkedTaskId=""
        sessions={sampleSessions}
        openTasks={sampleTasks.filter((t) => !t.completed)}
        allTasks={sampleTasks}
        habits={sampleHabits}
        onSelectMinutes={() => {}}
        onToggleRun={() => {}}
        onReset={() => {}}
        onToggleSound={() => {}}
        onChangeSoundscapeMix={() => {}}
        onToggleNotifications={() => {}}
        onSelectLinkedTask={() => {}}
      />,
    )
    expect(html).toContain('Offline Soundscape Mixer')
    expect(html).toContain('Soft Rain')
    expect(html).toContain('Forest Breeze')
    expect(html).toContain('Lo-Fi Drone')
    expect(html).toContain('Calm Local Analytics')
    expect(html).toContain('Alerts on')

    const cardHtml = renderToStaticMarkup(
      <CalmAnalyticsCard tasks={sampleTasks} habits={sampleHabits} sessions={sampleSessions} />,
    )
    expect(cardHtml).toContain('Daily focus minutes (14 days)')
  })
})
