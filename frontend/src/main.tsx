import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles.css'
import App from './App'
import { StudioSessionProvider } from './features/data-cleaning/session'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <StudioSessionProvider>
        <App />
      </StudioSessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
