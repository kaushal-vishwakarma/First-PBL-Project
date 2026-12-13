import { useMemo, useState } from 'react'
import Card from '../components/Card.jsx'
import { usePlace } from '../context/PlaceContext.jsx'
import { useUnits } from '../context/UnitsContext.jsx'
import ErrorState from '../components/ErrorState.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import { DashboardSkeleton } from '../components/Skeleton.jsx'
import { BarCard, LineCard } from '../charts/SimpleCharts.jsx'
import useForecast from '../hooks/useForecast.js'

const DEFAULT_PLACE = { name: 'Sangli', country: 'India', latitude: 16.854, longitude: 74.564 }
const localDay = (t) => new Date(t).toLocaleDateString('en-CA')

export default function Forecast() {
  const { place } = usePlace()
  const { toTemp, unitLabel } = useUnits()
  const [view, setView] = useState('hourly')
  const [day, setDay] = useState('all')
  const { data, loading, error, reload } = useForecast(place)

  const badge = data?.source === 'SAMPLE DATA' ? 'SAMPLE DATA' : 'Source: Open-Meteo forecast (not our ML model)'

  const hourlyRows = useMemo(() => {
    if (!data) return []
    const h = data.hourly
    return h.time
      .map((t, i) => ({
        day: localDay(t),
        label: new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
        temp: toTemp(h.temperature_c[i]), humidity: h.humidity_pct[i], wind: h.wind_kmh[i], pop: h.precip_probability_pct[i],
      }))
      .filter((r) => day === 'all' || r.day === day)
  }, [data, day, toTemp])

  const days = useMemo(() => (data ? [...new Set(data.hourly.time.map(localDay))] : []), [data])
  const dailyRows = useMemo(() => (data ? data.daily.time.map((t, i) => ({
    label: t.slice(5), tmax: toTemp(data.daily.tmax_c[i]), tmin: toTemp(data.daily.tmin_c[i]), precip: data.daily.precip_mm[i],
  })) : []), [data, toTemp])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Weather Forecast</h1>
          <p className="text-sm text-slate-400">{[place.name, place.admin1, place.country].filter(Boolean).join(', ')} · forecast from the external weather provider</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Forecast view" className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-1 text-sm">
          {['hourly', 'daily'].map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
              className={`rounded-lg px-4 py-1.5 capitalize ${view === v ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:text-white'}`}>
              {v}
            </button>
          ))}
        </div>
        {view === 'hourly' && (
          <>
            <label htmlFor="day" className="sr-only">Filter by date</label>
            <select id="day" value={day} onChange={(e) => setDay(e.target.value)} className="rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm">
              <option value="all">All available days</option>
              {days.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </>
        )}
      </div>

      {loading && !data && <DashboardSkeleton />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {data && !error && view === 'hourly' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={`Temperature (${unitLabel})`} right={<SourceBadge>{badge}</SourceBadge>}>
            <LineCard data={hourlyRows} series={[{ key: 'temp', name: 'Temperature', color: '#22d3ee' }]} unit="°" label="Hourly temperature" />
          </Card>
          <Card title="Humidity (%)" right={<SourceBadge>{badge}</SourceBadge>}>
            <LineCard data={hourlyRows} series={[{ key: 'humidity', name: 'Humidity', color: '#60a5fa' }]} unit="%" label="Hourly humidity" />
          </Card>
          <Card title="Wind speed (km/h)" right={<SourceBadge>{badge}</SourceBadge>}>
            <LineCard data={hourlyRows} series={[{ key: 'wind', name: 'Wind', color: '#a78bfa' }]} label="Hourly wind speed" />
          </Card>
          <Card title="Precipitation probability (%)" right={<SourceBadge>{badge}</SourceBadge>}>
            <BarCard data={hourlyRows} dataKey="pop" name="Probability" unit="%" label="Precipitation probability" />
          </Card>
        </div>
      )}

      {data && !error && view === 'daily' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={`Daily max / min temperature (${unitLabel})`} right={<SourceBadge>{badge}</SourceBadge>}>
            <LineCard data={dailyRows} series={[{ key: 'tmax', name: 'Max', color: '#f97316' }, { key: 'tmin', name: 'Min', color: '#22d3ee' }]} unit="°" label="Daily temperature" />
          </Card>
          <Card title="Daily precipitation (mm)" right={<SourceBadge>{badge}</SourceBadge>}>
            <BarCard data={dailyRows} dataKey="precip" name="Precipitation" unit=" mm" label="Daily precipitation" />
          </Card>
        </div>
      )}
      <p className="text-xs text-slate-500">Forecast values come from the external provider, not from WeatherCast AI's own model. See the ML Prediction Lab for our model.</p>
    </div>
  )
}
