import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import Card from '../components/Card.jsx'
import { usePlace } from '../context/PlaceContext.jsx'
import ErrorState from '../components/ErrorState.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import { Skeleton } from '../components/Skeleton.jsx'
import { BarCard, LineCard } from '../charts/SimpleCharts.jsx'
import { getHistory } from '../services/api.js'
import { addDays, aggregate, downloadCsv, fmt, groupIndexes, isoDate, seasonOf, summarize, toCsv } from '../services/stats.js'

const DEFAULT_PLACE = { name: 'Sangli', country: 'India', latitude: 16.854, longitude: 74.564 }
const MAX_DAYS = 730

function validate(start, end) {
  if (!start || !end) return 'Choose both a start and an end date.'
  if (end < start) return 'The end date must be on or after the start date.'
  const days = (new Date(end) - new Date(start)) / 86400e3 + 1
  if (days > MAX_DAYS) return `Please choose a range of at most ${MAX_DAYS} days.`
  return null
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-slate-500">
          <tr>{head.map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-navy-700">
          {rows.map((r) => (
            <tr key={r[0]}>{r.map((c, i) => <td key={i} className={`px-2 py-2 ${i === 0 ? 'text-slate-200' : 'text-slate-400'}`}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function History() {
  const today = new Date()
  const { place } = usePlace()
  const [start, setStart] = useState(isoDate(addDays(today, -90)))
  const [end, setEnd] = useState(isoDate(addDays(today, -1)))
  const [cStart, setCStart] = useState(isoDate(addDays(today, -180)))
  const [cEnd, setCEnd] = useState(isoDate(addDays(today, -91)))
  const [state, setState] = useState({ a: null, b: null, loading: true, error: null })
  const inputError = validate(start, end) || validate(cStart, cEnd)

  const load = useCallback(async () => {
    if (inputError) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const [a, b] = await Promise.all([
        getHistory(place.latitude, place.longitude, start, end),
        getHistory(place.latitude, place.longitude, cStart, cEnd),
      ])
      setState({ a, b, loading: false, error: null })
    } catch (e) {
      setState({ a: null, b: null, loading: false, error: e.message })
    }
  }, [place, start, end, cStart, cEnd, inputError])

  useEffect(() => { load() }, [load])

  const { a, b, loading, error } = state
  const rows = useMemo(() => (a ? a.daily.time.map((t, i) => ({
    label: t, tmax: a.daily.tmax_c[i], tmin: a.daily.tmin_c[i], tmean: a.daily.tmean_c[i],
    humidity: a.daily.humidity_pct[i], precip: a.daily.precip_mm[i], wind: a.daily.wind_kmh[i],
  })) : []), [a])

  const stats = a ? [
    ['Max temperature (°C)', summarize(a.daily.tmax_c)],
    ['Min temperature (°C)', summarize(a.daily.tmin_c)],
    ['Mean temperature (°C)', summarize(a.daily.tmean_c)],
    ['Humidity (%)', summarize(a.daily.humidity_pct)],
    ['Precipitation (mm/day)', summarize(a.daily.precip_mm)],
    ['Wind speed (km/h)', summarize(a.daily.wind_kmh)],
  ] : []

  const monthly = a ? Object.entries(groupIndexes(a.daily, (t) => t.slice(0, 7))).map(([k, idx]) => {
    const g = aggregate(a.daily, idx); return [k, fmt(g.tmean), fmt(g.humidity, 0), fmt(g.precip), g.days]
  }) : []
  const seasonal = a ? Object.entries(groupIndexes(a.daily, seasonOf)).map(([k, idx]) => {
    const g = aggregate(a.daily, idx); return [k, fmt(g.tmean), fmt(g.humidity, 0), fmt(g.precip), g.days]
  }) : []

  const ga = a ? aggregate(a.daily, a.daily.time.map((_, i) => i)) : null
  const gb = b ? aggregate(b.daily, b.daily.time.map((_, i) => i)) : null
  const diff = (x, y, d = 1) => (x == null || y == null ? '—' : (x - y >= 0 ? '+' : '') + (x - y).toFixed(d))
  const badge = a?.source === 'SAMPLE DATA' ? 'SAMPLE DATA' : 'Source: Open-Meteo historical archive'
  const input = 'rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Historical Analytics</h1>
          <p className="text-sm text-slate-400">{[place.name, place.admin1, place.country].filter(Boolean).join(', ')} · values in °C · change the place with the search bar above</p>
        </div>
      </div>

      <Card title="Date range">
        <div className="flex flex-wrap items-end gap-4">
          <div><label htmlFor="s" className="mb-1 block text-xs text-slate-400">From</label><input id="s" type="date" value={start} onChange={(e) => setStart(e.target.value)} className={input} /></div>
          <div><label htmlFor="e" className="mb-1 block text-xs text-slate-400">To</label><input id="e" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={input} /></div>
          <button disabled={!a} onClick={() => downloadCsv(`weather_${place.name}_${start}_${end}.csv`, toCsv(a.daily))}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-500/15 px-3 py-2 text-sm text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-40">
            <Download size={14} aria-hidden="true" /> Export CSV
          </button>
        </div>
        {inputError && <p role="alert" className="mt-3 text-sm text-red-300">{inputError}</p>}
      </Card>

      {loading && <div className="space-y-4" role="status" aria-label="Loading"><Skeleton className="h-60" /><Skeleton className="h-40" /></div>}
      {error && <ErrorState message={error} onRetry={load} />}

      {a && !loading && !error && !inputError && (
        <>
          <Card title="Summary statistics" right={<SourceBadge>{badge}</SourceBadge>}>
            <Table head={['Variable', 'Min', 'Max', 'Average', 'Missing days']}
              rows={stats.map(([n, s]) => [n, fmt(s.min), fmt(s.max), fmt(s.avg), s.missing > 0 ? `⚠ ${s.missing} of ${s.count + s.missing}` : '0'])} />
            <p className="mt-2 text-xs text-slate-500">Missing values are excluded from statistics and shown as gaps in the charts.</p>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Temperature (°C)" right={<SourceBadge>{badge}</SourceBadge>}>
              <LineCard data={rows} unit="°" label="Historical temperature"
                series={[{ key: 'tmax', name: 'Max', color: '#f97316' }, { key: 'tmean', name: 'Mean', color: '#22d3ee' }, { key: 'tmin', name: 'Min', color: '#60a5fa' }]} />
            </Card>
            <Card title="Rainfall (mm/day)" right={<SourceBadge>{badge}</SourceBadge>}>
              <BarCard data={rows} dataKey="precip" name="Precipitation" unit=" mm" label="Historical rainfall" />
            </Card>
            <Card title="Humidity (%)" right={<SourceBadge>{badge}</SourceBadge>}>
              <LineCard data={rows} unit="%" label="Historical humidity" series={[{ key: 'humidity', name: 'Humidity', color: '#60a5fa' }]} />
            </Card>
            <Card title="Wind speed (km/h)" right={<SourceBadge>{badge}</SourceBadge>}>
              <LineCard data={rows} label="Historical wind" series={[{ key: 'wind', name: 'Wind', color: '#a78bfa' }]} />
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Monthly summary"><Table head={['Month', 'Mean °C', 'Humidity %', 'Rain mm', 'Days']} rows={monthly} /></Card>
            <Card title="Seasonal summary"><Table head={['Season', 'Mean °C', 'Humidity %', 'Rain mm', 'Days']} rows={seasonal} /></Card>
          </div>

          <Card title="Compare two periods">
            <div className="mb-4 flex flex-wrap items-end gap-4">
              <div><label htmlFor="cs" className="mb-1 block text-xs text-slate-400">Compare from</label><input id="cs" type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} className={input} /></div>
              <div><label htmlFor="ce" className="mb-1 block text-xs text-slate-400">Compare to</label><input id="ce" type="date" value={cEnd} onChange={(e) => setCEnd(e.target.value)} className={input} /></div>
            </div>
            {ga && gb && (
              <Table head={['Metric', `Period A (${start} → ${end})`, `Period B (${cStart} → ${cEnd})`, 'A − B']}
                rows={[
                  ['Mean temperature (°C)', fmt(ga.tmean), fmt(gb.tmean), diff(ga.tmean, gb.tmean)],
                  ['Highest max (°C)', fmt(ga.tmax), fmt(gb.tmax), diff(ga.tmax, gb.tmax)],
                  ['Lowest min (°C)', fmt(ga.tmin), fmt(gb.tmin), diff(ga.tmin, gb.tmin)],
                  ['Mean humidity (%)', fmt(ga.humidity, 0), fmt(gb.humidity, 0), diff(ga.humidity, gb.humidity, 0)],
                  ['Total rainfall (mm)', fmt(ga.precip), fmt(gb.precip), diff(ga.precip, gb.precip)],
                ]} />
            )}
          </Card>
        </>
      )}
    </div>
  )
}
