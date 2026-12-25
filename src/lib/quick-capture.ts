import { toLocalIsoDate } from '@/lib/note-templates'
import type { TaskPriority, TaskRecurrence } from '@/types/phour'

export type CaptureIntent =
  | {
      kind: 'task'
      title: string
      priority: TaskPriority
      dueDate: string | null
      dueTime: string | null
      dueLabel: string | null
      recurrence: TaskRecurrence | null
    }
  | {
      kind: 'daily-note'
      text: string
    }
  | {
      kind: 'sticky'
      title: string
      content: string
    }
  | {
      kind: 'focus'
      minutes: number
    }
  | {
      kind: 'snippet'
      query: string
    }
  | {
      kind: 'search'
      query: string
    }

export interface LocalSnippet {
  id: string
  trigger: string
  title: string
  body: string
}

const WEEKDAYS: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
  return next
}

function parseTimeToken(raw: string): string | null {
  const m12 = raw.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)$/i)
  if (m12) {
    let hour = Number(m12[1])
    const mins = m12[2] ? Number(m12[2]) : 0
    const meridiem = m12[3].toLowerCase()
    if (hour < 1 || hour > 12 || mins > 59) return null
    if (meridiem === 'pm' && hour !== 12) hour += 12
    if (meridiem === 'am' && hour === 12) hour = 0
    return `${String(hour).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
  }
  const m24 = raw.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  if (m24) {
    return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`
  }
  return null
}

/**
 * Parse natural-language task text like:
 *   "Ship v1.4 tomorrow 3pm !high"
 *   "Pay electricity bill next friday !med"
 *   "Review PR 2026-12-30 14:30"
 */
export function parseNaturalTask(raw: string, now = new Date()) {
  let working = raw.trim()
  let priority: TaskPriority = 'medium'
  let dueDate: string | null = null
  let dueLabel: string | null = null
  let dueTime: string | null = null
  let recurrence: TaskRecurrence | null = null

  // 0. Explicit multi-word recurrence markers first ("every day", "every weekday", "every week", "every month")
  //    so phrases like "Ship weekly report ... every week" never strip "weekly" from the task title.
  working = working.replace(
    /(?:^|\s)(every\s+weekdays?|every\s+day|every\s+week|every\s+month)(?=\s|$)/i,
    (_, token: string) => {
      const k = token.toLowerCase().replace(/\s+/g, ' ')
      if (k === 'every day') recurrence = 'daily'
      else if (k === 'every weekday' || k === 'every weekdays') recurrence = 'weekdays'
      else if (k === 'every week') recurrence = 'weekly'
      else if (k === 'every month') recurrence = 'monthly'
      return ' '
    },
  )

  // 1. Priority markers (!high, !h, !!, !med, !low, !l)
  working = working.replace(/(?:^|\s)(!high|!h|!!|!medium|!med|!m|!low|!l)(?=\s|$)/gi, (_, token: string) => {
    const t = token.toLowerCase()
    if (t === '!high' || t === '!h' || t === '!!') priority = 'high'
    else if (t === '!low' || t === '!l') priority = 'low'
    else priority = 'medium'
    return ' '
  })

  // 2. Explicit ISO date YYYY-MM-DD
  working = working.replace(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/, (_, iso: string) => {
    dueDate = iso
    dueLabel = iso
    return ' '
  })

  // 3. Relative day offsets: "in 3d" / "in 3 days"
  if (!dueDate) {
    working = working.replace(/(?:^|\s)in\s+(\d{1,3})\s*(?:d|days?)(?=\s|$)/i, (_, nStr: string) => {
      const days = Math.max(0, Number(nStr))
      const target = addDays(now, days)
      dueDate = toLocalIsoDate(target)
      dueLabel = days === 1 ? 'Tomorrow' : `In ${days}d (${dueDate})`
      return ' '
    })
  }

  // 4. Keywords: today / tomorrow / next week
  if (!dueDate) {
    working = working.replace(/(?:^|\s)(today|tod|tomorrow|tom|tmrw|next\s+week)(?=\s|$)/i, (_, kw: string) => {
      const k = kw.toLowerCase().replace(/\s+/g, ' ')
      if (k === 'today' || k === 'tod') {
        dueDate = toLocalIsoDate(now)
        dueLabel = 'Today'
      } else if (k === 'next week') {
        const target = addDays(now, 7)
        dueDate = toLocalIsoDate(target)
        dueLabel = `Next week (${dueDate})`
      } else {
        const target = addDays(now, 1)
        dueDate = toLocalIsoDate(target)
        dueLabel = 'Tomorrow'
      }
      return ' '
    })
  }

  // 5. Weekdays: "next monday" or "friday"
  if (!dueDate) {
    working = working.replace(
      /(?:^|\s)(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)(?=\s|$)/i,
      (_, nextKw: string | undefined, dayName: string) => {
        const targetDow = WEEKDAYS[dayName.toLowerCase()]
        if (targetDow === undefined) return ` ${nextKw ?? ''}${dayName}`
        const curDow = now.getDay()
        let delta = (targetDow - curDow + 7) % 7
        if (delta === 0 || nextKw) {
          delta = delta === 0 ? 7 : delta + (nextKw && delta < 7 ? 0 : 0)
        }
        const target = addDays(now, delta)
        dueDate = toLocalIsoDate(target)
        dueLabel = target.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
        return ' '
      },
    )
  }

  // 6. Optional time token: "at 3pm", "3:30pm", "14:00"
  working = working.replace(
    /(?:^|\s)(?:at\s+)?(\d{1,2}(?::\d{2})?(?:am|pm)|(?:[01]?\d|2[0-3]):[0-5]\d)(?=\s|$)/i,
    (full, tok: string) => {
      const parsed = parseTimeToken(tok)
      if (!parsed) return full
      dueTime = parsed
      return ' '
    },
  )

  // 7. Trailing standalone recurrence keyword (e.g. "Submit report monthly" or "Stretch daily")
  //    matched only after date/time/priority tokens are stripped, so mid-title adjectives like
  //    "Ship weekly report" are never stripped unintentionally.
  if (!recurrence) {
    working = working.replace(/\s+(daily|weekdays|weekly|monthly)\s*$/i, (_, token: string) => {
      const k = token.toLowerCase()
      if (k === 'daily') recurrence = 'daily'
      else if (k === 'weekdays') recurrence = 'weekdays'
      else if (k === 'weekly') recurrence = 'weekly'
      else if (k === 'monthly') recurrence = 'monthly'
      return ''
    })
  }

  const title = working.replace(/\s+/g, ' ').trim()
  return { title, priority, dueDate, dueTime, dueLabel, recurrence }
}

/**
 * Parse the top-level Quick Capture command line:
 *  - `t <task>` / `todo <task>` -> create task with natural-language dates & priority
 *  - `n <text>` / `note <text>` -> append to Today's Daily Note
 *  - `s <text>` / `sticky <text>` -> spawn a floating Sticky Note
 *  - `f [minutes]` / `focus [minutes]` -> start a Focus session
 *  - `;<trigger>` -> match local text snippets
 *  - anything else -> fuzzy search across vault notes, tasks, habits & actions
 */
export function parseQuickCaptureInput(raw: string, now = new Date()): CaptureIntent {
  const trimmed = raw.trim()
  if (!trimmed) return { kind: 'search', query: '' }

  if (trimmed.startsWith(';')) {
    return { kind: 'snippet', query: trimmed.slice(1).trim().toLowerCase() }
  }

  const taskMatch = trimmed.match(/^(?:t|todo|task)\s+(.+)$/i)
  if (taskMatch) {
    const parsed = parseNaturalTask(taskMatch[1], now)
    return { kind: 'task', ...parsed }
  }

  const noteMatch = trimmed.match(/^(?:n|note|daily)\s+(.+)$/i)
  if (noteMatch) {
    return { kind: 'daily-note', text: noteMatch[1].trim() }
  }

  const stickyMatch = trimmed.match(/^(?:s|sticky)\s+(.+)$/i)
  if (stickyMatch) {
    const body = stickyMatch[1].trim()
    const firstLine = body.split('\n')[0].slice(0, 42)
    return {
      kind: 'sticky',
      title: firstLine || 'Quick Note',
      content: body,
    }
  }

  const focusMatch = trimmed.match(/^(?:f|focus)(?:\s+(\d{1,3})\s*m?)?$/i)
  if (focusMatch) {
    const rawMins = focusMatch[1] ? Number(focusMatch[1]) : 25
    const minutes = Math.min(90, Math.max(5, Number.isFinite(rawMins) ? rawMins : 25))
    return { kind: 'focus', minutes }
  }

  return { kind: 'search', query: trimmed }
}

const SNIPPETS_KEY = 'phour_local_snippets_v1'

export const DEFAULT_SNIPPETS: LocalSnippet[] = [
  {
    id: 'snip-standup',
    trigger: 'standup',
    title: 'Daily Standup',
    body: 'Yesterday:\n- \n\nToday:\n- \n\nBlockers:\n- None',
  },
  {
    id: 'snip-meet',
    trigger: 'meet',
    title: 'Quick Meeting Recap',
    body: 'Thanks for the chat! Here are the quick next steps:\n1. \n2. ',
  },
  {
    id: 'snip-bug',
    trigger: 'bug',
    title: 'Bug Report',
    body: '**Steps to reproduce:**\n1. \n\n**Expected:**\n\n**Actual:**',
  },
]

export function loadLocalSnippets(): LocalSnippet[] {
  try {
    const raw = localStorage.getItem(SNIPPETS_KEY)
    if (!raw) return DEFAULT_SNIPPETS
    const parsed = JSON.parse(raw) as LocalSnippet[]
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SNIPPETS
  } catch {
    return DEFAULT_SNIPPETS
  }
}

export function saveLocalSnippets(snippets: LocalSnippet[]): void {
  try {
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets))
  } catch {
    // ignore storage limits
  }
}
