import { Wind } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Card from './Card.jsx'
import SourceBadge from './SourceBadge.jsx'
import { Skeleton } from './Skeleton.jsx'
import useAirQuality from '../hooks/useAirQuality.js'
import { aqiCategory } from '../services/colors.js'

const POLLUTANTS = [
  ['pm2_5', 'PM2.5'], ['pm10', 'PM10'], ['ozone', 'Ozone (O₃)'],
  ['nitrogen_dioxide', 'NO₂'], ['sulphur_dioxide', 'SO₂'], ['carbon_monoxide', 'CO'],
]

export default function AirQualityCard({ place }) {
  const { data, loading, error, reload } = useAirQuality(place)
  const sample = data?.source === 'SAMPLE DATA'
  const badge = <SourceBadge>{sample ? 'SAMPLE DATA' : 'Source: Open-Meteo (CAMS)'}</SourceBadge>

  if (loading && !data) return <Card title="Air quality"><Skeleton className="h-40" /></Card>
  if (error) {
    return (
      <Card title="Air quality" right={badge}>
        <p role="alert" className="text-sm text-slate-400">Air quality could not be loaded for this place ({error}). <button onClick={reload} className="text-cyan-300 underline">Try again</button></p>
      </Card>
    )
  }
  if (!data) return null
  if (!data.available) {
    return <Card title="Air quality" right={badge}><p className="text-sm text-slate-400">Air-quality data is not available for this location.</p></Card>
  }

  const cur = data.current
  const cat = aqiCategory(cur.us_aqi)
  const bars = data.hourly.time.map((t, i) => ({ label: new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit' }), aqi: data.hourly.us_aqi[i] }))

  return (
    <Card title="Air quality" right={badge}>
      <div className="flex flex-wrap items-center gap-6">
        <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full border-4 text-center" style={{ borderColor: cat.color }}>
          <div>
            <p className="text-3xl font-semibold text-white">{cur.us_aqi != null ? Math.round(cur.us_aqi) : '—'}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate-400">US AQI</p>
          </div>
        </div>
        <div className="min-w-[14rem] flex-1">
          <p className="flex items-center gap-2 text-lg font-medium" style={{ color: cat.color }}><Wind size={18} aria-hidden="true" />{cat.label}</p>
          <p className="mt-1 text-sm text-slate-400">{cat.advice}</p>
        </div>
        <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm">
          {POLLUTANTS.map(([key, label]) => (
            <div key={key}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-slate-200">{cur[key] != null ? Math.round(cur[key] * 10) / 10 : '—'} <span className="text-xs text-slate-500">µg/m³</span></dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-4 h-32 w-full" role="img" aria-label="US AQI for the next 48 hours">
        <ResponsiveContainer>
          <BarChart data={bars} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
            <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} interval={5} />
            <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
            <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }}
              formatter={(v) => [`${Math.round(v)} (${aqiCategory(v).label})`, 'US AQI']} />
            <Bar dataKey="aqi" radius={[2, 2, 0, 0]}>{bars.map((b, i) => <Cell key={i} fill={aqiCategory(b.aqi).color} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-slate-500">{data.attribution}</p>
    </Card>
  )
}
