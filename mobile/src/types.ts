export type MobileTab = 'home' | 'tasks' | 'focus' | 'habits' | 'notes' | 'settings'
export type TaskPriority = 'low' | 'medium' | 'high'

export interface MobileWorkspace {
  id: string
  name: string
  accentId: string
  coverPreset: string | null
  iconPreset: string | null
}

export interface MobileSubtask {
  id: string
  title: string
  completed: boolean
}

export interface MobileTask {
  id: string
  remoteId?: string
  workspaceId: string
  title: string
  completed: boolean
  priority: TaskPriority
  dueDate: string | null
  subtasks?: MobileSubtask[]
  createdAt: string
}

export interface MobileHabit {
  id: string
  remoteId?: string
  workspaceId: string
  title: string
  frequency: 'daily' | 'weekdays' | 'weekly'
  streak: number
  completedDates: string[]
}

export interface MobileNote {
  id: string
  remoteId?: string
  workspaceId: string
  title: string
  content: string
  pinned: boolean
  updatedAt: string
}

export interface MobileFocusSession {
  id: string
  workspaceId: string
  durationSeconds: number
  completedAt: string
}

export interface MobileAppState {
  theme: 'dark' | 'light'
  activeWorkspaceId: string
  workspaces: MobileWorkspace[]
  tasks: MobileTask[]
  habits: MobileHabit[]
  notes: MobileNote[]
  sessions: MobileFocusSession[]
  syncBaseUrl: string
  syncConnected: boolean
  lastSyncedAt: string | null
}
