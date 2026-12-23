import { computeStreak, safeId } from '@/lib/store'
import type { MobileAppState, MobileHabit, MobileNote, MobileTask } from '@/types'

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
