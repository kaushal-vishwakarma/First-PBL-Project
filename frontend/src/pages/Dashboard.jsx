import { useEffect } from 'react'
import { CloudRain, Droplets, Gauge, RefreshCw, Sun, Sunrise, Sunset, Thermometer, Umbrella, Wind } from 'lucide-react'
import Card from '../components/Card.jsx'
import StatCard from '../components/StatCard.jsx'
import ErrorState from '../components/ErrorState.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import WeatherIcon from '../components/WeatherIcon.jsx'
import { DashboardSkeleton } from '../components/Skeleton.jsx'
import TemperatureChart from '../charts/TemperatureChart.jsx'
import { placeSubtitle, usePlace } from '../context/PlaceContext.jsx'
import { useUnits } from '../context/UnitsContext.jsx'
import useForecast from '../hooks/useForecast.js'
import AirQualityCard from '../components/AirQualityCard.jsx'
import RangeBar from '../components/RangeBar.jsx'
import { useSky } from '../context/SkyContext.jsx'
import { skyTheme, tempColor, uvCategory } from '../services/colors.js'
import { compass, describeCode } from '../services/weather.js'

const AUTO_REFRESH_MS = 10 * 60 * 1000 // matches the backend's 10-minute forecast cache

export default function Dashboard() {
  const { place } = usePlace()
  const { fmtTemp, unitLabel } = useUnits()
  const { data, loading, error, reload, updatedAt } = useForecast(place)

  useEffect(() => {
    const id = setInterval(reload, AUTO_REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  const { setSky } = useSky()
  const theme = data ? skyTheme(data.current.weather_code, data.current.time, data.daily.sunrise?.[0], data.daily.sunset?.[0]) : null
  useEffect(() => { if (theme) setSky((prev) => (prev.key === theme.key ? prev : theme)) }, [theme?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  const sample = data?.source === 'SAMPLE DATA'
  const badge = sample ? 'SAMPLE DATA' : 'Source: Open-Meteo forecast'

  let hours = []
  if (data) {
    const from = Math.max(0, data.hourly.time.findIndex((t) => t >= data.current.time.slice(0, 13) + ':00'))
    hours = data.hourly.time.slice(from, from + 12).map((t, i) => ({
      time: t.slice(11, 16), temp: data.hourly.temperature_c[from + i], pop: data.hourly.precip_probability_pct[from + i],
    }))
  }
  const d = data?.daily
  const clock = (iso) => (iso ? iso.slice(11, 16) : null)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">{place.name}</h1>
          <p className="text-sm text-slate-400">{placeSubtitle(place) || 'Selected point'} · {place.latitude.toFixed(2)}, {place.longitude.toFixed(2)}</p>
        </div>
        <div className="flex items-center gap-3">
          {updatedAt && <p className="text-xs text-slate-500">Updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · auto-refreshes every 10 min</p>}
          <button onClick={reload} disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm hover:bg-navy-700 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      {loading && !data && <DashboardSkeleton />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {data && !error && (
        <>
          <section className={`rounded-2xl border border-navy-700 bg-gradient-to-br ${theme.hero} p-6 shadow-card transition-colors duration-700`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <p className="text-sm text-slate-300">
                {new Date(data.current.time).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} local time
                {data.location.timezone ? ` · ${data.location.timezone}` : ''}
              </p>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-black/20 px-2.5 py-0.5 text-xs text-slate-200">{theme.label}</span>
                <SourceBadge>{badge}</SourceBadge>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-6">
              <WeatherIcon code={data.current.weather_code} size={64} className="text-cyan-300" />
              <p className="text-6xl font-semibold text-white">{fmtTemp(data.current.temperature_c)}<span className="text-2xl text-slate-400">{unitLabel.slice(1)}</span></p>
              <div>
                <p className="text-lg text-slate-100">{describeCode(data.current.weather_code)}</p>
                <p className="text-sm text-slate-400">Feels like {fmtTemp(data.current.apparent_c)}</p>
                <p className="text-sm text-slate-400">High {fmtTemp(d.tmax_c[0])} · Low {fmtTemp(d.tmin_c[0])} today</p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={Thermometer} label="Feels like" value={fmtTemp(data.current.apparent_c)} unit={unitLabel.slice(1)} />
            <StatCard icon={Droplets} label="Humidity" value={data.current.humidity_pct} unit="%" />
            <StatCard icon={Wind} label="Wind" value={data.current.wind_kmh} unit="km/h" hint={`From ${compass(data.current.wind_dir_deg)}`} />
            <StatCard icon={Gauge} label="Pressure" value={data.current.pressure_hpa} unit="hPa" hint="Sea level" />
            <StatCard icon={CloudRain} label="Rain now" value={data.current.precipitation_mm} unit="mm" />
            <StatCard icon={Umbrella} label="Rain chance (next hour)" value={hours[0]?.pop} unit="%" />
            <StatCard icon={Sun} label="UV index (max today)" value={d.uv_index_max?.[0]} accent={uvCategory(d.uv_index_max?.[0]).color} hint={uvCategory(d.uv_index_max?.[0]).label} />
            <StatCard icon={Sunrise} label="Sunrise / Sunset" value={clock(d.sunrise?.[0]) ? `${clock(d.sunrise[0])} / ${clock(d.sunset?.[0]) ?? '—'}` : null} />
          </div>

          <AirQualityCard place={place} />

          <Card title="Next 12 hours" right={<SourceBadge>{badge}</SourceBadge>}>
            <ul className="flex gap-3 overflow-x-auto pb-2" aria-label="Hourly forecast">
              {hours.map((h) => (
                <li key={h.time} className="min-w-[4.5rem] rounded-xl border border-navy-700 bg-navy-900 px-3 py-2 text-center" style={{ borderTop: `3px solid ${tempColor(h.temp)}` }}>
                  <p className="text-xs text-slate-500">{h.time}</p>
                  <p className="mt-1 text-base font-medium text-white">{fmtTemp(h.temp)}</p>
                  <p className="mt-1 flex items-center justify-center gap-1 text-xs text-sky-300"><Droplets size={10} aria-hidden="true" />{h.pop ?? '—'}%</p>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Hourly temperature (next 48 h)" right={<SourceBadge>{badge}</SourceBadge>}>
            <TemperatureChart time={data.hourly.time.slice(0, 48)} values={data.hourly.temperature_c.slice(0, 48)} />
          </Card>

          <Card title="7-day outlook" right={<SourceBadge>{badge}</SourceBadge>}>
            {(() => {
              const week = d.time.slice(0, 7)
              const lo = Math.min(...d.tmin_c.slice(0, 7).filter((v) => v != null))
              const hi = Math.max(...d.tmax_c.slice(0, 7).filter((v) => v != null))
              return (
                <ul className="divide-y divide-navy-700">
                  {week.map((day, i) => (
                    <li key={day} className="grid grid-cols-[7.5rem_3.5rem_1fr_6rem] items-center gap-3 py-2.5 text-sm">
                      <span className="text-slate-300">{new Date(day + 'T00:00').toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                      <span className="text-slate-500">{d.precip_mm[i]} mm</span>
                      <RangeBar lo={d.tmin_c[i]} hi={d.tmax_c[i]} min={lo} max={hi} />
                      <span className="text-right text-white">{fmtTemp(d.tmax_c[i])} <span className="text-slate-500">/ {fmtTemp(d.tmin_c[i])}</span></span>
                    </li>
                  ))}
                </ul>
              )
            })()}
          </Card>
          <p className="text-xs text-slate-500">Weather data by Open-Meteo.com (CC BY 4.0). Location search by Open-Meteo geocoding (GeoNames).</p>
        </>
      )}
    </div>
  )
}
