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
  workspaceId: string,
  localWorkspaceId: string,
): Promise<{ tasks: MobileTask[]; habits: MobileHabit[]; notes: MobileNote[] }> {
  const clean = baseUrl.replace(/\/$/, '')
  const res = await fetch(
    `${clean}/api/sync/desktop/pull?workspaceId=${encodeURIComponent(workspaceId)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!res.ok) throw new Error(`Pull failed (HTTP ${res.status})`)
  const data = (await res.json()) as {
    tasks?: Array<{ id: string; title: string; completed?: boolean; priority?: string; dueDate?: string | null; createdAt?: string }>
    habits?: Array<{ id: string; title: string; frequency?: string; streak?: number; completedDates?: string[] }>
    notes?: Array<{ id: string; title: string; content?: string; updatedAt?: string }>
  }
  const now = new Date().toISOString()
  return {
    tasks: (data.tasks ?? []).map((t) => ({
      id: t.id,
      workspaceId: localWorkspaceId,
      title: t.title,
      completed: Boolean(t.completed),
      priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
      dueDate: t.dueDate ?? null,
      subtasks: [],
      createdAt: t.createdAt ?? now,
    })),
    habits: (data.habits ?? []).map((h) => ({
      id: h.id,
      workspaceId: localWorkspaceId,
      title: h.title,
      frequency: h.frequency === 'weekdays' || h.frequency === 'weekly' ? h.frequency : 'daily',
      streak: h.streak ?? 0,
      completedDates: h.completedDates ?? [],
    })),
    notes: (data.notes ?? []).map((n) => ({
      id: n.id,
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
  workspaceId: string,
  state: MobileAppState,
): Promise<void> {
  const clean = baseUrl.replace(/\/$/, '')
  const res = await fetch(`${clean}/api/sync/desktop/push`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      workspaceId,
      tasks: state.tasks,
      habits: state.habits,
      notes: state.notes,
      focusSessions: state.sessions.map((s) => ({
        id: s.id,
        duration: s.durationSeconds,
        completed: true,
        startedAt: s.completedAt,
        endedAt: s.completedAt,
      })),
    }),
  })
  if (!res.ok) throw new Error(`Push failed (HTTP ${res.status})`)
}
