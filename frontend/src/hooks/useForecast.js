import { useCallback, useEffect, useRef, useState } from 'react'
import { getForecast } from '../services/api.js'

// Reloads only when the COORDINATES change (not when a map click's place name arrives later).
export default function useForecast(place) {
  const [state, setState] = useState({ data: null, loading: true, error: null, updatedAt: null })
  const placeRef = useRef(place)
  placeRef.current = place
  const lat = place?.latitude
  const lon = place?.longitude

  const load = useCallback(async () => {
    if (lat == null || lon == null) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await getForecast(lat, lon)
      const p = placeRef.current
      setState({ data: { ...data, location: { ...data.location, name: p.name, country: p.country } }, loading: false, error: null, updatedAt: new Date() })
    } catch (e) {
      setState({ data: null, loading: false, error: e.message, updatedAt: null })
    }
  }, [lat, lon])

  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}
