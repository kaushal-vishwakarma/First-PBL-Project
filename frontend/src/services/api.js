import { sampleSearch, sampleForecast, sampleHistory, sampleAirQuality } from './sampleData.js'

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api'
export const USE_SAMPLE = import.meta.env.VITE_USE_SAMPLE_DATA === 'true'
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(path, params = {}, timeoutMs = 15000) {
  const url = new URL(BASE + path)
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) {
      let detail = `Server returned ${res.status}`
      try {
        const d = (await res.json()).detail
        if (typeof d === 'string') detail = d
        else if (Array.isArray(d)) detail = d.map((x) => x.msg).join('; ')
      } catch { /* ignore */ }
      throw new Error(detail)
    }
    return await res.json()
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The request timed out.')
    if (e instanceof TypeError) throw new Error('Cannot reach the backend. Is it running on port 8000?')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

export async function searchLocations(q) {
  if (USE_SAMPLE) { await delay(150); return sampleSearch(q) }
  return get('/locations/search', { q })
}

export async function getForecast(latitude, longitude) {
  if (USE_SAMPLE) { await delay(600); return sampleForecast(latitude, longitude) }
  return get('/weather/forecast', { latitude, longitude })
}

export async function getHistory(latitude, longitude, start_date, end_date) {
  if (USE_SAMPLE) { await delay(500); return sampleHistory(latitude, longitude, start_date, end_date) }
  return get('/weather/history', { latitude, longitude, start_date, end_date })
}

export async function getModelInfo() {
  if (USE_SAMPLE) { await delay(300); return { trained: false, sample_mode: true } }
  return get('/models/info')
}

export async function getSummary() {
  if (USE_SAMPLE) return null
  return get('/analytics/summary')
}

async function post(path, body) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  try {
    const res = await fetch(BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      let detail = `Server returned ${res.status}`
      try {
        const d = (await res.json()).detail
        if (typeof d === 'string') detail = d
        else if (Array.isArray(d)) detail = d.map((x) => x.msg).join('; ')
      } catch { /* ignore */ }
      throw new Error(detail)
    }
    return await res.json()
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('The request timed out.')
    if (e instanceof TypeError) throw new Error('Cannot reach the backend. Is it running on port 8000?')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

export async function createPrediction(payload) {
  if (USE_SAMPLE) throw new Error('Predictions need real-data mode (set VITE_USE_SAMPLE_DATA=false).')
  return post('/predictions/temperature', payload)
}

export async function getBacktest(locationId) {
  if (USE_SAMPLE) return null
  return get('/predictions/backtest', { location_id: locationId })
}

export async function reverseGeocode(latitude, longitude) {
  if (USE_SAMPLE) {
    return { name: 'Selected point', admin1: null, country: null, country_code: null, latitude, longitude, found: false }
  }
  return get('/locations/reverse', { latitude, longitude })
}

export async function getAirQuality(latitude, longitude) {
  if (USE_SAMPLE) { await delay(300); return sampleAirQuality(latitude, longitude) }
  return get('/weather/air-quality', { latitude, longitude }, 40000)
}
