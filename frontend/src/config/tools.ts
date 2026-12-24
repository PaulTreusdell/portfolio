import { CalendarDays, Database, Table2, TrendingUp } from 'lucide-react'
import { lazy } from 'react'

export const tools = [
  {
    name: 'Personal Calendar',
    slug: 'calendar',
    description: 'Plan your days, organize events, and switch between month, week, and day views.',
    category: 'Productivity',
    icon: CalendarDays,
    color: 'mint',
    Page: lazy(() => import('../features/calendar/CalendarPage')),
  },
  {
    name: 'Data Cleaning Studio',
    slug: 'data-cleaning',
    description: 'Inspect, clean, and transform CSV or Excel files in an interactive spreadsheet workspace.',
    category: 'Data engineering',
    icon: Table2,
    color: 'blue',
    Page: lazy(() => import('../features/data-cleaning/StudioPage')),
  },
  {
    name: 'SQL Query Analyzer',
    slug: 'sql-analyzer',
    description: 'Find potential performance issues in PostgreSQL and MySQL queries.',
    category: 'Data engineering',
    icon: Database,
    color: 'blue',
    Page: lazy(() => import('../features/sql-analyzer/SqlAnalyzerPage')),
  },
  {
    name: 'Stock Research',
    slug: 'stocks',
    description: 'Look up U.S. stocks and explore price history, company financials, and news sentiment.',
    category: 'Finance',
    icon: TrendingUp,
    color: 'mint',
    Page: lazy(() => import('../features/stocks/StocksPage')),
  },
]
