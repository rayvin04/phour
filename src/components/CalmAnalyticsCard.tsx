import { BarChart3, CheckCircle2, Clock, Flame, TrendingUp } from 'lucide-react'
import { useMemo } from 'react'
import { computeCalmAnalytics } from '@/lib/local-analytics'
import type { FocusSession, Habit, Task } from '@/types/phour'

interface CalmAnalyticsCardProps {
  tasks: Task[]
  habits: Habit[]
  sessions: FocusSession[]
}

export function CalmAnalyticsCard({ tasks, habits, sessions }: CalmAnalyticsCardProps) {
  const data = useMemo(
    () => computeCalmAnalytics(tasks, habits, sessions),
    [tasks, habits, sessions],
  )

  return (
    <div className="card stack" style={{ gap: 16 }}>
      <div className="card-header" style={{ marginBottom: 0 }}>
        <h2 className="card-title">
          <BarChart3 size={15} style={{ color: 'var(--accent)' }} />
          <span>Calm Local Analytics</span>
        </h2>
        <span className="pill" style={{ fontSize: 11 }}>100% offline · last 14 days</span>
      </div>

      {/* Top 3 calm KPI tiles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <div
          style={{
            padding: '11px 13px',
            borderRadius: 10,
            background: 'var(--bg-app)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <Clock size={12} style={{ color: 'var(--cyan)' }} />
            <span>14d Focus</span>
          </div>
          <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--cyan)', marginTop: 4 }}>
            {data.totalFocus14Minutes}m
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            ~{data.avgDailyFocusMinutes}m / day avg
          </div>
        </div>

        <div
          style={{
            padding: '11px 13px',
            borderRadius: 10,
            background: 'var(--bg-app)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <CheckCircle2 size={12} style={{ color: 'var(--emerald)' }} />
            <span>7d Completed</span>
          </div>
          <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--emerald)', marginTop: 4 }}>
            {data.tasksCompletedThisWeek}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {data.taskVelocityDelta >= 0 ? `+${data.taskVelocityDelta}` : data.taskVelocityDelta} vs prior week
          </div>
        </div>

        <div
          style={{
            padding: '11px 13px',
            borderRadius: 10,
            background: 'var(--bg-app)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <Flame size={12} style={{ color: 'var(--amber)' }} />
            <span>7d Habits</span>
          </div>
          <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--amber)', marginTop: 4 }}>
            {data.habitConsistency7dPct}%
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            Best streak: {data.bestStreak}d
          </div>
        </div>
      </div>

      {/* 14-Day Focus Bar Chart */}
      <div className="stack" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
          <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Daily focus minutes (14 days)</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Peak: <strong className="mono" style={{ color: 'var(--text-primary)' }}>{data.maxDailyFocusMinutes}m</strong>
          </span>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(14, minmax(0, 1fr))',
            gap: 5,
            alignItems: 'end',
            height: 92,
            padding: '10px 8px 6px',
            borderRadius: 10,
            background: 'var(--bg-app)',
            border: '1px solid var(--border-subtle)',
          }}
          role="img"
          aria-label="14-day focus minutes bar chart"
        >
          {data.dailyFocus14.map((pt, idx) => {
            const pct =
              data.maxDailyFocusMinutes > 0
                ? Math.max(pt.minutes > 0 ? 12 : 4, Math.round((pt.minutes / data.maxDailyFocusMinutes) * 100))
                : 4
            const isToday = idx === data.dailyFocus14.length - 1
            return (
              <div
                key={pt.iso}
                title={`${pt.label}: ${pt.minutes}m`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  height: '100%',
                  gap: 4,
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: `${pct}%`,
                    borderRadius: 4,
                    background:
                      pt.minutes > 0
                        ? isToday
                          ? 'var(--accent)'
                          : 'var(--cyan)'
                        : 'var(--border-subtle)',
                    opacity: pt.minutes > 0 ? 0.92 : 0.45,
                    transition: 'height 220ms ease',
                  }}
                />
              </div>
            )
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}>
          <span>{data.dailyFocus14[0]?.label}</span>
          <span>{data.dailyFocus14[7]?.label}</span>
          <span>Today</span>
        </div>
      </div>

      {/* Time-of-Day Rhythm */}
      <div className="stack" style={{ gap: 7 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <TrendingUp size={12} style={{ color: 'var(--accent)' }} />
            Focus rhythm
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Peak: {data.peakRhythmLabel}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {data.rhythmBuckets.map((b) => (
            <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                <span style={{ color: 'var(--text-secondary)' }}>{b.label}</span>
                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                  {b.minutes}m ({b.pct}%)
                </span>
              </div>
              <div style={{ height: 5, borderRadius: 99, background: 'var(--bg-input)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${b.pct}%`,
                    height: '100%',
                    borderRadius: 99,
                    background: 'var(--accent)',
                    transition: 'width 220ms ease',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
