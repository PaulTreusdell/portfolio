import { analysisTimeout, type AnalysisRequest, type AnalysisResult } from './types'

export const workerFailure: AnalysisResult = {
  status: 'error',
  message: 'The analyzer could not finish. Try analyzing the query again.',
}

export function startSqlAnalysis(request: AnalysisRequest, onResult: (result: AnalysisResult) => void) {
  const worker = new Worker(new URL('./sql-analysis.worker.ts', import.meta.url), { type: 'module' })
  let active = true
  const timer = setTimeout(() => {
    finish({ status: 'timeout', message: 'Analysis took too long. Try a smaller query.' })
  }, analysisTimeout)

  function cancel() {
    if (!active) return
    active = false
    clearTimeout(timer)
    worker.terminate()
  }

  function finish(result: AnalysisResult) {
    if (!active) return
    cancel()
    onResult(result)
  }

  worker.onmessage = (message: MessageEvent<AnalysisResult>) => finish(message.data)
  worker.onerror = (error) => {
    error.preventDefault()
    finish(workerFailure)
  }
  worker.onmessageerror = () => finish(workerFailure)
  try {
    worker.postMessage(request)
  } catch (error) {
    cancel()
    throw error
  }
  return cancel
}
