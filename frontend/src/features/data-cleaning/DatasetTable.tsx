import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import type { Dataset, Row, Sort, Value } from './types'

export function displayValue(value: Value | undefined) {
  if (value === undefined) return '—'
  if (value === null) return 'NULL'
  if (value === '') return '“”'
  return String(value)
}

function displayTooltipValue(value: Value) {
  return typeof value === 'string' ? JSON.stringify(value) : displayValue(value)
}

type Props = {
  dataset: Dataset
  selected: string[]
  sort: Sort
  busy: boolean
  selectionDisabled: boolean
  onSelect: (id: string) => void
  onSort: (sort: Sort) => void
  onPage: (page: number) => void
  onPageSize: (pageSize: number) => void
  changeLabel?: string
}

export default function DatasetTable({
  dataset,
  selected,
  sort,
  busy,
  selectionDisabled,
  onSelect,
  onSort,
  onPage,
  onPageSize,
  changeLabel,
}: Props) {
  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      {
        id: 'row-number',
        header: '#',
        size: 55,
        minSize: 55,
        enableResizing: false,
        cell: ({ row }) => row.original.id + 1,
      },
      ...dataset.columns.map((column) => ({
        id: column.id,
        header: column.name,
        size: 169,
        minSize: 105,
        maxSize: 550,
      })),
    ],
    [dataset.columns],
  )
  const table = useReactTable({
    data: dataset.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
    manualPagination: true,
    manualSorting: true,
    columnResizeMode: 'onChange',
  })
  const metadata = useMemo(
    () => new Map(dataset.columns.map((column) => [column.id, column])),
    [dataset.columns],
  )
  const changes = useMemo(
    () => new Map(dataset.changes.map((change) => [`${change.row_id}:${change.column_id}`, change])),
    [dataset.changes],
  )
  const pages = Math.max(1, Math.ceil(dataset.total_rows / dataset.page_size))
  const start = dataset.total_rows ? dataset.page * dataset.page_size + 1 : 0
  const end = start ? start + dataset.rows.length - 1 : 0

  return (
    <div className="dataset-table-shell" aria-busy={busy}>
      <div className="dataset-scroll" tabIndex={0} aria-label="Scrollable dataset preview">
        <table className="dataset-table" style={{ width: table.getTotalSize(), minWidth: '100%' }}>
          <caption className="sr-only">Preview of {dataset.filename}</caption>
          <colgroup>
            {table.getLeafHeaders().map((header) => (
              <col key={header.id} style={{ width: header.getSize() }} />
            ))}
          </colgroup>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => {
                  const column = metadata.get(header.column.id)
                  if (!column)
                    return (
                      <th key={header.id} scope="col" className="row-index">
                        #
                      </th>
                    )
                  let direction: 'ascending' | 'descending' | 'none' = 'none'
                  let Indicator = ArrowUpDown
                  if (sort?.id === column.id) {
                    direction = sort.descending ? 'descending' : 'ascending'
                    Indicator = sort.descending ? ArrowDown : ArrowUp
                  }
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={direction}
                      className="data-header"
                      data-change={column.change ?? undefined}
                      data-selected={selected.includes(column.id)}
                    >
                      <div className="table-header-tools">
                        <button
                          type="button"
                          className="column-select"
                          aria-pressed={selected.includes(column.id)}
                          aria-disabled={busy || selectionDisabled || column.change === 'removed'}
                          onClick={() => {
                            if (!busy && !selectionDisabled && column.change !== 'removed') onSelect(column.id)
                          }}
                          title={column.previous_name ? `Renamed from ${column.previous_name}` : column.name}
                        >
                          <strong>{column.name}</strong>
                          <small>
                            {column.dtype}
                            {column.change === 'removed' ? ' · removed' : ''}
                          </small>
                        </button>
                        <button
                          type="button"
                          className="sort-button"
                          title={`Sort by ${column.name}`}
                          aria-label={`Sort by ${column.name}`}
                          disabled={busy}
                          onClick={() =>
                            onSort(
                              direction === 'descending'
                                ? null
                                : { id: column.id, descending: direction === 'ascending' },
                            )
                          }
                        >
                          <Indicator size={14} />
                        </button>
                      </div>
                      <div
                        className="column-resize"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Resize ${column.name}`}
                        tabIndex={0}
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                        onDoubleClick={() => header.column.resetSize()}
                        onKeyDown={(event) => {
                          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                          event.preventDefault()
                          const size = Math.min(
                            550,
                            Math.max(105, header.getSize() + (event.key === 'ArrowRight' ? 12 : -12)),
                          )
                          table.setColumnSizing((previous) => ({ ...previous, [column.id]: size }))
                        }}
                      />
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} data-removed={row.original.removed}>
                {row.getVisibleCells().map((cell) => {
                  if (cell.column.id === 'row-number')
                    return (
                      <th key={cell.id} scope="row" className="row-index">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </th>
                    )
                  const value = row.original.values[cell.column.id]
                  const change = changes.get(`${row.id}:${cell.column.id}`)
                  const label = displayValue(value)
                  let tooltip = label
                  if (change) {
                    const previousValue = displayTooltipValue(change.previous)
                    const currentValue = displayTooltipValue(change.current)
                    tooltip = [
                      `Previous value: ${previousValue}`,
                      `New value: ${currentValue}`,
                      changeLabel ?? 'Change',
                    ].join('\n')
                  }
                  return (
                    <td key={cell.id} data-change={change?.kind} data-missing={value === null} title={tooltip}>
                      {label}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!dataset.rows.length && <p className="dataset-empty">This view has no rows.</p>}
      </div>
      <div className="table-pagination">
        <span>
          {start.toLocaleString()}–{end.toLocaleString()} of {dataset.total_rows.toLocaleString()} rows
        </span>
        <div>
          <label>
            Rows per page{' '}
            <select
              className="select-control"
              value={dataset.page_size}
              disabled={busy}
              onChange={(event) => onPageSize(Number(event.target.value))}
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size}>{size}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-button"
            aria-label="Previous page"
            disabled={busy || dataset.page === 0}
            onClick={() => onPage(dataset.page - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            {dataset.page + 1} / {pages}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label="Next page"
            disabled={busy || dataset.page + 1 >= pages}
            onClick={() => onPage(dataset.page + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </div>
  )
}
