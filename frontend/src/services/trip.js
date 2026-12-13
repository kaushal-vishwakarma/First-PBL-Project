// Trip-planning helpers. Pure functions on forecast data: no network, no React.
// All advice is derived from the forecast values with the fixed thresholds below
// (general guidance only, not safety advice).

export const THRESHOLDS = {
  rainChancePct: 40,     // a day counts as "rain likely" at or above this chance...
  rainMm: 2,             // ...or at or above this amount
  rainyDayChancePct: 50, // "rainy day" in the trip summary
  uvProtect: 3,          // WHO: sun protection recommended from UV 3
  uvHigh: 6,             // WHO: "high" from UV 6
  heatC: 35, warmC: 30, coolC: 15, coldC: 5,
  windKmh: 40,
  comfortableC: 25,      // used only to break ties when picking the best day
}

const nz = (xs) => xs.filter((x) => x != null && !Number.isNaN(x))
const sum = (xs) => nz(xs).reduce((a, b) => a + b, 0)
const avg = (xs) => { const v = nz(xs); return v.length ? sum(v) / v.length : null }
const max = (xs) => { const v = nz(xs); return v.length ? Math.max(...v) : null }
const min = (xs) => { const v = nz(xs); return v.length ? Math.min(...v) : null }

export const dayLabel = (date) => new Date(`${date}T00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })

export function buildDays(daily) {
  return daily.time.map((date, i) => ({
    date,
    tmax: daily.tmax_c[i], tmin: daily.tmin_c[i],
    feels: daily.feels_like_max_c?.[i] ?? null,
    pop: daily.precip_probability_max_pct?.[i] ?? null,
    precip: daily.precip_mm[i],
    wind: daily.wind_max_kmh?.[i] ?? null,
    uv: daily.uv_index_max?.[i] ?? null,
    code: daily.weather_code?.[i] ?? null,
    sunrise: daily.sunrise?.[i] ?? null, sunset: daily.sunset?.[i] ?? null,
  }))
}

export const isRainy = (d) => (d.pop ?? 0) >= THRESHOLDS.rainyDayChancePct || (d.precip ?? 0) >= THRESHOLDS.rainMm

export function summarizeTrip(days) {
  if (!days.length) return null
  return {
    days: days.length,
    avgHigh: avg(days.map((d) => d.tmax)), avgLow: avg(days.map((d) => d.tmin)),
    hottest: max(days.map((d) => d.tmax)), coldest: min(days.map((d) => d.tmin)),
    rainyDays: days.filter(isRainy).length,
    totalRain: sum(days.map((d) => d.precip)),
    maxUv: max(days.map((d) => d.uv)), maxWind: max(days.map((d) => d.wind)),
  }
}

// Rule: lowest chance of rain, then least rain, then closest to a comfortable 25 °C.
export function bestDay(days) {
  const candidates = days.filter((d) => d.tmax != null)
  if (!candidates.length) return null
  return [...candidates].sort((a, b) =>
    (a.pop ?? 50) - (b.pop ?? 50) ||
    (a.precip ?? 0) - (b.precip ?? 0) ||
    Math.abs(a.tmax - THRESHOLDS.comfortableC) - Math.abs(b.tmax - THRESHOLDS.comfortableC)
  )[0]
}

export function packingAdvice(days) {
  const T = THRESHOLDS
  const tips = []
  if (!days.length) return tips
  const first = (pred) => days.find(pred)

  const wet = first((d) => (d.pop ?? 0) >= T.rainChancePct || (d.precip ?? 0) >= T.rainMm)
  if (wet) {
    const worst = [...days].sort((a, b) => (b.pop ?? 0) - (a.pop ?? 0))[0]
    tips.push({ id: 'rain', item: 'Umbrella or light rain jacket', reason: `Rain is likely: up to ${worst.pop ?? '?'}% chance on ${dayLabel(worst.date)}.` })
  }
  const uv = max(days.map((d) => d.uv))
  if (uv != null && uv >= T.uvHigh) tips.push({ id: 'uv', item: 'Sunscreen, hat and sunglasses', reason: `UV index reaches ${uv} (high). Limit midday sun exposure.` })
  else if (uv != null && uv >= T.uvProtect) tips.push({ id: 'uv', item: 'Sunscreen', reason: `UV index reaches ${uv}; sun protection is recommended.` })

  const hot = max(days.map((d) => d.feels ?? d.tmax))
  if (hot != null && hot >= T.heatC) tips.push({ id: 'heat', item: 'Water bottle and plans for the cooler hours', reason: `It can feel like ${Math.round(hot)}°C. Plan outdoor activity for morning or evening.` })
  else if (hot != null && hot >= T.warmC) tips.push({ id: 'warm', item: 'Light, breathable clothing', reason: `Daytime highs reach ${Math.round(max(days.map((d) => d.tmax)))}°C.` })

  const low = min(days.map((d) => d.tmin))
  if (low != null && low <= T.coldC) tips.push({ id: 'cold', item: 'Warm coat, hat and gloves', reason: `Nights drop to ${Math.round(low)}°C.` })
  else if (low != null && low <= T.coolC) tips.push({ id: 'cool', item: 'A warm layer for mornings and evenings', reason: `Lows reach ${Math.round(low)}°C.` })

  const wind = max(days.map((d) => d.wind))
  if (wind != null && wind >= T.windKmh) tips.push({ id: 'wind', item: 'Windproof jacket; check boat or outdoor plans', reason: `Winds up to ${Math.round(wind)} km/h.` })

  const storm = first((d) => d.code != null && d.code >= 95)
  if (storm) tips.push({ id: 'storm', item: 'Flexible plans for a thunderstorm day', reason: `Thunderstorms are forecast on ${dayLabel(storm.date)}. Avoid exposed outdoor activities.` })

  const snow = first((d) => d.code != null && ((d.code >= 71 && d.code <= 77) || d.code === 85 || d.code === 86))
  if (snow) tips.push({ id: 'snow', item: 'Waterproof, grippy footwear', reason: `Snow is forecast on ${dayLabel(snow.date)}.` })

  if (!tips.length) tips.push({ id: 'mild', item: 'No special items suggested', reason: 'Conditions look mild for these days.' })
  return tips
}
