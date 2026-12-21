import { AnimatePresence, domAnimation, LazyMotion, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CommandPalette } from '@/components/CommandPalette'
import { CreateWorkspaceModal } from '@/components/CreateWorkspaceModal'
import { ShortcutsModal } from '@/components/ShortcutsModal'
import { Sidebar } from '@/components/Sidebar'
import { Titlebar } from '@/components/Titlebar'
import { Toast } from '@/components/Toast'
import { WorkspaceCoverModal } from '@/components/WorkspaceCoverModal'
import { phourApi } from '@/lib/phour-bridge'
import { applyTheme, todayIso } from '@/lib/theme'
import { FocusWidgetSurface } from '@/surfaces/FocusWidgetSurface'
import { HabitsWidgetSurface } from '@/surfaces/HabitsWidgetSurface'
import { StickySurface } from '@/surfaces/StickySurface'
import { TodoWidgetSurface } from '@/surfaces/TodoWidgetSurface'
import type {
  AppSettings,
  CanvasCard,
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
import { CanvasView } from '@/views/CanvasView'
import { FilesView } from '@/views/FilesView'
import { FocusView } from '@/views/FocusView'
import { HabitsView } from '@/views/HabitsView'
import { HomeView } from '@/views/HomeView'
import { type ActiveExternalState, NotesView } from '@/views/NotesView'
import { SettingsView } from '@/views/SettingsView'
import { TasksView } from '@/views/TasksView'

export function App() {
  // Parse hash fragment first (Tauri production embedded resolver uses #surface=...),
  // falling back to query string for Vite browser dev preview (?surface=...).
  const hashRaw = window.location.hash.replace(/^#/, '')
  const hashParams = new URLSearchParams(hashRaw)
  const searchParams = new URLSearchParams(window.location.search)
  const surface = hashParams.get('surface') ?? searchParams.get('surface')
  const surfaceNoteId = hashParams.get('noteId') ?? searchParams.get('noteId')

  const [settings, setSettings] = useState<AppSettings>({
    theme: 'dark',
    accentId: 'violet',
    closeToTray: true,
    micaEffect: true,
    syncBaseUrl: 'https://phour.r4yv.tech',
  })

  useEffect(() => {
    void phourApi.getSettings().then((s) => {
      setSettings(s)
      applyTheme(s.theme, s.accentId)
    })
  }, [])

  useEffect(() => {
    applyTheme(settings.theme, settings.accentId)
  }, [settings.theme, settings.accentId])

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
  const [focusMinutes, setFocusMinutes] = useState(25)
  const [paletteOpen, setPaletteOpen] = useState(false)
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
  const [openedFiles, setOpenedFiles] = useState<OpenedFile[]>([])
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [activeExternal, setActiveExternal] = useState<ActiveExternalState | null>(null)
  const [folders, setFolders] = useState<MountedFolder[]>([])

  const refreshAll = useCallback(async () => {
    const [pState, tList, hList, fList, nList, cList, mFolders, oFiles] = await Promise.all([
      phourApi.getProfilesState(),
      phourApi.listTasks(),
      phourApi.listHabits(),
      phourApi.listFocusSessions(),
      phourApi.listNotes(),
      phourApi.listCanvasCards(),
      phourApi.listMountedFolders(),
      phourApi.listOpenedFiles(),
    ])
    setProfilesState(pState)
    setTasks(tList)
    setHabits(hList)
    setSessions(fList)
    setNotes(nList)
    setCanvasCards(cList)
    setFolders(mFolders)
    setOpenedFiles(oFiles)
  }, [])

  useEffect(() => {
    void refreshAll()
    let unsub: (() => void) | undefined
    void phourApi
      .subscribeDataChanges((domain) => {
        if (domain === 'settings') {
          void phourApi.getSettings().then(onSettingsChange)
        } else {
          void refreshAll()
        }
      })
      .then((fn) => {
        unsub = fn
      })
    return () => unsub?.()
  }, [refreshAll, onSettingsChange])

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
        Boolean(target?.isContentEditable)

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
  }, [])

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
    },
    [],
  )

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
                    onToggleTask={(t) => void handleToggleTask(t)}
                    onQuickAddTask={(title) =>
                      void handleCreateTask({ title, dueDate: todayIso() })
                    }
                    onToggleHabitToday={(h) =>
                      void handleToggleHabitDate(h.id, todayIso())
                    }
                    onNavigate={setSection}
                    onLaunchFocus={(mins) => {
                      setFocusMinutes(mins)
                      setSection('focus')
                    }}
                    onOpenCoverModal={() => {
                      if (activeProfile) setCoverModalProfileId(activeProfile.id)
                    }}
                  />
                )}

                {section === 'tasks' && (
                  <TasksView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    tasks={tasks}
                    onCreateTask={(input) => void handleCreateTask(input)}
                    onToggleTask={(t) => void handleToggleTask(t)}
                    onUpdateTask={async (input) => {
                      await phourApi.updateTask(input)
                      setTasks(await phourApi.listTasks())
                    }}
                    onDeleteTask={(id) => void handleDeleteTask(id)}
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
                    initialMinutes={focusMinutes}
                    sessions={sessions}
                    openTasks={tasks.filter((t) => !t.archived && !t.completed)}
                    onCompleteSession={(dur, started) => void handleCompleteFocus(dur, started)}
                  />
                )}

                {section === 'notes' && (
                  <NotesView
                    profile={activeProfile}
                    customCoverUrl={customCoverUrl}
                    notes={notes}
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
                    onCardsChanged={async () => {
                      setCanvasCards(await phourApi.listCanvasCards())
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
                  />
                )}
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
          onNewNote={() => {
            void phourApi.createNote({ title: 'Untitled note', extension: 'md' }).then(async () => {
              setNotes(await phourApi.listNotes())
              setSection('notes')
            })
          }}
          onNewSticky={() => void handleNewSticky()}
          onToggleWidget={(kind) => void phourApi.toggleWidget(kind)}
          onOpenCoverModal={() => {
            if (activeProfile) setCoverModalProfileId(activeProfile.id)
          }}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        <CreateWorkspaceModal
          open={createWsOpen}
          onClose={() => setCreateWsOpen(false)}
          onCreate={handleCreateProfile}
        />

        <WorkspaceCoverModal
          open={Boolean(coverModalProfile)}
          profile={coverModalProfile}
          onClose={() => setCoverModalProfileId(null)}
          onUpdated={async () => {
            await refreshAll()
            showToast('Workspace cover updated')
          }}
        />

        <Toast message={toastMsg} />
      </div>
    </LazyMotion>
  )
}
