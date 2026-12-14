import { analyzeSql } from './analysis'
import type { AnalysisRequest, AnalysisResult } from './types'

self.onmessage = (event: MessageEvent<AnalysisRequest>) => {
  let result: AnalysisResult
  try {
    result = analyzeSql(event.data)
  } catch (error) {
    result = error instanceof RangeError
      ? { status: 'error', message: 'The query is too deeply nested to analyze.' }
      : { status: 'error', message: 'The analyzer could not finish. Try simplifying the query.' }
  }
  self.postMessage(result)
}
