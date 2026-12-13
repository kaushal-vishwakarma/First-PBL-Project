import test from 'node:test'
import assert from 'node:assert/strict'
import { TEMP_LEGEND, aqiCategory, isDaytime, isGoldenHour, skyKey, tempColor, uvCategory } from './colors.js'

test('tempColor returns the exact stop colours at and beyond the ends of the scale', () => {
  assert.equal(tempColor(-30), '#6366f1')
  assert.equal(tempColor(-10), '#6366f1')
  assert.equal(tempColor(24), '#84cc16')
  assert.equal(tempColor(42), '#be123c')
  assert.equal(tempColor(60), '#be123c')
})

test('tempColor interpolates smoothly between stops', () => {
  const mid = tempColor(5) // halfway between 0 (#3b82f6) and 10 (#06b6d4)
  assert.match(mid, /^#[0-9a-f]{6}$/)
  assert.notEqual(mid, '#3b82f6')
  assert.notEqual(mid, '#06b6d4')
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(mid.slice(i, i + 2), 16))
  assert.ok(Math.abs(r - (0x3b + 0x06) / 2) <= 1 && Math.abs(g - (0x82 + 0xb6) / 2) <= 1 && Math.abs(b - (0xf6 + 0xd4) / 2) <= 1)
})

test('tempColor handles missing values with a neutral grey', () => {
  assert.equal(tempColor(null), '#64748b')
  assert.equal(tempColor(undefined), '#64748b')
  assert.equal(tempColor(NaN), '#64748b')
})

test('hotter temperatures are warmer colours (red channel rises from 10 to 36)', () => {
  const red = (c) => parseInt(c.slice(1, 3), 16)
  assert.ok(red(tempColor(36)) > red(tempColor(28)) && red(tempColor(28)) > red(tempColor(10)))
  assert.equal(TEMP_LEGEND.length, 6)
})

test('aqiCategory follows the US EPA boundaries', () => {
  assert.equal(aqiCategory(0).label, 'Good')
  assert.equal(aqiCategory(50).label, 'Good')
  assert.equal(aqiCategory(51).label, 'Moderate')
  assert.equal(aqiCategory(100).label, 'Moderate')
  assert.equal(aqiCategory(101).label, 'Unhealthy for sensitive groups')
  assert.equal(aqiCategory(151).label, 'Unhealthy')
  assert.equal(aqiCategory(201).label, 'Very unhealthy')
  assert.equal(aqiCategory(301).label, 'Hazardous')
  assert.equal(aqiCategory(null).label, 'Unavailable')
  assert.ok(aqiCategory(120).advice.length > 10)
})

test('uvCategory follows the WHO bands', () => {
  assert.deepEqual([2.9, 3, 5.9, 6, 7.9, 8, 10.9, 11].map((v) => uvCategory(v).label),
    ['Low', 'Moderate', 'Moderate', 'High', 'High', 'Very high', 'Very high', 'Extreme'])
  assert.equal(uvCategory(null).label, '—')
})

const R = '2026-10-17T06:10', S = '2026-10-17T17:55'
test('isDaytime compares the local time with sunrise and sunset', () => {
  assert.equal(isDaytime('2026-10-17T12:00', R, S), true)
  assert.equal(isDaytime('2026-10-17T22:00', R, S), false)
  assert.equal(isDaytime('2026-10-17T03:00', R, S), false)
  assert.equal(isDaytime('2026-10-17T12:00', null, null), true) // unknown -> assume day
})

test('isGoldenHour is true within an hour of sunrise or sunset only', () => {
  assert.equal(isGoldenHour('2026-10-17T06:40', R, S), true)
  assert.equal(isGoldenHour('2026-10-17T17:30', R, S), true)
  assert.equal(isGoldenHour('2026-10-17T12:00', R, S), false)
})

test('skyKey picks the sky from weather code and time of day', () => {
  assert.equal(skyKey(0, '2026-10-17T12:00', R, S), 'clearDay')
  assert.equal(skyKey(1, '2026-10-17T22:00', R, S), 'clearNight')
  assert.equal(skyKey(2, '2026-10-17T17:30', R, S), 'golden')
  assert.equal(skyKey(3, '2026-10-17T12:00', R, S), 'cloudyDay')
  assert.equal(skyKey(3, '2026-10-17T22:00', R, S), 'cloudyNight')
  assert.equal(skyKey(63, '2026-10-17T12:00', R, S), 'rain')
  assert.equal(skyKey(81, '2026-10-17T22:00', R, S), 'rain')
  assert.equal(skyKey(75, '2026-10-17T12:00', R, S), 'snow')
  assert.equal(skyKey(45, '2026-10-17T12:00', R, S), 'fog')
  assert.equal(skyKey(95, '2026-10-17T12:00', R, S), 'storm')
  assert.equal(skyKey(96, '2026-10-17T17:30', R, S), 'storm') // storms override golden hour
})
