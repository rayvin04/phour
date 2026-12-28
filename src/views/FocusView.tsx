import { Bell, BellOff, Coffee, Pause, Play, RotateCcw, SkipForward, Sliders, Volume2, VolumeX } from 'lucide-react'
import { useRef, useState } from 'react'
import { CalmAnalyticsCard } from '@/components/CalmAnalyticsCard'
import { WorkspaceHero } from '@/components/WorkspaceHero'
import {
  playChime,
  SOUNDSCAPE_CHANNELS,
  SOUNDSCAPE_PRESETS,
  type SoundChannel,
  type SoundscapeMix,
} from '@/lib/focus-audio'
import type { FocusSession, Habit, Profile, Task } from '@/types/phour'

interface FocusViewProps {
  profile: Profile | undefined
  customCoverUrl: string | null
  minutes: number
  secondsLeft: number
  running: boolean
  phase?: 'focus' | 'break'
  cycleMode?: 'single' | '25-5' | '50-10'
  soundEnabled: boolean
  soundscapeMix: SoundscapeMix
  notificationsEnabled: boolean
  linkedTaskId: string
  sessions: FocusSession[]
  openTasks: Task[]
  allTasks: Task[]
  habits: Habit[]
  onSelectMinutes: (mins: number) => void
  onSelectCycleMode?: (mode: 'single' | '25-5' | '50-10') => void
  onSkipBreak?: () => void
  onToggleRun: () => void
  onReset: () => void
  onToggleSound: () => void
  onChangeSoundscapeMix: (mix: SoundscapeMix) => void
  onToggleNotifications: () => void
  onSelectLinkedTask: (taskId: string) => void
}

const MIN_MINS = 5
const MAX_MINS = 90
const STEP_MINS = 5
const ARC_CX = 160
const ARC_CY = 140
const ARC_R = 112
const START_DEG = 150
const SWEEP_DEG = 240

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, startDeg)
  const end = polarToCartesian(cx, cy, r, endDeg)
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1'
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

export function FocusView({
  profile,
  customCoverUrl,
  minutes,
  secondsLeft,
  running,
  phase = 'focus',
  cycleMode = 'single',
  soundEnabled,
  soundscapeMix,
  notificationsEnabled,
  linkedTaskId,
  sessions,
  openTasks,
  allTasks,
  habits,
  onSelectMinutes,
  onSelectCycleMode,
  onSkipBreak,
  onToggleRun,
  onReset,
  onToggleSound,
  onChangeSoundscapeMix,
  onToggleNotifications,
  onSelectLinkedTask,
}: FocusViewProps) {
  const [dragging, setDragging] = useState(false)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const selectDuration = (m: number) => {
    const clamped = Math.min(MAX_MINS, Math.max(MIN_MINS, Math.round(m / STEP_MINS) * STEP_MINS))
    onSelectMinutes(clamped)
  }

  const updateFromPointer = (clientX: number, clientY: number) => {
    if (running || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * 320 - ARC_CX
    const y = ((clientY - rect.top) / rect.height) * 210 - ARC_CY
    let deg = (Math.atan2(y, x) * 180) / Math.PI
    if (deg < 0) deg += 360
    // Map [150..390] degrees onto [0..1]
    let rel = deg - START_DEG
    if (rel < -60) rel += 360
    const ratio = Math.min(1, Math.max(0, rel / SWEEP_DEG))
    selectDuration(MIN_MINS + ratio * (MAX_MINS - MIN_MINS))
  }

  const toggleRun = () => {
    if (soundEnabled) playChime(running ? 'pause' : 'start')
    onToggleRun()
  }

  const reset = () => {
    onReset()
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')
  const totalSeconds = minutes * 60
  const elapsedRatio = totalSeconds > 0 ? 1 - secondsLeft / totalSeconds : 0
  const durationRatio = (minutes - MIN_MINS) / (MAX_MINS - MIN_MINS)
  const displayRatio = running ? Math.max(0, 1 - elapsedRatio) : durationRatio

  const endDeg = START_DEG + SWEEP_DEG
  const activeEndDeg = START_DEG + Math.max(0.01, displayRatio) * SWEEP_DEG
  const knobPos = polarToCartesian(ARC_CX, ARC_CY, ARC_R, activeEndDeg)

  const ticks = Array.from({ length: 18 }, (_, idx) => {
    const t = idx / 17
    const deg = START_DEG + t * SWEEP_DEG
    const outer = polarToCartesian(ARC_CX, ARC_CY, ARC_R - 12, deg)
    const inner = polarToCartesian(ARC_CX, ARC_CY, ARC_R - (idx % 3 === 0 ? 22 : 17), deg)
    return { outer, inner, major: idx % 3 === 0 }
  })

  const totalMinutesLogged = Math.round(
    sessions.reduce((sum, s) => sum + s.duration, 0) / 60,
  )

  return (
    <div className="workspace-inner">
      <WorkspaceHero
        profile={profile}
        customCoverUrl={customCoverUrl}
        title="Focus Runway"
        subtitle="Drag the arc dial or pick a preset · logs to your local profile"
        actions={<span className="pill">{totalMinutesLogged}m logged</span>}
      />

      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '24px 24px 30px',
          gap: 16,
        }}
      >
        <div style={{ position: 'relative', width: 320, height: 210 }}>
          <svg
            ref={svgRef}
            viewBox="0 0 320 210"
            width="320"
            height="210"
            style={{
              touchAction: 'none',
              cursor: running ? 'default' : dragging ? 'grabbing' : 'pointer',
              display: 'block',
            }}
            onPointerDown={(e) => {
              if (running) return
              e.currentTarget.setPointerCapture(e.pointerId)
              setDragging(true)
              updateFromPointer(e.clientX, e.clientY)
            }}
            onPointerMove={(e) => {
              if (!dragging || running) return
              updateFromPointer(e.clientX, e.clientY)
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
          >
            {/* Tick marks */}
            {ticks.map((tick, idx) => (
              <line
                key={idx}
                x1={tick.outer.x}
                y1={tick.outer.y}
                x2={tick.inner.x}
                y2={tick.inner.y}
                stroke="var(--border-strong)"
                strokeWidth={tick.major ? 2 : 1.2}
                strokeLinecap="round"
                opacity={tick.major ? 0.85 : 0.45}
              />
            ))}

            {/* Background track */}
            <path
              d={describeArc(ARC_CX, ARC_CY, ARC_R, START_DEG, endDeg)}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth={10}
              strokeLinecap="round"
            />

            {/* Active cyan (focus) or emerald (break) runway arc */}
            <path
              d={describeArc(ARC_CX, ARC_CY, ARC_R, START_DEG, activeEndDeg)}
              fill="none"
              stroke={phase === 'break' ? 'var(--emerald)' : 'var(--cyan)'}
              strokeWidth={10}
              strokeLinecap="round"
            />

            {/* Draggable dial handle */}
            {!running && (
              <g>
                <circle
                  cx={knobPos.x}
                  cy={knobPos.y}
                  r={11}
                  fill="var(--bg-surface)"
                  stroke="var(--cyan)"
                  strokeWidth={3}
                />
                <circle cx={knobPos.x} cy={knobPos.y} r={3} fill="var(--cyan)" />
              </g>
            )}
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingTop: 22,
              pointerEvents: 'none',
            }}
          >
            <div className="pixel-clock" style={{ fontSize: 30, color: phase === 'break' ? 'var(--emerald)' : undefined }}>
              {mm}:{ss}
            </div>
            <div style={{ fontSize: 11.5, color: phase === 'break' ? 'var(--emerald)' : 'var(--text-muted)', marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {phase === 'break' && <Coffee size={12} />}
              {phase === 'break' ? 'recharge break' : running ? 'in focus' : `${minutes} min block`}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {[15, 25, 45, 60].map((m) => (
            <button
              key={m}
              type="button"
              className="btn btn-sm"
              disabled={running}
              onClick={() => selectDuration(m)}
              style={
                minutes === m && phase === 'focus'
                  ? { borderColor: 'var(--cyan)', background: 'rgba(34,211,238,0.12)', color: 'var(--text-primary)' }
                  : undefined
              }
            >
              {m}m
            </button>
          ))}
          {onSelectCycleMode && (
            <div className="segmented" style={{ marginLeft: 4 }}>
              {(
                [
                  ['single', 'Single'],
                  ['25-5', '25 / 5'],
                  ['50-10', '50 / 10'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  disabled={running}
                  className={cycleMode === id ? 'active' : ''}
                  onClick={() => onSelectCycleMode(id)}
                  title={id === 'single' ? 'Single timer' : `Auto-cycle ${label} min focus & break`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minWidth: 146 }}
            onClick={toggleRun}
          >
            {running ? <Pause size={15} /> : <Play size={15} />}
            <span>{running ? 'Pause' : phase === 'break' ? 'Resume break' : 'Start focus'}</span>
          </button>
          {phase === 'break' && onSkipBreak ? (
            <button type="button" className="btn" onClick={onSkipBreak}>
              <SkipForward size={15} />
              <span>Skip break</span>
            </button>
          ) : (
            <button type="button" className="btn" onClick={reset} aria-label="Reset timer">
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Linked Task + 4-Channel Offline Soundscape Mixer + Desktop Notifications */}
        <div
          style={{
            width: '100%',
            maxWidth: 540,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <select
            className="select"
            value={linkedTaskId}
            onChange={(e) => onSelectLinkedTask(e.target.value)}
            style={{ fontSize: 12.5 }}
          >
            <option value="">Focusing on: Free deep work session</option>
            {openTasks.map((t) => (
              <option key={t.id} value={t.id}>
                Task: {t.title}
              </option>
            ))}
          </select>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={onToggleSound}>
                {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{soundEnabled ? 'Sound on' : 'Muted'}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onToggleNotifications}
                style={
                  notificationsEnabled
                    ? { borderColor: 'var(--emerald)', background: 'rgba(52,211,153,0.1)', color: 'var(--text-primary)' }
                    : undefined
                }
                title="Show native Windows desktop notifications on Focus completion & scheduled task times"
              >
                {notificationsEnabled ? <Bell size={13} style={{ color: 'var(--emerald)' }} /> : <BellOff size={13} />}
                <span>{notificationsEnabled ? 'Alerts on' : 'Alerts off'}</span>
              </button>
            </div>

            <div className="segmented">
              {SOUNDSCAPE_PRESETS.map((preset) => {
                const isActive =
                  soundscapeMix.rain === preset.mix.rain &&
                  soundscapeMix.brown === preset.mix.brown &&
                  soundscapeMix.forest === preset.mix.forest &&
                  soundscapeMix.lofi === preset.mix.lofi
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={isActive ? 'active' : ''}
                    onClick={() => onChangeSoundscapeMix({ ...preset.mix })}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 4-Channel Mixer Sliders */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--bg-app)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
              <Sliders size={12} style={{ color: 'var(--accent)' }} />
              <span>Offline Soundscape Mixer</span>
              <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 400, color: 'var(--text-muted)' }}>
                {running ? 'Playing live' : 'Starts when Focus runs'}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px 16px' }}>
              {SOUNDSCAPE_CHANNELS.map((ch) => {
                const val = soundscapeMix[ch.id]
                return (
                  <label key={ch.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                      <span style={{ color: val > 0 ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: val > 0 ? 600 : 400 }}>
                        {ch.label}
                      </span>
                      <span className="mono" style={{ fontSize: 11, color: val > 0 ? 'var(--cyan)' : 'var(--text-muted)' }}>
                        {val}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={val}
                      aria-label={`${ch.label} volume`}
                      onChange={(e) => {
                        const nextVal = Number(e.target.value)
                        onChangeSoundscapeMix({
                          ...soundscapeMix,
                          [ch.id as SoundChannel]: nextVal,
                        })
                      }}
                      style={{ accentColor: 'var(--accent)', cursor: 'pointer', width: '100%' }}
                    />
                  </label>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Calm Local Analytics */}
      <CalmAnalyticsCard tasks={allTasks} habits={habits} sessions={sessions} />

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
                  fontSize: 11,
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
