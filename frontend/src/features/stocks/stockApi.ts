import { useEffect, useState } from 'react'

export type Company = { name: string; ticker: string; symbol: string }

export type Fundamentals =
  | { annual_revenue: null; stale: boolean }
  | {
      annual_revenue: number
      currency: string
      period_end: string
      growth_percent: number | null
      filing_url?: string
      source_url?: string
      operating_revenue?: boolean
      stale: boolean
    }

export type Sentiment = {
  article_count: number
  distribution: Record<'positive' | 'neutral' | 'negative', number> | null
  score_percent: number | null
  updated_at: string
  stale: boolean
  headlines?: boolean
}

type RequestState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string }

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export async function stockRequest<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}/api/stocks/${path}`, { signal })
  if (!response.ok) {
    const body: { detail?: unknown } = await response.json().catch(() => ({}))
    if (typeof body.detail === 'string') {
      const seconds = Number(response.headers.get('Retry-After'))
      const retry = Number.isFinite(seconds) && seconds > 0
        ? ` Try again in about ${seconds} seconds.`
        : ''
      throw new Error(body.detail + retry)
    }
    throw new Error('Stock data is temporarily unavailable.')
  }
  return response.json()
}

export function useStockData<T>(path: string) {
  const [state, setState] = useState<RequestState<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    stockRequest<T>(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'success', data })
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', message: String(error.message || 'Stock data is unavailable.') })
        }
      })
    return () => controller.abort()
  }, [path, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return { state, retry }
}
