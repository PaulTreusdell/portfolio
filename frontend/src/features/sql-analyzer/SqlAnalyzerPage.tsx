import { Search } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SqlFindings } from './SqlFindings'
import { startSqlAnalysis, workerFailure } from './startSqlAnalysis'
import { queryLimit, type AnalysisResult, type Dialect } from './types'
import './sql-analyzer.css'

const examples: Record<Dialect, string> = {
  postgresql: `SELECT o.*
FROM orders AS o
WHERE DATE(o.placed_at) = DATE '2026-01-15'
  AND o.order_code LIKE '%priority'
ORDER BY o.id
LIMIT 25 OFFSET 5000;`,
  mysql: `SELECT o.*
FROM \`orders\` AS o
WHERE DATE(o.placed_at) = '2026-01-15'
  AND o.order_code LIKE '%priority'
ORDER BY o.id
LIMIT 5000, 25;`,
}

export default function SqlAnalyzerPage() {
  const [dialect, setDialect] = useState<Dialect>('postgresql')
  const [sql, setSql] = useState('')
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const cancelAnalysis = useRef<(() => void) | null>(null)
  const editor = useRef<HTMLTextAreaElement>(null)

  useEffect(() => () => cancelAnalysis.current?.(), [])

  function clearResult() {
    cancelAnalysis.current?.()
    cancelAnalysis.current = null
    setAnalyzing(false)
    setResult(null)
  }

  function changeSql(nextSql: string) {
    clearResult()
    setSql(nextSql)
  }

  function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    clearResult()
    if (sql.length > queryLimit) {
      setResult({ status: 'too-long', message: 'Shorten the query to 50,000 characters or fewer.' })
      return
    }
    if (!sql.trim()) {
      setResult({ status: 'blank', message: 'Paste a SELECT query to analyze.' })
      editor.current?.focus()
      return
    }

    try {
      cancelAnalysis.current = startSqlAnalysis({ sql, dialect }, (nextResult) => {
        cancelAnalysis.current = null
        setResult(nextResult)
        setAnalyzing(false)
      })
      setAnalyzing(true)
    } catch {
      setAnalyzing(false)
      setResult(workerFailure)
    }
  }

  return (
    <div className="site-container content-page sql-analyzer">
      <Link className="text-link tool-breadcrumb" to="/tools">All tools</Link>
      <header className="page-heading">
        <h1>SQL Query Analyzer</h1>
        <p>Find potential performance issues in a SELECT query. Analysis runs in this tab.</p>
      </header>

      <div className="sql-workspace">
        <form className="sql-panel sql-input-panel" onSubmit={analyze}>
          <div className="sql-toolbar">
            <label className="field sql-dialect">
              <span>SQL dialect</span>
              <select
                value={dialect}
                onChange={(event) => {
                  clearResult()
                  setDialect(event.target.value as Dialect)
                }}
              >
                <option value="postgresql">PostgreSQL</option>
                <option value="mysql">MySQL</option>
              </select>
            </label>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                changeSql(examples[dialect])
                editor.current?.focus()
              }}
            >
              Load example
            </button>
          </div>
          <label className="field sql-query-field">
            <span>SQL query</span>
            <textarea
              ref={editor}
              placeholder="Paste one SELECT query…"
              value={sql}
              onChange={(event) => changeSql(event.target.value)}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              translate="no"
              data-gramm="false"
              data-gramm_editor="false"
              data-enable-grammarly="false"
            />
          </label>
          <div className="sql-toolbar">
            <button className="button primary" type="submit" disabled={analyzing}>
              <Search size={17} aria-hidden="true" /> Analyze
            </button>
            {sql.length > queryLimit && <small>{sql.length.toLocaleString()} / 50,000 characters</small>}
          </div>
        </form>

        <section className="sql-panel sql-results" aria-labelledby="sql-results-heading">
          <h2 id="sql-results-heading">Potential performance issues</h2>
          <p className="sql-muted">These checks use query text. Actual performance depends on the execution plan, data, and indexes.</p>
          <div role="status" className={result?.status === 'success' ? 'sr-only' : undefined}>
            {analyzing && <p className="notice">Analyzing query…</p>}
            {!analyzing && !result && <p className="notice">Analyze a query to see findings here.</p>}
            {result?.status === 'success' && (
              result.findings.length === 0
                ? 'No issues found by the current checks.'
                : `${result.findings.length} potential issues found.`
            )}
            {result && result.status !== 'success' && <p className="notice error">{result.message}</p>}
          </div>
          {result?.status === 'success' && <SqlFindings sql={sql} findings={result.findings} />}
        </section>
      </div>
    </div>
  )
}
