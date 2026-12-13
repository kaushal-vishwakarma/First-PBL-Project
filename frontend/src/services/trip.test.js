import test from 'node:test'
import assert from 'node:assert/strict'
import { THRESHOLDS, bestDay, buildDays, isRainy, packingAdvice, summarizeTrip } from './trip.js'

// Hand-made TEST data (never shown to users)
const daily = {
  time: ['2026-10-12', '2026-10-13', '2026-10-14'],
  tmax_c: [30, 26, 34], tmin_c: [20, 18, 24], precip_mm: [0, 0.2, 8],
  precip_probability_max_pct: [10, 20, 80], wind_max_kmh: [15, 20, 45],
  uv_index_max: [7, 4, 9], weather_code: [1, 2, 95],
  feels_like_max_c: [33, 28, 40], sunrise: ['2026-10-12T06:10', null, null], sunset: ['2026-10-12T17:55', null, null],
}

test('buildDays maps the API arrays to one object per day', () => {
  const days = buildDays(daily)
  assert.equal(days.length, 3)
  assert.deepEqual([days[2].date, days[2].tmax, days[2].pop, days[2].code], ['2026-10-14', 34, 80, 95])
  assert.equal(days[0].sunrise, '2026-10-12T06:10')
})

test('buildDays copes with missing optional arrays', () => {
  const days = buildDays({ time: ['2026-10-12'], tmax_c: [20], tmin_c: [10], precip_mm: [0] })
  assert.equal(days[0].pop, null)
  assert.equal(days[0].uv, null)
})

test('summarizeTrip computes averages, extremes and rainy days', () => {
  const s = summarizeTrip(buildDays(daily))
  assert.equal(s.days, 3)
  assert.equal(s.avgHigh, (30 + 26 + 34) / 3)
  assert.equal(s.hottest, 34)
  assert.equal(s.coldest, 18)
  assert.equal(s.rainyDays, 1)
  assert.ok(Math.abs(s.totalRain - 8.2) < 1e-9)
  assert.equal(s.maxUv, 9)
  assert.equal(s.maxWind, 45)
  assert.equal(summarizeTrip([]), null)
})

test('isRainy uses chance or amount thresholds', () => {
  assert.equal(isRainy({ pop: THRESHOLDS.rainyDayChancePct, precip: 0 }), true)
  assert.equal(isRainy({ pop: 10, precip: THRESHOLDS.rainMm }), true)
  assert.equal(isRainy({ pop: 10, precip: 0.5 }), false)
})

test('bestDay picks lowest rain chance first, then comfort', () => {
  assert.equal(bestDay(buildDays(daily)).date, '2026-10-12')
  const tie = [
    { date: 'a', tmax: 36, pop: 10, precip: 0 },
    { date: 'b', tmax: 26, pop: 10, precip: 0 },
  ]
  assert.equal(bestDay(tie).date, 'b')
  assert.equal(bestDay([]), null)
})

test('packingAdvice reacts to rain, UV, heat, wind and storms, with reasons', () => {
  const tips = packingAdvice(buildDays(daily))
  const ids = tips.map((t) => t.id)
  for (const id of ['rain', 'uv', 'heat', 'wind', 'storm']) assert.ok(ids.includes(id), `missing ${id}`)
  assert.match(tips.find((t) => t.id === 'rain').reason, /80%/)
  assert.match(tips.find((t) => t.id === 'uv').item, /hat/i) // UV 9 is "high"
  assert.ok(tips.every((t) => t.reason.length > 0))
})

test('packingAdvice suggests warm clothes for a cold trip and nothing special for mild weather', () => {
  const cold = buildDays({ time: ['2026-01-05'], tmax_c: [6], tmin_c: [-3], precip_mm: [0], uv_index_max: [1], weather_code: [73] })
  const coldIds = packingAdvice(cold).map((t) => t.id)
  assert.ok(coldIds.includes('cold') && coldIds.includes('snow'))

  const mild = buildDays({ time: ['2026-04-05'], tmax_c: [22], tmin_c: [17], precip_mm: [0], precip_probability_max_pct: [5], uv_index_max: [2], wind_max_kmh: [10], weather_code: [1] })
  assert.deepEqual(packingAdvice(mild).map((t) => t.id), ['mild'])
  assert.deepEqual(packingAdvice([]), [])
})
