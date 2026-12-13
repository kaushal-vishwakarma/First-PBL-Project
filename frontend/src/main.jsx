import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { PlaceProvider } from './context/PlaceContext.jsx'
import { UnitsProvider } from './context/UnitsContext.jsx'
import { SkyProvider } from './context/SkyContext.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <PlaceProvider>
        <UnitsProvider>
          <SkyProvider>
            <App />
          </SkyProvider>
        </UnitsProvider>
      </PlaceProvider>
    </BrowserRouter>
  </React.StrictMode>
)
