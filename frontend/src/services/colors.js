// Colour grading: ONE consistent set of colour scales used across the whole app.
// Pure functions (no React), unit-tested in colors.test.js.

// ---- Temperature scale (°C): indigo -> blue -> cyan -> green -> lime -> amber -> orange -> red -> crimson
const TEMP_STOPS = [
  [-10, '#6366f1'], [0, '#3b82f6'], [10, '#06b6d4'], [18, '#10b981'], [24, '#84cc16'],
  [28, '#eab308'], [32, '#f97316'], [36, '#ef4444'], [42, '#be123c'],
]
const NEUTRAL = '#64748b'
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

export function tempColor(celsius) {
  if (celsius == null || Number.isNaN(celsius)) return NEUTRAL
  const first = TEMP_STOPS[0], last = TEMP_STOPS[TEMP_STOPS.length - 1]
  if (celsius <= first[0]) return first[1]
  if (celsius >= last[0]) return last[1]
  for (let i = 1; i < TEMP_STOPS.length; i++) {
    const [t1, c1] = TEMP_STOPS[i]
    if (celsius <= t1) {
      const [t0, c0] = TEMP_STOPS[i - 1]
      const f = (celsius - t0) / (t1 - t0)
      const a = rgb(c0), b = rgb(c1)
      return toHex(a.map((v, k) => v + (b[k] - v) * f))
    }
  }
  return last[1]
}
export const TEMP_LEGEND = [-10, 0, 10, 20, 30, 40]

// ---- UV index (WHO categories)
export function uvCategory(uv) {
  if (uv == null) return { label: '—', color: NEUTRAL }
  if (uv < 3) return { label: 'Low', color: '#22c55e' }
  if (uv < 6) return { label: 'Moderate', color: '#eab308' }
  if (uv < 8) return { label: 'High', color: '#f97316' }
  if (uv < 11) return { label: 'Very high', color: '#ef4444' }
  return { label: 'Extreme', color: '#a855f7' }
}

// ---- US AQI (US EPA categories)
export function aqiCategory(aqi) {
  if (aqi == null) return { label: 'Unavailable', color: NEUTRAL, advice: 'No air-quality data for this location.' }
  if (aqi <= 50) return { label: 'Good', color: '#22c55e', advice: 'Air quality is satisfactory. Enjoy outdoor activities.' }
  if (aqi <= 100) return { label: 'Moderate', color: '#eab308', advice: 'Acceptable. Unusually sensitive people may want to limit long outdoor exertion.' }
  if (aqi <= 150) return { label: 'Unhealthy for sensitive groups', color: '#f97316', advice: 'Children, older adults and people with heart or lung disease should reduce prolonged outdoor exertion.' }
  if (aqi <= 200) return { label: 'Unhealthy', color: '#ef4444', advice: 'Everyone may begin to feel effects. Reduce prolonged outdoor exertion.' }
  if (aqi <= 300) return { label: 'Very unhealthy', color: '#a855f7', advice: 'Health alert: avoid outdoor exertion where possible.' }
  return { label: 'Hazardous', color: '#9f1239', advice: 'Health emergency conditions. Stay indoors and limit exposure.' }
}

// ---- Adaptive sky: gradient chosen from the weather code and the time of day.
// Full class names are written out so Tailwind can see them.
export const SKIES = {
  clearDay: { label: 'Clear day', hero: 'from-sky-500/40 via-cyan-600/15 to-navy-800', glow: 'from-sky-500/15' },
  clearNight: { label: 'Clear night', hero: 'from-indigo-500/35 via-violet-700/15 to-navy-800', glow: 'from-indigo-500/15' },
  golden: { label: 'Golden hour', hero: 'from-amber-500/40 via-rose-600/15 to-navy-800', glow: 'from-amber-500/15' },
  cloudyDay: { label: 'Cloudy', hero: 'from-slate-400/30 via-slate-500/15 to-navy-800', glow: 'from-slate-400/10' },
  cloudyNight: { label: 'Cloudy night', hero: 'from-slate-600/40 via-slate-700/20 to-navy-800', glow: 'from-slate-500/10' },
  rain: { label: 'Rain', hero: 'from-blue-600/35 via-slate-600/20 to-navy-800', glow: 'from-blue-500/15' },
  storm: { label: 'Thunderstorm', hero: 'from-violet-600/40 via-slate-700/25 to-navy-800', glow: 'from-violet-500/15' },
  snow: { label: 'Snow', hero: 'from-cyan-200/25 via-slate-300/10 to-navy-800', glow: 'from-cyan-200/10' },
  fog: { label: 'Fog', hero: 'from-slate-300/25 via-slate-400/10 to-navy-800', glow: 'from-slate-300/10' },
  default: { label: 'Default', hero: 'from-navy-800 to-navy-700', glow: 'from-cyan-500/10' },
}

const minutes = (iso) => new Date(iso).getTime() / 60000

export function isDaytime(nowIso, sunriseIso, sunsetIso) {
  if (!nowIso || !sunriseIso || !sunsetIso) return true
  const n = minutes(nowIso)
  return n >= minutes(sunriseIso) && n < minutes(sunsetIso)
}

export function isGoldenHour(nowIso, sunriseIso, sunsetIso, windowMin = 60) {
  if (!nowIso || !sunriseIso || !sunsetIso) return false
  const n = minutes(nowIso)
  return Math.abs(n - minutes(sunriseIso)) <= windowMin || Math.abs(n - minutes(sunsetIso)) <= windowMin
}

export function skyKey(code, nowIso, sunriseIso, sunsetIso) {
  const day = isDaytime(nowIso, sunriseIso, sunsetIso)
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if (code === 45 || code === 48) return 'fog'
  if (isGoldenHour(nowIso, sunriseIso, sunsetIso)) return 'golden'
  if (code === 3) return day ? 'cloudyDay' : 'cloudyNight'
  return day ? 'clearDay' : 'clearNight'
}

export const skyTheme = (code, nowIso, sunriseIso, sunsetIso) => {
  const key = skyKey(code, nowIso, sunriseIso, sunsetIso)
  return { key, ...SKIES[key] }
}
