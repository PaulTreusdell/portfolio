export type Value = string | number | boolean | null
export type View = 'original' | 'current' | 'compare'
export type Format = 'csv' | 'xlsx'
export type Sort = { id: string; descending: boolean } | null
export type DataType = 'integer' | 'float' | 'string' | 'boolean' | 'datetime' | 'mixed'
export type Strategy = 'mean' | 'median' | 'mode' | 'zero' | 'custom' | 'forward' | 'backward' | 'drop'
export type Operator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'is_null' | 'not_null'
export type Operation =
  | 'impute'
  | 'rename'
  | 'drop_columns'
  | 'add_column'
  | 'duplicate_column'
  | 'reorder'
  | 'convert'
  | 'deduplicate'
  | 'drop_missing'
  | 'drop_empty'
  | 'filter'
  | 'sort'
  | 'trim'
  | 'lowercase'
  | 'uppercase'
  | 'replace'
  | 'empty_to_null'
  | 'one_hot'
  | 'ordinal'
  | 'normalize'
  | 'standardize'

export type Transformation = {
  operation: Operation
  columns?: string[]
  name?: string
  value?: string
  replacement?: string
  strategy?: Strategy
  dtype?: Exclude<DataType, 'mixed'>
  operator?: Operator
  descending?: boolean
  categories?: string[]
}

export type Options = {
  sheet?: string
  operations?: Transformation[]
  candidate?: Transformation
  view?: View
  page?: number
  page_size?: number
  sort_by?: string
  sort_desc?: boolean
  format?: Format
}

export type Column = {
  id: string
  name: string
  dtype: DataType
  missing: number
  missing_percent: number
  unique: number
  mean: Value
  median: Value
  minimum: Value
  maximum: Value
  std: Value
  change: 'added' | 'renamed' | 'removed' | null
  previous_name: string | null
}

export type DatasetStats = {
  rows: number
  columns: number
  missing: number
  missing_percent: number
  duplicates: number
}
export type Row = { id: number; values: Record<string, Value>; removed: boolean }
export type CellChange = {
  row_id: number
  column_id: string
  previous: Value
  current: Value
  kind: 'added' | 'modified' | 'removed'
}

export type Summary = {
  name: string
  description: string
  columns: string[]
  affected_rows: number
  affected_columns: number
  affected_cells: number
  before_rows: number
  after_rows: number
  before_columns: number
  after_columns: number
  before_missing: number
  after_missing: number
  removed_rows: number
  removed_columns: string[]
  parameters: Transformation
}

export type Dataset = {
  filename: string
  sheets: string[]
  sheet: string | null
  stats: DatasetStats
  columns: Column[]
  rows: Row[]
  page: number
  page_size: number
  total_rows: number
  history: Summary[]
  preview: Summary | null
  changes: CellChange[]
  sample: CellChange[]
}
