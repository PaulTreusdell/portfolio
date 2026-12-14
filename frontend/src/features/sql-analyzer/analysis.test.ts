import { describe, expect, it } from 'vitest'
import { analyzeSql } from './analysis'
import { queryLimit, type Dialect } from './types'

function findingsFor(sql: string, dialect: Dialect) {
  const result = analyzeSql({ sql, dialect })
  expect(result.status, JSON.stringify(result)).toBe('success')
  if (result.status !== 'success') throw new Error(result.message)
  return result.findings.map(({ rule, range }) => [rule, sql.slice(range.start, range.end)])
}

describe.each<Dialect>(['postgresql', 'mysql'])('%s', (dialect) => {
  const isMySql = dialect === 'mysql'

  it('highlights each issue in the original SQL, in source order', () => {
    const date = isMySql ? "'2026-01-15'" : "DATE '2026-01-15'"
    const pagination = isMySql ? 'LIMIT 5000, 25' : 'LIMIT 25 OFFSET 5000'
    const sql = `/* 🐘 DROP TABLE; SELECT * */\nSELECT o.*, COUNT(*)\n` +
      `FROM orders AS o CROSS JOIN regions\n` +
      `WHERE DATE(o.placed_at) = ${date} AND o.order_code LIKE '%priority'\n` +
      `ORDER BY o.id ${pagination};`

    expect(findingsFor(sql, dialect)).toEqual([
      ['wildcard', 'o.*'],
      ['cross-join', 'CROSS JOIN'],
      ['wrapped-column', 'DATE(o.placed_at)'],
      ['leading-wildcard', "o.order_code LIKE '%priority'"],
      ['large-offset', isMySql ? '5000' : 'OFFSET 5000'],
    ])
  })

  it('checks nested queries and CTEs while skipping EXISTS projections', () => {
    const sql = `WITH orders_cte AS (SELECT * FROM orders)
      SELECT (SELECT * FROM country LIMIT 1) AS sample FROM orders_cte
      WHERE EXISTS (SELECT * FROM users WHERE name LIKE '%x')`
    expect(findingsFor(sql, dialect)).toEqual([
      ['wildcard', '*'], ['wildcard', '*'], ['leading-wildcard', "name LIKE '%x'"],
    ])
  })

  it('recognizes identifier quoting, parameters, case functions, and casts', () => {
    const identifier = isMySql ? '`order name`' : '"order name"'
    const cast = isMySql ? `CAST(${identifier} AS CHAR)` : `${identifier}::text`
    const param = isMySql ? '?' : '$1'
    const sql = `SELECT id FROM orders WHERE LOWER(${identifier}) = ${param} AND ${cast} = 'abc'`
    expect(findingsFor(sql, dialect)).toEqual([
      ['wrapped-column', `LOWER(${identifier})`], ['wrapped-column', cast],
    ])
  })

  it('ignores SQL text in strings and comments, and checks the offset threshold', () => {
    const sql = `SELECT COUNT(*), 'LIKE ''%x''; OFFSET 9999' FROM orders
      WHERE code LIKE 'prefix%' AND code LIKE '!%literal' ESCAPE '!'
      AND code LIKE '%literal' ESCAPE '%' AND code LIKE ${isMySql ? '?' : '$1'}
      AND LOWER('X') = 'x' AND UPPER(code || code) = 'ZZ'
      /* CROSS JOIN ignored */ LIMIT 1000 OFFSET 999;`
    expect(findingsFor(sql, dialect)).toEqual([])
    expect(findingsFor(sql.replace('OFFSET 999;', 'OFFSET 1000;'), dialect)).toEqual([
      ['large-offset', 'OFFSET 1000'],
    ])
  })

  it('returns distinct feedback for invalid input', () => {
    const cases = [
      ['', 'blank'],
      [' /* comment only */ ', 'blank'],
      ['SELECT 1; SELECT 2;', 'multiple'],
      ['DELETE FROM orders;', 'unsupported'],
      ['SELECT id FROM (', 'syntax'],
      [' '.repeat(queryLimit + 1), 'too-long'],
    ] as const
    for (const [sql, status] of cases) expect(analyzeSql({ sql, dialect }).status, sql.slice(0, 80)).toBe(status)
  })
})

it('skips MySQL CROSS JOIN syntax with an explicit join condition', () => {
  expect(findingsFor('SELECT t.id FROM t CROSS JOIN s ON t.id = s.id', 'mysql')).toEqual([])
})

it('restricts PostgreSQL analysis to read-only query forms', () => {
  const dialect = 'postgresql'
  for (const sql of [
    'SELECT id INTO copy FROM source',
    'WITH deleted AS (DELETE FROM orders RETURNING id) SELECT id FROM deleted',
  ]) expect(analyzeSql({ sql, dialect }).status).toBe('unsupported')
})
