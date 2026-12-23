import type { MobileAppState } from '../types'

const STORAGE_KEY = 'phour_mobile_v2_state'

export function safeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function computeStreak(completedDates: string[]): number {
  const set = new Set(completedDates)
  const cursor = new Date()
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (!set.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
  }
  let streak = 0
  while (set.has(fmt(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function todayIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function lastNDates(n: number): string[] {
  const out: string[] = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(now.getDate() - i)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    out.push(`${y}-${m}-${day}`)
  }
  return out
}

export function createSeedState(): MobileAppState {
  const today = todayIso()
  const recent = lastNDates(5)
  const now = new Date().toISOString()

  return {
    theme: 'dark',
    activeWorkspaceId: 'personal',
    workspaces: [
      { id: 'personal', name: 'Personal', accentId: 'violet', coverPreset: 'starlit', iconPreset: 'moon' },
      { id: 'studio', name: 'Studio', accentId: 'cyan', coverPreset: 'mountain', iconPreset: 'rocket' },
    ],
    tasks: [
      {
        id: 'mt-1',
        workspaceId: 'personal',
        title: 'Review Phour Mobile v2.0 flows',
        completed: false,
        priority: 'high',
        dueDate: today,
        subtasks: [
          { id: 'st-1', title: 'Check dark & light contrast', completed: true },
          { id: 'st-2', title: 'Test offline JSON backup', completed: false },
        ],
        createdAt: now,
      },
      { id: 'mt-2', workspaceId: 'personal', title: 'Draft weekly product notes', completed: false, priority: 'medium', dueDate: today, subtasks: [], createdAt: now },
      { id: 'mt-3', workspaceId: 'personal', title: 'Sync desktop vault over Wi-Fi', completed: true, priority: 'low', dueDate: today, subtasks: [], createdAt: now },
      { id: 'mt-4', workspaceId: 'personal', title: 'Evening 20m reading block', completed: false, priority: 'low', dueDate: today, subtasks: [], createdAt: now },
      { id: 'mt-5', workspaceId: 'studio', title: 'Publish Phour Desktop v1.1 release', completed: false, priority: 'high', dueDate: today, subtasks: [], createdAt: now },
      { id: 'mt-6', workspaceId: 'studio', title: 'Record 30s Focus Runway demo clip', completed: false, priority: 'medium', dueDate: today, subtasks: [], createdAt: now },
    ],
    habits: [
      { id: 'mh-1', workspaceId: 'personal', title: '25m deep focus', frequency: 'daily', streak: 6, completedDates: recent },
      { id: 'mh-2', workspaceId: 'personal', title: 'Read 15 pages', frequency: 'daily', streak: 4, completedDates: recent.slice(0, 4) },
      { id: 'mh-3', workspaceId: 'personal', title: 'Morning walk', frequency: 'daily', streak: 9, completedDates: recent },
      { id: 'mh-4', workspaceId: 'studio', title: 'Ship one improvement daily', frequency: 'weekdays', streak: 5, completedDates: recent },
    ],
    notes: [
      {
        id: 'mn-1',
        workspaceId: 'personal',
        title: 'Phour Mobile Scratchpad',
        content: '# Offline-First on Your Phone\n\n- Instant local storage with zero loading spinners\n- Shares the same Sync Protocol as Phour Desktop v1.1\n- Crisp Focus Runway & habit streaks on the go',
        pinned: true,
        updatedAt: now,
      },
      {
        id: 'mn-2',
        workspaceId: 'personal',
        title: 'Reading list',
        content: '- The Creative Act\n- Designing Fluid Interfaces\n- Shape Up',
        pinned: false,
        updatedAt: now,
      },
      {
        id: 'mn-3',
        workspaceId: 'studio',
        title: 'Release Checklist',
        content: '# Launch Prep\n\n- Upload Windows .exe & .msi to GitHub Releases\n- Verify phour.r4yv.tech Download link',
        pinned: true,
        updatedAt: now,
      },
    ],
    sessions: [
      { id: 'ms-1', workspaceId: 'personal', durationSeconds: 1500, completedAt: now },
      { id: 'ms-2', workspaceId: 'personal', durationSeconds: 1500, completedAt: now },
      { id: 'ms-3', workspaceId: 'studio', durationSeconds: 2700, completedAt: now },
    ],
    syncBaseUrl: 'https://phour.r4yv.tech',
    syncConnected: false,
    lastSyncedAt: null,
  }
}

export function loadState(): MobileAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as MobileAppState
      const fallbackWs = parsed.activeWorkspaceId || parsed.workspaces?.[0]?.id || 'personal'
      return {
        ...parsed,
        tasks: (parsed.tasks ?? []).map((t) => ({ ...t, workspaceId: t.workspaceId || fallbackWs, subtasks: t.subtasks ?? [] })),
        habits: (parsed.habits ?? []).map((h) => ({ ...h, workspaceId: h.workspaceId || fallbackWs })),
        notes: (parsed.notes ?? []).map((n) => ({ ...n, workspaceId: n.workspaceId || fallbackWs })),
        sessions: (parsed.sessions ?? []).map((s) => ({ ...s, workspaceId: s.workspaceId || fallbackWs })),
      }
    }
  } catch {
    // ignore storage errors
  }
  return createSeedState()
}

export function saveState(state: MobileAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage errors
  }
}
