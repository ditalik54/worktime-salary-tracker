import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { setupNative } from './offline/native'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

void setupNative()
