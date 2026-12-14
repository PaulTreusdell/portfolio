import type { EventApi } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import EventEditor from './EventEditor'
import { categories, eventTimes, readEvents, storageKey, writeEvents, type CalendarEvent } from './events'
import './calendar.css'

const views = [
  ['dayGridMonth', 'Month'],
  ['timeGridWeek', 'Week'],
  ['timeGridDay', 'Day'],
]

function loadCalendar() {
  try {
    return { events: readEvents(localStorage), error: '' }
  } catch {
    return { events: [], error: 'Saved events could not be loaded. Check your browser storage permissions.' }
  }
}

export default function CalendarPage() {
  const calendar = useRef<FullCalendar>(null)
  const [state, setState] = useState(loadCalendar)
  const [editor, setEditor] = useState<CalendarEvent | null>(null)
  const [heading, setHeading] = useState({ title: '', view: 'dayGridMonth' })
  const [message, setMessage] = useState('')
  const events = state.events
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === storageKey || event.key === null))
        setState(loadCalendar())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function persist(update: (saved: CalendarEvent[]) => CalendarEvent[], notice: string) {
    try {
      const next = update(readEvents(localStorage))
      writeEvents(localStorage, next)
      setState({ events: next, error: '' })
      setMessage(notice)
      return true
    } catch {
      setState({ events, error: 'Calendar changes could not be saved in this browser.' })
      setMessage('')
      return false
    }
  }

  function save(event: CalendarEvent) {
    const exists = events.some((item) => item.id === event.id)
    const notice = exists ? 'Event updated.' : 'Event created.'

    return persist((saved) => {
      // The persisted list may have changed in another tab since this calendar rendered.
      const existsInStorage = saved.some((item) => item.id === event.id)
      if (existsInStorage) {
        return saved.map((item) => (item.id === event.id ? event : item))
      }
      return [...saved, event]
    }, notice)
  }

  function create(start: Date, end: Date | null, allDay: boolean) {
    setEditor({
      id: crypto.randomUUID(),
      title: '',
      description: '',
      category: 'Personal',
      color: categories.Personal,
      ...eventTimes(start, end, allDay),
    })
  }

  function updateTime(change: { event: EventApi; revert: () => void }) {
    const original = events.find((item) => item.id === change.event.id)
    if (
      !original ||
      !change.event.start ||
      !save({ ...original, ...eventTimes(change.event.start, change.event.end, change.event.allDay) })
    )
      change.revert()
  }

  return (
    <div className="site-container content-page calendar-page">
      <Link className="text-link tool-breadcrumb" to="/tools">
        All tools
      </Link>
      <header className="page-heading">
        <h1>Personal Calendar</h1>
        <p>Select a date or time slot to add an event. Your events are saved in this browser.</p>
      </header>
      {state.error && (
        <p className="notice error" role="alert">
          {state.error}
        </p>
      )}
      <p className="sr-only" role="status">
        {message}
      </p>
      <section className="calendar-panel" aria-label="Calendar">
        <div className="calendar-toolbar">
          <div className="calendar-navigation">
            <button
              className="icon-button"
              title="Previous period"
              aria-label="Previous period"
              onClick={() => calendar.current?.getApi().prev()}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="icon-button"
              title="Next period"
              aria-label="Next period"
              onClick={() => calendar.current?.getApi().next()}
            >
              <ChevronRight size={18} />
            </button>
            <button className="button secondary" onClick={() => calendar.current?.getApi().today()}>
              Today
            </button>
            <h2 aria-live="polite">{heading.title}</h2>
          </div>
          <div className="calendar-actions">
            <div className="segmented" aria-label="Calendar view">
              {views.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={key === heading.view}
                  onClick={() => calendar.current?.getApi().changeView(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="button primary"
              onClick={() => {
                const date = calendar.current?.getApi().getDate() ?? new Date()
                date.setHours(9, 0, 0, 0)
                create(date, null, false)
              }}
            >
              <Plus size={18} /> New event
            </button>
          </div>
        </div>
        <FullCalendar
          ref={calendar}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          headerToolbar={false}
          initialView="dayGridMonth"
          height={heading.view === 'dayGridMonth' ? 'auto' : 'clamp(430px, 65vh, 760px)'}
          scrollTime="08:00:00"
          nowIndicator
          dayMaxEvents={3}
          editable
          eventResizableFromStart
          selectable
          forceEventDuration
          events={events.map((event) => ({ ...event, textColor: contrastText(event.color) }))}
          datesSet={({ view }) =>
            setHeading((previous) =>
              previous.title === view.title && previous.view === view.type
                ? previous
                : { title: view.title, view: view.type },
            )
          }
          dateClick={({ date, allDay }) => create(date, null, allDay)}
          select={({ start, end, allDay, view }) => {
            create(start, end, allDay)
            view.calendar.unselect()
          }}
          eventClick={({ event }) => setEditor(events.find((item) => item.id === event.id) ?? null)}
          eventDrop={updateTime}
          eventResize={updateTime}
          eventDidMount={({ el, event }) => {
            el.tabIndex = 0
            el.setAttribute('role', 'button')
            el.setAttribute('aria-label', `Edit event ${event.title}`)
            el.onkeydown = (key) => {
              if (key.key === 'Enter' || key.key === ' ') {
                key.preventDefault()
                el.click()
              }
            }
          }}
        />
        <div className="calendar-legend" aria-label="Default category colors">
          {Object.entries(categories).map(([category, color]) => (
            <span key={category}>
              <i style={{ background: color }} />
              {category}
            </span>
          ))}
        </div>
      </section>
      {editor && (
        <EventEditor
          key={editor.id}
          event={editor}
          existing={events.some((item) => item.id === editor.id)}
          onClose={() => setEditor(null)}
          onSave={save}
          onDelete={() => persist((saved) => saved.filter((event) => event.id !== editor.id), 'Event deleted.')}
        />
      )}
    </div>
  )
}

function contrastText(color: string) {
  // Convert each sRGB channel to linear light before calculating relative luminance.
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255
    if (channel <= 0.04045) {
      return channel / 12.92
    }
    return ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722
  return luminance > 0.179 ? '#000' : '#fff'
}
