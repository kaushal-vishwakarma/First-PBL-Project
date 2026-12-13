import { Routes, Route } from 'react-router-dom'
import AppLayout from './layouts/AppLayout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import ComingSoon from './pages/ComingSoon.jsx'
import TripPlanner from './pages/TripPlanner.jsx'
import Forecast from './pages/Forecast.jsx'
import History from './pages/History.jsx'
import Lab from './pages/Lab.jsx'
import WeatherMap from './pages/WeatherMap.jsx'
import About from './pages/About.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="forecast" element={<Forecast />} />
        <Route path="trip" element={<TripPlanner />} />
        <Route path="history" element={<History />} />
        <Route path="lab" element={<Lab />} />
        <Route path="map" element={<WeatherMap />} />
        <Route path="about" element={<About />} />
        <Route path="*" element={<ComingSoon title="Page not found" />} />
      </Route>
    </Routes>
  )
}
