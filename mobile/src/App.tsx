import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Download,
  FileText,
  Flame,
  Home,
  Moon,
  Palette,
  Pause,
  Pin,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react'
import { AnimatePresence, domAnimation, LazyMotion, m } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getCoverStyle,
  getIconAsset,
  GRADIENT_COVERS,
  PIXEL_COVERS,
  WORKSPACE_ICONS,
} from '@/lib/covers'
import { type AmbientKind, playChime, setAmbientSound } from '@/lib/focus-audio'
import { computeStreak, lastNDates, loadState, safeId, saveState, todayIso } from '@/lib/store'
import {
  checkLanDesktopHealth,
  fetchRemoteWorkspaces,
  getSavedLanConfig,
  getSavedSyncToken,
  parseLanPairingUri,
  pullFromPhourWeb,
  pushToPhourWeb,
  saveLanConfig,
  saveSyncToken,
  syncWithDesktopLan,
} from '@/lib/sync'
import type { MobileAppState, MobileTab, TaskPriority } from '@/types'

const TABS: { id: Exclude<MobileTab, 'settings'>; label: string; icon: typeof Home; color: string }[] = [
  { id: 'home', label: 'Home', icon: Home, color: 'var(--accent)' },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, color: 'var(--cyan)' },
  { id: 'focus', label: 'Focus', icon: Clock, color: '#60a5fa' },
  { id: 'habits', label: 'Habits', icon: Repeat, color: 'var(--emerald)' },
  { id: 'notes', label: 'Notes', icon: FileText, color: 'var(--amber)' },
]

const ACCENTS = [
  { id: 'violet', label: 'Violet', hex: '#7c5cff' },
  { id: 'cyan', label: 'Ocean', hex: '#22d3ee' },
  { id: 'emerald', label: 'Moss', hex: '#10b981' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'rose', label: 'Rose', hex: '#f43f5e' },
] as const

function renderMarkdownBlocks(raw: string) {
  const lines = raw.split(/\r?\n/)
  const elements: React.ReactNode[] = []
  let listItems: string[] = []

  const flushList = (key: string) => {
    if (listItems.length === 0) return
    elements.push(
      <ul key={key}>
        {listItems.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>,
    )
    listItems = []
  }

  lines.forEach((line, idx) => {
    const trimmed = line.trim()
    if (!trimmed) {
      flushList(`ul-${idx}`)
      return
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listItems.push(trimmed.slice(2))
      return
    }
    flushList(`ul-${idx}`)
    if (trimmed.startsWith('### ')) {
      elements.push(<h3 key={idx}>{trimmed.slice(4)}</h3>)
    } else if (trimmed.startsWith('## ')) {
      elements.push(<h2 key={idx}>{trimmed.slice(3)}</h2>)
    } else if (trimmed.startsWith('# ')) {
      elements.push(<h1 key={idx}>{trimmed.slice(2)}</h1>)
    } else {
      elements.push(<p key={idx}>{trimmed}</p>)
    }
  })
  flushList('ul-end')
  return elements.length > 0 ? elements : <p>Nothing written yet.</p>
}

export function App() {
  const [state, setState] = useState<MobileAppState>(() => loadState())
  const [tab, setTab] = useState<MobileTab>('home')
  const [wsSheetOpen, setWsSheetOpen] = useState(false)
  const [coverSheetOpen, setCoverSheetOpen] = useState(false)
  const [quickSheetOpen, setQuickSheetOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // New workspace input
  const [newWsName, setNewWsName] = useState('')

  // Task quick-add & detail sheet
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskPrio, setNewTaskPrio] = useState<TaskPriority>('medium')
  const [taskFilter, setTaskFilter] = useState<'all' | 'open' | 'done'>('all')
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('')

  // Quick-capture sheet
  const [quickKind, setQuickKind] = useState<'task' | 'habit' | 'note'>('task')
  const [quickText, setQuickText] = useState('')

  // Focus timer + offline Web Audio (wall-clock anchored, StrictMode-safe)
  const [focusMins, setFocusMins] = useState(25)
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [focusRunning, setFocusRunning] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [ambient, setAmbient] = useState<AmbientKind>('off')
  const focusEndMsRef = useRef<number | null>(null)
  const focusCompletedRef = useRef(false)

  // Habits + 28-day heatmap expansion
  const [newHabitTitle, setNewHabitTitle] = useState('')
  const [newHabitFreq, setNewHabitFreq] = useState<'daily' | 'weekdays' | 'weekly'>('daily')
  const [expandedHabitId, setExpandedHabitId] = useState<string | null>(null)

  // Notes editor + Markdown preview + search/filter
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [noteMode, setNoteMode] = useState<'write' | 'preview'>('write')
  const [noteSearch, setNoteSearch] = useState('')
  const [noteFilter, setNoteFilter] = useState<'all' | 'pinned'>('all')

  // Real Phour Web Sync state
  const [syncTokenInput, setSyncTokenInput] = useState('')
  const [hasToken, setHasToken] = useState(() => Boolean(getSavedSyncToken()))
  const [syncBusy, setSyncBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState<string | null>(null)

  // Zero-Cloud Local Wi-Fi LAN Sync state (Desktop <-> Mobile)
  const [lanUrl, setLanUrl] = useState(() => getSavedLanConfig()?.url ?? '')
  const [lanPin, setLanPin] = useState(() => getSavedLanConfig()?.pin ?? '')
  const [lanPairingInput, setLanPairingInput] = useState('')
  const [lanBusy, setLanBusy] = useState(false)
  const [lanStatus, setLanStatus] = useState<string | null>(null)
  const [lanWorkspaceName, setLanWorkspaceName] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur))
    }, 2400)
  }, [])

  const bareMode = useMemo(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('bare') === '1'
  }, [])

  // Support ?lanPair=phour-lan://... deep link from QR scan or shared link
  useEffect(() => {
    if (typeof window === 'undefined') return
    const rawPair = new URLSearchParams(window.location.search).get('lanPair')
    if (!rawPair) return
    const parsed = parseLanPairingUri(rawPair)
    if (parsed) {
      setLanUrl(parsed.url)
      if (parsed.pin) setLanPin(parsed.pin)
      saveLanConfig(parsed)
      setTab('settings')
      setLanStatus(`Loaded Wi-Fi pairing from link (${parsed.url}). Tap Sync Now!`)
      showToast('Desktop Wi-Fi pairing loaded')
    }
  }, [showToast])

  const activeWs = useMemo(
    () => state.workspaces.find((w) => w.id === state.activeWorkspaceId) ?? state.workspaces[0],
    [state.workspaces, state.activeWorkspaceId],
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme)
    const accentHex = ACCENTS.find((a) => a.id === activeWs?.accentId)?.hex ?? '#7c5cff'
    document.documentElement.style.setProperty('--accent', accentHex)
    saveState(state)
  }, [state, activeWs?.accentId])

  useEffect(() => {
    if (focusRunning && soundOn && ambient !== 'off') {
      setAmbientSound(ambient, 0.22)
    } else {
      setAmbientSound('off')
    }
    return () => setAmbientSound('off')
  }, [focusRunning, soundOn, ambient])

  useEffect(() => {
    if (!focusRunning) {
      focusEndMsRef.current = null
      return
    }
    focusCompletedRef.current = false
    focusEndMsRef.current = Date.now() + secondsLeft * 1000
    const id = window.setInterval(() => {
      if (!focusEndMsRef.current) return
      const remaining = Math.max(0, Math.ceil((focusEndMsRef.current - Date.now()) / 1000))
      setSecondsLeft(remaining)
      if (remaining <= 0 && !focusCompletedRef.current) {
        focusCompletedRef.current = true
        focusEndMsRef.current = null
        window.clearInterval(id)
        setFocusRunning(false)
        if (soundOn) playChime('complete')
        setState((s) => ({
          ...s,
          sessions: [
            {
              id: safeId(),
              workspaceId: s.activeWorkspaceId,
              durationSeconds: focusMins * 60,
              completedAt: new Date().toISOString(),
            },
            ...s.sessions,
          ],
        }))
        showToast(`Focus block complete (+${focusMins}m logged)`)
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [focusRunning, focusMins, soundOn, showToast])

  const { style: coverStyle, hasCover } = getCoverStyle(activeWs?.coverPreset)
  const wsIconAsset = getIconAsset(activeWs?.iconPreset)

  const today = todayIso()
  const weekDays = useMemo(() => lastNDates(7), [])
  const monthDays = useMemo(() => lastNDates(28), [])

  const wsId = activeWs?.id ?? 'personal'
  const wsTasks = useMemo(() => state.tasks.filter((t) => t.workspaceId === wsId), [state.tasks, wsId])
  const wsHabits = useMemo(() => state.habits.filter((h) => h.workspaceId === wsId), [state.habits, wsId])
  const wsNotes = useMemo(() => state.notes.filter((n) => n.workspaceId === wsId), [state.notes, wsId])
  const wsSessions = useMemo(() => state.sessions.filter((s) => s.workspaceId === wsId), [state.sessions, wsId])

  const openTasks = wsTasks.filter((t) => !t.completed)
  const doneTasks = wsTasks.filter((t) => t.completed)
  const pct = wsTasks.length === 0 ? 0 : Math.round((doneTasks.length / wsTasks.length) * 100)
  const totalFocusMins = Math.round(wsSessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60)
  const bestStreak = wsHabits.reduce((max, h) => Math.max(max, h.streak), 0)
  const selectedTask = wsTasks.find((t) => t.id === selectedTaskId) ?? null

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase()
    return wsNotes.filter((n) => {
      if (noteFilter === 'pinned' && !n.pinned) return false
      if (!q) return true
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    })
  }, [wsNotes, noteSearch, noteFilter])

  const toggleTask = (id: string) => {
    setState((s) => ({
      ...s,
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)),
    }))
  }

  const addTask = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTaskTitle.trim()) return
    setState((s) => ({
      ...s,
      tasks: [
        {
          id: safeId(),
          workspaceId: wsId,
          title: newTaskTitle.trim(),
          completed: false,
          priority: newTaskPrio,
          dueDate: today,
          subtasks: [],
          createdAt: new Date().toISOString(),
        },
        ...s.tasks,
      ],
    }))
    setNewTaskTitle('')
    showToast('Task added')
  }

  const handleQuickCapture = (e: React.FormEvent) => {
    e.preventDefault()
    const val = quickText.trim()
    if (!val) return
    const now = new Date().toISOString()
    if (quickKind === 'task') {
      setState((s) => ({
        ...s,
        tasks: [
          { id: safeId(), workspaceId: wsId, title: val, completed: false, priority: 'medium', dueDate: today, subtasks: [], createdAt: now },
          ...s.tasks,
        ],
      }))
      showToast('Task added to Today')
    } else if (quickKind === 'habit') {
      setState((s) => ({
        ...s,
        habits: [...s.habits, { id: safeId(), workspaceId: wsId, title: val, frequency: 'daily', streak: 0, completedDates: [] }],
      }))
      showToast('Habit created')
    } else {
      const id = safeId()
      setState((s) => ({
        ...s,
        notes: [{ id, workspaceId: wsId, title: val, content: '', pinned: false, updatedAt: now }, ...s.notes],
      }))
      setActiveNoteId(id)
      setTab('notes')
      showToast('Note created')
    }
    setQuickText('')
    setQuickSheetOpen(false)
  }

  const toggleHabitDate = (habitId: string, dateIso: string) => {
    setState((s) => ({
      ...s,
      habits: s.habits.map((h) => {
        if (h.id !== habitId) return h
        const exists = h.completedDates.includes(dateIso)
        const nextDates = exists
          ? h.completedDates.filter((d) => d !== dateIso)
          : [...h.completedDates, dateIso].sort()
        return {
          ...h,
          completedDates: nextDates,
          streak: computeStreak(nextDates),
        }
      }),
    }))
  }

  const addHabit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newHabitTitle.trim()) return
    setState((s) => ({
      ...s,
      habits: [
        ...s.habits,
        {
          id: safeId(),
          workspaceId: wsId,
          title: newHabitTitle.trim(),
          frequency: newHabitFreq,
          streak: 0,
          completedDates: [],
        },
      ],
    }))
    setNewHabitTitle('')
    showToast('Habit added')
  }

  const updateActiveWorkspace = (patch: Partial<typeof activeWs>) => {
    if (!activeWs) return
    setState((s) => ({
      ...s,
      workspaces: s.workspaces.map((w) => (w.id === activeWs.id ? { ...w, ...patch } : w)),
    }))
  }

  const createWorkspace = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newWsName.trim()) return
    const id = safeId()
    setState((s) => ({
      ...s,
      activeWorkspaceId: id,
      workspaces: [
        ...s.workspaces,
        { id, name: newWsName.trim(), accentId: 'violet', coverPreset: 'gradient-lilac', iconPreset: 'sparkles' },
      ],
    }))
    setNewWsName('')
    setWsSheetOpen(false)
    showToast('Workspace created')
  }

  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault()
    if (!syncTokenInput.trim()) return
    saveSyncToken(syncTokenInput.trim())
    setSyncTokenInput('')
    setHasToken(true)
    setState((s) => ({ ...s, syncConnected: true }))
    setSyncStatus('Sync token saved locally on this device.')
    showToast('Connected to Phour Web')
  }

  const handlePullSync = async () => {
    const token = getSavedSyncToken()
    if (!token) return
    setSyncBusy(true)
    setSyncStatus(null)
    try {
      const remoteWs = await fetchRemoteWorkspaces(state.syncBaseUrl, token)
      const targetId = remoteWs[0]?.id ?? '__personal__'
      const pulled = await pullFromPhourWeb(state.syncBaseUrl, token, targetId, wsId)
      setState((s) => ({
        ...s,
        tasks: pulled.tasks.length ? [...s.tasks.filter((t) => t.workspaceId !== wsId), ...pulled.tasks] : s.tasks,
        habits: pulled.habits.length ? [...s.habits.filter((h) => h.workspaceId !== wsId), ...pulled.habits] : s.habits,
        notes: pulled.notes.length ? [...s.notes.filter((n) => n.workspaceId !== wsId), ...pulled.notes] : s.notes,
        lastSyncedAt: new Date().toISOString(),
      }))
      setSyncStatus(`Pulled ${pulled.tasks.length} tasks, ${pulled.habits.length} habits, ${pulled.notes.length} notes.`)
      showToast('Pulled from Phour Web')
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncBusy(false)
    }
  }

  const handlePushSync = async () => {
    const token = getSavedSyncToken()
    if (!token) return
    setSyncBusy(true)
    setSyncStatus(null)
    try {
      const remoteWs = await fetchRemoteWorkspaces(state.syncBaseUrl, token)
      const targetId = remoteWs[0]?.id ?? '__personal__'
      await pushToPhourWeb(state.syncBaseUrl, token, targetId, wsId, state)
      setState((s) => ({ ...s, lastSyncedAt: new Date().toISOString() }))
      setSyncStatus('Pushed local workspace to Phour Web.')
      showToast('Pushed to Phour Web')
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setSyncBusy(false)
    }
  }

  const handleApplyPairingUri = (raw: string) => {
    setLanPairingInput(raw)
    const parsed = parseLanPairingUri(raw)
    if (parsed) {
      setLanUrl(parsed.url)
      if (parsed.pin) setLanPin(parsed.pin)
      saveLanConfig(parsed)
      setLanStatus(`Pairing URI loaded (${parsed.url})`)
      showToast('Desktop LAN pairing loaded')
    }
  }

  const handleTestLan = async () => {
    if (!lanUrl.trim()) {
      setLanStatus('Paste a phour-lan:// URI or enter your Desktop LAN URL first.')
      return
    }
    setLanBusy(true)
    setLanStatus(null)
    try {
      saveLanConfig({ url: lanUrl, pin: lanPin })
      const health = await checkLanDesktopHealth(lanUrl)
      setLanWorkspaceName(health.workspace)
      setLanStatus(`Connected to Phour Desktop (${health.workspace}) on local Wi-Fi.`)
      showToast(`Found Desktop: ${health.workspace}`)
    } catch (err) {
      setLanWorkspaceName(null)
      setLanStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setLanBusy(false)
    }
  }

  const handleLanSync = async () => {
    if (!lanUrl.trim() || !lanPin.trim()) {
      setLanStatus('Enter both your Desktop LAN URL and 6-digit PIN.')
      return
    }
    setLanBusy(true)
    setLanStatus(null)
    try {
      saveLanConfig({ url: lanUrl, pin: lanPin })
      const result = await syncWithDesktopLan(lanUrl, lanPin, wsId, wsTasks, wsHabits, wsNotes, wsSessions)
      setState((s) => ({
        ...s,
        tasks: [...s.tasks.filter((t) => t.workspaceId !== wsId), ...result.tasks],
        habits: [...s.habits.filter((h) => h.workspaceId !== wsId), ...result.habits],
        notes: result.notes.length
          ? [...s.notes.filter((n) => n.workspaceId !== wsId), ...result.notes]
          : s.notes,
        sessions: result.sessions.length
          ? [...s.sessions.filter((f) => f.workspaceId !== wsId), ...result.sessions]
          : s.sessions,
        lastSyncedAt: new Date().toISOString(),
      }))
      setLanStatus(
        `Synced over Wi-Fi! Sent ${result.addedTasks} tasks, ${result.addedHabits} habits, ${result.addedNotes} notes, ${result.addedSessions} focus blocks; now ${result.tasks.length} tasks, ${result.habits.length} habits & ${result.notes.length} notes.`,
      )
      showToast('Synced with Phour Desktop over Wi-Fi')
    } catch (err) {
      setLanStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setLanBusy(false)
    }
  }

  const activeNote = wsNotes.find((n) => n.id === activeNoteId) ?? null
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <LazyMotion features={domAnimation} strict>
      <div className={`device-stage ${bareMode ? 'bare' : ''}`}>
        <div className="phone-shell" data-testid="device-screen">
          {/* Top App Bar */}
          <header className="mobile-topbar">
            <button
              type="button"
              className="ws-pill"
              onClick={() => setWsSheetOpen(true)}
              aria-label="Switch workspace"
            >
              <AnimatePresence mode="wait" initial={false}>
                {wsIconAsset ? (
                  <m.img
                    key={`m-top-icon:${activeWs?.iconPreset}`}
                    src={wsIconAsset}
                    alt=""
                    width={20}
                    height={20}
                    className="ws-icon-img"
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
                    style={{ borderRadius: 6 }}
                  />
                ) : (
                  <m.span
                    key={`m-top-dot:${activeWs?.accentId ?? 'default'}`}
                    initial={{ opacity: 0, scale: 0.72 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.75 }}
                    transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
                    style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent)' }}
                  />
                )}
              </AnimatePresence>
              <span>{activeWs?.name ?? 'Personal'}</span>
              <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                aria-label="Customize cover and icon"
                onClick={() => setCoverSheetOpen(true)}
              >
                <Palette size={17} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Toggle theme"
                onClick={() =>
                  setState((s) => ({ ...s, theme: s.theme === 'dark' ? 'light' : 'dark' }))
                }
              >
                {state.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Settings"
                onClick={() => setTab(tab === 'settings' ? 'home' : 'settings')}
                style={tab === 'settings' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
              >
                <Settings size={17} />
              </button>
            </div>
          </header>

          {/* Main Scrollable Screen */}
          <main className="mobile-scroll">
            <AnimatePresence mode="wait">
              <m.div
                key={tab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                {/* HOME */}
                {tab === 'home' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`}>
                      <AnimatePresence initial={false}>
                        {hasCover && (
                          <m.div
                            key={`m-cover:${activeWs?.coverPreset ?? 'default'}`}
                            className="mobile-cover-layer"
                            style={coverStyle}
                            initial={{ opacity: 0, scale: 1.035 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          />
                        )}
                      </AnimatePresence>
                      <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 11 }}>
                        <AnimatePresence mode="wait" initial={false}>
                          {wsIconAsset && (
                            <m.div
                              key={`m-hero-icon:${activeWs?.iconPreset}`}
                              initial={{ opacity: 0, scale: 0.72, y: 4 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.78, y: -3 }}
                              transition={{ type: 'spring', bounce: 0, duration: 0.24 }}
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 10,
                                padding: 4,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: hasCover ? 'rgba(15, 20, 30, 0.45)' : 'var(--bg-input)',
                                border: '1px solid rgba(255, 255, 255, 0.2)',
                              }}
                            >
                              <img
                                src={wsIconAsset}
                                alt=""
                                width={24}
                                height={24}
                                className="ws-icon-img"
                                style={{ width: 24, height: 24, objectFit: 'contain' }}
                              />
                            </m.div>
                          )}
                        </AnimatePresence>
                        <div>
                          <h1 className="pixel-heading">{greeting}</h1>
                          <p className="hero-sub">{activeWs?.name} · 100% offline</p>
                        </div>
                      </div>
                    </div>

                    {/* Progress Ring + Open/Done Pixel Counters */}
                    <div className="m-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                      <div style={{ position: 'relative', width: 52, height: 52, flexShrink: 0 }}>
                        <svg width="52" height="52" viewBox="0 0 52 52" style={{ transform: 'rotate(-90deg)' }}>
                          <circle cx="26" cy="26" r="21" fill="none" stroke="var(--border-subtle)" strokeWidth="5" />
                          <circle
                            cx="26"
                            cy="26"
                            r="21"
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="5"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 21}
                            strokeDashoffset={2 * Math.PI * 21 * (1 - pct / 100)}
                          />
                        </svg>
                        <span
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>Today&apos;s momentum</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                          {doneTasks.length} of {wsTasks.length} tasks done · {totalFocusMins}m focus · {bestStreak}d best streak
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontFamily: 'var(--font-pixel)', fontSize: 16, color: 'var(--cyan)' }}>
                            {openTasks.length}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>Open</div>
                        </div>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontFamily: 'var(--font-pixel)', fontSize: 16, color: 'var(--emerald)' }}>
                            {doneTasks.length}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3 }}>Done</div>
                        </div>
                      </div>
                    </div>

                    {/* Focus Quick Launcher */}
                    <div className="m-card" style={{ alignItems: 'center', textAlign: 'center' }}>
                      <div className="m-card-head" style={{ width: '100%' }}>
                        <h2 className="m-card-title">Focus Runway</h2>
                        <span className="m-pill">{totalFocusMins}m logged</span>
                      </div>
                      <div className="m-pixel-clock">
                        {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                        {String(secondsLeft % 60).padStart(2, '0')}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {[15, 25, 45].map((mVal) => (
                          <button
                            key={mVal}
                            type="button"
                            className="m-btn"
                            disabled={focusRunning}
                            style={{
                              minHeight: 36,
                              padding: '0 14px',
                              fontSize: 12.5,
                              opacity: focusRunning ? 0.55 : 1,
                              ...(focusMins === mVal
                                ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                                : {}),
                            }}
                            onClick={() => {
                              setFocusMins(mVal)
                              setSecondsLeft(mVal * 60)
                            }}
                          >
                            {mVal}m
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="m-btn m-btn-primary"
                        style={{ width: '100%' }}
                        onClick={() => {
                          if (!focusRunning) {
                            if (soundOn) playChime('start')
                            setFocusRunning(true)
                          }
                          setTab('focus')
                        }}
                      >
                        <Play size={15} />
                        <span>{focusRunning ? 'In focus · Open timer' : 'Start focus'}</span>
                      </button>
                    </div>

                    {/* Today's Tasks */}
                    <div className="m-card">
                      <div className="m-card-head">
                        <h2 className="m-card-title">Today</h2>
                        <button
                          type="button"
                          className="m-pill"
                          style={{ cursor: 'pointer' }}
                          onClick={() => setTab('tasks')}
                        >
                          All tasks
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {wsTasks.slice(0, 4).map((t) => (
                          <div key={t.id} className="m-row">
                            <button
                              type="button"
                              className={`m-check ${t.completed ? 'checked' : ''}`}
                              aria-label={t.completed ? 'Mark open' : 'Complete task'}
                              onClick={() => toggleTask(t.id)}
                            >
                              {t.completed && <Check size={14} strokeWidth={2.5} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedTaskId(t.id)}
                              style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', padding: 0, textAlign: 'left', color: 'inherit', cursor: 'pointer' }}
                            >
                              <span className={`m-row-title ${t.completed ? 'done' : ''}`}>{t.title}</span>
                            </button>
                            <span className={`m-pill ${t.priority}`}>{t.priority}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* TASKS */}
                {tab === 'tasks' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`} style={coverStyle}>
                      <div style={{ position: 'relative', zIndex: 1 }}>
                        <h1 className="pixel-heading">Tasks</h1>
                        <p className="hero-sub">Instant offline list · syncs with Desktop &amp; Web</p>
                      </div>
                    </div>

                    <div className="m-stat-grid">
                      <div className="m-stat">
                        <span className="m-stat-label">Remaining</span>
                        <span className="m-stat-val" style={{ color: 'var(--cyan)' }}>{openTasks.length}</span>
                      </div>
                      <div className="m-stat">
                        <span className="m-stat-label">Done today</span>
                        <span className="m-stat-val" style={{ color: 'var(--emerald)' }}>{doneTasks.length}</span>
                      </div>
                      <div className="m-stat">
                        <span className="m-stat-label">High priority</span>
                        <span className="m-stat-val" style={{ color: 'var(--amber)' }}>
                          {openTasks.filter((t) => t.priority === 'high').length}
                        </span>
                      </div>
                      <div className="m-stat">
                        <span className="m-stat-label">Total</span>
                        <span className="m-stat-val" style={{ color: 'var(--orchid)' }}>{wsTasks.length}</span>
                      </div>
                    </div>

                    <form onSubmit={addTask} className="m-card" style={{ gap: 10 }}>
                      <input
                        className="m-input"
                        placeholder="Add a task..."
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        {(['low', 'medium', 'high'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            className="m-btn"
                            style={{
                              flex: 1,
                              minHeight: 36,
                              fontSize: 12,
                              textTransform: 'capitalize',
                              ...(newTaskPrio === p
                                ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                                : {}),
                            }}
                            onClick={() => setNewTaskPrio(p)}
                          >
                            {p}
                          </button>
                        ))}
                        <button type="submit" className="m-btn m-btn-primary" style={{ minHeight: 36 }} aria-label="Add task">
                          <Plus size={16} />
                        </button>
                      </div>
                    </form>

                    <div style={{ display: 'flex', gap: 8 }}>
                      {(['all', 'open', 'done'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          className="m-pill"
                          onClick={() => setTaskFilter(f)}
                          style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            textTransform: 'capitalize',
                            ...(taskFilter === f
                              ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }
                              : {}),
                          }}
                        >
                          {f}
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {wsTasks
                        .filter((t) => (taskFilter === 'open' ? !t.completed : taskFilter === 'done' ? t.completed : true))
                        .map((t) => {
                          const subCount = t.subtasks?.length ?? 0
                          const subDone = t.subtasks?.filter((s) => s.completed).length ?? 0
                          return (
                            <div key={t.id} className="m-row">
                              <button
                                type="button"
                                className={`m-check ${t.completed ? 'checked' : ''}`}
                                aria-label="Toggle task"
                                onClick={() => toggleTask(t.id)}
                              >
                                {t.completed && <Check size={14} strokeWidth={2.5} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedTaskId(t.id)}
                                style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', padding: 0, textAlign: 'left', color: 'inherit', cursor: 'pointer' }}
                              >
                                <div className={`m-row-title ${t.completed ? 'done' : ''}`}>{t.title}</div>
                                {subCount > 0 && (
                                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                                    {subDone}/{subCount} subtasks
                                  </div>
                                )}
                              </button>
                              <span className={`m-pill ${t.priority}`}>{t.priority}</span>
                            </div>
                          )
                        })}
                    </div>
                  </>
                )}

                {/* FOCUS */}
                {tab === 'focus' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`} style={coverStyle}>
                      <div style={{ position: 'relative', zIndex: 1 }}>
                        <h1 className="pixel-heading">Focus Runway</h1>
                        <p className="hero-sub">Deep work block · {totalFocusMins}m logged</p>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={soundOn ? 'Mute chimes and ambient audio' : 'Unmute audio'}
                        onClick={() => setSoundOn((v) => !v)}
                        style={{ position: 'relative', zIndex: 1, background: 'rgba(15,20,30,0.52)', color: '#fff' }}
                      >
                        {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
                      </button>
                    </div>

                    <div className="m-card" style={{ alignItems: 'center', padding: '22px 18px', gap: 16 }}>
                      <MobileArcDial
                        minutes={focusMins}
                        running={focusRunning}
                        onChange={(mVal) => {
                          setFocusMins(mVal)
                          setSecondsLeft(mVal * 60)
                        }}
                      />
                      <div className="m-pixel-clock">
                        {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                        {String(secondsLeft % 60).padStart(2, '0')}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {[15, 25, 45, 60].map((mVal) => (
                          <button
                            key={mVal}
                            type="button"
                            className="m-btn"
                            disabled={focusRunning}
                            style={{
                              minHeight: 36,
                              padding: '0 13px',
                              fontSize: 12.5,
                              ...(focusMins === mVal
                                ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                                : {}),
                            }}
                            onClick={() => {
                              setFocusMins(mVal)
                              setSecondsLeft(mVal * 60)
                            }}
                          >
                            {mVal}m
                          </button>
                        ))}
                      </div>

                      {/* Offline Ambient Sound Selector */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginRight: 4 }}>Ambient:</span>
                        {(
                          [
                            { id: 'off', label: 'Quiet' },
                            { id: 'rain', label: 'Soft Rain' },
                            { id: 'brown', label: 'Brown Noise' },
                          ] as const
                        ).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className="m-pill"
                            onClick={() => setAmbient(a.id)}
                            style={{
                              cursor: 'pointer',
                              padding: '5px 10px',
                              ...(ambient === a.id
                                ? { background: 'var(--accent-soft)', color: 'var(--text-primary)', borderColor: 'var(--accent)' }
                                : {}),
                            }}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: 10, width: '100%' }}>
                        <button
                          type="button"
                          className="m-btn m-btn-primary"
                          style={{ flex: 1 }}
                          onClick={() => {
                            if (!focusRunning && soundOn) playChime('start')
                            setFocusRunning((r) => !r)
                          }}
                        >
                          {focusRunning ? <Pause size={16} /> : <Play size={16} />}
                          <span>{focusRunning ? 'Pause' : 'Start Focus'}</span>
                        </button>
                        <button
                          type="button"
                          className="m-btn"
                          aria-label="Reset timer"
                          onClick={() => {
                            setFocusRunning(false)
                            setSecondsLeft(focusMins * 60)
                          }}
                        >
                          <RotateCcw size={16} />
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* HABITS */}
                {tab === 'habits' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`} style={coverStyle}>
                      <div style={{ position: 'relative', zIndex: 1 }}>
                        <h1 className="pixel-heading">Habits</h1>
                        <p className="hero-sub">7-day rhythm &amp; 28-day heatmap · zero streak guilt</p>
                      </div>
                    </div>

                    <form onSubmit={addHabit} className="m-card" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="m-input"
                          placeholder="New daily habit..."
                          value={newHabitTitle}
                          onChange={(e) => setNewHabitTitle(e.target.value)}
                        />
                        <button type="submit" className="m-btn m-btn-primary" aria-label="Add habit">
                          <Plus size={16} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {(['daily', 'weekdays', 'weekly'] as const).map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            className="m-pill"
                            onClick={() => setNewHabitFreq(fq)}
                            style={{
                              cursor: 'pointer',
                              textTransform: 'capitalize',
                              ...(newHabitFreq === fq
                                ? { background: 'var(--accent-soft)', color: 'var(--text-primary)', borderColor: 'var(--accent)' }
                                : {}),
                            }}
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    </form>

                    {wsHabits.map((h) => {
                      const isExpanded = expandedHabitId === h.id
                      return (
                        <div key={h.id} className="m-card" style={{ gap: 10 }}>
                          <div className="m-card-head">
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{h.title}</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--amber)', fontFamily: 'var(--font-pixel)', fontSize: 11 }}>
                                <Flame size={13} />
                                {h.streak}d
                              </span>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 30, height: 30 }}
                                aria-label="Toggle 28-day calendar"
                                onClick={() => setExpandedHabitId(isExpanded ? null : h.id)}
                              >
                                <CalendarDays size={13} />
                                {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 30, height: 30, color: 'var(--text-muted)' }}
                                aria-label="Delete habit"
                                onClick={() => {
                                  setState((s) => ({ ...s, habits: s.habits.filter((item) => item.id !== h.id) }))
                                  showToast('Habit removed')
                                }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}>
                            {weekDays.map((d) => {
                              const done = h.completedDates.includes(d)
                              const dayLabel = new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => toggleHabitDate(h.id, d)}
                                  aria-label={`${h.title} on ${d}`}
                                  style={{
                                    height: 44,
                                    borderRadius: 11,
                                    border: `1px solid ${done ? 'var(--emerald)' : d === today ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                                    background: done ? 'rgba(52, 211, 153, 0.18)' : 'var(--bg-app)',
                                    color: done ? 'var(--emerald)' : 'var(--text-muted)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 2,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  <span>{dayLabel}</span>
                                  {done && <Check size={12} strokeWidth={2.5} />}
                                </button>
                              )
                            })}
                          </div>

                          {isExpanded && (
                            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
                                Last 28 days — tap any day to toggle
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
                                {monthDays.map((d) => {
                                  const done = h.completedDates.includes(d)
                                  return (
                                    <button
                                      key={d}
                                      type="button"
                                      onClick={() => toggleHabitDate(h.id, d)}
                                      style={{
                                        height: 30,
                                        borderRadius: 8,
                                        border: `1px solid ${done ? 'var(--accent)' : d === today ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
                                        background: done ? 'var(--accent)' : 'var(--bg-app)',
                                        color: done ? '#fff' : 'var(--text-secondary)',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        fontVariantNumeric: 'tabular-nums',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      {d.slice(8)}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </>
                )}

                {/* NOTES */}
                {tab === 'notes' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`} style={coverStyle}>
                      <div style={{ position: 'relative', zIndex: 1 }}>
                        <h1 className="pixel-heading">Notes</h1>
                        <p className="hero-sub">Offline Markdown scratchpad</p>
                      </div>
                      <button
                        type="button"
                        className="m-btn m-btn-primary"
                        style={{ position: 'relative', zIndex: 1, minHeight: 36, padding: '0 12px', fontSize: 12 }}
                        onClick={() => {
                          const id = safeId()
                          setState((s) => ({
                            ...s,
                            notes: [
                              { id, workspaceId: wsId, title: 'Untitled note', content: '', pinned: false, updatedAt: new Date().toISOString() },
                              ...s.notes,
                            ],
                          }))
                          setActiveNoteId(id)
                          setNoteMode('write')
                        }}
                      >
                        <Plus size={14} />
                        <span>New</span>
                      </button>
                    </div>

                    {activeNote ? (
                      <div className="m-card" style={{ gap: 10 }}>
                        <div className="m-card-head">
                          <button
                            type="button"
                            className="m-pill"
                            style={{ cursor: 'pointer' }}
                            onClick={() => setActiveNoteId(null)}
                          >
                            ← All notes
                          </button>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div className="m-segmented">
                              <button
                                type="button"
                                className={noteMode === 'write' ? 'active' : ''}
                                onClick={() => setNoteMode('write')}
                              >
                                Write
                              </button>
                              <button
                                type="button"
                                className={noteMode === 'preview' ? 'active' : ''}
                                onClick={() => setNoteMode('preview')}
                              >
                                Preview
                              </button>
                            </div>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 32, height: 32, color: activeNote.pinned ? 'var(--amber)' : undefined }}
                              aria-label="Pin note"
                              onClick={() =>
                                setState((s) => ({
                                  ...s,
                                  notes: s.notes.map((n) => (n.id === activeNote.id ? { ...n, pinned: !n.pinned } : n)),
                                }))
                              }
                            >
                              <Pin size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 32, height: 32, color: 'var(--rose)' }}
                              aria-label="Delete note"
                              onClick={() => {
                                setState((s) => ({ ...s, notes: s.notes.filter((n) => n.id !== activeNote.id) }))
                                setActiveNoteId(null)
                                showToast('Note deleted')
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <input
                          className="m-input"
                          style={{ fontWeight: 600 }}
                          value={activeNote.title}
                          onChange={(e) =>
                            setState((s) => ({
                              ...s,
                              notes: s.notes.map((n) =>
                                n.id === activeNote.id ? { ...n, title: e.target.value, updatedAt: new Date().toISOString() } : n,
                              ),
                            }))
                          }
                        />

                        {noteMode === 'write' ? (
                          <textarea
                            className="m-textarea"
                            rows={10}
                            style={{ resize: 'vertical', lineHeight: 1.55 }}
                            value={activeNote.content}
                            placeholder="Write in Markdown..."
                            onChange={(e) =>
                              setState((s) => ({
                                ...s,
                                notes: s.notes.map((n) =>
                                  n.id === activeNote.id ? { ...n, content: e.target.value, updatedAt: new Date().toISOString() } : n,
                                ),
                              }))
                            }
                          />
                        ) : (
                          <div className="m-md-preview">{renderMarkdownBlocks(activeNote.content)}</div>
                        )}

                        <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {activeNote.content.trim() ? activeNote.content.trim().split(/\s+/).length : 0} words · saved offline
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ position: 'relative', flex: 1 }}>
                            <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                            <input
                              className="m-input"
                              style={{ paddingLeft: 34, minHeight: 40, fontSize: 13 }}
                              placeholder="Search notes..."
                              value={noteSearch}
                              onChange={(e) => setNoteSearch(e.target.value)}
                            />
                          </div>
                          <div className="m-segmented">
                            <button type="button" className={noteFilter === 'all' ? 'active' : ''} onClick={() => setNoteFilter('all')}>
                              All
                            </button>
                            <button type="button" className={noteFilter === 'pinned' ? 'active' : ''} onClick={() => setNoteFilter('pinned')}>
                              Pinned
                            </button>
                          </div>
                        </div>

                        {filteredNotes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className="m-card"
                            style={{ textAlign: 'left', cursor: 'pointer', gap: 6 }}
                            onClick={() => {
                              setActiveNoteId(n.id)
                              setNoteMode('write')
                            }}
                          >
                            <div className="m-card-head" style={{ width: '100%' }}>
                              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{n.title}</span>
                              {n.pinned && <Pin size={13} style={{ color: 'var(--amber)' }} />}
                            </div>
                            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                              {n.content.replace(/^#+\s*/gm, '').slice(0, 96) || 'Empty note'}
                            </span>
                          </button>
                        ))}
                        {filteredNotes.length === 0 && (
                          <div className="m-card" style={{ alignItems: 'center', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                            No notes match your filter.
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* SETTINGS */}
                {tab === 'settings' && (
                  <>
                    <div className={`mobile-hero ${hasCover ? 'has-cover' : ''}`} style={coverStyle}>
                      <div style={{ position: 'relative', zIndex: 1 }}>
                        <h1 className="pixel-heading">Settings</h1>
                        <p className="hero-sub">Offline vault &amp; Phour Sync Bridge</p>
                      </div>
                    </div>

                    <div className="m-card">
                      <div className="m-card-head">
                        <h2 className="m-card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Wifi size={15} style={{ color: 'var(--emerald)' }} />
                          <span>Zero-Cloud Wi-Fi Sync (Desktop)</span>
                        </h2>
                        <span className="m-pill">
                          {lanWorkspaceName ? lanWorkspaceName : 'Same Wi-Fi'}
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        Sync tasks, habits &amp; notes directly with Phour Desktop over your home Wi-Fi — zero cloud servers. Start Local Wi-Fi Sync in Desktop Settings and paste the pairing URI below.
                      </p>
                      <input
                        className="m-input"
                        placeholder="Paste phour-lan://pair?url=...&pin=..."
                        value={lanPairingInput}
                        onChange={(e) => handleApplyPairingUri(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="m-input"
                          style={{ flex: 2, minHeight: 40, fontSize: 12.5 }}
                          placeholder="http://192.168.1.x:47892"
                          value={lanUrl}
                          onChange={(e) => setLanUrl(e.target.value)}
                        />
                        <input
                          className="m-input"
                          style={{ flex: 1, minHeight: 40, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}
                          placeholder="6-digit PIN"
                          inputMode="numeric"
                          maxLength={6}
                          value={lanPin}
                          onChange={(e) => setLanPin(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="m-btn"
                          style={{ flex: 1 }}
                          disabled={lanBusy}
                          onClick={() => void handleTestLan()}
                        >
                          <Wifi size={14} />
                          <span>Test Wi-Fi</span>
                        </button>
                        <button
                          type="button"
                          className="m-btn m-btn-primary"
                          style={{ flex: 1 }}
                          disabled={lanBusy || !lanUrl.trim() || !lanPin.trim()}
                          onClick={() => void handleLanSync()}
                        >
                          <ArrowDownToLine size={14} />
                          <span>{lanBusy ? 'Syncing…' : 'Sync Now'}</span>
                        </button>
                      </div>
                      {lanStatus && <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>{lanStatus}</div>}
                    </div>

                    <div className="m-card">
                      <div className="m-card-head">
                        <h2 className="m-card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Cloud size={15} style={{ color: 'var(--accent)' }} />
                          <span>Phour Web &amp; Desktop Sync</span>
                        </h2>
                        <span className="m-pill">{hasToken ? 'Token saved' : 'Offline only'}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        Uses the exact same stateless HMAC bridge as Phour Desktop v1.1. Generate a token at{' '}
                        <strong>phour.r4yv.tech/connect-desktop</strong> and paste it below.
                      </p>

                      {!hasToken ? (
                        <form onSubmit={handleSaveToken} style={{ display: 'flex', gap: 8 }}>
                          <input
                            className="m-input"
                            placeholder="Paste phour_ds_v1... token"
                            value={syncTokenInput}
                            onChange={(e) => setSyncTokenInput(e.target.value)}
                          />
                          <button type="submit" className="m-btn m-btn-primary">
                            Save
                          </button>
                        </form>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button type="button" className="m-btn m-btn-primary" style={{ flex: 1 }} disabled={syncBusy} onClick={() => void handlePullSync()}>
                              <ArrowDownToLine size={14} />
                              <span>Pull</span>
                            </button>
                            <button type="button" className="m-btn" style={{ flex: 1 }} disabled={syncBusy} onClick={() => void handlePushSync()}>
                              <ArrowUpFromLine size={14} />
                              <span>Push</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            className="m-btn"
                            onClick={() => {
                              saveSyncToken(null)
                              setHasToken(false)
                              setState((s) => ({ ...s, syncConnected: false }))
                              showToast('Disconnected cloud sync')
                            }}
                          >
                            Disconnect token
                          </button>
                        </div>
                      )}
                      {syncStatus && <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{syncStatus}</div>}
                    </div>

                    <div className="m-card">
                      <h2 className="m-card-title">Appearance &amp; Accent</h2>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="m-btn"
                          style={{ flex: 1, ...(state.theme === 'dark' ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : {}) }}
                          onClick={() => setState((s) => ({ ...s, theme: 'dark' }))}
                        >
                          <Moon size={15} />
                          <span>Dark</span>
                        </button>
                        <button
                          type="button"
                          className="m-btn"
                          style={{ flex: 1, ...(state.theme === 'light' ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : {}) }}
                          onClick={() => setState((s) => ({ ...s, theme: 'light' }))}
                        >
                          <Sun size={15} />
                          <span>Light</span>
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {ACCENTS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            className="m-pill"
                            onClick={() => updateActiveWorkspace({ accentId: a.id })}
                            style={{
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '6px 10px',
                              ...(activeWs?.accentId === a.id
                                ? { borderColor: a.hex, color: 'var(--text-primary)' }
                                : {}),
                            }}
                          >
                            <span style={{ width: 9, height: 9, borderRadius: 99, background: a.hex }} />
                            <span>{a.label}</span>
                          </button>
                        ))}
                      </div>
                      <button type="button" className="m-btn" onClick={() => setCoverSheetOpen(true)}>
                        <Palette size={15} />
                        <span>Customize Cover &amp; Icon</span>
                      </button>
                    </div>

                    <div className="m-card">
                      <h2 className="m-card-title">Local Offline Backup (.json)</h2>
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        Export or restore all local mobile workspaces, tasks, habits, notes, and focus logs — 100% offline.
                      </p>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="m-btn"
                          style={{ flex: 1 }}
                          onClick={() => {
                            const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
                            const url = URL.createObjectURL(blob)
                            const a = document.createElement('a')
                            a.href = url
                            a.download = `phour-mobile-backup-${today}.json`
                            a.click()
                            URL.revokeObjectURL(url)
                            showToast('Backup JSON downloaded')
                          }}
                        >
                          <Download size={14} />
                          <span>Export</span>
                        </button>
                        <label className="m-btn" style={{ flex: 1, cursor: 'pointer' }}>
                          <Upload size={14} />
                          <span>Restore</span>
                          <input
                            type="file"
                            accept="application/json,.json"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (!file) return
                              const reader = new FileReader()
                              reader.onload = () => {
                                try {
                                  const parsed = JSON.parse(String(reader.result)) as MobileAppState
                                  if (Array.isArray(parsed.tasks) && Array.isArray(parsed.workspaces)) {
                                    setState(parsed)
                                    showToast('Backup restored cleanly')
                                  } else {
                                    showToast('Invalid Phour backup file')
                                  }
                                } catch {
                                  showToast('Could not parse backup JSON')
                                }
                              }
                              reader.readAsText(file)
                              e.target.value = ''
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}
              </m.div>
            </AnimatePresence>
          </main>

          {/* Floating Quick-Capture FAB on Home & Tasks */}
          {(tab === 'home' || tab === 'tasks') && (
            <button
              type="button"
              className="m-fab"
              aria-label="Quick add task, habit, or note"
              onClick={() => setQuickSheetOpen(true)}
            >
              <Plus size={22} />
            </button>
          )}

          {/* Non-blocking Mobile Toast */}
          <AnimatePresence>
            {toastMsg && (
              <m.div
                role="status"
                aria-live="polite"
                className="m-toast"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.22 }}
              >
                {toastMsg}
              </m.div>
            )}
          </AnimatePresence>

          {/* Floating Translucent Bottom Tab Bar */}
          <nav className="mobile-tabbar" aria-label="Main navigation">
            {TABS.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`tab-btn ${active ? 'active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  {active && (
                    <m.span
                      layoutId="mobile-tab-pill"
                      className="tab-pill"
                      transition={{ type: 'spring', bounce: 0, duration: 0.25 }}
                    />
                  )}
                  <span className="tab-content">
                    <Icon size={18} style={{ color: active ? item.color : undefined }} />
                    <span>{item.label}</span>
                  </span>
                </button>
              )
            })}
          </nav>

          {/* Task Detail & Subtasks Bottom Sheet */}
          <AnimatePresence>
            {selectedTask && (
              <div className="sheet-backdrop" onClick={() => setSelectedTaskId(null)}>
                <m.div
                  className="sheet-panel"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.26 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="sheet-handle" />
                  <div className="m-card-head">
                    <h2 className="m-card-title">Task Details</h2>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32, color: 'var(--rose)' }}
                      aria-label="Delete task"
                      onClick={() => {
                        setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== selectedTask.id) }))
                        setSelectedTaskId(null)
                        showToast('Task deleted')
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <input
                    className="m-input"
                    style={{ fontWeight: 600 }}
                    value={selectedTask.title}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        tasks: s.tasks.map((t) => (t.id === selectedTask.id ? { ...t, title: e.target.value } : t)),
                      }))
                    }
                  />

                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['low', 'medium', 'high'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="m-btn"
                        style={{
                          flex: 1,
                          minHeight: 36,
                          fontSize: 12,
                          textTransform: 'capitalize',
                          ...(selectedTask.priority === p
                            ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                            : {}),
                        }}
                        onClick={() =>
                          setState((s) => ({
                            ...s,
                            tasks: s.tasks.map((t) => (t.id === selectedTask.id ? { ...t, priority: p } : t)),
                          }))
                        }
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Subtasks ({selectedTask.subtasks?.filter((s) => s.completed).length ?? 0}/{selectedTask.subtasks?.length ?? 0})
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(selectedTask.subtasks ?? []).map((st) => (
                      <div key={st.id} className="m-row" style={{ minHeight: 42, padding: '8px 10px' }}>
                        <button
                          type="button"
                          className={`m-check ${st.completed ? 'checked' : ''}`}
                          style={{ width: 20, height: 20 }}
                          aria-label="Toggle subtask"
                          onClick={() =>
                            setState((s) => ({
                              ...s,
                              tasks: s.tasks.map((t) =>
                                t.id === selectedTask.id
                                  ? {
                                      ...t,
                                      subtasks: (t.subtasks ?? []).map((item) =>
                                        item.id === st.id ? { ...item, completed: !item.completed } : item,
                                      ),
                                    }
                                  : t,
                              ),
                            }))
                          }
                        >
                          {st.completed && <Check size={12} strokeWidth={2.5} />}
                        </button>
                        <span className={`m-row-title ${st.completed ? 'done' : ''}`} style={{ fontSize: 13 }}>
                          {st.title}
                        </span>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!newSubtaskTitle.trim()) return
                      setState((s) => ({
                        ...s,
                        tasks: s.tasks.map((t) =>
                          t.id === selectedTask.id
                            ? {
                                ...t,
                                subtasks: [
                                  ...(t.subtasks ?? []),
                                  { id: safeId(), title: newSubtaskTitle.trim(), completed: false },
                                ],
                              }
                            : t,
                        ),
                      }))
                      setNewSubtaskTitle('')
                    }}
                    style={{ display: 'flex', gap: 8 }}
                  >
                    <input
                      className="m-input"
                      style={{ minHeight: 40, fontSize: 13 }}
                      placeholder="Add a subtask..."
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    />
                    <button type="submit" className="m-btn m-btn-primary" style={{ minHeight: 40 }} aria-label="Add subtask">
                      <Plus size={15} />
                    </button>
                  </form>
                </m.div>
              </div>
            )}
          </AnimatePresence>

          {/* Quick Capture Bottom Sheet */}
          <AnimatePresence>
            {quickSheetOpen && (
              <div className="sheet-backdrop" onClick={() => setQuickSheetOpen(false)}>
                <m.form
                  className="sheet-panel"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.26 }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={handleQuickCapture}
                >
                  <div className="sheet-handle" />
                  <h2 className="m-card-title">Quick Capture</h2>
                  <div className="m-segmented" style={{ alignSelf: 'flex-start' }}>
                    {(['task', 'habit', 'note'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={quickKind === k ? 'active' : ''}
                        onClick={() => setQuickKind(k)}
                        style={{ textTransform: 'capitalize' }}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <input
                    autoFocus
                    className="m-input"
                    placeholder={
                      quickKind === 'task'
                        ? 'What needs to get done?'
                        : quickKind === 'habit'
                          ? 'New daily ritual...'
                          : 'Note title...'
                    }
                    value={quickText}
                    onChange={(e) => setQuickText(e.target.value)}
                  />
                  <button type="submit" className="m-btn m-btn-primary">
                    <Plus size={15} />
                    <span>Save {quickKind}</span>
                  </button>
                </m.form>
              </div>
            )}
          </AnimatePresence>

          {/* Workspace Switcher Bottom Sheet */}
          <AnimatePresence>
            {wsSheetOpen && (
              <div className="sheet-backdrop" onClick={() => setWsSheetOpen(false)}>
                <m.div
                  className="sheet-panel"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="sheet-handle" />
                  <h2 className="m-card-title">Local Workspaces</h2>
                  {state.workspaces.map((w) => {
                    const ic = getIconAsset(w.iconPreset)
                    const current = w.id === activeWs?.id
                    return (
                      <button
                        key={w.id}
                        type="button"
                        className="m-row"
                        style={{
                          width: '100%',
                          cursor: 'pointer',
                          borderColor: current ? 'var(--accent)' : undefined,
                          background: current ? 'var(--accent-soft)' : undefined,
                        }}
                        onClick={() => {
                          setState((s) => ({ ...s, activeWorkspaceId: w.id }))
                          setActiveNoteId(null)
                          setSelectedTaskId(null)
                          setWsSheetOpen(false)
                        }}
                      >
                        {ic ? <img src={ic} alt="" width={22} height={22} className="ws-icon-img" /> : <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent)' }} />}
                        <span className="m-row-title" style={{ textAlign: 'left', fontWeight: 600 }}>{w.name}</span>
                        {current && <Check size={16} style={{ color: 'var(--accent)' }} />}
                      </button>
                    )
                  })}
                  <form onSubmit={createWorkspace} style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
                    <input
                      className="m-input"
                      placeholder="New local workspace..."
                      value={newWsName}
                      onChange={(e) => setNewWsName(e.target.value)}
                    />
                    <button type="submit" className="m-btn m-btn-primary" aria-label="Create workspace">
                      <Plus size={16} />
                    </button>
                  </form>
                </m.div>
              </div>
            )}
          </AnimatePresence>

          {/* Cover & Icon Bottom Sheet */}
          <AnimatePresence>
            {coverSheetOpen && (
              <div className="sheet-backdrop" onClick={() => setCoverSheetOpen(false)}>
                <m.div
                  className="sheet-panel"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="sheet-handle" />
                  <div className="m-card-head">
                    <h2 className="m-card-title">Workspace Cover &amp; Icon</h2>
                    <button type="button" className="m-pill" style={{ cursor: 'pointer' }} onClick={() => setCoverSheetOpen(false)}>
                      Done
                    </button>
                  </div>

                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Pixel Scenes
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {PIXEL_COVERS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => updateActiveWorkspace({ coverPreset: c.id })}
                        style={{
                          position: 'relative',
                          overflow: 'hidden',
                          height: 54,
                          borderRadius: 12,
                          border: activeWs?.coverPreset === c.id ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                          backgroundImage: `linear-gradient(180deg, rgba(11,16,24,0.16) 0%, rgba(11,16,24,0.72) 100%), url("${c.image}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          imageRendering: 'pixelated',
                          color: '#fff',
                          fontSize: 12,
                          fontWeight: 600,
                          textShadow: '0 1px 4px rgba(0,0,0,0.65)',
                          cursor: 'pointer',
                        }}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>

                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Gradients
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                    {GRADIENT_COVERS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => updateActiveWorkspace({ coverPreset: g.id })}
                        style={{
                          height: 44,
                          borderRadius: 10,
                          border: activeWs?.coverPreset === g.id ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                          backgroundImage: g.bg,
                          color: '#fff',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>

                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Workspace Icon
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8 }}>
                    {WORKSPACE_ICONS.map((ic) => (
                      <button
                        key={ic.id}
                        type="button"
                        aria-label={ic.name}
                        onClick={() => updateActiveWorkspace({ iconPreset: ic.id })}
                        style={{
                          height: 46,
                          borderRadius: 10,
                          border: activeWs?.iconPreset === ic.id ? '2px solid var(--accent)' : '1px solid var(--border-subtle)',
                          background: activeWs?.iconPreset === ic.id ? 'var(--accent-soft)' : 'var(--bg-input)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <img src={ic.asset} alt={ic.name} width={24} height={24} className="ws-icon-img" />
                      </button>
                    ))}
                  </div>
                </m.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </LazyMotion>
  )
}

function MobileArcDial({
  minutes,
  running,
  onChange,
}: {
  minutes: number
  running: boolean
  onChange: (mins: number) => void
}) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const cx = 120
  const cy = 108
  const r = 84
  const startDeg = 150
  const sweepDeg = 240

  const polar = (deg: number) => {
    const rad = (deg * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }

  const arcPath = (a0: number, a1: number) => {
    const s = polar(a0)
    const e = polar(a1)
    const large = a1 - a0 <= 180 ? '0' : '1'
    return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`
  }

  const ratio = Math.max(0, Math.min(1, (minutes - 5) / 85))
  const endDeg = startDeg + ratio * sweepDeg
  const knob = polar(endDeg)

  const handlePointer = (clientX: number, clientY: number) => {
    if (running || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * 240 - cx
    const y = ((clientY - rect.top) / rect.height) * 165 - cy
    let deg = (Math.atan2(y, x) * 180) / Math.PI
    if (deg < 0) deg += 360
    let rel = deg - startDeg
    if (rel < 0) rel += 360
    if (rel > sweepDeg) rel = rel > sweepDeg + 60 ? 0 : sweepDeg
    const next = Math.round((5 + (rel / sweepDeg) * 85) / 5) * 5
    onChange(Math.max(5, Math.min(90, next)))
  }

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 240 165"
      width="240"
      height="165"
      style={{ touchAction: 'none', cursor: running ? 'default' : 'pointer' }}
      onPointerDown={(e) => {
        if (running) return
        e.currentTarget.setPointerCapture(e.pointerId)
        handlePointer(e.clientX, e.clientY)
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1) handlePointer(e.clientX, e.clientY)
      }}
    >
      <path d={arcPath(startDeg, startDeg + sweepDeg)} fill="none" stroke="var(--border-strong)" strokeWidth="10" strokeLinecap="round" />
      <path d={arcPath(startDeg, Math.max(startDeg + 1, endDeg))} fill="none" stroke="var(--cyan)" strokeWidth="10" strokeLinecap="round" />
      <circle cx={knob.x} cy={knob.y} r="10" fill="var(--text-primary)" stroke="var(--cyan)" strokeWidth="3" />
    </svg>
  )
}
