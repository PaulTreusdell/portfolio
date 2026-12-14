import { CalendarDays, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import Dialog from '../../components/Dialog'
import { categories, shiftDay, type CalendarEvent, type Category } from './events'

type Props = {
  event: CalendarEvent
  existing: boolean
  onClose: () => void
  onSave: (event: CalendarEvent) => boolean
  onDelete: () => boolean
}

export default function EventEditor({ event, existing, onClose, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState(() => ({
    ...event,
    end: event.allDay ? shiftDay(event.end, -1) : event.end,
  }))
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const update = (values: Partial<CalendarEvent>) => setDraft((previous) => ({ ...previous, ...values }))

  function toggleAllDay(allDay: boolean) {
    const start = draft.start.slice(0, 10)
    const end = draft.end.slice(0, 10)
    if (allDay) {
      update({ allDay, start, end })
    } else {
      update({ allDay, start: `${start}T09:00`, end: `${end}T10:00` })
    }
  }

  function submit(form: FormEvent) {
    form.preventDefault()
    if (!draft.title.trim()) return setError('Enter an event title.')
    // FullCalendar stores all-day end dates as exclusive.
    const end = draft.allDay ? shiftDay(draft.end, 1) : draft.end
    if (!draft.start || !draft.end || end <= draft.start) return setError('Choose an end after the start.')
    if (onSave({ ...draft, title: draft.title.trim(), end })) onClose()
    else setError('The browser could not save this event. Check your browser storage permissions.')
  }

  if (deleting)
    return (
      <Dialog title="Delete event?" onClose={() => setDeleting(false)}>
        <p>Remove “{event.title}” from your calendar?</p>
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button className="button secondary" onClick={() => setDeleting(false)}>
            Cancel
          </button>
          <button
            className="button danger"
            onClick={() => {
              if (onDelete()) {
                onClose()
              } else {
                setError('The browser could not delete this event.')
              }
            }}
          >
            Delete event
          </button>
        </div>
      </Dialog>
    )

  return (
    <Dialog title={existing ? 'Edit event' : 'New event'} onClose={onClose}>
      <form className="event-form" onSubmit={submit}>
        <label className="field">
          Title
          <input
            autoFocus
            value={draft.title}
            onChange={(change) => update({ title: change.target.value })}
            placeholder="Event title"
            maxLength={120}
            required
          />
        </label>
        <label className="field">
          Description
          <textarea
            value={draft.description}
            onChange={(change) => update({ description: change.target.value })}
            placeholder="Optional notes"
            maxLength={2000}
          />
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={draft.allDay}
            onChange={(change) => toggleAllDay(change.target.checked)}
          />{' '}
          All-day event
        </label>
        <div className="event-fields">
          <label className="field">
            Start
            <input
              type={draft.allDay ? 'date' : 'datetime-local'}
              value={draft.start}
              onChange={(change) => update({ start: change.target.value })}
              required
            />
          </label>
          <label className="field">
            {draft.allDay ? 'Last day' : 'End'}
            <input
              type={draft.allDay ? 'date' : 'datetime-local'}
              value={draft.end}
              onChange={(change) => update({ end: change.target.value })}
              required
            />
          </label>
          <label className="field">
            Category
            <select
              value={draft.category}
              onChange={(change) => {
                const category = change.target.value as Category
                update({ category, color: categories[category] })
              }}
            >
              {Object.keys(categories).map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Event color
            <input
              type="color"
              value={draft.color}
              onChange={(change) => update({ color: change.target.value })}
            />
          </label>
        </div>
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          {existing && (
            <button
              type="button"
              className="button danger mr-auto"
              onClick={() => {
                setError('')
                setDeleting(true)
              }}
            >
              <Trash2 size={17} /> Delete
            </button>
          )}
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            <CalendarDays size={17} /> Save event
          </button>
        </div>
      </form>
    </Dialog>
  )
}
