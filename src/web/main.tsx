import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import '@fontsource-variable/roboto/wdth.css'
import './estilos.css'
import { App } from './App.tsx'

createRoot(document.getElementById('raiz')!).render(<BrowserRouter><App /></BrowserRouter>)
