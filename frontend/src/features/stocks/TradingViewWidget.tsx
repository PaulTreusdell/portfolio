import { useEffect, useRef, useState } from 'react'
import type { Company } from './stockApi'

const detailElements = {
  profile: 'tv-company-profile',
  financials: 'tv-fundamental-data',
}

export function TradingViewDetails({
  company,
  widget,
  theme,
}: {
  company: Company
  widget: keyof typeof detailElements
  theme: 'light' | 'dark'
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const tag = detailElements[widget]

  useEffect(() => {
    const container = host.current
    if (!container) return

    const element = document.createElement(tag)
    element.setAttribute('symbol', company.symbol)
    element.setAttribute('transparent', '')
    const script = document.createElement('script')
    script.type = 'module'
    script.src = `https://widgets.tradingview-widget.com/w/en/${tag}.js`
    script.onerror = () => setFailed(true)
    container.append(element, script)

    return () => {
      script.onerror = null
      element.remove()
      script.remove()
    }
  }, [company.symbol, tag])

  return (
    <div className="stock-detail-widget">
      {failed
        ? <TradingViewWidget company={company} widget={widget} theme={theme} />
        : <div ref={host} />}
    </div>
  )
}

const widgets = {
  chart: {
    script: 'symbol-overview',
    label: 'Price chart',
    options: {
      autosize: true,
      chartType: 'area',
      dateRanges: ['1d|1', '5d|5', '1m|30', '3m|60', '12m|1D', '60m|1W', 'all|1M'],
    },
  },
  profile: { script: 'symbol-profile', label: 'Company profile', options: {} },
  financials: { script: 'financials', label: 'Company financials', options: { displayMode: 'adaptive' } },
}

function chartColors(container: HTMLElement) {
  const styles = getComputedStyle(container)
  const color = (token: string) => styles.getPropertyValue(token).trim()
  return {
    isTransparent: false,
    backgroundColor: color('--surface-subtle'),
    widgetFontColor: color('--text'),
    fontColor: color('--muted'),
    gridLineColor: color('--border'),
    upColor: color('--accent'),
    downColor: color('--danger'),
  }
}

export function TradingViewWidget({
  company,
  widget,
  theme,
}: {
  company: Company
  widget: keyof typeof widgets
  theme: 'light' | 'dark'
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const { script, label, options } = widgets[widget]
  const source = `https://www.tradingview.com/symbols/${company.symbol.replace(':', '-')}/`

  useEffect(() => {
    const target = host.current
    if (!target) return

    const container = document.createElement('div')
    container.className = 'tradingview-widget-container'
    const frame = document.createElement('div')
    frame.className = 'tradingview-widget-container__widget'
    const credit = document.createElement('div')
    credit.className = 'tradingview-widget-copyright'
    const creditLink = document.createElement('a')
    creditLink.href = source
    creditLink.target = '_blank'
    creditLink.rel = 'noreferrer'
    creditLink.textContent = `${company.ticker} on TradingView`
    credit.append(creditLink)

    const loader = document.createElement('script')
    loader.src = `https://s3.tradingview.com/external-embedding/embed-widget-${script}.js`
    loader.async = true
    loader.text = JSON.stringify({
      ...options,
      ...(widget === 'chart'
        ? { symbols: [[company.ticker, `${company.symbol}|1D`]], ...chartColors(target) }
        : { symbol: company.symbol, isTransparent: true }),
      width: '100%',
      height: '100%',
      colorTheme: theme,
      locale: 'en',
    })
    loader.onerror = () => setFailed(true)
    container.append(frame, credit, loader)
    target.append(container)
    return () => {
      loader.onerror = null
      container.remove()
    }
  }, [company, options, script, source, theme, widget])

  return (
    <div aria-label={label}>
      <div className={`stock-widget stock-widget-${widget}`} ref={host} hidden={failed} />
      {failed && (
        <p className="stock-note">
          TradingView could not load. <a className="text-link" href={source}>Open on TradingView</a>
        </p>
      )}
    </div>
  )
}
