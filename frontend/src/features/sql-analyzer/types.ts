export const queryLimit = 50_000
export const analysisTimeout = 5_000

export type Dialect = 'postgresql' | 'mysql'

export type AnalysisRequest = { sql: string; dialect: Dialect }

export type SourceRange = { start: number; end: number }

export type Finding = {
  rule: 'wildcard' | 'cross-join' | 'wrapped-column' | 'leading-wildcard' | 'large-offset'
  range: SourceRange
  title: string
  explanation: string
  suggestion: string
  example?: string
}

export type AnalysisResult =
  | { status: 'success'; findings: Finding[] }
  | {
      status: 'blank' | 'too-long' | 'syntax' | 'multiple' | 'unsupported' | 'timeout' | 'error'
      message: string
    }
