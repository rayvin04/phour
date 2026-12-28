import { computeStreak, safeId } from './store'
import type {
  MobileAppState,
  MobileFocusSession,
  MobileHabit,
  MobileNote,
  MobileTask,
} from '../types'

const TOKEN_KEY = 'phour_mobile_sync_token'

export function getSavedSyncToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function saveSyncToken(token: string | null) {
  try {
    if (!token) localStorage.removeItem(TOKEN_KEY)
    else localStorage.setItem(TOKEN_KEY, token.trim())
  } catch {
    // ignore
  }
}

export interface RemoteWorkspaceSummary {
  id: string
  name: string
}

export async function fetchRemoteWorkspaces(baseUrl: string, token: string): Promise<RemoteWorkspaceSummary[]> {
  const clean = baseUrl.replace(/\/$/, '')
  const res = await fetch(`${clean}/api/sync/desktop/workspaces`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Sync server returned HTTP ${res.status}`)
  const data = (await res.json()) as { workspaces?: RemoteWorkspaceSummary[] }
  return data.workspaces ?? []
}

export async function pullFromPhourWeb(
  baseUrl: string,
  token: string,
  remoteWorkspaceId: string,
  localWorkspaceId: string,
): Promise<{ tasks: MobileTask[]; habits: MobileHabit[]; notes: MobileNote[] }> {
  const clean = baseUrl.replace(/\/$/, '')
  const res = await fetch(
    `${clean}/api/sync/desktop/pull?workspaceId=${encodeURIComponent(remoteWorkspaceId)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!res.ok) throw new Error(`Pull failed (HTTP ${res.status})`)
  const data = (await res.json()) as {
    tasks?: Array<{
      remoteId?: string
      id?: string
      title: string
      completed?: boolean
      archived?: boolean
      priority?: string
      dueDate?: string | null
      createdAt?: string
    }>
    habits?: Array<{
      remoteId?: string
      id?: string
      title: string
      frequency?: string
      streak?: number
      completedDates?: string[]
    }>
    notes?: Array<{
      remoteId?: string
      id?: string
      title?: string
      content?: string
      updatedAt?: string
    }>
  }
  const now = new Date().toISOString()
  return {
    tasks: (data.tasks ?? [])
      .filter((t) => !t.archived)
      .map((t) => ({
        id: t.remoteId || t.id || safeId(),
        remoteId: t.remoteId || t.id || undefined,
        workspaceId: localWorkspaceId,
        title: t.title,
        completed: Boolean(t.completed),
        priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
        dueDate: t.dueDate ?? null,
        subtasks: [],
        createdAt: t.createdAt ?? now,
      })),
    habits: (data.habits ?? []).map((h) => {
      const dates = Array.isArray(h.completedDates) ? h.completedDates : []
      return {
        id: h.remoteId || h.id || safeId(),
        remoteId: h.remoteId || h.id || undefined,
        workspaceId: localWorkspaceId,
        title: h.title,
        frequency: h.frequency === 'weekdays' || h.frequency === 'weekly' ? h.frequency : 'daily',
        streak: computeStreak(dates),
        completedDates: dates,
      }
    }),
    notes: (data.notes ?? []).map((n) => ({
      id: n.remoteId || n.id || safeId(),
      remoteId: n.remoteId || n.id || undefined,
      workspaceId: localWorkspaceId,
      title: n.title || 'Untitled note',
      content: n.content ?? '',
      pinned: false,
      updatedAt: n.updatedAt ?? now,
    })),
  }
}

export async function pushToPhourWeb(
  baseUrl: string,
  token: string,
  remoteWorkspaceId: string,
  localWorkspaceId: string,
  state: MobileAppState,
): Promise<void> {
  const clean = baseUrl.replace(/\/$/, '')
  const wsTasks = state.tasks.filter((t) => t.workspaceId === localWorkspaceId)
  const wsHabits = state.habits.filter((h) => h.workspaceId === localWorkspaceId)
  const wsNotes = state.notes.filter((n) => n.workspaceId === localWorkspaceId)
  const wsSessions = state.sessions.filter((s) => s.workspaceId === localWorkspaceId)

  const res = await fetch(`${clean}/api/sync/desktop/push`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      workspaceId: remoteWorkspaceId,
      tasks: wsTasks.map((t) => ({
        localId: t.id,
        remoteId: t.remoteId ?? null,
        title: t.title,
        completed: t.completed,
        archived: false,
        priority: t.priority,
        dueDate: t.dueDate ?? null,
      })),
      habits: wsHabits.map((h) => ({
        localId: h.id,
        remoteId: h.remoteId ?? null,
        title: h.title,
        frequency: h.frequency,
        streak: computeStreak(h.completedDates),
        completedDates: h.completedDates,
      })),
      notes: wsNotes
        .filter((n) => n.content.length <= 200_000)
        .map((n) => ({
          localId: n.id,
          remoteId: n.remoteId ?? null,
          title: n.title,
          content: n.content,
          color: 'default',
          isSticky: false,
        })),
      focusSessions: wsSessions.map((s) => ({
        localId: s.id,
        remoteId: null,
        duration: s.durationSeconds,
        completed: true,
        startedAt: s.completedAt,
        endedAt: s.completedAt,
      })),
      deleted: [],
    }),
  })
  if (!res.ok) throw new Error(`Push failed (HTTP ${res.status})`)
}

// ---------------------------------------------------------------------------
// Zero-Cloud Local Wi-Fi LAN Sync (Phour Desktop <-> Phour Mobile)
// ---------------------------------------------------------------------------

const LAN_CONFIG_KEY = 'phour_mobile_lan_config'

export interface LanSyncConfig {
  url: string
  pin: string
}

export function getSavedLanConfig(): LanSyncConfig | null {
  try {
    const raw = localStorage.getItem(LAN_CONFIG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LanSyncConfig>
    if (typeof parsed.url === 'string' && typeof parsed.pin === 'string') {
      return { url: parsed.url, pin: parsed.pin }
    }
    return null
  } catch {
    return null
  }
}

export function saveLanConfig(config: LanSyncConfig | null) {
  try {
    if (!config || !config.url.trim()) {
      localStorage.removeItem(LAN_CONFIG_KEY)
    } else {
      localStorage.setItem(
        LAN_CONFIG_KEY,
        JSON.stringify({ url: config.url.trim().replace(/\/$/, ''), pin: config.pin.trim() }),
      )
    }
  } catch {
    // ignore
  }
}

export function parseLanPairingUri(raw: string): LanSyncConfig | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    // Support phour-lan://pair?url=...&pin=...
    if (trimmed.toLowerCase().startsWith('phour-lan://')) {
      const normalized = trimmed.replace(/^phour-lan:\/\//i, 'http://')
      const parsed = new URL(normalized)
      const url = (parsed.searchParams.get('url') ?? '').trim().replace(/\/$/, '')
      const pin = (parsed.searchParams.get('pin') ?? '').trim()
      if (!url || !/^https?:\/\//i.test(url)) return null
      return { url, pin }
    }
    // Support direct http(s)://ip:port?pin=...
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed)
      const pin = (parsed.searchParams.get('pin') ?? '').trim()
      const cleanUrl = `${parsed.protocol}//${parsed.host}`
      return { url: cleanUrl, pin }
    }
  } catch {
    return null
  }
  return null
}

export async function checkLanDesktopHealth(
  baseUrl: string,
): Promise<{ ok: boolean; workspace: string }> {
  const clean = baseUrl.trim().replace(/\/$/, '')
  if (!clean) throw new Error('Enter your Desktop LAN URL first.')
  const res = await fetch(`${clean}/health`)
  if (!res.ok) throw new Error(`Desktop LAN server returned HTTP ${res.status}`)
  const data = (await res.json()) as { ok?: boolean; workspace?: string }
  if (!data.ok) throw new Error('Unexpected response from Phour Desktop.')
  return { ok: true, workspace: data.workspace ?? 'Desktop Workspace' }
}

export async function syncWithDesktopLan(
  baseUrl: string,
  pin: string,
  localWorkspaceId: string,
  localTasks: MobileTask[],
  localHabits: MobileHabit[],
  localNotes: MobileNote[] = [],
  localSessions: MobileFocusSession[] = [],
): Promise<{
  addedTasks: number
  addedHabits: number
  updatedHabits: number
  addedNotes: number
  addedSessions: number
  tasks: MobileTask[]
  habits: MobileHabit[]
  notes: MobileNote[]
  sessions: MobileFocusSession[]
}> {
  const clean = baseUrl.trim().replace(/\/$/, '')
  const cleanPin = pin.trim()
  if (!clean) throw new Error('Enter your Desktop LAN URL first.')
  if (!cleanPin) throw new Error('Enter the 6-digit pairing PIN from Phour Desktop.')

  const res = await fetch(`${clean}/api/lan-sync/merge`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Phour-Pin': cleanPin,
    },
    body: JSON.stringify({
      tasks: localTasks.map((t) => ({
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate ?? null,
      })),
      habits: localHabits.map((h) => ({
        title: h.title,
        frequency: h.frequency,
        completedDates: h.completedDates,
      })),
      notes: localNotes
        .filter((n) => n.content.length <= 200_000)
        .map((n) => ({
          title: n.title,
          content: n.content,
          pinned: n.pinned,
        })),
      sessions: localSessions.map((s) => ({
        durationSeconds: s.durationSeconds,
        completedAt: s.completedAt,
      })),
    }),
  })
  if (res.status === 401) {
    throw new Error('Invalid pairing PIN. Check Settings → Local Wi-Fi Sync on Phour Desktop.')
  }
  if (!res.ok) {
    throw new Error(`Wi-Fi LAN sync failed (HTTP ${res.status})`)
  }
  const data = (await res.json()) as {
    ok?: boolean
    addedTasks?: number
    addedHabits?: number
    updatedHabits?: number
    addedNotes?: number
    addedSessions?: number
    tasks?: Array<{
      id?: string
      title: string
      completed?: boolean
      archived?: boolean
      priority?: string
      dueDate?: string | null
      createdAt?: string
    }>
    habits?: Array<{
      id?: string
      title: string
      frequency?: string
      completedDates?: string[]
    }>
    notes?: Array<{
      id?: string
      title?: string
      content?: string
      pinned?: boolean
      updatedAt?: string
    }>
    sessions?: Array<{
      id?: string
      duration?: number
      startedAt?: string
      endedAt?: string | null
    }>
  }

  const now = new Date().toISOString()
  const localSubtaskMap = new Map<string, MobileTask['subtasks']>()
  for (const lt of localTasks) {
    if (lt.subtasks && lt.subtasks.length > 0) {
      localSubtaskMap.set(lt.title.trim().toLowerCase(), lt.subtasks)
    }
  }
  const localPinnedMap = new Map<string, boolean>()
  for (const ln of localNotes) {
    if (ln.pinned) localPinnedMap.set(ln.title.trim().toLowerCase(), true)
  }

  const mergedTasks: MobileTask[] = (data.tasks ?? [])
    .filter((t) => !t.archived)
    .map((t) => ({
      id: t.id || safeId(),
      workspaceId: localWorkspaceId,
      title: t.title,
      completed: Boolean(t.completed),
      priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
      dueDate: t.dueDate ?? null,
      subtasks: localSubtaskMap.get(t.title.trim().toLowerCase()) ?? [],
      createdAt: t.createdAt ?? now,
    }))

  const mergedHabits: MobileHabit[] = (data.habits ?? []).map((h) => {
    const dates = Array.isArray(h.completedDates) ? h.completedDates : []
    const freq =
      h.frequency === 'weekdays' || h.frequency === 'weekly' ? h.frequency : 'daily'
    return {
      id: h.id || safeId(),
      workspaceId: localWorkspaceId,
      title: h.title,
      frequency: freq,
      streak: computeStreak(dates),
      completedDates: dates,
    }
  })

  const mergedNotes: MobileNote[] = (data.notes ?? []).map((n) => {
    const title = (n.title || 'Untitled note').trim()
    return {
      id: n.id || safeId(),
      workspaceId: localWorkspaceId,
      title,
      content: n.content ?? '',
      pinned: Boolean(n.pinned || localPinnedMap.get(title.toLowerCase())),
      updatedAt: n.updatedAt ?? now,
    }
  })

  const mergedSessions: MobileFocusSession[] = (data.sessions ?? [])
    .filter((s) => typeof s.duration === 'number' && s.duration > 0)
    .map((s) => ({
      id: s.id || safeId(),
      workspaceId: localWorkspaceId,
      durationSeconds: s.duration ?? 0,
      completedAt: s.endedAt || s.startedAt || now,
    }))

  return {
    addedTasks: data.addedTasks ?? 0,
    addedHabits: data.addedHabits ?? 0,
    updatedHabits: data.updatedHabits ?? 0,
    addedNotes: data.addedNotes ?? 0,
    addedSessions: data.addedSessions ?? 0,
    tasks: mergedTasks,
    habits: mergedHabits,
    notes: mergedNotes,
    sessions: mergedSessions,
  }
}
