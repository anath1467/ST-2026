import '@fontsource/lilita-one'
import '@fontsource-variable/nunito'
import '@fontsource/caveat/500.css'
import '@fontsource/caveat/700.css'
import './index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { reloadOnce } from './lib/lazyPage'

// Vite fires this when a file the page needs (a chunk or its styles) is gone, which happens after a new deploy.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnce()) event.preventDefault()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
