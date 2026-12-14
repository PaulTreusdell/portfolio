import { ChevronDown, ChevronRight, PanelLeftClose, PanelRightClose } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { displayValue } from './DatasetTable'
import { mlHelp, operationGroups, operationLabels, strategies } from './operations'
import type { Column, Dataset, Operation, Summary } from './types'

export function OperationList({
  selected,
  disabled,
  onChoose,
  onCollapse,
}: {
  selected: Operation | null
  disabled: boolean
  onChoose: (operation: Operation) => void
  onCollapse: () => void
}) {
  const [open, setOpen] = useState<string | null>(
    () => operationGroups.find((group) => selected && group.actions.includes(selected))?.title ?? null,
  )
  return (
    <aside className="studio-panel operation-list" aria-label="Transformations">
      <div className="panel-heading">
        <h2>Transformations</h2>
        <button
          className="icon-button"
          type="button"
          title="Hide transformations"
          aria-label="Hide transformations"
          onClick={onCollapse}
        >
          <PanelLeftClose size={16} />
        </button>
      </div>
      {operationGroups.map(({ title, icon: Icon, actions }) => {
        if (actions.length === 1) {
          const [action] = actions
          return (
            <button
              key={title}
              type="button"
              className="operation-group"
              aria-pressed={selected === action}
              disabled={disabled}
              onClick={() => {
                setOpen(null)
                onChoose(action)
              }}
            >
              <Icon size={17} />
              {title}
            </button>
          )
        }

        const isOpen = open === title
        return (
          <div key={title}>
            <button
              type="button"
              className="operation-group"
              aria-expanded={isOpen}
              disabled={disabled}
              onClick={() => setOpen(isOpen ? null : title)}
            >
              <Icon size={17} />
              <span>{title}</span>
              {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
            {isOpen && (
              <div className="operation-items">
                {actions.map((operation) => (
                  <button
                    key={operation}
                    type="button"
                    aria-pressed={selected === operation}
                    disabled={disabled}
                    title={mlHelp[operation]}
                    onClick={() => onChoose(operation)}
                  >
                    {operationLabels[operation]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </aside>
  )
}

export type InspectorTab = 'Column' | 'Transform' | 'History'

export function Inspector({
  tab,
  onTab,
  onCollapse,
  children,
}: {
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  onCollapse: () => void
  children: ReactNode
}) {
  const tabs: InspectorTab[] = ['Column', 'Transform', 'History']
  return (
    <aside id="studio-inspector" className="studio-panel studio-inspector" aria-label="Dataset inspector">
      <div className="panel-heading">
        <h2>Inspector</h2>
        <button
          className="icon-button"
          type="button"
          title="Hide inspector"
          aria-label="Hide inspector"
          onClick={onCollapse}
        >
          <PanelRightClose size={16} />
        </button>
      </div>
      <div className="inspector-tabs" aria-label="Inspector section">
        {tabs.map((item) => (
          <button key={item} type="button" aria-pressed={item === tab} onClick={() => onTab(item)}>
            {item}
          </button>
        ))}
      </div>
      <div className="inspector-body">{children}</div>
    </aside>
  )
}

export function ColumnDetails({ columns }: { columns: Column[] }) {
  if (!columns.length)
    return <p className="muted-note">Select a column header to see its type, missing values, and statistics.</p>
  return (
    <div className="column-details">
      {columns.map((column) => (
        <section key={column.id}>
          <h3 title={column.name}>{column.name}</h3>
          <dl className="detail-list">
            <dt>Type</dt>
            <dd>{column.dtype}</dd>
            <dt>Missing</dt>
            <dd>
              {column.missing.toLocaleString()} ({column.missing_percent}%)
            </dd>
            <dt>Unique values</dt>
            <dd>{column.unique.toLocaleString()}</dd>
            {(
              [
                ['Mean', column.mean],
                ['Median', column.median],
                ['Minimum', column.minimum],
                ['Maximum', column.maximum],
                ['Std. deviation', column.std],
              ] as const
            ).map(
              ([label, value]) =>
                value !== null && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd title={String(value)}>
                      {typeof value === 'number'
                        ? value.toLocaleString(undefined, { maximumSignificantDigits: 8 })
                        : String(value)}
                    </dd>
                  </div>
                ),
            )}
          </dl>
        </section>
      ))}
    </div>
  )
}

export function History({ history, redoCount }: { history: Summary[]; redoCount: number }) {
  return (
    <div className="studio-history">
      {!history.length && <p className="muted-note">No transformations applied.</p>}
      {!!redoCount && (
        <p className="muted-note">
          {redoCount} {redoCount === 1 ? 'step' : 'steps'} available to redo.
        </p>
      )}
      <ol>
        {history.map((entry, index) => {
          const params = entry.parameters
          const settings: [string, string | null | undefined][] = [
            ['Name', params.name],
            ['Value', params.value],
            ['Replacement', params.replacement],
            ['Strategy', strategies.find(([strategy]) => strategy === params.strategy)?.[1]],
            ['Type', params.dtype],
            ['Condition', params.operator],
            [
              'Sort direction',
              params.descending === undefined || params.descending === null
                ? null
                : params.descending
                  ? 'Descending'
                  : 'Ascending',
            ],
            ['Category order', params.categories ? JSON.stringify(params.categories) : null],
          ]
          return (
            <li key={index}>
              <details>
                <summary>{entry.name}</summary>
                <p>{entry.description}</p>
                {!!entry.columns.length && (
                  <p>
                    <strong>Columns</strong> {entry.columns.join(', ')}
                  </p>
                )}
                {settings.some(([, value]) => value != null) && (
                  <dl className="detail-list">
                    {settings.map(
                      ([key, value]) =>
                        value != null && (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>{value === '' ? '“”' : value}</dd>
                          </div>
                        ),
                    )}
                  </dl>
                )}
              </details>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export function PreviewSummary({
  dataset,
  busy,
  onApply,
  onCancel,
}: {
  dataset: Dataset
  busy: boolean
  onApply: () => void
  onCancel: () => void
}) {
  const preview = dataset.preview!
  const names = new Map(dataset.columns.map((column) => [column.id, column.name]))
  return (
    <div className="preview-summary" role="region" aria-label="Transformation preview">
      <div className="preview-summary-heading">
        <div>
          <h2>Preview · {preview.name}</h2>
          <p>{preview.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button secondary" disabled={busy} onClick={onCancel}>
            Cancel preview
          </button>
          <button type="button" className="button primary" disabled={busy} onClick={onApply}>
            Apply transformation
          </button>
        </div>
      </div>
      <dl className="preview-counts">
        <div>
          <dt>Affected cells</dt>
          <dd>{preview.affected_cells.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Affected rows</dt>
          <dd>{preview.affected_rows.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Affected columns</dt>
          <dd>{preview.affected_columns.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Dimensions</dt>
          <dd>
            {preview.before_rows} × {preview.before_columns} to {preview.after_rows} × {preview.after_columns}
          </dd>
        </div>
        <div>
          <dt>Missing values</dt>
          <dd>
            {preview.before_missing} to {preview.after_missing}
          </dd>
        </div>
      </dl>
      {!!preview.removed_columns.length && (
        <p className="removed-note">Columns to remove: {preview.removed_columns.join(', ')}</p>
      )}
      {!!dataset.sample.length && (
        <details>
          <summary>Sample cell changes</summary>
          <ul>
            {dataset.sample.map((cell) => (
              <li key={`${cell.row_id}:${cell.column_id}`}>
                <span>
                  Row {cell.row_id + 1} · {names.get(cell.column_id)}
                </span>
                <span>
                  <strong>{displayValue(cell.previous)}</strong> to{' '}
                  <strong>{displayValue(cell.current)}</strong>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
