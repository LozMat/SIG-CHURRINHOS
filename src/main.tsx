import React from 'react'
import ReactDOM from 'react-dom/client'
import ViewBoundary from './components/ViewBoundary'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ViewBoundary label="la aplicación"><App /></ViewBoundary>
  </React.StrictMode>,
)
