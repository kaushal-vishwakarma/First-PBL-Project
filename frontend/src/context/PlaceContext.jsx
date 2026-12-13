import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { reverseGeocode } from '../services/api.js'

// The currently selected place is shared by every page and remembered between visits.
const DEFAULT_PLACE = {
  name: 'Sangli', admin1: 'Maharashtra', country: 'India', country_code: 'IN',
  latitude: 16.854, longitude: 74.564, timezone: 'Asia/Kolkata',
}
const KEYS = { place: 'wc.place', recent: 'wc.recent', saved: 'wc.saved' }

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch { return fallback }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}
const valid = (p) => p && typeof p.latitude === 'number' && typeof p.longitude === 'number' && typeof p.name === 'string'
export const samePlace = (a, b) => Math.abs(a.latitude - b.latitude) < 0.001 && Math.abs(a.longitude - b.longitude) < 0.001

const Ctx = createContext(null)

export function PlaceProvider({ children }) {
  const [place, setPlaceState] = useState(() => { const p = read(KEYS.place, DEFAULT_PLACE); return valid(p) ? p : DEFAULT_PLACE })
  const [recent, setRecent] = useState(() => read(KEYS.recent, []).filter(valid))
  const [saved, setSaved] = useState(() => read(KEYS.saved, []).filter(valid))

  const pointSeq = useRef(0) // lets a newer choice cancel a slower, older place-name lookup

  const setPlace = useCallback((p) => {
    pointSeq.current += 1
    setPlaceState(p)
    write(KEYS.place, p)
    setRecent((prev) => {
      const next = [p, ...prev.filter((x) => !samePlace(x, p))].slice(0, 6)
      write(KEYS.recent, next)
      return next
    })
  }, [])

  const toggleSaved = useCallback((p) => {
    setSaved((prev) => {
      const next = prev.some((x) => samePlace(x, p)) ? prev.filter((x) => !samePlace(x, p)) : [p, ...prev].slice(0, 12)
      write(KEYS.saved, next)
      return next
    })
  }, [])

  // A point on the map (or the user's GPS position): show weather at once, then fill in
  // the real name, state and country as soon as the reverse lookup returns.
  const selectPoint = useCallback(async (latitude, longitude, fallbackName = 'Selected point') => {
    const provisional = { name: fallbackName, admin1: null, country: `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`, country_code: null, latitude, longitude, timezone: null }
    setPlace(provisional)
    const mine = pointSeq.current
    try {
      const r = await reverseGeocode(latitude, longitude)
      if (mine !== pointSeq.current) return
      setPlace({
        name: r.found ? r.name : fallbackName === 'Selected point' ? r.name : fallbackName,
        admin1: r.admin1, country: r.country || provisional.country, country_code: r.country_code,
        latitude, longitude, timezone: null,
      })
    } catch { /* keep the provisional place if the lookup fails */ }
  }, [setPlace])

  const clearRecent = useCallback(() => { setRecent([]); write(KEYS.recent, []) }, [])

  const value = useMemo(
    () => ({ place, setPlace, selectPoint, recent, saved, toggleSaved, clearRecent, isSaved: (p) => saved.some((x) => samePlace(x, p)) }),
    [place, setPlace, selectPoint, recent, saved, toggleSaved, clearRecent]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePlace() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('usePlace must be used inside PlaceProvider')
  return ctx
}

export const placeSubtitle = (p) => [p.admin1, p.country].filter(Boolean).join(', ')
