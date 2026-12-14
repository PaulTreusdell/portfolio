import {
  Download,
  FileSpreadsheet,
  LoaderCircle,
  PanelLeftOpen,
  PanelRightOpen,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import Dialog from '../../components/Dialog'
import { getUploadLimit } from './api'
import DatasetTable from './DatasetTable'
import OperationForm from './OperationForm'
import { useStudio } from './session'
import {
  ColumnDetails,
  History,
  Inspector,
  OperationList,
  PreviewSummary,
  type InspectorTab,
} from './StudioPanels'
import type { Column, Dataset, Format, Operation, View } from './types'
import './studio.css'

const views: [View, string][] = [
  ['original', 'Original'],
  ['current', 'Current'],
  ['compare', 'Compare'],
]

function DatasetMetrics({ dataset }: { dataset: Dataset }) {
  const { rows, columns, missing, missing_percent, duplicates } = dataset.stats
  const metrics = [
    ['Rows', rows],
    ['Columns', columns],
    ['Missing values', missing],
    ['Missing rate', `${missing_percent}%`],
    ['Duplicate rows', duplicates],
    ['Transformations', dataset.history.length],
  ] as const
  return (
    <dl className="dataset-metrics">
      {metrics.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function StudioPage() {
  const studio = useStudio()
  const { session, busy, error, notice } = studio
  const [selected, setSelected] = useState<string[]>([])
  const [operation, setOperation] = useState<Operation | null>(null)
  const [tab, setTab] = useState<InspectorTab>('Column')
  const [operationsOpen, setOperationsOpen] = useState(() => !matchMedia('(max-width: 900px)').matches)
  const [inspectorOpen, setInspectorOpen] = useState(() => !matchMedia('(max-width: 900px)').matches)
  const [dropActive, setDropActive] = useState(false)
  const [format, setFormat] = useState<Format>('csv')
  const [localLimit, setLocalLimit] = useState<number | null>(null)
  const [confirmation, setConfirmation] = useState<{
    title: string
    text: string
    label: string
    action: () => Promise<unknown>
  } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const dataset = session?.pending?.dataset ?? session?.dataset
  const latest = dataset?.history.at(-1)
  const activeColumns =
    session?.dataset.columns.filter((column) => column.change !== 'removed') ?? []
  const columnLookup = new Map(activeColumns.map((column) => [column.id, column]))
  const selectedColumns: Column[] = []
  for (const id of selected) {
    const column = columnLookup.get(id)
    if (column) {
      selectedColumns.push(column)
    }
  }

  let changeLabel = dataset?.preview?.name
  if (changeLabel === undefined) {
    changeLabel = session?.view === 'compare' ? 'Original compared with current' : latest?.name
  }
  const isBusy = !!busy
  const editingDisabled = isBusy || !!session?.pending || session?.view === 'original'
  const uploadLimit = studio.limit ?? localLimit

  useEffect(() => {
    let active = true
    void getUploadLimit()
      .then((limit) => {
        if (active) setLocalLimit(limit)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  async function importFile(file?: File, sheet?: string) {
    if (!file || isBusy || session?.pending) return
    if (await studio.importFile(file, sheet)) {
      setSelected([])
      setOperation(null)
      setTab('Column')
    }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDropActive(false)
    void importFile(event.dataTransfer.files[0])
  }

  function dragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    if (!isBusy && !session?.pending) setDropActive(true)
  }

  function dragLeave(event: DragEvent<HTMLDivElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      setDropActive(false)
    }
  }

  function chooseSheet(sheet: string) {
    if (!session || sheet === session.dataset.sheet) return
    const action = () => importFile(session.file, sheet)
    if (session.operations.length)
      setConfirmation({
        title: 'Switch worksheets?',
        text: 'Switching worksheets starts a new cleaning history for this workbook.',
        label: 'Switch worksheet',
        action,
      })
    else void action()
  }

  function select(id: string) {
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    )
    setInspectorOpen(true)
    if (tab !== 'Transform' || !operation) setTab('Column')
  }

  function chooseOperation(choice: Operation) {
    setOperation(choice)
    setTab('Transform')
    setInspectorOpen(true)
    if (matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() =>
        document.getElementById('studio-inspector')?.scrollIntoView({ block: 'nearest' }),
      )
    }
  }

  async function apply(change: Parameters<typeof studio.apply>[0]) {
    if (await studio.apply(change)) {
      if (change.operation === 'drop_columns' || change.operation === 'one_hot')
        setSelected((previous) => previous.filter((id) => !change.columns?.includes(id)))
      setTab('History')
    }
  }

  return (
    <div className="studio-page content-page">
      <Link className="text-link tool-breadcrumb" to="/tools">
        All tools
      </Link>
      <header className="page-heading">
        <h1>Data Cleaning Studio</h1>
        <p>Inspect, clean, and export CSV and Excel datasets.</p>
      </header>
      <input
        className="sr-only"
        type="file"
        tabIndex={-1}
        ref={fileInput}
        aria-label="Select dataset file"
        accept=".csv,.xlsx"
        onChange={(event) => {
          void importFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {(busy || error || notice) && (
        <div className="studio-notices" aria-live="polite">
          {busy && (
            <p className="notice busy" role="status">
              <LoaderCircle size={16} className="motion-safe:animate-spin" /> {busy}
            </p>
          )}
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="notice success" role="status">
              {notice}
            </p>
          )}
        </div>
      )}
      {!dataset || !session ? (
        <div className="studio-start">
          <div
            className="upload-zone"
            data-active={dropActive}
            onDragOver={dragOver}
            onDragLeave={dragLeave}
            onDrop={drop}
          >
            <div className="upload-icon">
              <FileSpreadsheet size={32} strokeWidth={1.65} />
            </div>
            <h2>Upload a dataset</h2>
            <p>Drag a CSV or XLSX file here, or select one from your device.</p>
            <button className="button primary" disabled={isBusy} onClick={() => fileInput.current?.click()}>
              <Upload size={17} /> Choose file
            </button>
            <div className="upload-formats">
              <span>CSV</span>
              <span>XLSX</span>
              {uploadLimit != null && <span>{uploadLimit / 1_048_576} MB max</span>}
            </div>
          </div>
          <p className="privacy-note">
            Files are sent to the FastAPI backend for processing in memory. Your file and cleaning history stay
            in this browser tab until you reload or close it.
          </p>
        </div>
      ) : (
        <div className="studio-workspace">
          <div
            className="studio-toolbar"
            aria-label="Dataset actions"
            data-active={dropActive}
            onDragOver={dragOver}
            onDragLeave={dragLeave}
            onDrop={drop}
          >
            <div className="toolbar-group">
              <button
                className="button secondary"
                disabled={isBusy || !!session.pending}
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} /> Upload dataset
              </button>
              <button
                className="icon-button"
                title="Undo"
                aria-label="Undo"
                disabled={isBusy || !!session.pending || session.cursor === 0}
                onClick={studio.undo}
              >
                <Undo2 size={17} />
              </button>
              <button
                className="icon-button"
                title="Redo"
                aria-label="Redo"
                disabled={isBusy || !!session.pending || session.cursor === session.operations.length}
                onClick={studio.redo}
              >
                <Redo2 size={17} />
              </button>
              <button
                className="button secondary"
                title="Reset dataset"
                disabled={isBusy || !!session.pending || !session.operations.length}
                onClick={() =>
                  setConfirmation({
                    title: 'Reset dataset?',
                    text: 'Reset restores the uploaded dataset and clears its cleaning history.',
                    label: 'Reset dataset',
                    action: studio.reset,
                  })
                }
              >
                <RotateCcw size={16} /> Reset
              </button>
            </div>
            <div className="toolbar-group">
              <div className="segmented" aria-label="Dataset view">
                {views.map(([view, label]) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={view === session.view}
                    disabled={isBusy || !!session.pending}
                    onClick={() => {
                      if (view !== session.view) void studio.display({ view, page: 0 }, null)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="toolbar-group export-group">
              <select
                className="select-control"
                aria-label="Export format"
                value={format}
                disabled={isBusy || !!session.pending}
                onChange={(event) => setFormat(event.target.value as Format)}
              >
                <option value="csv">CSV</option>
                <option value="xlsx">XLSX</option>
              </select>
              <button
                className="button primary"
                disabled={isBusy || !!session.pending}
                onClick={() => void studio.exportFile(format)}
              >
                <Download size={16} /> Export
              </button>
            </div>
          </div>
          <div className="dataset-info">
            <div className="dataset-name">
              <FileSpreadsheet size={19} />
              <strong title={dataset.filename}>{dataset.filename}</strong>
            </div>
            {dataset.sheets.length > 0 && (
              <label>
                Worksheet{' '}
                <select
                  className="select-control"
                  value={dataset.sheet ?? ''}
                  disabled={isBusy || !!session.pending}
                  onChange={(event) => chooseSheet(event.target.value)}
                >
                  {dataset.sheets.map((sheet) => (
                    <option key={sheet}>{sheet}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="panel-toggles">
              {!operationsOpen && (
                <button className="button secondary" onClick={() => setOperationsOpen(true)}>
                  <PanelLeftOpen size={16} /> Transformations
                </button>
              )}
              {!inspectorOpen && (
                <button className="button secondary" onClick={() => setInspectorOpen(true)}>
                  <PanelRightOpen size={16} /> Inspector
                </button>
              )}
            </div>
          </div>
          <DatasetMetrics dataset={dataset} />
          {session.pending && (
            <PreviewSummary
              dataset={dataset}
              busy={isBusy}
              onApply={() => void apply(session.pending!.operation)}
              onCancel={studio.cancelPreview}
            />
          )}
          <div className="workspace-grid" data-left={operationsOpen} data-right={inspectorOpen}>
            {operationsOpen && (
              <OperationList
                selected={operation}
                disabled={editingDisabled}
                onCollapse={() => setOperationsOpen(false)}
                onChoose={chooseOperation}
              />
            )}
            <section className="dataset-panel" aria-label="Dataset table">
              <div className="table-heading">
                <h2>Dataset preview</h2>
                <span>
                  {selectedColumns.length
                    ? `${selectedColumns.length} selected`
                    : 'Select columns by their headers'}
                </span>
              </div>
              <DatasetTable
                dataset={dataset}
                selected={selected}
                sort={session.pending ? session.pending.sort : session.sort}
                busy={isBusy}
                selectionDisabled={!!session.pending}
                onSelect={select}
                onSort={(sort) => void studio.display({ page: 0 }, sort)}
                onPage={(page) => void studio.display({ page })}
                onPageSize={(page_size) => void studio.display({ page: 0, page_size })}
                changeLabel={changeLabel}
              />
              <div className="table-key" aria-label="Cell highlights">
                <span>
                  <i className="missing-key" /> Missing
                </span>
                <span>
                  <i className="added-key" /> Changed value
                </span>
                <span>
                  <i className="column-key" /> Added or renamed column
                </span>
                {(session.pending || session.view === 'compare') && (
                  <span>
                    <i className="removed-key" /> Removed
                  </span>
                )}
              </div>
              {!session.pending && session.view !== 'original' && latest && (
                <p className="latest-operation">
                  {latest.description}
                  {!!latest.removed_columns.length && ` Removed columns: ${latest.removed_columns.join(', ')}.`}
                </p>
              )}
            </section>
            {inspectorOpen && (
              <Inspector tab={tab} onTab={setTab} onCollapse={() => setInspectorOpen(false)}>
                {tab === 'Column' && (
                  <ColumnDetails
                    columns={selectedColumns.map(
                      (column) => dataset.columns.find((item) => item.id === column.id) ?? column,
                    )}
                  />
                )}
                {tab === 'History' && (
                  <History history={dataset.history} redoCount={session.operations.length - session.cursor} />
                )}
                {tab === 'Transform' &&
                  (session.view === 'original' ? (
                    <p className="muted-note">Switch to Current or Compare to transform the dataset.</p>
                  ) : operation ? (
                    <OperationForm
                      key={`${operation}:${session.cursor}:${activeColumns.map((column) => column.id).join(',')}`}
                      operation={operation}
                      columns={activeColumns}
                      selected={selectedColumns}
                      disabled={editingDisabled}
                      onPreview={studio.preview}
                      onApply={apply}
                    />
                  ) : (
                    <p className="muted-note">Choose a transformation from the left sidebar.</p>
                  ))}
              </Inspector>
            )}
          </div>
          <p className="privacy-note">
            The backend processes files in memory. Exports include the current version of the full dataset.
          </p>
        </div>
      )}
      {confirmation && (
        <Dialog
          title={confirmation.title}
          onClose={() => {
            if (!isBusy) setConfirmation(null)
          }}
        >
          <p>{confirmation.text}</p>
          <div className="dialog-actions">
            <button className="button secondary" disabled={isBusy} onClick={() => setConfirmation(null)}>
              Cancel
            </button>
            <button
              className="button danger"
              disabled={isBusy}
              onClick={() => {
                void confirmation.action()
                setConfirmation(null)
              }}
            >
              {confirmation.label}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
