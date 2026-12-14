import { Github, Menu, Moon, Sun, Terminal, X } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { profile } from './config/site'
import { tools } from './config/tools'
import { AboutPage, HomePage, ProjectsPage, ToolsPage } from './pages/PortfolioPages'

const links = [
  ['/', 'Home'],
  ['/about', 'About'],
  ['/projects', 'Projects'],
  ['/tools', 'Tools'],
]

function Brand() {
  return (
    <Link className="brand" to="/">
      <span className="brand-icon">
        <Terminal size={19} strokeWidth={2.4} />
      </span>
      Dev Playground
    </Link>
  )
}

function initialTheme() {
  try {
    const saved = localStorage.getItem('playground-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    /* Use the device preference if storage is unavailable. */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [theme, setTheme] = useState(initialTheme)
  const [menu, setMenu] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('playground-theme', theme)
    } catch {
      /* Theme still applies to the page. */
    }
  }, [theme])
  useEffect(() => {
    window.scrollTo(0, 0)
    setMenu(false)
    const label =
      tools.find((tool) => pathname === `/tools/${tool.slug}`)?.name ??
      links.find(([path]) => path === pathname)?.[1]
    document.title = label && label !== 'Home' ? `${label} · Dev Playground` : 'Dev Playground'
  }, [pathname])

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-container header-inner">
          <Brand />
          <nav aria-label="Main navigation" className={`main-nav${menu ? ' is-open' : ''}`}>
            {links.map(([path, label]) => (
              <NavLink key={path} to={path} end={path === '/'}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              className="icon-button theme-toggle"
              type="button"
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              className="icon-button menu-toggle"
              type="button"
              aria-label={menu ? 'Close menu' : 'Open menu'}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>
      <main id="main">
        <Suspense
          fallback={
            <div className="site-container route-loading" role="status">
              Loading workspace…
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/tools" element={<ToolsPage />} />
            {tools.map(({ slug, Page }) => (
              <Route key={slug} path={`/tools/${slug}`} element={<Page />} />
            ))}
            <Route
              path="*"
              element={
                <div className="site-container content-page">
                  <h1>Page unavailable</h1>
                  <Link className="button primary" to="/">
                    Back to home
                  </Link>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </main>
      <footer className="site-footer">
        <div className="site-container footer-inner">
          <span>
            © {new Date().getFullYear()} {profile.name}
          </span>
          <a className="footer-link" href={profile.github} target="_blank" rel="noreferrer">
            <Github size={17} /> GitHub
          </a>
        </div>
      </footer>
    </div>
  )
}
