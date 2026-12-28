import { getCurrentWindow } from '@tauri-apps/api/window'
import { AnimatePresence, domAnimation, LazyMotion, m } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AiCopilotModal } from '@/components/AiCopilotModal'
import { CommandPalette } from '@/components/CommandPalette'
import { CreateWorkspaceModal } from '@/components/CreateWorkspaceModal'
import { EveningReviewModal } from '@/components/EveningReviewModal'
import { ShortcutsModal } from '@/components/ShortcutsModal'
import { Sidebar } from '@/components/Sidebar'
import { Titlebar } from '@/components/Titlebar'
import { Toast } from '@/components/Toast'
import { VaultSearchModal } from '@/components/VaultSearchModal'
import { WeeklyReviewModal } from '@/components/WeeklyReviewModal'
import {
  findDueTaskReminders,
  requestDesktopNotificationPermission,
  sendDesktopNotification,
} from '@/lib/desktop-notify'
import {
  applySoundscapeMix,
  DEFAULT_SOUNDSCAPE_MIX,
  playChime,
  type SoundscapeMix,
  stopAllSoundscapes,
} from '@/lib/focus-audio'
import { applyCssSnippets } from '@/lib/css-snippets'
import { buildDailyNoteDraft } from '@/lib/note-templates'
import { isTauriRuntime, phourApi } from '@/lib/phour-bridge'
import { applyTheme, todayIso } from '@/lib/theme'
import { FocusWidgetSurface } from '@/surfaces/FocusWidgetSurface'
import { HabitsWidgetSurface } from '@/surfaces/HabitsWidgetSurface'
import { QuickCaptureSurface } from '@/surfaces/QuickCaptureSurface'
import { StickySurface } from '@/surfaces/StickySurface'
import { TodoWidgetSurface } from '@/surfaces/TodoWidgetSurface'
import type {
  AppSettings,
  CanvasCard,
  CanvasEdge,
  CreateTaskInput,
  FocusSession,
  Habit,
  MountedFolder,
  NavSection,
  NoteItem,
  OpenedFile,
  Profile,
  ProfilesState,
  Task,
} from '@/types/phour'
import { FocusView } from '@/views/FocusView'
import { HabitsView } from '@/views/HabitsView'
import { HomeView } from '@/views/HomeView'
import type { ActiveExternalState } from '@/views/NotesView'
import { TasksView } from '@/views/TasksView'

const CanvasView = lazy(() => import('@/views/CanvasView').then((mod) => ({ default: mod.CanvasView })))
const FilesView = lazy(() => import('@/views/FilesView').then((mod) => ({ default: mod.FilesView })))
const NotesView = lazy(() => import('@/views/NotesView').then((mod) => ({ default: mod.NotesView })))
const SettingsView = lazy(() => import('@/views/SettingsView').then((mod) => ({ default: mod.SettingsView })))
const WorkspaceCoverModal = lazy(() =>
  import('@/components/WorkspaceCoverModal').then((mod) => ({ default: mod.WorkspaceCoverModal })),
)

export function App() {
  // Prefer Tauri initialization_script surface payload, falling back to hash/query params,
  // and finally to the native Tauri window label so floating windows can never misroute.
  const injected = (window as Window & { __PHOUR_SURFACE__?: { surface?: string; noteId?: string } }).__PHOUR_SURFACE__
  const hashRaw = window.location.hash.replace(/^#/, '')
  const hashParams = new URLSearchParams(hashRaw)
  const searchParams = new URLSearchParams(window.location.search)

  let labelSurface: string | null = null
  let labelNoteId: string | null = null
  if (isTauriRuntime()) {
    try {
      const label = getCurrentWindow().label
      if (label.startsWith('sticky-')) {
        labelSurface = 'sticky'
        labelNoteId = label.slice('sticky-'.length)
      } else if (label === 'widget-todo' || label === 'widget-habits' || label === 'widget-focus') {
        labelSurface = label
      } else if (label === 'widget-capture') {
        labelSurface = 'quick-capture'
      }
    } catch {
      // ignore
    }
  }

  const surface = injected?.surface ?? hashParams.get('surface') ?? searchParams.get('surface') ?? labelSurface
  const surfaceNoteId = injected?.noteId ?? hashParams.get('noteId') ?? searchParams.get('noteId') ?? labelNoteId

  const [settings, setSettings] = useState<AppSettings>({
    theme: 'dark',
    accentId: 'violet',
    closeToTray: true,
    micaEffect: true,
    syncBaseUrl: 'https://phour.r4yv.tech',
  })

  useEffect(() => {
    let disposed = false
    void phourApi.getSettings().then((s) => {
      if (disposed) return
      setSettings(s)
      applyTheme(s.theme, s.accentId)
    })
    let unsub: (() => void) | undefined
    void phourApi
      .subscribeDataChanges((domain) => {
        if (domain === 'settings') {
          void phourApi.getSettings().then((s) => {
            if (disposed) return
            setSettings(s)
            applyTheme(s.theme, s.accentId)
          })
        }
      })
      .then((fn) => {
        if (disposed) fn()
        else unsub = fn
      })
    return () => {
      disposed = true
      unsub?.()
    }
  }, [])

  useEffect(() => {
    applyTheme(settings.theme, settings.accentId)
    void phourApi
      .listCssSnippets()
      .then((list) => applyCssSnippets(list))
      .catch(() => {})
  }, [settings.theme, settings.accentId])

  // Warm up lazy-loaded views right after startup so tab switching is instant
  useEffect(() => {
    const id = window.setTimeout(() => {
      void import('@/views/NotesView')
      void import('@/views/CanvasView')
      void import('@/views/FilesView')
      void import('@/views/SettingsView')
      void import('@/components/WorkspaceCoverModal')
    }, 350)
    return () => window.clearTimeout(id)
  }, [])

  if (surface === 'sticky' && surfaceNoteId) {
    return <StickySurface noteId={surfaceNoteId} />
  }
  if (surface === 'widget-todo') {
    return <TodoWidgetSurface />
  }
  if (surface === 'widget-habits') {
    return <HabitsWidgetSurface />
  }
  if (surface === 'widget-focus') {
    return <FocusWidgetSurface />
  }
  if (surface === 'quick-capture') {
    return <QuickCaptureSurface />
  }

  return <MainDesktopApp settings={settings} onSettingsChange={setSettings} />
}

function MainDesktopApp({
  settings,
  onSettingsChange,
}: {
  settings: AppSettings
  onSettingsChange: (s: AppSettings) => void
}) {
  const [section, setSection] = useState<NavSection>('home')
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('phour_sidebar_collapsed') === '1'
    } catch {
      return false
    }
  })
  const sidebarBeforeFocusRef = useRef<boolean | null>(null)

  const handleNotesFocusFullscreen = useCallback((active: boolean) => {
    if (active) {
      setSidebarCollapsed((cur) => {
        if (sidebarBeforeFocusRef.current === null) sidebarBeforeFocusRef.current = cur
        return true
      })
    } else if (sidebarBeforeFocusRef.current !== null) {
      const prev = sidebarBeforeFocusRef.current
      sidebarBeforeFocusRef.current = null
      setSidebarCollapsed(prev)
    }
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('phour_sidebar_collapsed', next ? '1' : '0')
      } catch {
        // ignore storage restrictions
      }
      return next
    })
  }, [])
  const [focusMinutes, setFocusMinutes] = useState(25)
  const [focusSecondsLeft, setFocusSecondsLeft] = useState(25 * 60)
  const [focusRunning, setFocusRunning] = useState(false)
  const [focusPhase, setFocusPhase] = useState<'focus' | 'break'>('focus')
  const [focusCycleMode, setFocusCycleMode] = useState<'single' | '25-5' | '50-10'>('single')
  const [focusSoundEnabled, setFocusSoundEnabled] = useState(true)
  const [soundscapeMix, setSoundscapeMix] = useState<SoundscapeMix>(() => {
    try {
      const raw = localStorage.getItem('phour_soundscape_mix')
      if (raw) return { ...DEFAULT_SOUNDSCAPE_MIX, ...(JSON.parse(raw) as Partial<SoundscapeMix>) }
    } catch {
      // ignore
    }
    return DEFAULT_SOUNDSCAPE_MIX
  })
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('phour_desktop_notifications') === '1'
    } catch {
      return false
    }
  })
  const firedRemindersRef = useRef<Set<string>>(new Set())
  const [focusLinkedTaskId, setFocusLinkedTaskId] = useState('')
  const focusEndMsRef = useRef<number | null>(null)
  const focusStartedAtRef = useRef<string | null>(null)
  const focusCompletedRef = useRef(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [vaultSearchOpen, setVaultSearchOpen] = useState(false)
  const [eveningReviewOpen, setEveningReviewOpen] = useState(false)
  const [weeklyReviewOpen, setWeeklyReviewOpen] = useState(false)
  const [aiCopilotOpen, setAiCopilotOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [createWsOpen, setCreateWsOpen] = useState(false)
  const [coverModalProfileId, setCoverModalProfileId] = useState<string | null>(null)
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur))
    }, 2600)
  }, [])
  const [profilesState, setProfilesState] = useState<ProfilesState>({
    activeProfileId: '',
    profiles: [],
  })
  const [tasks, setTasks] = useState<Task[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [notes, setNotes] = useState<NoteItem[]>([])
  const [canvasCards, setCanvasCards] = useState<CanvasCard[]>([])
  const [canvasEdges, setCanvasEdges] = useState<CanvasEdge[]>([])
  const [openedFiles, setOpenedFiles] = useState<OpenedFile[]>([])
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [activeExternal, setActiveExternal] = useState<ActiveExternalState | null>(null)
  const [folders, setFolders] = useState<MountedFolder[]>([])

  const refreshAll = useCallback(async () => {
    const [pState, tList, hList, fList, nList, cList, eList, mFolders, oFiles] = await Promise.all([
      phourApi.getProfilesState(),
      phourApi.listTasks(),
      phourApi.listHabits(),
      phourApi.listFocusSessions(),
      phourApi.listNotes(),
      phourApi.listCanvasCards(),
      phourApi.listCanvasEdges(),
      phourApi.listMountedFolders(),
      phourApi.listOpenedFiles(),
    ])
    setProfilesState(pState)
    setTasks(tList)
    setHabits(hList)
    setSessions(fList)
    setNotes(nList)
    setCanvasCards(cList)
    setCanvasEdges(eList)
    setFolders(mFolders)
    setOpenedFiles(oFiles)
  }, [])

  useEffect(() => {
    let disposed = false
    void refreshAll()
    let unsub: (() => void) | undefined
    let unsubFocusNote: (() => void) | undefined
    let unsubLaunchFocus: (() => void) | undefined
    let unsubNavigate: (() => void) | undefined
    void phourApi
      .subscribeDataChanges((domain) => {
        if (domain === 'settings') {
          void phourApi.getSettings().then(onSettingsChange)
        } else {
          void refreshAll()
        }
      })
      .then((fn) => {
        if (disposed) fn()
        else unsub = fn
      })
    void phourApi
      .subscribeFocusNote((noteId) => {
        setActiveExternal(null)
        setSelectedNoteId(noteId)
        setSection('notes')
        void refreshAll()
      })
      .then((fn) => {
        if (disposed) fn()
        else unsubFocusNote = fn
      })
    void phourApi
      .subscribeLaunchFocus((mins) => {
        const clamped = Math.min(90, Math.max(5, mins || 25))
        setFocusMinutes(clamped)
        setFocusSecondsLeft(clamped * 60)
        focusStartedAtRef.current = new Date().toISOString()
        setFocusRunning(true)
        setSection('focus')
      })
      .then((fn) => {
        if (disposed) fn()
        else unsubLaunchFocus = fn
      })
    void phourApi
      .subscribeNavigate((targetSection) => {
        const valid: NavSection[] = ['home', 'tasks', 'habits', 'focus', 'notes', 'canvas', 'files', 'settings']
        if (valid.includes(targetSection as NavSection)) {
          setSection(targetSection as NavSection)
        }
      })
      .then((fn) => {
        if (disposed) fn()
        else unsubNavigate = fn
      })
    return () => {
      disposed = true
      unsub?.()
      unsubFocusNote?.()
      unsubLaunchFocus?.()
      unsubNavigate?.()
    }
  }, [refreshAll, onSettingsChange])

  const handleOpenDailyNote = useCallback(async () => {
    const today = todayIso()
    const existing = notes.find(
      (n) => n.title.trim() === today || (n.folder === 'Daily' && n.title.trim() === today),
    )
    setActiveExternal(null)
    if (existing) {
      setSelectedNoteId(existing.id)
      setSection('notes')
      return
    }
    const draft = buildDailyNoteDraft(tasks)
    const created = await phourApi.createNote({
      title: draft.title,
      content: draft.content,
      extension: 'md',
      folder: draft.folder,
    })
    setNotes(await phourApi.listNotes())
    setSelectedNoteId(created.id)
    setSection('notes')
    showToast(`Daily Note ${today} ready`)
  }, [notes, tasks, showToast])

  useEffect(() => {
    const NAV_KEYS: Record<string, NavSection> = {
      '1': 'home',
      '2': 'tasks',
      '3': 'habits',
      '4': 'focus',
      '5': 'notes',
      '6': 'canvas',
      '7': 'files',
      '8': 'settings',
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName
      const inEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable) ||
        Boolean(target?.closest?.('[contenteditable="true"]'))
      const inNotesWorkbench = Boolean(target?.closest?.('.notes-workbench'))

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?' && !inEditable) {
        e.preventDefault()
        setShortcutsOpen((prev) => !prev)
        return
      }

      const mod = e.ctrlKey || e.metaKey
      if (!mod) return

      if (e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((prev) => !prev)
        return
      }

      if (e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setVaultSearchOpen((prev) => !prev)
        return
      }

      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        void handleOpenDailyNote()
        return
      }

      if (e.key === '\\' && !e.shiftKey && !e.altKey) {
        e.preventDefault()
        toggleSidebar()
        return
      }

      if (
        e.key.toLowerCase() === 'b' &&
        !e.shiftKey &&
        !e.altKey &&
        !inEditable &&
        !inNotesWorkbench &&
        section !== 'notes'
      ) {
        e.preventDefault()
        toggleSidebar()
        return
      }

      if (inEditable) return

      const nextSection = NAV_KEYS[e.key]
      if (nextSection && !e.shiftKey && !e.altKey) {
        e.preventDefault()
        setSection(nextSection)
        return
      }

      if (e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        void phourApi.createNote({ title: 'Untitled note', extension: 'md' }).then(async () => {
          setNotes(await phourApi.listNotes())
          setSection('notes')
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleSidebar, section, handleOpenDailyNote])

  const activeProfile = useMemo(
    () =>
      profilesState.profiles.find((p) => p.id === profilesState.activeProfileId) ??
      profilesState.profiles[0],
    [profilesState],
  )

  useEffect(() => {
    let active = true
    if (activeProfile?.coverImagePath) {
      void phourApi
        .readFileDataUrl(activeProfile.coverImagePath)
        .then((url) => {
          if (active) setCustomCoverUrl(url)
        })
        .catch(() => {
          if (active) setCustomCoverUrl(null)
        })
    } else {
      setCustomCoverUrl(null)
    }
    return () => {
      active = false
    }
  }, [activeProfile?.coverImagePath])

  const coverModalProfile = useMemo<Profile | undefined>(
    () =>
      coverModalProfileId
        ? profilesState.profiles.find((p) => p.id === coverModalProfileId)
        : undefined,
    [coverModalProfileId, profilesState.profiles],
  )

  const handleUpdateSettings = async (next: AppSettings) => {
    onSettingsChange(next)
    await phourApi.updateSettings(next)
  }

  const handleSwitchProfile = async (id: string) => {
    setSelectedNoteId(null)
    setActiveExternal(null)
    await phourApi.switchProfile(id)
    await refreshAll()
  }

  const handleCreateProfile = async (name: string, customPath?: string, accentId?: string) => {
    setSelectedNoteId(null)
    setActiveExternal(null)
    await phourApi.createProfile(name, customPath, accentId)
    await refreshAll()
    showToast(`Workspace "${name}" created locally`)
  }

  const handleCreateTask = async (input: CreateTaskInput) => {
    await phourApi.createTask(input)
    setTasks(await phourApi.listTasks())
  }

  const handleToggleTask = async (task: Task) => {
    await phourApi.updateTask({ id: task.id, completed: !task.completed })
    setTasks(await phourApi.listTasks())
  }

  const handleDeleteTask = async (id: string) => {
    await phourApi.deleteTask(id)
    setTasks(await phourApi.listTasks())
  }

  const handleCreateHabit = async (title: string, frequency: Habit['frequency']) => {
    await phourApi.createHabit(title, frequency)
    setHabits(await phourApi.listHabits())
  }

  const handleToggleHabitDate = async (habitId: string, dateIso: string) => {
    await phourApi.toggleHabitDate(habitId, dateIso)
    setHabits(await phourApi.listHabits())
  }

  const handleDeleteHabit = async (habitId: string) => {
    await phourApi.deleteHabit(habitId)
    setHabits(await phourApi.listHabits())
  }

  const handleCompleteFocus = useCallback(
    async (durationSeconds: number, startedAt: string) => {
      await phourApi.createFocusSession({
        duration: durationSeconds,
        completed: true,
        startedAt,
        endedAt: new Date().toISOString(),
      })
      setSessions(await phourApi.listFocusSessions())
      const mins = Math.round(durationSeconds / 60)
      showToast(`Focus block complete (+${mins}m logged)`)
      if (notificationsEnabled) {
        sendDesktopNotification('Phour Focus Complete', `Nice work — ${mins} minutes logged to your local vault.`)
      }
    },
    [showToast, notificationsEnabled],
  )

  const handleChangeSoundscapeMix = useCallback((next: SoundscapeMix) => {
    setSoundscapeMix(next)
    try {
      localStorage.setItem('phour_soundscape_mix', JSON.stringify(next))
    } catch {
      // ignore
    }
  }, [])

  const handleToggleNotifications = useCallback(async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false)
      try {
        localStorage.setItem('phour_desktop_notifications', '0')
      } catch {
        // ignore
      }
      showToast('Desktop notifications paused')
      return
    }
    const perm = await requestDesktopNotificationPermission()
    if (perm === 'granted' || perm === 'unsupported') {
      setNotificationsEnabled(true)
      try {
        localStorage.setItem('phour_desktop_notifications', '1')
      } catch {
        // ignore
      }
      showToast('Desktop notifications enabled')
      if (perm === 'granted') {
        sendDesktopNotification('Phour Notifications Active', 'You will be notified when Focus blocks finish or scheduled tasks are due.')
      }
    } else {
      showToast('Allow notifications in system settings to enable alerts')
    }
  }, [notificationsEnabled, showToast])

  // Check scheduled task due-time reminders every 30s when notifications are enabled
  useEffect(() => {
    if (!notificationsEnabled) return
    const check = () => {
      const now = new Date()
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      const due = findDueTaskReminders(tasks, todayIso(), hhmm, firedRemindersRef.current)
      for (const item of due) {
        firedRemindersRef.current.add(item.key)
        sendDesktopNotification('Phour Task Reminder', `${item.task.title} (${hhmm})`)
        showToast(`Reminder: ${item.task.title}`)
      }
    }
    check()
    const id = window.setInterval(check, 30_000)
    return () => window.clearInterval(id)
  }, [notificationsEnabled, tasks, showToast])

  // Keep 4-channel Focus Soundscape Mixer alive across tab switches while session runs
  useEffect(() => {
    applySoundscapeMix(soundscapeMix, focusRunning && focusSoundEnabled)
  }, [focusRunning, focusSoundEnabled, soundscapeMix])

  useEffect(() => {
    return () => {
      stopAllSoundscapes()
    }
  }, [])

  useEffect(() => {
    if (!focusRunning) {
      focusEndMsRef.current = null
      return
    }
    focusCompletedRef.current = false
    const startSecs = focusSecondsLeft > 0 ? focusSecondsLeft : focusMinutes * 60
    if (focusSecondsLeft === 0) setFocusSecondsLeft(startSecs)
    focusEndMsRef.current = Date.now() + startSecs * 1000
    const id = window.setInterval(() => {
      if (!focusEndMsRef.current) return
      const remaining = Math.max(0, Math.ceil((focusEndMsRef.current - Date.now()) / 1000))
      setFocusSecondsLeft(remaining)
      if (remaining <= 0 && !focusCompletedRef.current) {
        focusCompletedRef.current = true
        focusEndMsRef.current = null
        window.clearInterval(id)
        if (focusSoundEnabled) playChime('complete')

        if (focusPhase === 'focus') {
          const started = focusStartedAtRef.current ?? new Date().toISOString()
          focusStartedAtRef.current = null
          void handleCompleteFocus(focusMinutes * 60, started)

          if (focusCycleMode !== 'single') {
            const breakMins = focusCycleMode === '50-10' ? 10 : 5
            setFocusPhase('break')
            setFocusMinutes(breakMins)
            setFocusSecondsLeft(breakMins * 60)
            showToast(`Break started (${breakMins}m) — step away & breathe`)
            return
          }
          setFocusRunning(false)
        } else {
          const nextFocusMins = focusCycleMode === '50-10' ? 50 : 25
          setFocusPhase('focus')
          setFocusMinutes(nextFocusMins)
          setFocusSecondsLeft(nextFocusMins * 60)
          setFocusRunning(false)
          showToast('Break complete — ready for your next deep focus block')
          if (notificationsEnabled) {
            sendDesktopNotification('Phour Break Complete', 'Ready for your next focus sprint whenever you are.')
          }
        }
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [focusRunning, focusMinutes, focusPhase, focusCycleMode, focusSoundEnabled, notificationsEnabled, handleCompleteFocus, showToast])

  const handleSelectFocusMinutes = useCallback((mins: number) => {
    setFocusRunning(false)
    setFocusPhase('focus')
    setFocusMinutes(mins)
    setFocusSecondsLeft(mins * 60)
    focusStartedAtRef.current = null
  }, [])

  const handleSelectCycleMode = useCallback((mode: 'single' | '25-5' | '50-10') => {
    setFocusRunning(false)
    setFocusPhase('focus')
    setFocusCycleMode(mode)
    if (mode === '25-5') {
      setFocusMinutes(25)
      setFocusSecondsLeft(25 * 60)
    } else if (mode === '50-10') {
      setFocusMinutes(50)
      setFocusSecondsLeft(50 * 60)
    }
    focusStartedAtRef.current = null
  }, [])

  const handleSkipBreak = useCallback(() => {
    const nextMins = focusCycleMode === '50-10' ? 50 : 25
    setFocusRunning(false)
    setFocusPhase('focus')
    setFocusMinutes(nextMins)
    setFocusSecondsLeft(nextMins * 60)
    focusStartedAtRef.current = null
  }, [focusCycleMode])

  const handleToggleFocusRun = useCallback(() => {
    if (!focusRunning) {
      if (!focusStartedAtRef.current) focusStartedAtRef.current = new Date().toISOString()
      if (focusSecondsLeft === 0) {
        setFocusSecondsLeft(focusMinutes * 60)
        focusStartedAtRef.current = new Date().toISOString()
      }
    }
    setFocusRunning((r) => !r)
  }, [focusRunning, focusSecondsLeft, focusMinutes])

  const handleResetFocus = useCallback(() => {
    setFocusRunning(false)
    setFocusSecondsLeft(focusMinutes * 60)
    focusStartedAtRef.current = null
  }, [focusMinutes])

  const handleNewSticky = async () => {
    await phourApi.openStickyNote()
    setNotes(await phourApi.listNotes())
  }

  const openTasksCount = tasks.filter((t) => !t.archived && !t.completed).length

  return (
    <LazyMotion features={domAnimation} strict>
      <div className="app-frame">
        <Titlebar
          theme={settings.theme}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onToggleTheme={() =>
            void handleUpdateSettings({
              ...settings,
              theme: settings.theme === 'dark' ? 'light' : 'dark',
            })
          }
          onNewSticky={() => void handleNewSticky()}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />

        <div className="app-body">
          <Sidebar
            collapsed={sidebarCollapsed}
            profiles={profilesState.profiles}
            activeProfile={activeProfile}
            onSwitchProfile={(id) => void handleSwitchProfile(id)}
            onOpenCreateWorkspace={() => setCreateWsOpen(true)}
            active={section}
            onSelect={setSection}
            openTasksCount={openTasksCount}
            notesCount={notes.length}
            onToggleWidget={(kind) => void phourApi.toggleWidget(kind)}
            onNewSticky={() => void handleNewSticky()}
          />

          <main className="workspace-scroll">
            <AnimatePresence mode="wait">
              <m.div
                key={section}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                {section === 'home' && (
                  <HomeView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    tasks={tasks}
                    habits={habits}
                    sessions={sessions}
                    focusRunning={focusRunning}
                    focusSecondsLeft={focusSecondsLeft}
                    focusMinutes={focusMinutes}
                    onToggleTask={(t) => void handleToggleTask(t)}
                    onQuickAddTask={(title) =>
                      void handleCreateTask({ title, dueDate: todayIso() })
                    }
                    onToggleHabitToday={(h) =>
                      void handleToggleHabitDate(h.id, todayIso())
                    }
                    onNavigate={setSection}
                    onLaunchFocus={(mins) => {
                      if (!focusRunning) {
                        setFocusMinutes(mins)
                        setFocusSecondsLeft(mins * 60)
                        focusStartedAtRef.current = new Date().toISOString()
                        setFocusRunning(true)
                      }
                      setSection('focus')
                    }}
                    onOpenCoverModal={() => {
                      if (activeProfile) setCoverModalProfileId(activeProfile.id)
                    }}
                    onOpenEveningReview={() => setEveningReviewOpen(true)}
                    onOpenWeeklyReview={() => setWeeklyReviewOpen(true)}
                  />
                )}

                {section === 'tasks' && (
                  <TasksView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    tasks={tasks}
                    notes={notes}
                    sessions={sessions}
                    onCreateTask={(input) => void handleCreateTask(input)}
                    onToggleTask={(t) => void handleToggleTask(t)}
                    onUpdateTask={async (input) => {
                      await phourApi.updateTask(input)
                      setTasks(await phourApi.listTasks())
                    }}
                    onDeleteTask={(id) => void handleDeleteTask(id)}
                    onFocusTask={(taskId) => {
                      setFocusLinkedTaskId(taskId)
                      setSection('focus')
                    }}
                    onOpenNote={(noteId) => {
                      setActiveExternal(null)
                      setSelectedNoteId(noteId)
                      setSection('notes')
                    }}
                    onOpenEveningReview={() => setEveningReviewOpen(true)}
                    onOpenWeeklyReview={() => setWeeklyReviewOpen(true)}
                  />
                )}

                {section === 'habits' && (
                  <HabitsView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    habits={habits}
                    onCreateHabit={(title, freq) => void handleCreateHabit(title, freq)}
                    onToggleDate={(id, d) => void handleToggleHabitDate(id, d)}
                    onDeleteHabit={(id) => void handleDeleteHabit(id)}
                  />
                )}

                {section === 'focus' && (
                  <FocusView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    minutes={focusMinutes}
                    secondsLeft={focusSecondsLeft}
                    running={focusRunning}
                    phase={focusPhase}
                    cycleMode={focusCycleMode}
                    soundEnabled={focusSoundEnabled}
                    soundscapeMix={soundscapeMix}
                    notificationsEnabled={notificationsEnabled}
                    linkedTaskId={focusLinkedTaskId}
                    sessions={sessions}
                    openTasks={tasks.filter((t) => !t.archived && !t.completed)}
                    allTasks={tasks}
                    habits={habits}
                    onSelectMinutes={handleSelectFocusMinutes}
                    onSelectCycleMode={handleSelectCycleMode}
                    onSkipBreak={handleSkipBreak}
                    onToggleRun={handleToggleFocusRun}
                    onReset={handleResetFocus}
                    onToggleSound={() => setFocusSoundEnabled((s) => !s)}
                    onChangeSoundscapeMix={handleChangeSoundscapeMix}
                    onToggleNotifications={() => void handleToggleNotifications()}
                    onSelectLinkedTask={setFocusLinkedTaskId}
                  />
                )}

                <Suspense fallback={<div className="workspace-inner" style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading view...</div>}>
                  {section === 'notes' && (
                    <NotesView
                      profile={activeProfile}
                      customCoverUrl={customCoverUrl}
                      notes={notes}
                      tasks={tasks}
                      openedFiles={openedFiles}
                      selectedNoteId={selectedNoteId}
                      activeExternal={activeExternal}
                      onSelectNoteId={setSelectedNoteId}
                      onSetActiveExternal={setActiveExternal}
                      onCreateNote={async (ext, folder) => {
                        const created = await phourApi.createNote({
                          title: 'Untitled note',
                          extension: ext,
                          folder: folder || '',
                        })
                        setNotes(await phourApi.listNotes())
                        return created
                      }}
                      onOpenDailyNote={handleOpenDailyNote}
                      onOpenVaultSearch={() => setVaultSearchOpen(true)}
                      onOpenAiCopilot={() => setAiCopilotOpen(true)}
                      onFocusFullscreenChange={handleNotesFocusFullscreen}
                      onSaveNote={async (id, patch) => {
                        await phourApi.updateNote({ id, ...patch })
                        setNotes(await phourApi.listNotes())
                      }}
                      onDeleteNote={async (id) => {
                        await phourApi.deleteNote(id)
                        const next = await phourApi.listNotes()
                        setNotes(next)
                        if (selectedNoteId === id) setSelectedNoteId(next[0]?.id ?? null)
                        showToast('Note moved to Trash · Recover anytime in Settings')
                      }}
                      onPopSticky={(noteId) => void phourApi.openStickyNote(noteId)}
                      onNotesMutated={() => void phourApi.listNotes().then(setNotes)}
                      onOpenedFilesChanged={() => void phourApi.listOpenedFiles().then(setOpenedFiles)}
                    />
                  )}

                  {section === 'canvas' && (
                    <CanvasView
                      cards={canvasCards}
                      edges={canvasEdges}
                      notes={notes}
                      onCardsChanged={async () => {
                        setCanvasCards(await phourApi.listCanvasCards())
                      }}
                      onEdgesChanged={async () => {
                        setCanvasEdges(await phourApi.listCanvasEdges())
                      }}
                      onOpenNote={(noteId) => {
                        setActiveExternal(null)
                        setSelectedNoteId(noteId)
                        setSection('notes')
                      }}
                    />
                  )}

                  {section === 'files' && (
                    <FilesView
                      profile={activeProfile}
                      customCoverUrl={customCoverUrl}
                      folders={folders}
                      vaultPath={activeProfile?.vaultPath ?? ''}
                      onFoldersChanged={() =>
                        void phourApi.listMountedFolders().then(setFolders)
                      }
                      onImportedNote={() =>
                        void phourApi.listNotes().then((list) => {
                          setNotes(list)
                          setSection('notes')
                        })
                      }
                      onSendImageToCanvas={async (filePath, title) => {
                        await phourApi.createCanvasCard({
                          kind: 'image',
                          title,
                          content: '',
                          color: 'default',
                          x: 96 + (canvasCards.length % 5) * 32,
                          y: 96 + (canvasCards.length % 5) * 32,
                          width: 312,
                          height: 264,
                          sourceImagePath: filePath,
                        })
                        setCanvasCards(await phourApi.listCanvasCards())
                        showToast(`Added "${title}" to Spatial Canvas`)
                        setSection('canvas')
                      }}
                      onCreateTaskForFile={async (fileName, filePath) => {
                        await handleCreateTask({
                          title: `Review ${fileName}`,
                          description: filePath,
                          dueDate: todayIso(),
                          priority: 'medium',
                        })
                        showToast(`Created task for ${fileName}`)
                      }}
                      onToast={showToast}
                    />
                  )}

                  {section === 'settings' && (
                    <SettingsView
                      profiles={profilesState.profiles}
                      activeProfile={activeProfile}
                      customCoverUrl={customCoverUrl}
                      settings={settings}
                      onSwitchProfile={(id) => void handleSwitchProfile(id)}
                      onCreateProfile={handleCreateProfile}
                      onRenameProfile={async (id, name) => {
                        await phourApi.renameProfile(id, name)
                        await refreshAll()
                      }}
                      onRemoveProfile={async (id) => {
                        setSelectedNoteId(null)
                        setActiveExternal(null)
                        await phourApi.removeProfile(id)
                        await refreshAll()
                      }}
                      onUpdateSettings={handleUpdateSettings}
                      onToggleWidget={(kind) => void phourApi.toggleWidget(kind)}
                      onNewSticky={() => void handleNewSticky()}
                      onOpenCoverForProfile={(p) => setCoverModalProfileId(p.id)}
                      onNotesImported={() => void phourApi.listNotes().then(setNotes)}
                      onVaultRestored={() => void refreshAll()}
                      onOpenAiCopilot={() => setAiCopilotOpen(true)}
                    />
                  )}
                </Suspense>
              </m.div>
            </AnimatePresence>
          </main>
        </div>

        <CommandPalette
          open={paletteOpen}
          tasks={tasks}
          habits={habits}
          notes={notes}
          canvasCards={canvasCards}
          onClose={() => setPaletteOpen(false)}
          onNavigate={setSection}
          onSelectNote={(noteId) => {
            setActiveExternal(null)
            setSelectedNoteId(noteId)
            setSection('notes')
          }}
          onNewNote={() => {
            void phourApi.createNote({ title: 'Untitled note', extension: 'md' }).then(async () => {
              setNotes(await phourApi.listNotes())
              setSection('notes')
            })
          }}
          onOpenDailyNote={() => void handleOpenDailyNote()}
          onOpenVaultSearch={() => setVaultSearchOpen(true)}
          onOpenEveningReview={() => setEveningReviewOpen(true)}
          onOpenWeeklyReview={() => setWeeklyReviewOpen(true)}
          onOpenAiCopilot={() => setAiCopilotOpen(true)}
          onNewSticky={() => void handleNewSticky()}
          onToggleAllStickies={() => void phourApi.toggleAllStickies()}
          onToggleWidget={(kind) => void phourApi.toggleWidget(kind)}
          onOpenCoverModal={() => {
            if (activeProfile) setCoverModalProfileId(activeProfile.id)
          }}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        <VaultSearchModal
          open={vaultSearchOpen}
          notes={notes}
          onClose={() => setVaultSearchOpen(false)}
          onSelectNote={(noteId) => {
            setActiveExternal(null)
            setSelectedNoteId(noteId)
            setSection('notes')
          }}
        />

        <EveningReviewModal
          open={eveningReviewOpen}
          tasks={tasks}
          habits={habits}
          onClose={() => setEveningReviewOpen(false)}
          onToggleTask={(t) => void handleToggleTask(t)}
          onUpdateTask={async (input) => {
            await phourApi.updateTask(input)
            setTasks(await phourApi.listTasks())
          }}
          onToggleHabitToday={(h) => void handleToggleHabitDate(h.id, todayIso())}
          onSavedReview={(msg) => {
            showToast(msg)
            void phourApi.listNotes().then(setNotes)
          }}
        />

        <WeeklyReviewModal
          open={weeklyReviewOpen}
          tasks={tasks}
          habits={habits}
          sessions={sessions}
          notes={notes}
          onClose={() => setWeeklyReviewOpen(false)}
          onSavedReview={(msg) => {
            showToast(msg)
            void phourApi.listNotes().then(setNotes)
          }}
        />

        <AiCopilotModal
          open={aiCopilotOpen}
          notes={notes}
          activeNote={notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null}
          onClose={() => setAiCopilotOpen(false)}
          onCreateTasks={async (inputs) => {
            for (const inp of inputs) {
              await phourApi.createTask(inp)
            }
            setTasks(await phourApi.listTasks())
          }}
          onOpenSettings={() => setSection('settings')}
          onToast={showToast}
        />

        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        <CreateWorkspaceModal
          open={createWsOpen}
          onClose={() => setCreateWsOpen(false)}
          onCreate={handleCreateProfile}
        />

        <Suspense fallback={null}>
          <WorkspaceCoverModal
            open={Boolean(coverModalProfile)}
            profile={coverModalProfile}
            onClose={() => setCoverModalProfileId(null)}
            onUpdated={async () => {
              await refreshAll()
            }}
          />
        </Suspense>

        <Toast message={toastMsg} />
      </div>
    </LazyMotion>
  )
}
