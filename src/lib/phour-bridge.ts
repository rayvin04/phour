import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { openPath, openUrl } from '@tauri-apps/plugin-opener'
import type {
  AppSettings,
  CanvasCard,
  CanvasCardKind,
  CanvasEdge,
  CanvasEdgeSide,
  CreateTaskInput,
  DiskUsageReport,
  DocxDocument,
  FocusSession,
  FsEntry,
  Habit,
  LanSyncStatus,
  MountedFolder,
  NoteItem,
  OpenedFile,
  Profile,
  ProfilesState,
  RemoteWorkspace,
  StickyWindowState,
  Subtask,
  SyncDiffSummary,
  SyncExecutionResult,
  SyncLink,
  Task,
  TextPreviewResult,
  TrashedNote,
  UpdateTaskInput,
  VaultImportSummary,
  ZipEntryItem,
  AiCopilotResponse,
} from '@/types/phour'
import { todayIso } from '@/lib/theme'

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

// ---------------------------------------------------------------------------
// Browser Fallback Store (lets us preview & QA cleanly in Vite browser too)
// ---------------------------------------------------------------------------
const BROWSER_KEY = 'phour_desktop_preview_v1'
let memoryPreviewDb: PreviewDb | null = null

interface PreviewDb {
  profiles: ProfilesState
  settings: AppSettings
  tasks: Task[]
  habits: Habit[]
  focus: FocusSession[]
  notes: NoteItem[]
  folders: MountedFolder[]
  subtasks: Subtask[]
  openedFiles: OpenedFile[]
  canvasCards: CanvasCard[]
  canvasEdges?: CanvasEdge[]
  syncToken: string | null
  syncLink: SyncLink | null
}

function readPreviewDb(): PreviewDb {
  try {
    const raw = localStorage.getItem(BROWSER_KEY)
    if (raw) {
      return JSON.parse(raw) as PreviewDb
    }
  } catch {
    if (memoryPreviewDb) return memoryPreviewDb
  }
  const now = new Date().toISOString()
  const today = todayIso()
  const seed: PreviewDb = {
    profiles: {
      activeProfileId: 'personal',
      profiles: [
        {
          id: 'personal',
          name: 'Personal',
          vaultPath: 'C:\\Users\\You\\Documents\\Phour\\Personal',
          accentId: 'violet',
          createdAt: now,
        },
      ],
    },
    settings: {
      theme: 'dark',
      accentId: 'violet',
      closeToTray: true,
      micaEffect: true,
      syncBaseUrl: 'https://phour.r4yv.tech',
    },
    tasks: [
      {
        id: 't-1',
        title: 'Pop out a sticky note with Ctrl+Alt+N',
        description: 'Pin a quick scratchpad right over your active window.',
        completed: false,
        archived: false,
        priority: 'high',
        dueDate: today,
        tagIds: ['desktop'],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't-2',
        title: 'Mount a local project folder in Files',
        description: 'Open .md, .txt, and .docx files straight from disk.',
        completed: false,
        archived: false,
        priority: 'medium',
        dueDate: today,
        tagIds: ['workspace'],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't-3',
        title: 'Review local-first sync bridge spec',
        completed: true,
        archived: false,
        priority: 'low',
        dueDate: today,
        tagIds: ['sync'],
        completedAt: now,
        createdAt: now,
        updatedAt: now,
      },
    ],
    habits: [
      {
        id: 'h-1',
        title: '25m deep focus block',
        frequency: 'daily',
        streak: 4,
        completedDates: [today],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'h-2',
        title: 'Read 15 pages',
        frequency: 'daily',
        streak: 2,
        completedDates: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    focus: [
      {
        id: 'f-1',
        duration: 1500,
        completed: true,
        startedAt: now,
        endedAt: now,
        updatedAt: now,
      },
    ],
    notes: [
      {
        id: 'n-1',
        title: 'Welcome to Phour',
        fileName: 'Welcome to Phour.md',
        filePath: 'C:\\Users\\You\\Documents\\Phour\\Personal\\notes\\Welcome to Phour.md',
        extension: 'md',
        content:
          '# Welcome to Phour Desktop\n\nEverything here lives privately on your computer.\n\n- Notes are real `.md` and `.txt` files inside your local vault folder.\n- Tasks, habits, and focus sessions live in a tiny local SQLite file (`phour.db`).\n- Pop out any note as a floating Windows sticky note (`Ctrl+Alt+N`).\n',
        excerpt: 'Everything here lives privately on your computer.',
        color: 'default',
        folder: '',
        pinned: true,
        isSticky: false,
        updatedAt: now,
      },
      {
        id: 'n-2',
        title: 'Desk scratchpad',
        fileName: 'Desk scratchpad.md',
        filePath: 'C:\\Users\\You\\Documents\\Phour\\Personal\\stickies\\Desk scratchpad.md',
        extension: 'md',
        content: '- Ship Windows v1 installer\n- Test .docx import\n- Pin Today widget to desktop',
        excerpt: 'Ship Windows v1 installer',
        color: 'amber',
        folder: '',
        pinned: false,
        isSticky: true,
        updatedAt: now,
      },
    ],
    folders: [],
    subtasks: [],
    openedFiles: [],
    canvasCards: [],
    syncToken: null,
    syncLink: null,
  }
  memoryPreviewDb = seed
  try {
    localStorage.setItem(BROWSER_KEY, JSON.stringify(seed))
  } catch {
    // ignore storage errors in restricted sandboxes
  }
  return seed
}

function writePreviewDb(db: PreviewDb) {
  memoryPreviewDb = db
  try {
    localStorage.setItem(BROWSER_KEY, JSON.stringify(db))
  } catch {
    // ignore storage errors in restricted sandboxes
  }
}

// ---------------------------------------------------------------------------
// Unified Phour Desktop API
// ---------------------------------------------------------------------------

export const phourApi = {
  // Profiles & Settings
  async getProfilesState(): Promise<ProfilesState> {
    if (isTauriRuntime()) return invoke('get_profiles_state')
    return readPreviewDb().profiles
  },
  async switchProfile(profileId: string): Promise<ProfilesState> {
    if (isTauriRuntime()) return invoke('switch_profile', { profileId })
    const db = readPreviewDb()
    db.profiles.activeProfileId = profileId
    writePreviewDb(db)
    return db.profiles
  },
  async createProfile(name: string, customPath?: string, accentId?: string): Promise<Profile> {
    if (isTauriRuntime()) return invoke('create_profile', { name, customPath, accentId })
    const db = readPreviewDb()
    const profile: Profile = {
      id: crypto.randomUUID(),
      name,
      vaultPath: customPath || `C:\\Users\\You\\Documents\\Phour\\${name}`,
      accentId: accentId || 'violet',
      createdAt: new Date().toISOString(),
    }
    db.profiles.profiles.push(profile)
    db.profiles.activeProfileId = profile.id
    writePreviewDb(db)
    return profile
  },
  async getSettings(): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke('get_app_settings')
    return readPreviewDb().settings
  },
  async updateSettings(settings: AppSettings): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke('update_app_settings', { settings })
    const db = readPreviewDb()
    db.settings = settings
    writePreviewDb(db)
    return settings
  },

  // Tasks
  async listTasks(): Promise<Task[]> {
    if (isTauriRuntime()) return invoke('list_tasks')
    return readPreviewDb().tasks
  },
  async createTask(input: CreateTaskInput): Promise<Task> {
    if (isTauriRuntime()) return invoke('create_task', { input })
    const db = readPreviewDb()
    const now = new Date().toISOString()
    const task: Task = {
      id: crypto.randomUUID(),
      title: input.title,
      description: input.description ?? null,
      completed: false,
      archived: false,
      priority: input.priority ?? 'medium',
      dueDate: input.dueDate ?? null,
      dueTime: input.dueTime ?? null,
      tagIds: input.tagIds ?? [],
      estimatedDuration: input.estimatedDuration ?? null,
      notes: input.notes ?? null,
      recurrence: input.recurrence || null,
      linkedNoteId: input.linkedNoteId || null,
      createdAt: now,
      updatedAt: now,
    }
    db.tasks.unshift(task)
    writePreviewDb(db)
    return task
  },
  async updateTask(input: UpdateTaskInput): Promise<Task> {
    if (isTauriRuntime()) return invoke('update_task', { input })
    const db = readPreviewDb()
    const idx = db.tasks.findIndex((t) => t.id === input.id)
    if (idx === -1) throw new Error('Task not found')
    const prev = db.tasks[idx]
    const updated: Task = {
      ...prev,
      ...input,
      recurrence: input.recurrence !== undefined ? (input.recurrence || null) : prev.recurrence ?? null,
      linkedNoteId: input.linkedNoteId !== undefined ? (input.linkedNoteId || null) : prev.linkedNoteId ?? null,
      completedAt:
        input.completed !== undefined
          ? input.completed
            ? new Date().toISOString()
            : null
          : prev.completedAt,
      updatedAt: new Date().toISOString(),
    }
    db.tasks[idx] = updated
    if (!prev.completed && updated.completed && updated.recurrence) {
      const base = updated.dueDate ? new Date(`${updated.dueDate}T12:00:00`) : new Date()
      if (updated.recurrence === 'daily') base.setDate(base.getDate() + 1)
      else if (updated.recurrence === 'weekdays') {
        base.setDate(base.getDate() + 1)
        while (base.getDay() === 0 || base.getDay() === 6) base.setDate(base.getDate() + 1)
      } else if (updated.recurrence === 'weekly') base.setDate(base.getDate() + 7)
      else if (updated.recurrence === 'monthly') base.setMonth(base.getMonth() + 1)
      const nextDue = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`
      const now = new Date().toISOString()
      db.tasks.unshift({
        ...updated,
        id: crypto.randomUUID(),
        completed: false,
        completedAt: null,
        dueDate: nextDue,
        createdAt: now,
        updatedAt: now,
      })
    }
    writePreviewDb(db)
    return updated
  },
  async deleteTask(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_task', { id })
    const db = readPreviewDb()
    db.tasks = db.tasks.filter((t) => t.id !== id)
    writePreviewDb(db)
  },

  // Habits
  async listHabits(): Promise<Habit[]> {
    if (isTauriRuntime()) return invoke('list_habits')
    return readPreviewDb().habits
  },
  async createHabit(title: string, frequency: Habit['frequency'] = 'daily'): Promise<Habit> {
    if (isTauriRuntime()) return invoke('create_habit', { input: { title, frequency } })
    const db = readPreviewDb()
    const now = new Date().toISOString()
    const habit: Habit = {
      id: crypto.randomUUID(),
      title,
      frequency,
      streak: 0,
      completedDates: [],
      createdAt: now,
      updatedAt: now,
    }
    db.habits.push(habit)
    writePreviewDb(db)
    return habit
  },
  async toggleHabitDate(id: string, dateIso: string): Promise<Habit> {
    if (isTauriRuntime()) return invoke('toggle_habit_date', { id, dateIso })
    const db = readPreviewDb()
    const habit = db.habits.find((h) => h.id === id)
    if (!habit) throw new Error('Habit not found')
    if (habit.completedDates.includes(dateIso)) {
      habit.completedDates = habit.completedDates.filter((d) => d !== dateIso)
    } else {
      habit.completedDates = [...habit.completedDates, dateIso].sort()
    }
    const dateSet = new Set(habit.completedDates)
    const cursor = new Date()
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    if (!dateSet.has(fmt(cursor))) cursor.setDate(cursor.getDate() - 1)
    let streak = 0
    while (dateSet.has(fmt(cursor))) {
      streak += 1
      cursor.setDate(cursor.getDate() - 1)
    }
    habit.streak = streak
    habit.updatedAt = new Date().toISOString()
    writePreviewDb(db)
    return habit
  },
  async deleteHabit(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_habit', { id })
    const db = readPreviewDb()
    db.habits = db.habits.filter((h) => h.id !== id)
    writePreviewDb(db)
  },

  // Focus
  async listFocusSessions(): Promise<FocusSession[]> {
    if (isTauriRuntime()) return invoke('list_focus_sessions')
    return readPreviewDb().focus
  },
  async createFocusSession(input: {
    duration: number
    completed: boolean
    startedAt: string
    endedAt?: string
  }): Promise<FocusSession> {
    if (isTauriRuntime()) return invoke('create_focus_session', { input })
    const db = readPreviewDb()
    const session: FocusSession = {
      id: crypto.randomUUID(),
      ...input,
      updatedAt: new Date().toISOString(),
    }
    db.focus.unshift(session)
    writePreviewDb(db)
    return session
  },

  // Notes & .docx
  async listNotes(): Promise<NoteItem[]> {
    if (isTauriRuntime()) return invoke('list_notes')
    return readPreviewDb().notes
  },
  async getNote(id: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('get_note', { id })
    const found = readPreviewDb().notes.find((n) => n.id === id)
    if (!found) throw new Error('Note not found')
    return found
  },
  async createNote(input: {
    title: string
    content?: string
    extension?: 'md' | 'txt'
    color?: string
    folder?: string
    pinned?: boolean
    isSticky?: boolean
  }): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('create_note', { input })
    const db = readPreviewDb()
    const now = new Date().toISOString()
    const ext = input.extension ?? 'md'
    const note: NoteItem = {
      id: crypto.randomUUID(),
      title: input.title || 'Untitled note',
      fileName: `${input.title || 'Untitled note'}.${ext}`,
      filePath: `C:\\Users\\You\\Documents\\Phour\\Personal\\notes\\${input.title || 'Untitled'}.${ext}`,
      extension: ext,
      content: input.content ?? '',
      excerpt: (input.content ?? '').slice(0, 90) || 'Empty note',
      color: input.color ?? (input.isSticky ? 'amber' : 'default'),
      folder: input.folder ?? '',
      pinned: input.pinned ?? false,
      isSticky: input.isSticky ?? false,
      updatedAt: now,
    }
    db.notes.unshift(note)
    writePreviewDb(db)
    return note
  },
  async updateNote(input: {
    id: string
    title?: string
    content?: string
    color?: string
    folder?: string
    pinned?: boolean
    isSticky?: boolean
  }): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('update_note', { input })
    const db = readPreviewDb()
    const idx = db.notes.findIndex((n) => n.id === input.id)
    if (idx === -1) throw new Error('Note not found')
    const merged: NoteItem = {
      ...db.notes[idx],
      ...input,
      excerpt:
        input.content !== undefined
          ? input.content.trim().split('\n')[0]?.slice(0, 100) || 'Empty note'
          : db.notes[idx].excerpt,
      updatedAt: new Date().toISOString(),
    }
    db.notes[idx] = merged
    writePreviewDb(db)
    return merged
  },
  async deleteNote(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_note', { id })
    const db = readPreviewDb()
    db.notes = db.notes.filter((n) => n.id !== id)
    writePreviewDb(db)
  },
  async readDocx(filePath: string): Promise<DocxDocument> {
    if (isTauriRuntime()) return invoke('read_docx', { filePath })
    throw new Error('Opening local .docx files requires the native Windows Tauri desktop app.')
  },
  async importDocxAsNote(filePath: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('import_docx_as_note', { filePath })
    throw new Error('Importing .docx files requires the native Windows Tauri desktop app.')
  },

  // Mounted Folders & Local Explorer
  async listMountedFolders(): Promise<MountedFolder[]> {
    if (isTauriRuntime()) return invoke('list_mounted_folders')
    return readPreviewDb().folders
  },
  async mountFolder(absPath: string, label?: string): Promise<MountedFolder> {
    if (isTauriRuntime()) return invoke('mount_folder', { absPath, label })
    const db = readPreviewDb()
    const folder: MountedFolder = {
      id: crypto.randomUUID(),
      label: label || absPath.split(/[\\/]/).pop() || 'Folder',
      absPath,
      pinned: true,
      createdAt: new Date().toISOString(),
    }
    db.folders.push(folder)
    writePreviewDb(db)
    return folder
  },
  async unmountFolder(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('unmount_folder', { id })
    const db = readPreviewDb()
    db.folders = db.folders.filter((f) => f.id !== id)
    writePreviewDb(db)
  },
  async listDirectory(dirPath: string): Promise<FsEntry[]> {
    if (isTauriRuntime()) return invoke('list_directory', { dirPath })
    return []
  },
  async readExternalTextFile(filePath: string): Promise<string> {
    if (isTauriRuntime()) return invoke('read_external_text_file', { filePath })
    return ''
  },
  async writeExternalTextFile(filePath: string, content: string): Promise<void> {
    if (isTauriRuntime()) return invoke('write_external_text_file', { filePath, content })
  },
  async readTextFileSmart(filePath: string): Promise<TextPreviewResult> {
    if (isTauriRuntime()) return invoke('read_text_file_smart', { filePath })
    const text = await this.readExternalTextFile(filePath)
    return { text, encoding: 'UTF-8', truncated: false, totalBytes: text.length }
  },
  async searchDirectoryRecursive(
    rootDir: string,
    query: string,
    maxResults?: number,
  ): Promise<FsEntry[]> {
    if (isTauriRuntime()) {
      return invoke('search_directory_recursive', {
        rootDir,
        query,
        maxResults: maxResults ?? null,
      })
    }
    const list = await this.listDirectory(rootDir)
    const q = query.trim().toLowerCase()
    return list.filter((e) => !q || e.name.toLowerCase().includes(q))
  },
  async readFileDataUrl(filePath: string): Promise<string> {
    if (isTauriRuntime()) return invoke('read_file_data_url', { filePath })
    throw new Error('Inline binary preview requires the native Windows app.')
  },
  async listZipEntries(zipPath: string, innerPrefix = ''): Promise<ZipEntryItem[]> {
    if (isTauriRuntime()) return invoke('list_zip_entries', { zipPath, innerPrefix })
    return []
  },
  async readZipEntryText(zipPath: string, innerPath: string): Promise<TextPreviewResult> {
    if (isTauriRuntime()) return invoke('read_zip_entry_text', { zipPath, innerPath })
    return { text: '', encoding: 'UTF-8', truncated: false, totalBytes: 0 }
  },
  async readZipEntryDataUrl(zipPath: string, innerPath: string): Promise<string> {
    if (isTauriRuntime()) return invoke('read_zip_entry_data_url', { zipPath, innerPath })
    throw new Error('Archive media preview requires the native Windows app.')
  },
  async extractZipArchive(zipPath: string, destDir?: string): Promise<string> {
    if (isTauriRuntime()) {
      return invoke('extract_zip_archive', { zipPath, destDir: destDir ?? null })
    }
    throw new Error('Archive extraction requires the native Windows app.')
  },
  async createFolderInDir(parentDir: string, folderName: string): Promise<FsEntry> {
    if (isTauriRuntime()) return invoke('create_folder_in_dir', { parentDir, folderName })
    throw new Error('Creating folders requires the native Windows app.')
  },
  async renameEntrySafe(targetPath: string, newName: string): Promise<FsEntry> {
    if (isTauriRuntime()) return invoke('rename_entry_safe', { targetPath, newName })
    throw new Error('Renaming files requires the native Windows app.')
  },
  async duplicateEntrySafe(targetPath: string): Promise<FsEntry> {
    if (isTauriRuntime()) return invoke('duplicate_entry_safe', { targetPath })
    throw new Error('Duplicating files requires the native Windows app.')
  },
  async transferEntrySafe(
    sourcePath: string,
    destDir: string,
    moveItem: boolean,
  ): Promise<FsEntry> {
    if (isTauriRuntime()) {
      return invoke('transfer_entry_safe', { sourcePath, destDir, moveItem })
    }
    throw new Error('Copying/moving files requires the native Windows app.')
  },
  async scanFolderDiskUsage(dirPath: string): Promise<DiskUsageReport> {
    if (isTauriRuntime()) return invoke('scan_folder_disk_usage', { dirPath })
    return {
      rootPath: dirPath,
      totalBytes: 0,
      totalFiles: 0,
      totalDirs: 0,
      truncated: false,
      items: [],
    }
  },
  async importTextFileAsNote(filePath: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('import_text_file_as_note', { filePath })
    const text = await this.readExternalTextFile(filePath)
    const name = filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Imported note'
    return this.createNote({ title: name, content: text, extension: 'md', folder: 'Imports' })
  },

  // Subtasks
  async listSubtasks(taskId: string): Promise<Subtask[]> {
    if (isTauriRuntime()) return invoke('list_subtasks', { taskId })
    return (readPreviewDb().subtasks ?? []).filter((s) => s.taskId === taskId)
  },
  async createSubtask(taskId: string, title: string): Promise<Subtask> {
    if (isTauriRuntime()) return invoke('create_subtask', { taskId, title })
    const db = readPreviewDb()
    const item: Subtask = {
      id: crypto.randomUUID(),
      taskId,
      title,
      completed: false,
      sortOrder: (db.subtasks ?? []).length + 1,
    }
    db.subtasks = [...(db.subtasks ?? []), item]
    writePreviewDb(db)
    return item
  },
  async toggleSubtask(id: string, completed: boolean): Promise<void> {
    if (isTauriRuntime()) return invoke('toggle_subtask', { id, completed })
    const db = readPreviewDb()
    db.subtasks = (db.subtasks ?? []).map((s) => (s.id === id ? { ...s, completed } : s))
    writePreviewDb(db)
  },
  async deleteSubtask(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_subtask', { id })
    const db = readPreviewDb()
    db.subtasks = (db.subtasks ?? []).filter((s) => s.id !== id)
    writePreviewDb(db)
  },

  // Persistent Opened PC Files
  async listOpenedFiles(): Promise<OpenedFile[]> {
    if (isTauriRuntime()) return invoke('list_opened_files')
    return readPreviewDb().openedFiles ?? []
  },
  async recordOpenedFile(path: string, name: string, kind: string): Promise<OpenedFile> {
    if (isTauriRuntime()) return invoke('record_opened_file', { path, name, kind })
    const db = readPreviewDb()
    const entry: OpenedFile = { path, name, kind, lastOpenedAt: new Date().toISOString() }
    db.openedFiles = [entry, ...(db.openedFiles ?? []).filter((f) => f.path !== path)].slice(0, 30)
    writePreviewDb(db)
    return entry
  },
  async removeOpenedFile(path: string): Promise<void> {
    if (isTauriRuntime()) return invoke('remove_opened_file', { path })
    const db = readPreviewDb()
    db.openedFiles = (db.openedFiles ?? []).filter((f) => f.path !== path)
    writePreviewDb(db)
  },

  // Widgets & Sticky Windows
  async openStickyNote(noteId?: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('open_sticky_note', { noteId: noteId ?? null })
    if (noteId) return this.getNote(noteId)
    return this.createNote({ title: 'Quick Note', color: 'amber', isSticky: true })
  },
  async saveStickyWindowState(stickyState: StickyWindowState): Promise<void> {
    if (isTauriRuntime()) return invoke('save_sticky_window_state', { stickyState })
  },
  async toggleWidget(kind: 'todo' | 'habits' | 'focus'): Promise<boolean> {
    if (isTauriRuntime()) return invoke('toggle_widget', { kind })
    window.open(
      `${window.location.origin}/?surface=widget-${kind}`,
      `phour-${kind}`,
      kind === 'focus' ? 'width=270,height=210' : 'width=350,height=430',
    )
    return true
  },
  async closeAllFloatingWindows(): Promise<number> {
    if (isTauriRuntime()) return invoke('close_all_floating_windows')
    return 0
  },
  async setWindowPin(alwaysOnTop: boolean): Promise<void> {
    if (!isTauriRuntime()) return
    const win = getCurrentWindow()
    await invoke('set_window_pin', { label: win.label, alwaysOnTop })
  },

  // Native Dialogs & Opener
  async pickFolderDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null
    const selected = await openDialog({ directory: true, multiple: false, title: 'Select Folder' })
    return typeof selected === 'string' ? selected : null
  },
  async pickDocxOrTextDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null
    const selected = await openDialog({
      directory: false,
      multiple: false,
      title: 'Open Document in Phour',
      filters: [
        { name: 'All Supported', extensions: ['docx', 'md', 'txt', 'pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'json', 'csv', 'html'] },
        { name: 'Documents', extensions: ['docx', 'md', 'txt', 'pdf'] },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] },
      ],
    })
    return typeof selected === 'string' ? selected : null
  },
  async pickImageDialog(): Promise<string | null> {
    if (!isTauriRuntime()) return null
    const selected = await openDialog({
      directory: false,
      multiple: false,
      title: 'Choose Image',
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
    })
    return typeof selected === 'string' ? selected : null
  },
  async openInOs(targetPath: string): Promise<void> {
    if (isTauriRuntime()) {
      await openPath(targetPath)
    }
  },
  async openExternalUrl(url: string): Promise<void> {
    if (isTauriRuntime()) {
      await openUrl(url)
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  },

  // Window Controls
  async minimizeWindow(): Promise<void> {
    if (isTauriRuntime()) await getCurrentWindow().minimize()
  },
  async toggleMaximizeWindow(): Promise<void> {
    if (isTauriRuntime()) await getCurrentWindow().toggleMaximize()
  },
  async closeWindow(): Promise<void> {
    if (isTauriRuntime()) await invoke('close_current_window')
    else window.close()
  },
  async setStickyLayoutMode(
    mode:
      | 'normal'
      | 'shaded'
      | 'dock-left'
      | 'dock-right'
      | 'peek-left'
      | 'peek-right'
      | 'corner-tl'
      | 'corner-tr'
      | 'corner-bl'
      | 'corner-br'
      | 'expand-tl'
      | 'expand-tr'
      | 'expand-bl'
      | 'expand-br'
      | 'hide',
    restore?: { x: number; y: number; width: number; height: number },
  ): Promise<{ x: number; y: number; width: number; height: number }> {
    if (isTauriRuntime()) {
      return invoke('set_sticky_layout_mode', { mode, restore: restore ?? null })
    }
    return restore ?? { x: 160, y: 140, width: 320, height: 360 }
  },
  async toggleAllStickies(): Promise<boolean> {
    if (isTauriRuntime()) return invoke('toggle_all_stickies')
    return true
  },
  async openNoteInMain(noteId: string): Promise<void> {
    if (isTauriRuntime()) {
      await invoke('open_note_in_main', { noteId })
    }
  },
  async toggleQuickCapture(): Promise<boolean> {
    if (isTauriRuntime()) return invoke('toggle_quick_capture')
    return true
  },
  async hideQuickCapture(): Promise<void> {
    if (isTauriRuntime()) await invoke('hide_quick_capture')
  },
  async launchFocusInMain(minutes: number): Promise<void> {
    if (isTauriRuntime()) await invoke('launch_focus_in_main', { minutes })
  },
  async navigateInMain(section: string): Promise<void> {
    if (isTauriRuntime()) await invoke('navigate_in_main', { section })
  },
  async createQuickSticky(title: string, content: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('create_quick_sticky', { title, content })
    return this.createNote({ title, content, extension: 'txt', color: 'amber', isSticky: true })
  },
  async appendToDailyNote(text: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('append_to_daily_note', { text })
    const now = new Date()
    const y = now.getFullYear()
    const m = String(now.getMonth() + 1).padStart(2, '0')
    const d = String(now.getDate()).padStart(2, '0')
    const today = `${y}-${m}-${d}`
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    const line = `- **${hh}:${mm}** ${text.trim()}`
    const list = await this.listNotes()
    const existing = list.find((n) => n.title.trim() === today)
    if (existing) {
      return this.updateNote({
        id: existing.id,
        content: `${existing.content.trimEnd()}\n${line}\n`,
      })
    }
    return this.createNote({
      title: today,
      content: `# ${today}\n\n#daily\n\n## Notes & Scratchpad\n${line}\n`,
      extension: 'md',
      folder: 'Daily',
    })
  },
  async subscribeCaptureOpened(handler: () => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    return listen<boolean>('phour://capture-opened', () => handler())
  },
  async subscribeLaunchFocus(handler: (minutes: number) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    return listen<number>('phour://launch-focus', (ev) => handler(ev.payload))
  },
  async subscribeNavigate(handler: (section: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    return listen<string>('phour://navigate', (ev) => handler(ev.payload))
  },
  async saveNoteAsset(input: {
    sourceImagePath?: string
    imageDataUrl?: string
  }): Promise<{ relativePath: string; absolutePath: string; dataUrl: string }> {
    if (isTauriRuntime()) {
      return invoke('save_note_asset', {
        sourceImagePath: input.sourceImagePath ?? null,
        imageDataUrl: input.imageDataUrl ?? null,
      })
    }
    // Browser preview stores data URL directly so paste/upload works identically
    const dataUrl = input.imageDataUrl ?? ''
    return { relativePath: dataUrl, absolutePath: dataUrl, dataUrl }
  },
  async readNoteAsset(relativePath: string): Promise<string> {
    if (relativePath.startsWith('data:') || relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
      return relativePath
    }
    if (isTauriRuntime()) {
      return invoke('read_note_asset', { relativePath })
    }
    return relativePath
  },
  async subscribeFocusNote(handler: (noteId: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    return listen<string>('phour://focus-note', (ev) => {
      handler(ev.payload)
    })
  },
  async subscribeSyncConnected(handler: () => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    return listen<boolean>('phour://sync-connected', () => {
      handler()
    })
  },
  async getDiagnosticsInfo(): Promise<{
    appVersion: string
    os: string
    arch: string
    logDir: string
    logFile: string
    logSizeBytes: number
  }> {
    if (isTauriRuntime()) return invoke('get_diagnostics_info')
    return {
      appVersion: '2.5.0',
      os: 'browser-preview',
      arch: 'web',
      logDir: 'C:\\Users\\You\\AppData\\Local\\r4yv\\Phour\\data\\logs',
      logFile: 'C:\\Users\\You\\AppData\\Local\\r4yv\\Phour\\data\\logs\\phour.log',
      logSizeBytes: 0,
    }
  },
  async getMcpServerInfo(): Promise<{ binaryPath: string; exists: boolean; configJson: string }> {
    if (isTauriRuntime()) return invoke('get_mcp_server_info')
    const samplePath = 'C:\\Program Files\\Phour\\phour-mcp.exe'
    return {
      binaryPath: samplePath,
      exists: false,
      configJson: JSON.stringify(
        {
          mcpServers: {
            phour: {
              command: samplePath,
              args: [],
            },
          },
        },
        null,
        2,
      ),
    }
  },
  async renameProfile(profileId: string, name: string, accentId?: string): Promise<ProfilesState> {
    if (isTauriRuntime()) return invoke('rename_profile', { profileId, name, accentId })
    const db = readPreviewDb()
    db.profiles.profiles = db.profiles.profiles.map((p) =>
      p.id === profileId ? { ...p, name, accentId: accentId ?? p.accentId } : p,
    )
    writePreviewDb(db)
    return db.profiles
  },
  async removeProfile(profileId: string): Promise<ProfilesState> {
    if (isTauriRuntime()) return invoke('remove_profile', { profileId })
    const db = readPreviewDb()
    if (db.profiles.profiles.length <= 1) throw new Error('You must keep at least one workspace.')
    db.profiles.profiles = db.profiles.profiles.filter((p) => p.id !== profileId)
    if (db.profiles.activeProfileId === profileId) {
      db.profiles.activeProfileId = db.profiles.profiles[0].id
    }
    writePreviewDb(db)
    return db.profiles
  },
  async updateProfileCover(params: {
    profileId: string
    coverPreset?: string | null
    coverColor?: string | null
    sourceImagePath?: string | null
    clearImage?: boolean
  }): Promise<ProfilesState> {
    if (isTauriRuntime()) {
      return invoke('update_profile_cover', {
        profileId: params.profileId,
        coverPreset: params.coverPreset ?? null,
        coverColor: params.coverColor ?? null,
        sourceImagePath: params.sourceImagePath ?? null,
        clearImage: params.clearImage ?? false,
      })
    }
    const db = readPreviewDb()
    db.profiles.profiles = db.profiles.profiles.map((p) => {
      if (p.id !== params.profileId) return p
      return {
        ...p,
        coverPreset: params.sourceImagePath ? null : params.coverPreset ?? null,
        coverColor: params.sourceImagePath ? null : params.coverColor ?? null,
        coverImagePath: params.sourceImagePath
          ? params.sourceImagePath
          : params.clearImage || params.coverPreset || params.coverColor
            ? null
            : p.coverImagePath ?? null,
      }
    })
    writePreviewDb(db)
    return db.profiles
  },
  async updateProfileIcon(profileId: string, iconPreset: string | null): Promise<ProfilesState> {
    if (isTauriRuntime()) return invoke('update_profile_icon', { profileId, iconPreset })
    const db = readPreviewDb()
    db.profiles.profiles = db.profiles.profiles.map((p) =>
      p.id === profileId ? { ...p, iconPreset } : p,
    )
    writePreviewDb(db)
    return db.profiles
  },

  // Offline Spatial Canvas
  async listCanvasCards(): Promise<CanvasCard[]> {
    if (isTauriRuntime()) return invoke('list_canvas_cards')
    return readPreviewDb().canvasCards ?? []
  },
  async createCanvasCard(input: {
    kind?: CanvasCardKind
    title?: string
    content?: string
    color?: string
    x: number
    y: number
    width?: number
    height?: number
    sourceImagePath?: string
    imageDataUrl?: string
    linkedNoteId?: string
  }): Promise<CanvasCard> {
    if (isTauriRuntime()) return invoke('create_canvas_card', { input })
    const db = readPreviewDb()
    const kind: CanvasCardKind =
      input.kind ??
      (input.imageDataUrl || input.sourceImagePath
        ? 'image'
        : input.linkedNoteId
          ? 'note'
          : 'card')
    const defaultTitle =
      kind === 'frame'
        ? 'Group Frame'
        : kind === 'note'
          ? 'Linked Note'
          : kind === 'image'
            ? 'Image'
            : 'New card'
    const card: CanvasCard = {
      id: crypto.randomUUID(),
      kind,
      title: input.title ?? defaultTitle,
      content: input.content ?? '',
      color: input.color ?? 'default',
      x: input.x,
      y: input.y,
      width:
        input.width ??
        (kind === 'frame' ? 528 : kind === 'image' || kind === 'note' ? 312 : 260),
      height:
        input.height ??
        (kind === 'frame' ? 360 : kind === 'image' ? 264 : kind === 'note' ? 240 : 180),
      imagePath: input.imageDataUrl ?? input.sourceImagePath ?? null,
      linkedNoteId: input.linkedNoteId ?? null,
      updatedAt: new Date().toISOString(),
    }
    db.canvasCards = [...(db.canvasCards ?? []), card]
    writePreviewDb(db)
    return card
  },
  async updateCanvasCard(input: {
    id: string
    kind?: CanvasCardKind
    title?: string
    content?: string
    color?: string
    x?: number
    y?: number
    width?: number
    height?: number
    sourceImagePath?: string
    imageDataUrl?: string
    linkedNoteId?: string
  }): Promise<CanvasCard> {
    if (isTauriRuntime()) return invoke('update_canvas_card', { input })
    const db = readPreviewDb()
    const list = db.canvasCards ?? []
    const idx = list.findIndex((c) => c.id === input.id)
    if (idx === -1) throw new Error('Canvas card not found')
    const updated: CanvasCard = {
      ...list[idx],
      ...input,
      imagePath: input.imageDataUrl ?? input.sourceImagePath ?? list[idx].imagePath ?? null,
      linkedNoteId:
        input.linkedNoteId !== undefined
          ? input.linkedNoteId || null
          : list[idx].linkedNoteId ?? null,
      updatedAt: new Date().toISOString(),
    }
    list[idx] = updated
    db.canvasCards = list
    writePreviewDb(db)
    return updated
  },
  async deleteCanvasCard(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_canvas_card', { id })
    const db = readPreviewDb()
    db.canvasCards = (db.canvasCards ?? []).filter((c) => c.id !== id)
    db.canvasEdges = (db.canvasEdges ?? []).filter(
      (e) => e.fromCardId !== id && e.toCardId !== id,
    )
    writePreviewDb(db)
  },
  async listCanvasEdges(): Promise<CanvasEdge[]> {
    if (isTauriRuntime()) return invoke('list_canvas_edges')
    return readPreviewDb().canvasEdges ?? []
  },
  async createCanvasEdge(input: {
    fromCardId: string
    toCardId: string
    fromSide?: CanvasEdgeSide
    toSide?: CanvasEdgeSide
    label?: string
    color?: string
  }): Promise<CanvasEdge> {
    if (isTauriRuntime()) return invoke('create_canvas_edge', { input })
    const db = readPreviewDb()
    const edge: CanvasEdge = {
      id: crypto.randomUUID(),
      fromCardId: input.fromCardId,
      toCardId: input.toCardId,
      fromSide: input.fromSide ?? 'right',
      toSide: input.toSide ?? 'left',
      label: (input.label ?? '').trim(),
      color: input.color ?? 'default',
      updatedAt: new Date().toISOString(),
    }
    db.canvasEdges = [...(db.canvasEdges ?? []), edge]
    writePreviewDb(db)
    return edge
  },
  async updateCanvasEdge(input: {
    id: string
    fromSide?: CanvasEdgeSide
    toSide?: CanvasEdgeSide
    label?: string
    color?: string
  }): Promise<CanvasEdge> {
    if (isTauriRuntime()) return invoke('update_canvas_edge', { input })
    const db = readPreviewDb()
    const list = db.canvasEdges ?? []
    const idx = list.findIndex((e) => e.id === input.id)
    if (idx === -1) throw new Error('Canvas edge not found')
    const updated: CanvasEdge = {
      ...list[idx],
      ...input,
      label: input.label !== undefined ? input.label.trim() : list[idx].label,
      updatedAt: new Date().toISOString(),
    }
    list[idx] = updated
    db.canvasEdges = list
    writePreviewDb(db)
    return updated
  },
  async deleteCanvasEdge(id: string): Promise<void> {
    if (isTauriRuntime()) return invoke('delete_canvas_edge', { id })
    const db = readPreviewDb()
    db.canvasEdges = (db.canvasEdges ?? []).filter((e) => e.id !== id)
    writePreviewDb(db)
  },

  // Vault Trash Restore, Importer & 1-Click Local ZIP Backup
  async importMarkdownVault(
    sourceDir: string,
    targetFolder?: string,
  ): Promise<VaultImportSummary> {
    if (isTauriRuntime()) {
      return invoke('import_markdown_vault', {
        sourceDir,
        targetFolder: targetFolder ?? null,
      })
    }
    throw new Error('Importing local Obsidian/Notion vaults requires the native desktop app.')
  },
  async saveAiApiKey(apiKey: string): Promise<void> {
    if (isTauriRuntime()) return invoke('save_ai_api_key', { apiKey })
  },
  async hasAiApiKey(): Promise<boolean> {
    if (isTauriRuntime()) return invoke('has_ai_api_key')
    return false
  },
  async clearAiApiKey(): Promise<void> {
    if (isTauriRuntime()) return invoke('clear_ai_api_key')
  },
  async listOllamaModels(endpoint: string): Promise<string[]> {
    if (isTauriRuntime()) return invoke('list_ollama_models', { endpoint })
    return []
  },
  async runAiCopilot(request: {
    provider: 'ollama' | 'openai'
    endpoint: string
    model: string
    systemPrompt: string
    userPrompt: string
  }): Promise<AiCopilotResponse> {
    if (isTauriRuntime()) return invoke('run_ai_copilot', { request })
    throw new Error('Local AI Copilot requires the native desktop app.')
  },
  async startLanSyncServer(): Promise<LanSyncStatus> {
    if (isTauriRuntime()) return invoke('start_lan_sync_server')
    return {
      running: true,
      url: 'http://192.168.1.42:54321',
      pin: '482910',
      workspaceName: 'Personal',
      pairingUri: 'phour-lan://pair?url=http://192.168.1.42:54321&pin=482910',
    }
  },
  async stopLanSyncServer(): Promise<LanSyncStatus> {
    if (isTauriRuntime()) return invoke('stop_lan_sync_server')
    return { running: false, url: '', pin: '', workspaceName: '', pairingUri: '' }
  },
  async getLanSyncStatus(): Promise<LanSyncStatus> {
    if (isTauriRuntime()) return invoke('get_lan_sync_status')
    return { running: false, url: '', pin: '', workspaceName: '', pairingUri: '' }
  },
  async listTrashedNotes(): Promise<TrashedNote[]> {
    if (isTauriRuntime()) return invoke('list_trashed_notes')
    return []
  },
  async restoreTrashedNote(fileName: string): Promise<NoteItem> {
    if (isTauriRuntime()) return invoke('restore_trashed_note', { fileName })
    throw new Error('Restoring Vault trash files requires the native desktop app.')
  },
  async exportWorkspaceBackupZip(destDir: string): Promise<string> {
    if (isTauriRuntime()) return invoke('export_workspace_backup_zip', { destDir })
    throw new Error('Exporting ZIP backups requires the native desktop app.')
  },
  async exportWorkspaceMarkdown(destDir: string): Promise<string> {
    if (isTauriRuntime()) return invoke('export_workspace_markdown', { destDir })
    throw new Error('Exporting Markdown snapshots requires the native desktop app.')
  },

  // Cloud Sync
  async hasSyncToken(): Promise<boolean> {
    if (isTauriRuntime()) return invoke('has_sync_token')
    return Boolean(readPreviewDb().syncToken)
  },
  async saveSyncToken(token: string): Promise<void> {
    if (isTauriRuntime()) return invoke('save_sync_token', { token })
    const db = readPreviewDb()
    db.syncToken = token
    writePreviewDb(db)
  },
  async clearSyncToken(): Promise<void> {
    if (isTauriRuntime()) return invoke('clear_sync_token')
    const db = readPreviewDb()
    db.syncToken = null
    db.syncLink = null
    writePreviewDb(db)
  },
  async getSyncLink(): Promise<SyncLink | null> {
    if (isTauriRuntime()) return invoke('get_sync_link')
    return readPreviewDb().syncLink
  },
  async setSyncLink(remoteWorkspaceId: string, remoteWorkspaceName: string): Promise<SyncLink> {
    if (isTauriRuntime()) return invoke('set_sync_link', { remoteWorkspaceId, remoteWorkspaceName })
    const db = readPreviewDb()
    const link: SyncLink = {
      profileId: db.profiles.activeProfileId,
      remoteWorkspaceId,
      remoteWorkspaceName,
      lastSyncedAt: null,
    }
    db.syncLink = link
    writePreviewDb(db)
    return link
  },
  async fetchRemoteWorkspaces(): Promise<RemoteWorkspace[]> {
    if (isTauriRuntime()) return invoke('fetch_remote_workspaces')
    return [
      { id: '__personal__', name: 'Personal', visibility: 'personal' },
    ]
  },
  async previewSyncDiff(): Promise<SyncDiffSummary> {
    if (isTauriRuntime()) return invoke('preview_sync_diff')
    const db = readPreviewDb()
    return {
      pushTasks: db.tasks.length,
      pullTasks: 0,
      pushHabits: db.habits.length,
      pullHabits: 0,
      pushFocus: db.focus.length,
      pullFocus: 0,
      pushNotes: db.notes.length,
      pullNotes: 0,
      conflicts: [],
    }
  },
  async executeSync(mode: 'merge' | 'pull' | 'push'): Promise<SyncExecutionResult> {
    if (isTauriRuntime()) return invoke('execute_sync', { mode })
    const db = readPreviewDb()
    const now = new Date().toISOString()
    if (db.syncLink) {
      db.syncLink.lastSyncedAt = now
      writePreviewDb(db)
    }
    return { syncedAt: now, pushed: 0, pulled: 0 }
  },
  async exportVaultBackupZip(destinationPath: string): Promise<{
    zipPath: string
    fileCount: number
    totalBytes: number
  }> {
    if (isTauriRuntime()) return invoke('export_vault_backup_zip', { destinationPath })
    return { zipPath: destinationPath, fileCount: 3, totalBytes: 12_400 }
  },
  async restoreVaultBackupZip(zipPath: string, workspaceName?: string): Promise<Profile> {
    if (isTauriRuntime()) {
      return invoke('restore_vault_backup_zip', {
        zipPath,
        workspaceName: workspaceName ?? null,
      })
    }
    const db = readPreviewDb()
    return db.profiles.profiles[0]
  },
  async listCssSnippets(): Promise<Array<{ name: string; filePath: string; content: string }>> {
    if (isTauriRuntime()) return invoke('list_css_snippets')
    return []
  },
  async openSnippetsFolder(): Promise<string> {
    if (isTauriRuntime()) return invoke('open_snippets_folder')
    return 'C:\\Users\\You\\Documents\\Phour\\Personal\\snippets'
  },

  // Live Cross-Window Event Listener
  async subscribeDataChanges(handler: (domain: string) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {}
    const unlisten = await listen<string>('phour://data-changed', (ev) => {
      handler(ev.payload)
    })
    return unlisten
  },
}
