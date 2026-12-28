export interface Profile {
  id: string
  name: string
  vaultPath: string
  accentId: string
  coverPreset?: string | null
  coverColor?: string | null
  coverImagePath?: string | null
  iconPreset?: string | null
  createdAt: string
}

export interface ProfilesState {
  activeProfileId: string
  profiles: Profile[]
}

export interface AppSettings {
  theme: 'dark' | 'light'
  accentId: string
  closeToTray: boolean
  micaEffect: boolean
  syncBaseUrl: string
}

export type TaskPriority = 'low' | 'medium' | 'high'
export type TaskRecurrence = 'daily' | 'weekdays' | 'weekly' | 'monthly'

export interface Task {
  id: string
  remoteId?: string | null
  title: string
  description?: string | null
  completed: boolean
  archived: boolean
  priority: TaskPriority
  dueDate?: string | null
  dueTime?: string | null
  tagIds: string[]
  estimatedDuration?: number | null
  completedAt?: string | null
  notes?: string | null
  recurrence?: TaskRecurrence | null
  linkedNoteId?: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTaskInput {
  title: string
  description?: string
  priority?: TaskPriority
  dueDate?: string
  dueTime?: string
  tagIds?: string[]
  estimatedDuration?: number
  notes?: string
  recurrence?: TaskRecurrence | ''
  linkedNoteId?: string
}

export interface UpdateTaskInput {
  id: string
  title?: string
  description?: string
  completed?: boolean
  archived?: boolean
  priority?: TaskPriority
  dueDate?: string
  dueTime?: string
  tagIds?: string[]
  estimatedDuration?: number
  notes?: string
  recurrence?: TaskRecurrence | ''
  linkedNoteId?: string
}

export interface Habit {
  id: string
  remoteId?: string | null
  title: string
  frequency: 'daily' | 'weekdays' | 'weekly' | '3x_week' | '5x_week'
  streak: number
  completedDates: string[]
  createdAt: string
  updatedAt: string
}

export interface FocusSession {
  id: string
  remoteId?: string | null
  duration: number
  completed: boolean
  startedAt: string
  endedAt?: string | null
  updatedAt: string
}

export interface NoteItem {
  id: string
  remoteId?: string | null
  title: string
  fileName: string
  filePath: string
  extension: 'md' | 'txt'
  content: string
  excerpt: string
  color: string
  folder: string
  pinned: boolean
  isSticky: boolean
  updatedAt: string
}

export interface Subtask {
  id: string
  taskId: string
  title: string
  completed: boolean
  sortOrder: number
}

export interface OpenedFile {
  path: string
  name: string
  kind: 'docx' | 'md' | 'txt' | 'pdf' | 'image' | string
  lastOpenedAt: string
}

export interface StickyWindowState {
  noteId: string
  x: number
  y: number
  width: number
  height: number
  color: string
  alwaysOnTop: boolean
  isOpen: boolean
}

export interface MountedFolder {
  id: string
  label: string
  absPath: string
  pinned: boolean
  createdAt: string
}

export interface FsEntry {
  name: string
  path: string
  isDir: boolean
  extension: string
  size: number
  modifiedAt?: string | null
  editableInPhour: boolean
  readableDocx: boolean
}

export interface ZipEntryItem {
  name: string
  innerPath: string
  isDir: boolean
  extension: string
  size: number
  compressedSize: number
}

export interface TextPreviewResult {
  text: string
  encoding: string
  truncated: boolean
  totalBytes: number
}

export interface DiskUsageItem {
  name: string
  path: string
  isDir: boolean
  size: number
  fileCount: number
}

export interface DiskUsageReport {
  rootPath: string
  totalBytes: number
  totalFiles: number
  totalDirs: number
  truncated: boolean
  items: DiskUsageItem[]
}

export interface DocxBlock {
  kind: 'h1' | 'h2' | 'h3' | 'list' | 'paragraph'
  text: string
}

export interface DocxDocument {
  fileName: string
  filePath: string
  blocks: DocxBlock[]
  markdown: string
  wordCount: number
}

export interface SyncLink {
  profileId: string
  remoteWorkspaceId: string
  remoteWorkspaceName: string
  lastSyncedAt?: string | null
}

export interface RemoteWorkspace {
  id: string
  name: string
  visibility?: string | null
}

export interface SyncConflict {
  entityType: string
  localId: string
  remoteId: string
  title: string
  localUpdatedAt: string
  remoteUpdatedAt: string
}

export interface SyncDiffSummary {
  pushTasks: number
  pullTasks: number
  pushHabits: number
  pullHabits: number
  pushFocus: number
  pullFocus: number
  pushNotes: number
  pullNotes: number
  conflicts: SyncConflict[]
}

export interface SyncExecutionResult {
  syncedAt: string
  pushed: number
  pulled: number
}

export interface TrashedNote {
  fileName: string
  filePath: string
  size: number
  modifiedAt?: string | null
}

export interface VaultImportSummary {
  importedNotes: number
  importedAssets: number
  skippedFiles: number
  targetFolder: string
}

export type AiProvider = 'ollama' | 'openai'

export interface AiCopilotConfig {
  provider: AiProvider
  endpoint: string
  model: string
}

export interface AiCopilotResponse {
  content: string
  model: string
}

export interface LanSyncStatus {
  running: boolean
  url: string
  pin: string
  workspaceName: string
  pairingUri: string
}

export type CanvasCardKind = 'card' | 'image' | 'note' | 'frame'
export type CanvasEdgeSide = 'top' | 'right' | 'bottom' | 'left'

export interface CanvasCard {
  id: string
  kind?: CanvasCardKind
  title: string
  content: string
  color: string
  x: number
  y: number
  width: number
  height: number
  imagePath?: string | null
  linkedNoteId?: string | null
  updatedAt: string
}

export interface CanvasEdge {
  id: string
  fromCardId: string
  toCardId: string
  fromSide: CanvasEdgeSide
  toSide: CanvasEdgeSide
  label: string
  color: string
  updatedAt: string
}

export interface VaultBackupResult {
  zipPath: string
  fileCount: number
  totalBytes: number
}

export interface CssSnippet {
  name: string
  filePath: string
  content: string
}

export type NavSection =
  | 'home'
  | 'tasks'
  | 'habits'
  | 'focus'
  | 'notes'
  | 'canvas'
  | 'files'
  | 'settings'
