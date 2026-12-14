import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { downloadDataset, getDataset, getUploadLimit } from './api'
import type { Dataset, Format, Options, Sort, Transformation, View } from './types'

type Session = {
  file: File
  dataset: Dataset
  operations: Transformation[]
  cursor: number
  view: View
  sort: Sort
  pending: { operation: Transformation; dataset: Dataset; sort: Sort } | null
}

function requestOptions(session: Session): Options {
  return {
    sheet: session.dataset.sheet ?? undefined,
    operations: session.operations.slice(0, session.cursor),
    page: session.dataset.page,
    page_size: session.dataset.page_size,
    view: session.view,
    sort_by: session.sort?.id,
    sort_desc: session.sort?.descending,
  }
}

function useSessionState() {
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [limit, setLimit] = useState<number | null>(null)
  const active = useRef(false)

  async function run(label: string, action: () => Promise<void>) {
    if (active.current) return false
    active.current = true
    setBusy(label)
    setError('')
    setNotice('')
    try {
      await action()
      return true
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The request could not be completed.')
      return false
    } finally {
      active.current = false
      setBusy('')
    }
  }

  async function importFile(file: File, sheet?: string) {
    return run('Reading dataset…', async () => {
      if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error('Choose a CSV or XLSX file.')
      if (!file.size) throw new Error('The uploaded file is empty.')
      const maximum = await getUploadLimit()
      setLimit(maximum)
      if (file.size > maximum) throw new Error(`File size exceeds the ${maximum / 1_048_576} MB upload limit.`)
      const dataset = await getDataset('inspect', file, { sheet, page_size: session?.dataset.page_size ?? 25 })
      setSession({ file, dataset, operations: [], cursor: 0, view: 'current', sort: null, pending: null })
      setNotice(`${dataset.filename} loaded.`)
    })
  }

  async function display(options: Options, sort?: Sort) {
    if (!session) return false
    const pending = session.pending
    const displayedDataset = pending?.dataset ?? session.dataset
    const displayedSort = pending ? pending.sort : session.sort
    // An explicit null clears sorting, including during a candidate preview.
    const nextSort = sort === undefined ? displayedSort : sort

    return run('Updating table…', async () => {
      const dataset = await getDataset('transform', session.file, {
        ...requestOptions(session),
        page: displayedDataset.page,
        page_size: displayedDataset.page_size,
        candidate: pending?.operation,
        ...options,
        sort_by: nextSort?.id,
        sort_desc: nextSort?.descending,
      })
      if (pending) {
        setSession({ ...session, pending: { ...pending, dataset, sort: nextSort } })
      } else {
        setSession({ ...session, dataset, view: options.view ?? session.view, sort: nextSort })
      }
    })
  }

  async function preview(operation: Transformation) {
    if (!session) return false
    return run('Preparing preview…', async () => {
      const dataset = await getDataset('transform', session.file, {
        ...requestOptions(session),
        view: 'current',
        candidate: operation,
      })
      setSession({ ...session, pending: { operation, dataset, sort: session.sort } })
    })
  }

  async function updateHistory(operations: Transformation[], cursor: number, message: string, keepView = true) {
    if (!session) return false
    return run('Applying changes…', async () => {
      const view = keepView ? session.view : 'current'
      const dataset = await getDataset('transform', session.file, {
        ...requestOptions(session),
        operations: operations.slice(0, cursor),
        view,
      })
      const sortColumnExists = dataset.columns.some((column) => column.id === session.sort?.id)
      setSession({
        ...session,
        dataset,
        operations,
        cursor,
        view,
        pending: null,
        sort: sortColumnExists ? session.sort : null,
      })
      setNotice(message)
    })
  }

  async function apply(operation: Transformation) {
    if (!session) return false
    const operations = [...session.operations.slice(0, session.cursor), operation]
    return updateHistory(operations, operations.length, 'Transformation applied.', false)
  }

  async function exportFile(format: Format) {
    if (!session) return false
    return run('Exporting dataset…', async () => {
      await downloadDataset(session.file, { ...requestOptions(session), format })
      setNotice(`Exported ${format.toUpperCase()} dataset.`)
    })
  }

  return {
    session,
    busy,
    error,
    notice,
    limit,
    importFile,
    display,
    preview,
    apply,
    exportFile,
    cancelPreview: () => {
      if (session) setSession({ ...session, pending: null })
    },
    undo: () => session && updateHistory(session.operations, session.cursor - 1, 'Transformation undone.'),
    redo: () => session && updateHistory(session.operations, session.cursor + 1, 'Transformation redone.'),
    reset: () => updateHistory([], 0, 'Dataset reset to the original.', false),
  }
}

const StudioContext = createContext<ReturnType<typeof useSessionState> | null>(null)

export function StudioSessionProvider({ children }: { children: ReactNode }) {
  return <StudioContext.Provider value={useSessionState()}>{children}</StudioContext.Provider>
}

export function useStudio() {
  const context = useContext(StudioContext)
  if (!context) throw new Error('Studio session provider is missing.')
  return context
}
