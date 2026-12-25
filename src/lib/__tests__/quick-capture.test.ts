import { describe, expect, it } from 'vitest'
import { parseNaturalTask, parseQuickCaptureInput } from '../quick-capture'

describe('quick-capture natural language parser', () => {
  const fixedNow = new Date(2026, 11, 25, 10, 0, 0) // Friday, Dec 25, 2026

  it('parses task prefix with priority, relative date, and 12h time', () => {
    const intent = parseQuickCaptureInput('t Ship v1.4 release tomorrow 3:30pm !high', fixedNow)
    expect(intent).toEqual({
      kind: 'task',
      title: 'Ship v1.4 release',
      priority: 'high',
      dueDate: '2026-12-26',
      dueTime: '15:30',
      dueLabel: 'Tomorrow',
    })
  })

  it('parses weekdays, explicit ISO dates, and 24h times', () => {
    const mon = parseNaturalTask('Team sync monday 09:15 !low', fixedNow)
    expect(mon.title).toBe('Team sync')
    expect(mon.priority).toBe('low')
    expect(mon.dueDate).toBe('2026-12-28')
    expect(mon.dueTime).toBe('09:15')

    const iso = parseNaturalTask('Submit report 2027-01-05 !!', fixedNow)
    expect(iso.title).toBe('Submit report')
    expect(iso.priority).toBe('high')
    expect(iso.dueDate).toBe('2027-01-05')
  })

  it('parses daily note, sticky, focus, snippet, and search intents', () => {
    expect(parseQuickCaptureInput('n Great caching idea', fixedNow)).toEqual({
      kind: 'daily-note',
      text: 'Great caching idea',
    })
    expect(parseQuickCaptureInput('s Call Alex at 4pm', fixedNow)).toEqual({
      kind: 'sticky',
      title: 'Call Alex at 4pm',
      content: 'Call Alex at 4pm',
    })
    expect(parseQuickCaptureInput('f 45', fixedNow)).toEqual({
      kind: 'focus',
      minutes: 45,
    })
    expect(parseQuickCaptureInput('focus', fixedNow)).toEqual({
      kind: 'focus',
      minutes: 25,
    })
    expect(parseQuickCaptureInput(';standup', fixedNow)).toEqual({
      kind: 'snippet',
      query: 'standup',
    })
    expect(parseQuickCaptureInput('Roadmap', fixedNow)).toEqual({
      kind: 'search',
      query: 'Roadmap',
    })
  })
})
