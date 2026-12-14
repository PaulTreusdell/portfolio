import { describe, expect, it } from 'vitest'
import { availableStrategies, needsConfirmation, parseCategoryOrder, selectionError } from './operations'
import type { Column } from './types'

const text: Column = {
  id: 'c0',
  name: 'Name',
  dtype: 'string',
  missing: 1,
  missing_percent: 20,
  unique: 4,
  mean: null,
  median: null,
  minimum: null,
  maximum: null,
  std: null,
  change: null,
  previous_name: null,
}
const number: Column = { ...text, id: 'c1', name: 'Score', dtype: 'integer' }

describe('transformation controls', () => {
  it('offers numeric imputations only for exclusively numeric selections', () => {
    expect(availableStrategies([number]).some(([strategy]) => strategy === 'mean')).toBe(true)
    expect(availableStrategies([text, number]).some(([strategy]) => strategy === 'mean')).toBe(false)
    expect(selectionError('normalize', [text, number], 2)).toMatch(/numeric/)
    expect(selectionError('trim', [text], 2)).toBe('')
  })

  it('requires preview confirmation for destructive operations', () => {
    expect(needsConfirmation({ operation: 'impute', strategy: 'drop' })).toBe(true)
    expect(needsConfirmation({ operation: 'filter' })).toBe(true)
    expect(needsConfirmation({ operation: 'rename' })).toBe(false)
  })

  it('preserves explicitly ordered category labels', () => {
    expect(parseCategoryOrder('Low\nMedium\nHigh')).toEqual(['Low', 'Medium', 'High'])
    expect(parseCategoryOrder('["", " label ", "a\\nb"]')).toEqual(['', ' label ', 'a\nb'])
    expect(() => parseCategoryOrder('["first", 2]')).toThrow(/strings/)
  })
})
