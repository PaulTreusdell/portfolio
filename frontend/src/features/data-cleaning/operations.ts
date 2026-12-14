import { ArrowUpDown, Columns3, Eraser, ListFilter, Sigma, Type } from 'lucide-react'
import type { Column, Operation, Strategy, Transformation } from './types'

export const operationLabels: Record<Operation, string> = {
  impute: 'Handle missing values',
  rename: 'Rename column',
  drop_columns: 'Drop columns',
  add_column: 'Add constant column',
  duplicate_column: 'Duplicate column',
  reorder: 'Reorder columns',
  convert: 'Convert data type',
  deduplicate: 'Remove duplicates',
  drop_missing: 'Remove rows with missing values',
  drop_empty: 'Remove completely empty rows',
  filter: 'Filter rows',
  sort: 'Sort rows',
  trim: 'Trim whitespace',
  lowercase: 'Lowercase',
  uppercase: 'Uppercase',
  replace: 'Replace exact values',
  empty_to_null: 'Empty strings to null',
  one_hot: 'One-hot encoding',
  ordinal: 'Ordinal encoding',
  normalize: 'Min-max normalization',
  standardize: 'Standardization',
}

export const operationGroups: { title: string; icon: typeof Eraser; actions: Operation[] }[] = [
  { title: 'Missing values', icon: Eraser, actions: ['impute'] },
  {
    title: 'Column operations',
    icon: Columns3,
    actions: ['rename', 'drop_columns', 'add_column', 'duplicate_column', 'reorder'],
  },
  {
    title: 'Row operations',
    icon: ListFilter,
    actions: ['deduplicate', 'drop_missing', 'drop_empty', 'filter', 'sort'],
  },
  {
    title: 'Text cleaning',
    icon: Type,
    actions: ['trim', 'lowercase', 'uppercase', 'replace', 'empty_to_null'],
  },
  { title: 'Data type conversion', icon: ArrowUpDown, actions: ['convert'] },
  { title: 'ML preprocessing', icon: Sigma, actions: ['one_hot', 'ordinal', 'normalize', 'standardize'] },
]

export const mlHelp: Partial<Record<Operation, string>> = {
  one_hot:
    'Replaces each selected column with one 0/1 indicator per observed category. Missing values produce all zeros.',
  ordinal: 'Maps category labels to integers starting at zero, using the order you provide.',
  normalize:
    'Rescales the selected numeric columns to the range from zero to one. Constant columns become zero.',
  standardize:
    'Centers the selected numeric columns at zero and scales them to unit population standard deviation. Constant columns become zero.',
}

export const strategies: [Strategy, string][] = [
  ['mean', 'Fill with mean'],
  ['median', 'Fill with median'],
  ['mode', 'Fill with mode'],
  ['zero', 'Fill with zero'],
  ['custom', 'Fill with a custom value'],
  ['forward', 'Forward fill'],
  ['backward', 'Backward fill'],
  ['drop', 'Drop rows with missing values'],
]

export function isNumeric(column: Column) {
  return column.dtype === 'integer' || column.dtype === 'float'
}

export function availableStrategies(columns: Column[]) {
  return columns.length && columns.every(isNumeric)
    ? strategies
    : strategies.filter(([strategy]) => !['mean', 'median', 'zero'].includes(strategy))
}

export function selectionError(operation: Operation, columns: Column[], width: number) {
  if (['add_column', 'reorder', 'drop_empty', 'deduplicate', 'drop_missing'].includes(operation)) return ''
  if (['rename', 'duplicate_column', 'filter'].includes(operation))
    return columns.length === 1 ? '' : 'Select one column by clicking its header.'
  if (!columns.length) return 'Select one or more columns by clicking their headers.'
  if (operation === 'drop_columns' && columns.length === width)
    return 'Keep at least one column in the dataset.'
  if (
    ['trim', 'lowercase', 'uppercase', 'replace', 'empty_to_null'].includes(operation) &&
    columns.some((column) => column.dtype !== 'string')
  )
    return 'Select only text columns for this operation.'
  if (['normalize', 'standardize'].includes(operation) && columns.some((column) => !isNumeric(column)))
    return 'Select only numeric columns for this operation.'
  return ''
}

export function needsConfirmation(operation: Transformation) {
  return (
    ['drop_columns', 'deduplicate', 'drop_missing', 'drop_empty', 'filter', 'one_hot'].includes(
      operation.operation,
    ) ||
    (operation.operation === 'impute' && operation.strategy === 'drop')
  )
}

export function parseCategoryOrder(value: string): string[] {
  if (value.trimStart().startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(value)
    } catch {
      throw new Error('Enter a valid JSON array of category labels.')
    }
    if (!Array.isArray(parsed) || !parsed.every((category) => typeof category === 'string'))
      throw new Error('Use strings for all category labels.')
    return parsed
  }
  return value.split(/\r?\n/).filter((line) => line !== '')
}
