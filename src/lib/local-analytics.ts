import { toLocalIsoDate } from '@/lib/note-templates'
import type { FocusSession, Habit, Task } from '@/types/phour'

export interface DailyFocusPoint {
  iso: string
  label: string
  minutes: number
}

export interface RhythmBucket {
  id: 'morning' | 'afternoon' | 'evening' | 'night'
  label: string
  minutes: number
  pct: number
}

export interface CalmAnalyticsSummary {
  dailyFocus14: DailyFocusPoint[]
  maxDailyFocusMinutes: number
  totalFocus14Minutes: number
  avgDailyFocusMinutes: number
  tasksCompletedThisWeek: number
  tasksCompletedPrevWeek: number
  taskVelocityDelta: number
  habitConsistency7dPct: number
  bestStreak: number
  rhythmBuckets: RhythmBucket[]
  peakRhythmLabel: string
}

export function computeCalmAnalytics(
  tasks: Task[],
  habits: Habit[],
  sessions: FocusSession[],
  now = new Date(),
): CalmAnalyticsSummary {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  // 1. 14-Day Focus Minutes series
  const focusByDate = new Map<string, number>()
  const rhythmTotals = { morning: 0, afternoon: 0, evening: 0, night: 0 }

  for (const s of sessions) {
    const d = new Date(s.startedAt)
    if (Number.isNaN(d.getTime())) continue
    const iso = toLocalIsoDate(d)
    const mins = Math.max(1, Math.round(s.duration / 60))
    focusByDate.set(iso, (focusByDate.get(iso) ?? 0) + mins)

    const h = d.getHours()
    if (h >= 5 && h < 12) rhythmTotals.morning += mins
    else if (h >= 12 && h < 17) rhythmTotals.afternoon += mins
    else if (h >= 17 && h < 21) rhythmTotals.evening += mins
    else rhythmTotals.night += mins
  }

  const dailyFocus14: DailyFocusPoint[] = []
  let totalFocus14Minutes = 0
  let maxDailyFocusMinutes = 0
  for (let offset = 13; offset >= 0; offset--) {
    const day = new Date(todayMidnight)
    day.setDate(day.getDate() - offset)
    const iso = toLocalIsoDate(day)
    const minutes = focusByDate.get(iso) ?? 0
    totalFocus14Minutes += minutes
    if (minutes > maxDailyFocusMinutes) maxDailyFocusMinutes = minutes
    dailyFocus14.push({
      iso,
      label: day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      minutes,
    })
  }
  const avgDailyFocusMinutes = Math.round(totalFocus14Minutes / 14)

  // 2. Weekly task velocity (last 7 days vs prior 7 days)
  const dayMs = 24 * 60 * 60 * 1000
  const nowMs = now.getTime()
  const week1Start = nowMs - 7 * dayMs
  const week2Start = nowMs - 14 * dayMs
  let tasksCompletedThisWeek = 0
  let tasksCompletedPrevWeek = 0

  for (const t of tasks) {
    if (!t.completed) continue
    const ms = Date.parse(t.completedAt || t.updatedAt)
    if (!Number.isFinite(ms)) continue
    if (ms >= week1Start && ms <= nowMs + dayMs) tasksCompletedThisWeek += 1
    else if (ms >= week2Start && ms < week1Start) tasksCompletedPrevWeek += 1
  }

  // 3. 7-Day habit consistency
  const last7Isos = new Set<string>()
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(todayMidnight)
    day.setDate(day.getDate() - offset)
    last7Isos.add(toLocalIsoDate(day))
  }
  let habitHits = 0
  const habitPossible = habits.length * 7
  for (const h of habits) {
    for (const d of h.completedDates) {
      if (last7Isos.has(d)) habitHits += 1
    }
  }
  const habitConsistency7dPct =
    habitPossible > 0 ? Math.min(100, Math.round((habitHits / habitPossible) * 100)) : 0
  const bestStreak = habits.reduce((m, h) => Math.max(m, h.streak), 0)

  // 4. Time-of-day focus rhythm
  const rhythmTotal =
    rhythmTotals.morning + rhythmTotals.afternoon + rhythmTotals.evening + rhythmTotals.night
  const rhythmBuckets: RhythmBucket[] = [
    {
      id: 'morning',
      label: 'Morning (5–12)',
      minutes: rhythmTotals.morning,
      pct: rhythmTotal > 0 ? Math.round((rhythmTotals.morning / rhythmTotal) * 100) : 0,
    },
    {
      id: 'afternoon',
      label: 'Afternoon (12–17)',
      minutes: rhythmTotals.afternoon,
      pct: rhythmTotal > 0 ? Math.round((rhythmTotals.afternoon / rhythmTotal) * 100) : 0,
    },
    {
      id: 'evening',
      label: 'Evening (17–21)',
      minutes: rhythmTotals.evening,
      pct: rhythmTotal > 0 ? Math.round((rhythmTotals.evening / rhythmTotal) * 100) : 0,
    },
    {
      id: 'night',
      label: 'Late Night',
      minutes: rhythmTotals.night,
      pct: rhythmTotal > 0 ? Math.round((rhythmTotals.night / rhythmTotal) * 100) : 0,
    },
  ]

  const topBucket = [...rhythmBuckets].sort((a, b) => b.minutes - a.minutes)[0]
  const peakRhythmLabel = topBucket && topBucket.minutes > 0 ? topBucket.label : 'No sessions yet'

  return {
    dailyFocus14,
    maxDailyFocusMinutes,
    totalFocus14Minutes,
    avgDailyFocusMinutes,
    tasksCompletedThisWeek,
    tasksCompletedPrevWeek,
    taskVelocityDelta: tasksCompletedThisWeek - tasksCompletedPrevWeek,
    habitConsistency7dPct,
    bestStreak,
    rhythmBuckets,
    peakRhythmLabel,
  }
}
