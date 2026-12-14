import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startSqlAnalysis } from './startSqlAnalysis'
import { analysisTimeout, type AnalysisResult } from './types'

const request = { sql: 'SELECT * FROM orders', dialect: 'postgresql' } as const
const result: AnalysisResult = { status: 'success', findings: [] }

describe('SQL analysis worker', () => {
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: (_message: { data: AnalysisResult }) => {},
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.stubGlobal('Worker', class { constructor() { return worker } })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('sends the SQL to the local worker and clears the timeout after a result', () => {
    const onResult = vi.fn()
    startSqlAnalysis(request, onResult)
    expect(worker.postMessage).toHaveBeenCalledWith(request)
    worker.onmessage({ data: result })
    vi.advanceTimersByTime(analysisTimeout)
    expect(onResult).toHaveBeenCalledExactlyOnceWith(result)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('reports timeouts and ignores late messages', () => {
    const onResult = vi.fn()
    startSqlAnalysis(request, onResult)
    vi.advanceTimersByTime(analysisTimeout)
    worker.onmessage({ data: result })
    expect(onResult).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 'timeout' }))
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('cancels pending analysis when the query or dialect changes', () => {
    const onResult = vi.fn()
    const cancel = startSqlAnalysis(request, onResult)
    cancel()
    worker.onmessage({ data: result })
    vi.advanceTimersByTime(analysisTimeout)
    expect(onResult).not.toHaveBeenCalled()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })
})
