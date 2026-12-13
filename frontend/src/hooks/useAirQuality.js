import { useCallback, useEffect, useState } from 'react'
import { getAirQuality } from '../services/api.js'

export default function useAirQuality(place) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const lat = place?.latitude
  const lon = place?.longitude
  const load = useCallback(async () => {
    if (lat == null || lon == null) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      setState({ data: await getAirQuality(lat, lon), loading: false, error: null })
    } catch (e) {
      setState({ data: null, loading: false, error: e.message })
    }
  }, [lat, lon])
  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}
