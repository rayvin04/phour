import { Pause, Pin, PinOff, Play, RotateCcw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { playChime } from '@/lib/focus-audio'
import { phourApi } from '@/lib/phour-bridge'

export function FocusWidgetSurface() {
  const [minutes, setMinutes] = useState(25)
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const [pinned, setPinned] = useState(true)
  const startedAtRef = useRef<string | null>(null)
  const endMsRef = useRef<number | null>(null)
  const completedRef = useRef(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault()
        void phourApi.closeWindow()
      } else if (e.key === 'Escape') {
        void phourApi.closeWindow()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!running) {
      endMsRef.current = null
      return
    }
    completedRef.current = false
    const startSecs = secondsLeft > 0 ? secondsLeft : minutes * 60
    if (secondsLeft === 0) setSecondsLeft(startSecs)
    endMsRef.current = Date.now() + startSecs * 1000
    const id = window.setInterval(() => {
      if (!endMsRef.current) return
      const remaining = Math.max(0, Math.ceil((endMsRef.current - Date.now()) / 1000))
      setSecondsLeft(remaining)
      if (remaining <= 0 && !completedRef.current) {
        completedRef.current = true
        endMsRef.current = null
        window.clearInterval(id)
        setRunning(false)
        playChime('complete')
        if (startedAtRef.current) {
          const started = startedAtRef.current
          startedAtRef.current = null
          void phourApi.createFocusSession({
            duration: minutes * 60,
            completed: true,
            startedAt: started,
            endedAt: new Date().toISOString(),
          })
        }
      }
    }, 250)
    return () => window.clearInterval(id)
  }, [running, minutes])

  const selectPreset = (m: number) => {
    if (running) return
    setMinutes(m)
    setSecondsLeft(m * 60)
    startedAtRef.current = null
  }

  const toggleRun = () => {
    if (running) {
      setRunning(false)
      return
    }
    if (secondsLeft === 0) setSecondsLeft(minutes * 60)
    if (!startedAtRef.current) startedAtRef.current = new Date().toISOString()
    playChime('start')
    setRunning(true)
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="surface-shell">
      <header className="surface-bar">
        <span style={{ fontFamily: 'var(--font-pixel)', fontSize: 11 }}>Focus</span>
        <div data-tauri-drag-region style={{ flex: 1, height: '100%', cursor: 'grab', minWidth: 24 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="win-btn"
            style={{ width: 26, height: 24, color: pinned ? 'var(--accent)' : 'var(--text-muted)' }}
            onClick={async () => {
              const next = !pinned
              setPinned(next)
              await phourApi.setWindowPin(next)
            }}
            aria-label="Toggle always on top"
            title="Toggle always on top"
          >
            {pinned ? <Pin size={12} /> : <PinOff size={12} />}
          </button>
          <button
            type="button"
            className="win-btn close"
            style={{ width: 26, height: 24 }}
            onClick={() => void phourApi.closeWindow()}
            aria-label="Hide focus widget"
          >
            <X size={13} />
          </button>
        </div>
      </header>

      <div
        className="surface-body"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          padding: '12px 14px',
        }}
      >
        <div className="pixel-clock" style={{ fontSize: 28, lineHeight: 1.1 }}>
          {mm}:{ss}
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {[15, 25, 45].map((m) => (
            <button
              key={m}
              type="button"
              className="btn btn-sm"
              disabled={running}
              onClick={() => selectPreset(m)}
              style={{
                height: 24,
                padding: '0 8px',
                fontSize: 11,
                ...(minutes === m
                  ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' }
                  : {}),
              }}
            >
              {m}m
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flex: 1 }}
            onClick={toggleRun}
          >
            {running ? <Pause size={13} /> : <Play size={13} />}
            <span>{running ? 'Pause' : 'Start'}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Reset timer"
            onClick={() => {
              setRunning(false)
              startedAtRef.current = null
              setSecondsLeft(minutes * 60)
            }}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
