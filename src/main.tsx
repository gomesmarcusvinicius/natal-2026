import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/google-sans/wght.css'
import { App } from './App.tsx'
import './estilo.css'
import { iniciarTema } from './tema.ts'

iniciarTema()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
