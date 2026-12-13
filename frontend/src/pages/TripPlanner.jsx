import { useEffect, useMemo, useState } from 'react'
import { Briefcase, CalendarDays, CloudRain, Droplets, Plane, RefreshCw, Star, Sun, Sunrise, Thermometer, Umbrella, Wind, X } from 'lucide-react'
import Card from '../components/Card.jsx'
import StatCard from '../components/StatCard.jsx'
import ErrorState from '../components/ErrorState.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import WeatherIcon from '../components/WeatherIcon.jsx'
import { DashboardSkeleton, Skeleton } from '../components/Skeleton.jsx'
import { BarCard, LineCard } from '../charts/SimpleCharts.jsx'
import { placeSubtitle, usePlace } from '../context/PlaceContext.jsx'
import { useUnits } from '../context/UnitsContext.jsx'
import useForecast from '../hooks/useForecast.js'
import useSavedForecasts, { placeKey } from '../hooks/useSavedForecasts.js'
import { bestDay, buildDays, dayLabel, isRainy, packingAdvice, summarizeTrip } from '../services/trip.js'
import { tempColor, uvCategory } from '../services/colors.js'
import { describeCode } from '../services/weather.js'

const BADGE = 'Source: Open-Meteo forecast'
const input = 'rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm'
const hhmm = (iso) => (iso ? iso.slice(11, 16) : '—')

function DestinationCard({ place, entry, active, onPlan, onRemove }) {
  const { fmtTemp } = useUnits()
  const data = entry?.data
  const days = data ? buildDays(data.daily).slice(0, 5) : []
  return (
    <li className={`rounded-2xl border p-4 ${active ? 'border-cyan-500/50 bg-cyan-500/5' : 'border-navy-700 bg-navy-800'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium text-white">{place.name}</p>
          <p className="truncate text-xs text-slate-500">{placeSubtitle(place) || 'Selected point'}</p>
        </div>
        <button onClick={onRemove} aria-label={`Remove ${place.name} from saved places`} className="rounded p-1 text-slate-500 hover:text-white"><X size={14} /></button>
      </div>
      {!entry && <Skeleton className="mt-3 h-16" />}
      {entry?.error && <p role="alert" className="mt-3 text-xs text-red-300">{entry.error}</p>}
      {data && (
        <>
          <div className="mt-3 flex items-center gap-3">
            <WeatherIcon code={data.current.weather_code} size={32} className="text-cyan-300" />
            <p className="text-2xl font-semibold text-white">{fmtTemp(data.current.temperature_c)}</p>
            <p className="text-xs text-slate-400">{describeCode(data.current.weather_code)}<br />H {fmtTemp(data.daily.tmax_c[0])} · L {fmtTemp(data.daily.tmin_c[0])}</p>
          </div>
          <ul className="mt-3 grid grid-cols-5 gap-1 text-center text-[11px] text-slate-400" aria-label={`Next days in ${place.name}`}>
            {days.map((d) => (
              <li key={d.date} className="rounded-lg bg-navy-900 px-1 py-1.5">
                <p>{dayLabel(d.date).split(',')[0]}</p>
                <WeatherIcon code={d.code} size={16} className="mx-auto my-1 text-slate-300" />
                <p className="text-slate-200">{fmtTemp(d.tmax)}</p>
                <p className="text-sky-300">{d.pop ?? '—'}%</p>
              </li>
            ))}
          </ul>
        </>
      )}
      <button onClick={onPlan} className="mt-3 w-full rounded-lg bg-cyan-500/15 px-3 py-1.5 text-sm text-cyan-300 hover:bg-cyan-500/25">
        {active ? 'Planning this trip' : 'Plan a trip here'}
      </button>
    </li>
  )
}

export default function TripPlanner() {
  const { place, setPlace, saved, toggleSaved, isSaved } = usePlace()
  const { fmtTemp, toTemp, unitLabel } = useUnits()
  const { data, loading, error, reload, updatedAt } = useForecast(place)
  const compare = useSavedForecasts(saved)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [sel, setSel] = useState(0)

  const allDays = useMemo(() => (data ? buildDays(data.daily) : []), [data])
  const firstDate = allDays[0]?.date
  const lastDate = allDays[allDays.length - 1]?.date

  const destination = data ? `${data.location.latitude},${data.location.longitude}` : ''
  useEffect(() => { // default dates: today + next two days, only when the DESTINATION changes (not on refresh)
    if (allDays.length) { setStart(allDays[0].date); setEnd(allDays[Math.min(2, allDays.length - 1)].date); setSel(0) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination])

  const rangeError = !start || !end ? 'Choose both dates.' : end < start ? 'The end date must be on or after the start date.'
    : firstDate && (start < firstDate || end > lastDate) ? `The forecast covers ${firstDate} to ${lastDate}.` : null
  const trip = useMemo(() => (rangeError ? [] : allDays.filter((d) => d.date >= start && d.date <= end)), [allDays, start, end, rangeError])
  const summary = summarizeTrip(trip)
  const best = bestDay(trip)
  const tips = packingAdvice(trip)
  const day = trip[Math.min(sel, trip.length - 1)]

  const hourly = useMemo(() => {
    if (!data || !day) return []
    const h = data.hourly
    return h.time.map((t, i) => ({ t, i })).filter(({ t }) => t.startsWith(day.date)).map(({ t, i }) => ({
      label: t.slice(11, 16), temp: toTemp(h.temperature_c[i]), pop: h.precip_probability_pct[i], code: h.weather_code?.[i] ?? null, raw: h.temperature_c[i],
    }))
  }, [data, day, toTemp])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-white"><Plane size={20} aria-hidden="true" /> Trip Planner</h1>
          <p className="text-sm text-slate-400">
            Destination: <strong className="text-slate-200">{place.name}</strong>{placeSubtitle(place) ? `, ${placeSubtitle(place)}` : ''} · search any place above, then pick your travel dates
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => toggleSaved(place)} aria-pressed={isSaved(place)}
            className={`inline-flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm hover:bg-navy-700 ${isSaved(place) ? 'text-amber-300' : 'text-slate-300'}`}>
            <Star size={14} fill={isSaved(place) ? 'currentColor' : 'none'} aria-hidden="true" /> {isSaved(place) ? 'Saved destination' : 'Save destination'}
          </button>
          <button onClick={reload} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm hover:bg-navy-700 disabled:opacity-50">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>

      {loading && !data && <DashboardSkeleton />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {data && !error && (
        <>
          <Card title="Right now at your destination" right={<SourceBadge>{BADGE}</SourceBadge>}>
            <div className="flex flex-wrap items-center gap-6">
              <WeatherIcon code={data.current.weather_code} size={48} className="text-cyan-300" />
              <p className="text-4xl font-semibold text-white">{fmtTemp(data.current.temperature_c)}<span className="text-lg text-slate-400">{unitLabel.slice(1)}</span></p>
              <div className="text-sm text-slate-400">
                <p className="text-base text-slate-100">{describeCode(data.current.weather_code)}</p>
                <p>Feels like {fmtTemp(data.current.apparent_c)} · Humidity {data.current.humidity_pct}% · Wind {data.current.wind_kmh} km/h</p>
                <p>Local time {new Date(data.current.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{data.location.timezone ? ` (${data.location.timezone})` : ''}{updatedAt ? ` · updated ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
              </div>
            </div>
          </Card>

          <Card title="Your travel dates">
            <div className="flex flex-wrap items-end gap-4">
              <div><label htmlFor="trip-start" className="mb-1 block text-xs text-slate-400">Arrive</label>
                <input id="trip-start" type="date" min={firstDate} max={lastDate} value={start} onChange={(e) => setStart(e.target.value)} className={input} /></div>
              <div><label htmlFor="trip-end" className="mb-1 block text-xs text-slate-400">Leave</label>
                <input id="trip-end" type="date" min={firstDate} max={lastDate} value={end} onChange={(e) => setEnd(e.target.value)} className={input} /></div>
              <p className="flex items-center gap-2 text-xs text-slate-500"><CalendarDays size={14} aria-hidden="true" /> Forecast available for {allDays.length} days ({firstDate} to {lastDate}). Accuracy drops for later days.</p>
            </div>
            {rangeError && <p role="alert" className="mt-3 text-sm text-red-300">{rangeError}</p>}
          </Card>

          {summary && (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatCard icon={Thermometer} label="Average high / low" value={`${fmtTemp(summary.avgHigh)} / ${fmtTemp(summary.avgLow)}`} hint={`${summary.days} day${summary.days > 1 ? 's' : ''}`} />
                <StatCard icon={Umbrella} label="Rainy days" value={`${summary.rainyDays} of ${summary.days}`} hint={`${summary.totalRain.toFixed(1)} mm in total`} />
                <StatCard icon={Sun} label="Highest UV index" value={summary.maxUv} accent={uvCategory(summary.maxUv).color} hint={uvCategory(summary.maxUv).label} />
                <StatCard icon={Wind} label="Strongest wind" value={summary.maxWind != null ? Math.round(summary.maxWind) : null} unit="km/h" />
              </div>
              {best && trip.length > 1 && (
                <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
                  <strong>Best day for outdoor plans: {dayLabel(best.date)}</strong> — rain chance {best.pop ?? '—'}%, high {fmtTemp(best.tmax)}.
                  <span className="text-emerald-300/70"> (Rule: lowest rain chance, then least rain, then closest to a comfortable 25 °C.)</span>
                </p>
              )}

              <Card title="Day by day" right={<SourceBadge>{BADGE}</SourceBadge>}>
                <ul className="divide-y divide-navy-700" aria-label="Daily forecast for your trip">
                  {trip.map((d, i) => (
                    <li key={d.date}>
                      <button onClick={() => setSel(i)} aria-pressed={i === sel}
                        className={`flex w-full flex-wrap items-center gap-x-6 gap-y-1 px-2 py-3 text-left text-sm ${i === sel ? 'bg-navy-700/60' : 'hover:bg-navy-700/30'}`}>
                        <span className="w-28 text-slate-200">{dayLabel(d.date)}</span>
                        <span className="flex w-40 items-center gap-2 text-slate-300"><WeatherIcon code={d.code} size={20} className="text-cyan-300" />{describeCode(d.code)}</span>
                        <span className="w-24 font-medium" style={{ color: tempColor(d.tmax) }}>{fmtTemp(d.tmax)} <span className="font-normal text-slate-500">/ {fmtTemp(d.tmin)}</span></span>
                        <span className={`flex w-24 items-center gap-1 ${isRainy(d) ? 'text-sky-300' : 'text-slate-400'}`}><CloudRain size={13} aria-hidden="true" />{d.pop ?? '—'}% · {d.precip} mm</span>
                        <span className="flex w-20 items-center gap-1 text-slate-400"><Wind size={13} aria-hidden="true" />{d.wind != null ? Math.round(d.wind) : '—'}</span>
                        <span className="w-14 text-slate-400">UV {d.uv ?? '—'}</span>
                        <span className="flex items-center gap-1 text-slate-500"><Sunrise size={13} aria-hidden="true" />{hhmm(d.sunrise)} – {hhmm(d.sunset)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">Select a day to see its hourly weather below.</p>
              </Card>

              {day && (
                <Card title={`Hour by hour: ${dayLabel(day.date)}`} right={<SourceBadge>{BADGE}</SourceBadge>}>
                  {hourly.length === 0 ? <p className="text-sm text-slate-500">No hourly data for this day.</p> : (
                    <>
                      <ul className="flex gap-2 overflow-x-auto pb-3" aria-label="Hourly weather">
                        {hourly.filter((_, i) => i % 2 === 0).map((h) => (
                          <li key={h.label} className="min-w-[4.25rem] rounded-xl border border-navy-700 bg-navy-900 px-2 py-2 text-center" style={{ borderTop: `3px solid ${tempColor(h.raw)}` }}>
                            <p className="text-xs text-slate-500">{h.label}</p>
                            {h.code != null && <WeatherIcon code={h.code} size={20} className="mx-auto my-1 text-slate-300" />}
                            <p className="text-sm font-medium text-white">{fmtTemp(h.raw)}</p>
                            <p className="flex items-center justify-center gap-1 text-[11px] text-sky-300"><Droplets size={9} aria-hidden="true" />{h.pop ?? '—'}%</p>
                          </li>
                        ))}
                      </ul>
                      <div className="grid gap-4 lg:grid-cols-2">
                        <LineCard data={hourly} unit="°" label={`Hourly temperature (${unitLabel})`} series={[{ key: 'temp', name: `Temperature (${unitLabel})`, color: '#22d3ee' }]} />
                        <BarCard data={hourly} dataKey="pop" name="Rain chance" unit="%" label="Hourly rain chance" />
                      </div>
                    </>
                  )}
                </Card>
              )}

              <Card title="What to pack" right={<Briefcase size={16} className="text-slate-500" aria-hidden="true" />}>
                <ul className="space-y-2">
                  {tips.map((t) => (
                    <li key={t.id} className="rounded-xl border border-navy-700 bg-navy-900 px-3 py-2 text-sm">
                      <p className="font-medium text-slate-100">{t.item}</p>
                      <p className="text-slate-400">{t.reason}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-slate-500">Suggestions follow fixed rules applied to the forecast values (rain chance, UV index, temperature, wind). They are general guidance, not safety advice.</p>
              </Card>
            </>
          )}
        </>
      )}

      <Card title="Compare your saved destinations" right={saved.length > 0 && (
        <button onClick={compare.reload} disabled={compare.loading} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white disabled:opacity-50">
          <RefreshCw size={12} className={compare.loading ? 'animate-spin' : ''} aria-hidden="true" /> Refresh
        </button>
      )}>
        {saved.length === 0 ? (
          <p className="text-sm text-slate-500">No saved destinations yet. Search for a place and press the star in the top bar to add it here, then compare the weather side by side.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {saved.map((p) => (
              <DestinationCard key={placeKey(p)} place={p} entry={compare.items[placeKey(p)]}
                active={Math.abs(p.latitude - place.latitude) < 0.001 && Math.abs(p.longitude - place.longitude) < 0.001}
                onPlan={() => setPlace(p)} onRemove={() => toggleSaved(p)} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Weather data by Open-Meteo.com (CC BY 4.0).</p>
      </Card>
    </div>
  )
}
