import { useRef, useState } from 'react'
import type { Finding } from './types'

export function SqlFindings({ sql, findings }: { sql: string; findings: Finding[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const source = useRef<HTMLPreElement>(null)
  const activeMark = useRef<HTMLElement>(null)
  const lines = sql.split('\n')
  let lineStart = 0

  function focusFinding(index: number) {
    setSelected(index)
    // Wait for the selected mark to render before moving the source pane to it.
    requestAnimationFrame(() => {
      source.current?.focus({ preventScroll: true })
      activeMark.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }

  return (
    <>
      {!findings.length && <p className="notice">No issues found by the current checks.</p>}
      <h3 id="sql-source-heading">Analyzed query</h3>
      <pre className="sql-source" aria-labelledby="sql-source-heading" tabIndex={0} ref={source}>
        <code>
          {lines.map((line, index) => {
            const start = lineStart
            const end = start + line.length
            lineStart = end + 1
            const ranges = findings.filter(({ range }) => range.start < end && range.end > start)
            const boundaries = new Set([start, end])
            for (const { range } of ranges) {
              boundaries.add(Math.max(start, range.start))
              boundaries.add(Math.min(end, range.end))
            }
            const offsets = [...boundaries].sort((left, right) => left - right)
            const activeRange = selected === null ? null : findings[selected].range
            return (
              <span className="sql-source-line" key={index}>
                <span className="sql-line-number" aria-hidden="true">{index + 1}</span>
                <span>
                  {offsets.slice(0, -1).map((offset, segment) => {
                    const text = sql.slice(offset, offsets[segment + 1])
                    const active = activeRange && activeRange.start <= offset && activeRange.end > offset
                    const highlighted = ranges.some(({ range }) => range.start <= offset && range.end > offset)
                    if (!highlighted) return <span key={offset}>{text}</span>
                    return (
                      <mark
                        key={offset}
                        className={active ? 'sql-active-mark' : undefined}
                        ref={activeRange?.start === offset ? activeMark : undefined}
                      >
                        {text}
                      </mark>
                    )
                  })}
                  {index < lines.length - 1 && '\n'}
                </span>
              </span>
            )
          })}
        </code>
      </pre>
      {findings.length > 0 && (
        <ol className="sql-finding-list" aria-label="Findings">
          {findings.map((finding, index) => {
            const line = sql.slice(0, finding.range.start).split('\n').length
            const previousNewline = sql.lastIndexOf('\n', finding.range.start - 1)
            const column = Array.from(sql.slice(previousNewline + 1, finding.range.start)).length + 1
            return (
              <li key={`${finding.rule}-${finding.range.start}`}>
                <div className="sql-finding-heading">
                  <h3>{finding.title}</h3>
                  <button
                    className="text-link sql-location"
                    type="button"
                    aria-pressed={selected === index}
                    aria-label={`Highlight ${finding.title} at line ${line}, column ${column}`}
                    onClick={() => focusFinding(index)}
                  >
                    Line {line}, col {column}
                  </button>
                </div>
                <p>{finding.explanation}</p>
                <p>{finding.suggestion}</p>
                {finding.example && <pre className="sql-example" tabIndex={0}><code>{finding.example}</code></pre>}
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
}
