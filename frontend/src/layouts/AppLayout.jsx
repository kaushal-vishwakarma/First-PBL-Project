import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  CloudSun, LayoutDashboard, CalendarClock, Plane, BarChart3, FlaskConical, Map, Database, Menu, X,
} from 'lucide-react'
import SampleBanner from '../components/SampleBanner.jsx'
import GlobalSearch from '../components/GlobalSearch.jsx'
import UnitToggle from '../components/UnitToggle.jsx'
import { useSky } from '../context/SkyContext.jsx'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/forecast', label: 'Forecast', icon: CalendarClock },
  { to: '/trip', label: 'Trip Planner', icon: Plane },
  { to: '/history', label: 'Historical Analytics', icon: BarChart3 },
  { to: '/lab', label: 'ML Prediction Lab', icon: FlaskConical },
  { to: '/map', label: 'Weather Map', icon: Map },
  { to: '/about', label: 'Dataset & Model', icon: Database },
]

function NavList({ onNavigate }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ' +
            (isActive
              ? 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/30'
              : 'text-slate-400 hover:bg-navy-700 hover:text-slate-100')
          }
        >
          <Icon size={18} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-1">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-white">
        <CloudSun size={20} aria-hidden="true" />
      </span>
      <div className="leading-tight">
        <p className="text-sm font-semibold text-white">WeatherCast AI</p>
        <p className="text-xs text-slate-500">Analysis & Forecasting</p>
      </div>
    </div>
  )
}

export default function AppLayout() {
  const [open, setOpen] = useState(false)
  const { sky } = useSky()
  return (
    <div className="min-h-screen md:flex">
      <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 top-0 -z-10 h-[30rem] bg-gradient-to-b ${sky.glow} to-transparent transition-colors duration-700`} />
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col gap-6 border-r border-navy-700 bg-navy-950 p-4 md:flex">
        <Brand />
        <NavList />
        <p className="mt-auto px-1 text-xs text-slate-600">
          Weather data by Open-Meteo.com (CC BY 4.0)
        </p>
      </aside>

      {/* Mobile top bar + drawer */}
      <header className="flex items-center justify-between border-b border-navy-700 bg-navy-950 px-4 py-3 md:hidden">
        <Brand />
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="rounded-lg p-2 text-slate-300 hover:bg-navy-700"
        >
          <Menu size={22} />
        </button>
      </header>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 flex h-full w-72 flex-col gap-6 bg-navy-950 p-4 shadow-card">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-lg p-2 hover:bg-navy-700">
                <X size={20} />
              </button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 p-4 pt-0 md:p-8 md:pt-0">
        <div className="sticky top-0 z-30 -mx-4 mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-navy-700 bg-navy-900/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
          <GlobalSearch />
          <UnitToggle />
        </div>
        <SampleBanner />
        <Outlet />
      </main>
    </div>
  )
}
