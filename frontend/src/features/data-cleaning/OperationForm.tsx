import { ChevronDown, ChevronUp, CircleHelp } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  availableStrategies,
  mlHelp,
  needsConfirmation,
  operationLabels,
  parseCategoryOrder,
  selectionError,
} from './operations'
import type { Column, DataType, Operation, Operator, Strategy, Transformation } from './types'

const dataTypes: Exclude<DataType, 'mixed'>[] = ['integer', 'float', 'string', 'boolean', 'datetime']
const operators: [Operator, string][] = [
  ['eq', 'Equals'],
  ['ne', 'Does not equal'],
  ['gt', 'Greater than'],
  ['gte', 'At least'],
  ['lt', 'Less than'],
  ['lte', 'At most'],
  ['contains', 'Contains text'],
  ['is_null', 'Is missing'],
  ['not_null', 'Is present'],
]

type Props = {
  operation: Operation
  columns: Column[]
  selected: Column[]
  disabled: boolean
  onPreview: (operation: Transformation) => void
  onApply: (operation: Transformation) => void
}

export default function OperationForm({ operation, columns, selected, disabled, onPreview, onApply }: Props) {
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [replacement, setReplacement] = useState('')
  const [strategy, setStrategy] = useState<Strategy>('mode')
  const [dtype, setDtype] = useState<Exclude<DataType, 'mixed'>>('string')
  const [operator, setOperator] = useState<Operator>('eq')
  const [descending, setDescending] = useState(false)
  const [categories, setCategories] = useState('')
  const [order, setOrder] = useState(columns.map((column) => column.id))
  const [error, setError] = useState('')
  const validation = selectionError(operation, selected, columns.length)
  const options = availableStrategies(selected)
  const activeStrategy = options.some(([option]) => option === strategy) ? strategy : 'mode'
  const needsName = ['rename', 'add_column', 'duplicate_column'].includes(operation)
  const needsValue =
    ['add_column', 'replace'].includes(operation) ||
    (operation === 'impute' && activeStrategy === 'custom') ||
    (operation === 'filter' && !['is_null', 'not_null'].includes(operator))
  const draft: Transformation = { operation, columns: selected.map((column) => column.id) }
  if (operation === 'add_column' || operation === 'drop_empty') draft.columns = []
  if (operation === 'reorder') draft.columns = order
  if (needsName) draft.name = name.trim()
  if (needsValue) draft.value = value
  if (operation === 'impute') draft.strategy = activeStrategy
  if (operation === 'convert') draft.dtype = dtype
  if (operation === 'replace') draft.replacement = replacement
  if (operation === 'filter') draft.operator = operator
  if (operation === 'sort') draft.descending = descending
  const confirm = needsConfirmation(draft)
  const help = mlHelp[operation]

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (validation || disabled) return
    if (operation === 'ordinal') {
      try {
        draft.categories = parseCategoryOrder(categories)
        if (!draft.categories.length || new Set(draft.categories).size !== draft.categories.length)
          throw new Error('Enter at least one category with no repeats.')
      } catch (failure) {
        setError((failure as Error).message)
        return
      }
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    if (confirm || submitter?.value !== 'apply') onPreview(draft)
    else onApply(draft)
  }

  function move(index: number, amount: number) {
    const next = [...order]
    const target = index + amount
    next[index] = order[target]
    next[target] = order[index]
    setOrder(next)
  }

  return (
    <form className="operation-form" onSubmit={submit}>
      <h3>
        {operationLabels[operation]}
        {help && (
          <button className="help-button" type="button" title={help} aria-label={help}>
            <CircleHelp size={17} />
          </button>
        )}
      </h3>
      {help && (
        <p className="muted-note">
          {help} Fit preprocessing parameters on training data only when preparing an evaluation split.
        </p>
      )}
      {validation && <p className="muted-note">{validation}</p>}
      {!!selected.length && !['add_column', 'drop_empty', 'reorder'].includes(operation) && (
        <div className="tag-list selected-tags">
          {selected.map((column) => (
            <span key={column.id} title={column.name}>
              {column.name}
            </span>
          ))}
        </div>
      )}
      {['deduplicate', 'drop_missing'].includes(operation) && !selected.length && (
        <p className="muted-note">Uses all columns. Select headers to limit the operation.</p>
      )}
      <fieldset className="operation-fields" disabled={disabled}>
        {needsName && (
          <label className="field">
            Column name
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={250} required />
          </label>
        )}
        {operation === 'impute' && (
          <label className="field">
            Strategy
            <select value={activeStrategy} onChange={(event) => setStrategy(event.target.value as Strategy)}>
              {options.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {operation === 'convert' && (
          <label className="field">
            Convert to
            <select
              value={dtype}
              onChange={(event) => setDtype(event.target.value as Exclude<DataType, 'mixed'>)}
            >
              {dataTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
        )}
        {operation === 'filter' && (
          <label className="field">
            Condition
            <select value={operator} onChange={(event) => setOperator(event.target.value as Operator)}>
              {operators.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {needsValue && (
          <label className="field">
            {operation === 'replace'
              ? 'Find exact value'
              : operation === 'add_column'
                ? 'Constant text value'
                : 'Value'}
            <input value={value} onChange={(event) => setValue(event.target.value)} maxLength={32000} />
          </label>
        )}
        {operation === 'replace' && (
          <label className="field">
            Replace with
            <input
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
              maxLength={32000}
            />
          </label>
        )}
        {operation === 'ordinal' && (
          <label className="field">
            Category order
            <textarea
              value={categories}
              onChange={(event) => setCategories(event.target.value)}
              required
              placeholder={'Low\nMedium\nHigh'}
            />
            <small>Enter one category per line. A JSON string array supports blank and multiline labels.</small>
          </label>
        )}
        {operation === 'sort' && (
          <>
            <label className="field">
              Direction
              <select
                value={String(descending)}
                onChange={(event) => setDescending(event.target.value === 'true')}
              >
                <option value="false">Ascending</option>
                <option value="true">Descending</option>
              </select>
            </label>
            <p className="muted-note">Columns are sorted in selection order.</p>
          </>
        )}
        {operation === 'reorder' && (
          <ol className="column-order" aria-label="Column order">
            {order.map((id, index) => {
              const label = columns.find((column) => column.id === id)?.name ?? id
              return (
                <li key={id}>
                  <span title={label}>{label}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${label} up`}
                    disabled={!index}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${label} down`}
                    disabled={index === order.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown size={15} />
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </fieldset>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="operation-actions">
        <button
          className={`button ${confirm ? 'primary' : 'secondary'}`}
          value="preview"
          disabled={disabled || !!validation}
        >
          Preview
        </button>
        {!confirm && (
          <button className="button primary" value="apply" disabled={disabled || !!validation}>
            Apply
          </button>
        )}
      </div>
      {confirm && <p className="muted-note">Review the preview to confirm this operation.</p>}
    </form>
  )
}
