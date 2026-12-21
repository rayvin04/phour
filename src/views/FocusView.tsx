import { Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FocusSession } from '@/types/phour'

interface FocusViewProps {
  initialMinutes: number
  sessions: FocusSession[]
  onCompleteSession: (durationSeconds: number, startedAt: string) => void
}

export function FocusView({
  initialMinutes,
  sessions,
  onCompleteSession,
}: FocusViewProps) {
  const [minutes, setMinutes] = useState(initialMinutes)
  const [secondsLeft, setSecondsLeft] = useState(initialMinutes * 60)
  const [running, setRunning] = useState(false)
  const startedAtRef = useRef<string | null>(null)

  useEffect(() => {
    setMinutes(initialMinutes)
    setSecondsLeft(initialMinutes * 60)
    setRunning(false)
  }, [initialMinutes])

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer)
          setRunning(false)
          if (startedAtRef.current) {
            onCompleteSession(minutes * 60, startedAtRef.current)
            startedAtRef.current = null
          }
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [running, minutes, onCompleteSession])

  const selectDuration = (m: number) => {
    setRunning(false)
    setMinutes(m)
    setSecondsLeft(m * 60)
    startedAtRef.current = null
  }

  const toggleRun = () => {
    if (!running && !startedAtRef.current) {
      startedAtRef.current = new Date().toISOString()
    }
    if (secondsLeft === 0) {
      setSecondsLeft(minutes * 60)
      startedAtRef.current = new Date().toISOString()
    }
    setRunning((r) => !r)
  }

  const reset = () => {
    setRunning(false)
    setSecondsLeft(minutes * 60)
    startedAtRef.current = null
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')
  const totalSeconds = minutes * 60
  const progress = totalSeconds > 0 ? 1 - secondsLeft / totalSeconds : 0

  const totalMinutesLogged = Math.round(
    sessions.reduce((sum, s) => sum + s.duration, 0) / 60,
  )

  return (
    <div className="workspace-inner">
      <div className="hero-banner">
        <div>
          <h1 className="pixel-heading">Focus Runway</h1>
          <p className="banner-sub">Calm local timer · logs sessions to your profile DB</p>
        </div>
        <span className="pill">{totalMinutesLogged}m logged</span>
      </div>

      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '34px 24px',
          gap: 20,
        }}
      >
        <div className="pixel-clock pixel-clock-lg">
          {mm}:{ss}
        </div>

        {/* Runway Progress Strip */}
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            height: 6,
            borderRadius: 999,
            background: 'var(--border-subtle)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: '100%',
              background: 'var(--cyan)',
              transition: 'width 300ms linear',
            }}
          />
        </div>

        {/* Tactile Curved Duration Dial / Scrubber */}
        <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            type="range"
            min={5}
            max={90}
            step={5}
            value={minutes}
            disabled={running}
            onChange={(e) => selectDuration(Number(e.target.value))}
            aria-label="Focus duration in minutes"
            style={{ width: '100%', accentColor: 'var(--cyan)', cursor: running ? 'not-allowed' : 'pointer' }}
          />
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            {[15, 25, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                className="btn btn-sm"
                disabled={running}
                onClick={() => selectDuration(m)}
                style={
                  minutes === m
                    ? { borderColor: 'var(--cyan)', background: 'rgba(34,211,238,0.12)' }
                    : undefined
                }
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minWidth: 140 }}
            onClick={toggleRun}
          >
            {running ? <Pause size={15} /> : <Play size={15} />}
            <span>{running ? 'Pause' : 'Start focus'}</span>
          </button>
          <button type="button" className="btn" onClick={reset} aria-label="Reset timer">
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Recent sessions</h2>
          <span className="pill">{sessions.length}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sessions.slice(0, 8).map((s) => (
            <div key={s.id} className="row-item">
              <span
                style={{
                  fontFamily: 'var(--font-pixel)',
                  fontSize: 13,
                  color: 'var(--cyan)',
                  minWidth: 52,
                }}
              >
                {Math.round(s.duration / 60)}m
              </span>
              <span className="row-title" style={{ flex: 1 }}>
                {s.completed ? 'Completed deep work block' : 'Partial session'}
              </span>
              <span className="row-meta">
                {new Date(s.startedAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
          {sessions.length === 0 && (
            <div className="empty-state">Complete a focus session to see your local log here.</div>
          )}
        </div>
      </div>
    </div>
  )
}
