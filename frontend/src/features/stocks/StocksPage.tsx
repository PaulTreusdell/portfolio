import { ArrowUpRight, Search } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { TradingViewDetails, TradingViewWidget } from './TradingViewWidget'
import { stockRequest, useStockData, type Company, type Fundamentals, type Sentiment } from './stockApi'
import './stocks.css'

const shares = [
  ['positive', 'Positive'],
  ['neutral', 'Neutral'],
  ['negative', 'Negative'],
] as const

const percent = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const updated = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const filingDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })

function signedPercent(number: number) {
  return `${number > 0 ? '+' : ''}${percent.format(number)}%`
}

function SourceError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="stock-source-error">
      <p role="status" className="stock-note">{message}</p>
      <button type="button" className="button secondary" onClick={retry}>Try again</button>
    </div>
  )
}

type StockPanelProps = { company: Company; theme: 'light' | 'dark' }
const detailTabs = [
  { id: 'profile', label: 'Company summary' },
  { id: 'financials', label: 'Financials & valuation' },
] as const
type DetailTab = (typeof detailTabs)[number]['id']

function NewsSentiment({ company }: { company: Company }) {
  const { state, retry } = useStockData<Sentiment>(`${company.ticker}/sentiment`)
  const headlines = state.status === 'success' && state.data.headlines
  const coverage = headlines ? 'headlines' : 'articles'

  return (
    <section className="stock-panel stock-panel-content" aria-labelledby="stock-sentiment">
      <h3 id="stock-sentiment">7-day news sentiment</h3>
      {state.status === 'loading' && <p className="stock-note" role="status">Loading news sentiment…</p>}
      {state.status === 'error' && (
        <>
          <SourceError message={state.message} retry={retry} />
          <a
            className="text-link stock-external"
            href={`https://www.tradingview.com/symbols/${company.symbol.replace(':', '-')}/technicals/`}
            target="_blank"
            rel="noreferrer"
          >
            Technical rating on TradingView <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </>
      )}
      {state.status === 'success' && (
        <>
          {state.data.distribution && state.data.score_percent !== null ? (
            <>
              <div className="stock-score">
                <strong>{signedPercent(state.data.score_percent)}</strong>
                <div>
                  <span>{headlines ? 'Net headline tone' : 'Net news tone'}</span>
                  <p className="stock-note">
                    {state.data.article_count.toLocaleString()} matching {coverage}
                  </p>
                </div>
              </div>
              <dl className="stock-breakdown">
                {shares.map(([key, label]) => (
                  <div key={key}>
                    <dt><span className={`stock-tone-${key}`} />{label}</dt>
                    <dd>{percent.format(state.data.distribution?.[key] ?? 0)}%</dd>
                  </div>
                ))}
              </dl>
              <p className="stock-note">Net tone is the positive share minus the negative share.</p>
            </>
          ) : (
            <p className="stock-note">
              Insufficient coverage. Found {state.data.article_count} matching {coverage}.
              The breakdown requires at least five.
            </p>
          )}
          <p className="stock-note">
            {state.data.stale ? 'Cached snapshot from ' : 'Updated '}
            <time dateTime={state.data.updated_at}>{updated.format(new Date(state.data.updated_at))}</time>
          </p>
        </>
      )}
      {state.status === 'success' && (
        <p className="stock-note">
          {headlines ? (
            <>
              VADER scores headlines from{' '}
              <a
                className="text-link"
                href={`https://finance.yahoo.com/quote/${company.ticker}/news/`}
                target="_blank"
                rel="noreferrer"
              >
                Yahoo Finance
              </a>.
            </>
          ) : (
            <>
              <a className="text-link" href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer">
                GDELT Project
              </a>{' '}measures the tone of whole articles matching the company search.
            </>
          )}
        </p>
      )}
    </section>
  )
}

function Revenue({ company, theme, onViewFinancials }: StockPanelProps & {
  onViewFinancials: () => void
}) {
  const { state, retry } = useStockData<Fundamentals>(`${company.ticker}/fundamentals`)
  const useTradingView = state.status === 'error'
    || (state.status === 'success' && state.data.annual_revenue === null)

  return (
    <section className="stock-panel stock-panel-content" aria-labelledby="stock-revenue">
      <h3 id="stock-revenue">Reported revenue</h3>
      {state.status === 'loading' && <p className="stock-note" role="status">Loading revenue…</p>}
      {state.status === 'error' && <SourceError message={state.message} retry={retry} />}
      {state.status === 'success' && (state.data.annual_revenue === null ? (
        <p className="stock-note">Annual revenue is unavailable for this stock.</p>
      ) : (
        <>
          <dl className="stock-revenue-metrics">
            <div>
              <dt>{state.data.operating_revenue ? 'Operating revenue' : 'Fiscal year revenue'}</dt>
              <dd>{new Intl.NumberFormat(undefined, {
                notation: 'compact',
                style: 'currency',
                currencyDisplay: 'code',
                currency: state.data.currency,
                maximumFractionDigits: 2,
              }).format(state.data.annual_revenue)}</dd>
            </div>
            <div>
              <dt>Year-over-year growth</dt>
              <dd>{state.data.growth_percent === null ? 'Unavailable' : signedPercent(state.data.growth_percent)}</dd>
            </div>
          </dl>
          <p className="stock-note">
            Fiscal year ended {filingDate.format(new Date(state.data.period_end))}.
            {state.data.stale && ' Showing cached revenue data.'}
          </p>
          <a
            className="text-link stock-external"
            href={state.data.filing_url ?? state.data.source_url}
            target="_blank"
            rel="noreferrer"
          >
            {state.data.filing_url ? 'SEC filing' : 'Yahoo Finance'}
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </>
      ))}
      {useTradingView && (
        <>
          <p className="stock-note">TradingView financials include revenue under Income statement.</p>
          <div
            className="stock-revenue-fallback"
            role="region"
            aria-label="TradingView financials and revenue"
            tabIndex={0}
          >
            <TradingViewDetails company={company} widget="financials" theme={theme} />
          </div>
        </>
      )}
      <button type="button" className="text-link stock-external" onClick={onViewFinancials}>
        View financials and valuation
      </button>
    </section>
  )
}

function StockDetails({ company }: { company: Company }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  const [activeTab, setActiveTab] = useState<DetailTab>('profile')
  const [visitedFinancials, setVisitedFinancials] = useState(false)
  const tabList = useRef<HTMLDivElement>(null)

  function selectTab(tab: DetailTab, focus = false) {
    setActiveTab(tab)
    if (tab === 'financials') setVisitedFinancials(true)
    if (focus) tabList.current?.querySelector<HTMLButtonElement>(`#stock-tab-${tab}`)?.focus()
  }

  function handleTabKeys(event: KeyboardEvent<HTMLDivElement>) {
    let nextTab: DetailTab
    switch (event.key) {
      case 'Home': nextTab = 'profile'; break
      case 'End': nextTab = 'financials'; break
      case 'ArrowLeft':
      case 'ArrowRight': nextTab = activeTab === 'profile' ? 'financials' : 'profile'; break
      default: return
    }
    event.preventDefault()
    selectTab(nextTab, true)
  }

  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => {
      setTheme(root.dataset.theme === 'dark' ? 'dark' : 'light')
    })
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  const redditQuery = new URLSearchParams({
    q: `${company.ticker} OR "${company.name.replaceAll('"', '')}"`,
    sort: 'new',
  })

  return (
    <div className="stock-results">
      <header className="stock-company">
        <div>
          <p className="stock-symbol">{company.symbol.replace(':', ' · ')}</p>
          <h2>{company.name}</h2>
        </div>
        <a
          className="button secondary"
          href={`https://www.reddit.com/search/?${redditQuery}`}
          target="_blank"
          rel="noreferrer"
        >
          Search Reddit <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </header>
      <section className="stock-panel stock-panel-content" aria-labelledby="stock-price">
        <div>
          <h3 id="stock-price">Price history</h3>
          <p className="stock-note">Quote delays and available history vary by exchange.</p>
        </div>
        <TradingViewWidget company={company} widget="chart" theme={theme} />
      </section>
      <div className="stock-grid">
        <NewsSentiment company={company} />
        <Revenue company={company} theme={theme} onViewFinancials={() => selectTab('financials', true)} />
      </div>
      <section className="stock-panel stock-company-details" aria-label="Company details">
        <div
          className="stock-detail-tabs"
          role="tablist"
          aria-label="Company details"
          data-active={activeTab}
          ref={tabList}
          onKeyDown={handleTabKeys}
        >
          {detailTabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`stock-tab-${id}`}
              aria-controls={`stock-detail-${id}`}
              aria-selected={activeTab === id}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => selectTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {detailTabs.map(({ id }) => (
          <div
            key={id}
            className="stock-detail-pane"
            role="tabpanel"
            id={`stock-detail-${id}`}
            aria-labelledby={`stock-tab-${id}`}
            hidden={activeTab !== id}
            tabIndex={0}
          >
            {(id === 'profile' || visitedFinancials) && (
              <TradingViewDetails company={company} widget={id} theme={theme} />
            )}
          </div>
        ))}
      </section>
    </div>
  )
}

export default function StocksPage() {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Company[]>([])
  const [company, setCompany] = useState<Company | null>(null)
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState('')
  const currentSearch = useRef<AbortController | null>(null)

  useEffect(() => () => currentSearch.current?.abort(), [])

  function choose(result: Company) {
    setCompany(result)
    setMatches([])
    setMessage('')
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const submittedQuery = query.trim()
    currentSearch.current?.abort()
    setCompany(null)
    setMatches([])
    setMessage('')
    setSearching(Boolean(submittedQuery))
    if (!submittedQuery) return

    const controller = new AbortController()
    currentSearch.current = controller
    try {
      const results = await stockRequest<Company[]>(
        `search?${new URLSearchParams({ q: submittedQuery })}`, controller.signal,
      )
      if (controller.signal.aborted) return
      const ticker = submittedQuery.toUpperCase().replace('.', '-')
      const exactSymbol = results.find((result) => (
        result.ticker === ticker || result.symbol.replace('.', '-') === ticker
      ))
      const singleNameMatch = results.length === 1
        && results[0].name.toLowerCase().includes(submittedQuery.toLowerCase())
      if (exactSymbol) {
        choose(exactSymbol)
      } else if (singleNameMatch) {
        choose(results[0])
      } else if (results.length) {
        setMatches(results)
      } else {
        setMessage(`No stock found for “${submittedQuery}”.`)
      }
    } catch {
      if (!controller.signal.aborted) {
        setMessage('Stock lookup is temporarily unavailable. Please try again.')
      }
    } finally {
      if (!controller.signal.aborted) setSearching(false)
    }
  }

  return (
    <div className="site-container content-page stock-page">
      <Link className="text-link tool-breadcrumb" to="/tools">All tools</Link>
      <header className="page-heading">
        <h1>Stock Research</h1>
        <p>Look up a U.S.-listed stock to see its price history, financials, and news sentiment.</p>
      </header>

      <div className="stock-panel stock-panel-content stock-search">
        <form onSubmit={search}>
          <label className="field">
            <span>Ticker or company name</span>
            <input
              type="search"
              maxLength={90}
              placeholder="AAPL or Apple"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button className="button primary" disabled={!query.trim()}>
            <Search size={17} aria-hidden="true" /> Search
          </button>
        </form>
        {searching && <p className="stock-note" role="status">Searching stocks…</p>}
        {message && <p className="stock-note" role="status">{message}</p>}
        {matches.length > 0 && (
          <ul className="stock-matches" aria-label="Matching stocks">
            {matches.map((result) => (
              <li key={result.symbol}>
                <button type="button" onClick={() => choose(result)}>
                  <strong>{result.symbol}</strong><span>{result.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {company && <StockDetails key={`${company.symbol}:${company.name}`} company={company} />}
    </div>
  )
}
