import { describe, expect, it } from 'vitest'
import { categories, eventTimes, readEvents, shiftDay, writeEvents } from './events'

describe('calendar event persistence', () => {
  it('round-trips events and their custom colors independently of FullCalendar', () => {
    const contents = new Map<string, string>()
    const storage = {
      getItem: (key: string) => contents.get(key) ?? null,
      setItem: (key: string, value: string) => contents.set(key, value),
    }
    const event = {
      id: 'event-1',
      title: 'Focus time',
      description: 'Planning',
      category: 'Work' as const,
      color: '#010203',
      ...eventTimes(new Date(2026, 10, 26, 10), null, false),
    }
    expect(readEvents(storage)).toEqual([])
    writeEvents(storage, [event])
    expect(readEvents(storage)).toEqual([event])
    expect(event.end).toBe('2026-11-26T11:00')
    expect(event.color).not.toBe(categories.Work)
  })

  it('uses an exclusive all-day end across month boundaries', () => {
    const dates = eventTimes(new Date(2026, 10, 30), null, true)
    expect(dates).toEqual({ start: '2026-11-30', end: '2026-12-01', allDay: true })
    expect(shiftDay(dates.end, -1)).toBe(dates.start)
  })

  it('detects an unreadable storage record', () => {
    expect(() => readEvents({ getItem: () => '[{"id":"invalid"}]' })).toThrow('Invalid calendar data')
  })
})
