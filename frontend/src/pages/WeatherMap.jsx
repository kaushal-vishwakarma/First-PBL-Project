import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import Card from '../components/Card.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import WeatherIcon from '../components/WeatherIcon.jsx'
import { placeSubtitle, usePlace } from '../context/PlaceContext.jsx'
import { useUnits } from '../context/UnitsContext.jsx'
import useForecast from '../hooks/useForecast.js'
import { getForecast, USE_SAMPLE } from '../services/api.js'
import { SAMPLE_CITIES } from '../services/sampleData.js'
import { TEMP_LEGEND, tempColor } from '../services/colors.js'
import { describeCode } from '../services/weather.js'


function FlyTo({ place }) {
  const map = useMap()
  useEffect(() => { map.flyTo([place.latitude, place.longitude], Math.max(map.getZoom(), 6), { duration: 1 }) }, [map, place])
  return null
}

function ClickToSelect({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng) })
  return null
}

export default function WeatherMap() {
  const { place, setPlace, selectPoint } = usePlace()
  const { fmtTemp } = useUnits()
  const [temps, setTemps] = useState({})
  const [failed, setFailed] = useState(false)
  const { data, loading, error } = useForecast(place)

  useEffect(() => {
    let alive = true
    Promise.allSettled(SAMPLE_CITIES.map((c) => getForecast(c.latitude, c.longitude))).then((res) => {
      if (!alive) return
      const out = {}
      let bad = 0
      res.forEach((r, i) => { if (r.status === 'fulfilled') out[SAMPLE_CITIES[i].id] = r.value.current.temperature_c; else bad++ })
      setTemps(out); setFailed(bad === res.length)
    })
    return () => { alive = false }
  }, [])

  const pickPoint = ({ lat, lng }) => selectPoint(lat, lng)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Weather Map</h1>
          <p className="text-sm text-slate-400">Search a place above, or click anywhere on the map to see the weather there.</p>
        </div>
        <SourceBadge>{USE_SAMPLE ? 'SAMPLE DATA' : 'Source: Open-Meteo forecast'}</SourceBadge>
      </div>
      {failed && <p role="alert" className="text-sm text-red-300">Could not load temperatures for the tracked-city markers.</p>}

      <Card>
        <div className="isolate">
          <MapContainer center={[place.latitude, place.longitude]} zoom={6} scrollWheelZoom className="h-[28rem] w-full rounded-xl">
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <FlyTo place={place} />
            <ClickToSelect onPick={pickPoint} />
            {SAMPLE_CITIES.map((c) => (
              <CircleMarker key={c.id} center={[c.latitude, c.longitude]} radius={9}
                pathOptions={{ color: '#0b1220', weight: 2, fillColor: tempColor(temps[c.id]), fillOpacity: 0.85, bubblingMouseEvents: false }}
                eventHandlers={{ click: () => setPlace({ name: c.name, admin1: null, country: c.country, country_code: 'IN', latitude: c.latitude, longitude: c.longitude, timezone: c.timezone }) }}>
                <Tooltip direction="top" offset={[0, -6]}>{c.name}: {temps[c.id] != null ? fmtTemp(temps[c.id]) : '…'}</Tooltip>
              </CircleMarker>
            ))}
            <CircleMarker center={[place.latitude, place.longitude]} radius={13} pathOptions={{ color: '#22d3ee', weight: 3, fillColor: '#0b1220', fillOpacity: 0.4, bubblingMouseEvents: false }}>
              <Tooltip permanent direction="top" offset={[0, -10]}>{[place.name, place.admin1].filter(Boolean).join(', ')}{data ? `: ${fmtTemp(data.current.temperature_c)}` : ''}</Tooltip>
            </CircleMarker>
          </MapContainer>
        </div>
      </Card>

      <Card title="Selected place" right={<Link to="/" className="text-sm text-cyan-300 hover:underline">Open full dashboard →</Link>}>
        {loading && !data && <p className="text-sm text-slate-400">Loading weather…</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {data && (
          <div className="flex flex-wrap items-center gap-6">
            <WeatherIcon code={data.current.weather_code} size={44} className="text-cyan-300" />
            <div>
              <p className="text-lg font-medium text-white">{place.name} <span className="text-sm font-normal text-slate-400">{placeSubtitle(place)}</span></p>
              <p className="text-sm text-slate-400">{describeCode(data.current.weather_code)} · {place.latitude.toFixed(3)}, {place.longitude.toFixed(3)}</p>
            </div>
            <p className="text-3xl font-semibold text-white">{fmtTemp(data.current.temperature_c)}</p>
            <p className="text-sm text-slate-400">Humidity {data.current.humidity_pct}% · Wind {data.current.wind_kmh} km/h</p>
          </div>
        )}
      </Card>

      <p className="text-xs text-slate-500">Map and place names © OpenStreetMap contributors. Weather data by Open-Meteo.com (CC BY 4.0).</p>
      <div aria-label="Temperature colour scale (tracked cities)" role="img">
        <div className="h-2.5 max-w-md rounded-full" style={{ background: `linear-gradient(90deg, ${TEMP_LEGEND.map((t) => tempColor(t)).join(', ')})` }} />
        <div className="mt-1 flex max-w-md justify-between text-[11px] text-slate-500">{TEMP_LEGEND.map((t) => <span key={t}>{t}°C</span>)}</div>
      </div>
    </div>
  )
}
