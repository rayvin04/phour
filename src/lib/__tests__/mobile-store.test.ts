import { describe, expect, it } from 'vitest'
import { computeStreak, lastNDates, safeId } from '../../../mobile/src/lib/store'

describe('Phour Mobile store helpers', () => {
  it('computes consecutive-day streaks accurately across gaps and yesterday-active streaks', () => {
    const recent = lastNDates(5) // [d-4, d-3, d-2, d-1, today]
    expect(computeStreak([])).toBe(0)
    expect(computeStreak([recent[4]])).toBe(1)
    expect(computeStreak([recent[2], recent[3], recent[4]])).toBe(3)
    // Yesterday-only keeps streak alive until today ends
    expect(computeStreak([recent[2], recent[3]])).toBe(2)
    // Gap breaks streak cleanly
    expect(computeStreak([recent[0], recent[3], recent[4]])).toBe(2)
    // Duplicate dates do not inflate streak
    expect(computeStreak([recent[4], recent[4], recent[3]])).toBe(2)
  })

  it('generates distinct non-empty IDs with safeId()', () => {
    const ids = new Set(Array.from({ length: 50 }, () => safeId()))
    expect(ids.size).toBe(50)
    for (const id of ids) {
      expect(id.length).toBeGreaterThan(8)
    }
  })
})
