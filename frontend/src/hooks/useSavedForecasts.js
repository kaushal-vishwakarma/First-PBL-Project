import { useCallback, useEffect, useState } from 'react'
import { getForecast } from '../services/api.js'

export const placeKey = (p) => `${p.latitude},${p.longitude}`

// Loads the forecast of every saved destination (the backend caches each for 10 minutes).
export default function useSavedForecasts(places) {
  const [state, setState] = useState({ items: {}, loading: false })
  const signature = places.map(placeKey).join('|')

  const load = useCallback(async () => {
    if (places.length === 0) { setState({ items: {}, loading: false }); return }
    setState((s) => ({ ...s, loading: true }))
    const results = await Promise.allSettled(places.map((p) => getForecast(p.latitude, p.longitude)))
    const items = {}
    results.forEach((r, i) => {
      items[placeKey(places[i])] = r.status === 'fulfilled' ? { data: r.value } : { error: r.reason?.message || 'Could not load' }
    })
    setState({ items, loading: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}
