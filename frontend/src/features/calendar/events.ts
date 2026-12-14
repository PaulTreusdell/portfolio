export const categories = {
  Personal: '#147957',
  School: '#375fc2',
  Work: '#7752ab',
  Interviews: '#a34e29',
  Other: '#53647a',
}

export type Category = keyof typeof categories

export type CalendarEvent = {
  id: string
  title: string
  description: string
  start: string
  end: string
  allDay: boolean
  category: Category
  color: string
}

export function localDateTime(date: Date, allDay: boolean) {
  const pad = (number: number) => String(number).padStart(2, '0')
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return allDay ? day : `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function shiftDay(value: string, amount: number) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  date.setDate(date.getDate() + amount)
  return localDateTime(date, true)
}

export function eventTimes(start: Date, end: Date | null, allDay: boolean) {
  const startValue = localDateTime(start, allDay)
  const endValue = end
    ? localDateTime(end, allDay)
    : allDay
      ? shiftDay(startValue, 1)
      : localDateTime(new Date(start.getTime() + 3_600_000), false)
  return { start: startValue, end: endValue, allDay }
}

export const storageKey = 'playground-calendar-v1'

function isCalendarEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== 'object') return false
  const event = value as Partial<CalendarEvent>
  return (
    typeof event.id === 'string' &&
    typeof event.title === 'string' &&
    typeof event.description === 'string' &&
    typeof event.start === 'string' &&
    typeof event.end === 'string' &&
    typeof event.allDay === 'boolean' &&
    typeof event.color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(event.color) &&
    typeof event.category === 'string' &&
    Object.hasOwn(categories, event.category)
  )
}

export function readEvents(storage: Pick<Storage, 'getItem'>): CalendarEvent[] {
  const value: unknown = JSON.parse(storage.getItem(storageKey) ?? '[]')
  if (!Array.isArray(value) || !value.every(isCalendarEvent)) throw new Error('Invalid calendar data.')
  return value
}

export function writeEvents(storage: Pick<Storage, 'setItem'>, events: CalendarEvent[]) {
  storage.setItem(storageKey, JSON.stringify(events))
}
