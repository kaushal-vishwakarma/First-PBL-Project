export const nums = (a) => a.filter((v) => v != null && !Number.isNaN(v))
export const fmt = (x, d = 1) => (x == null ? '—' : Number(x).toFixed(d))
const sum = (a) => nums(a).reduce((x, y) => x + y, 0)

export function summarize(arr) {
  const v = nums(arr)
  return {
    count: v.length,
    missing: arr.length - v.length,
    min: v.length ? Math.min(...v) : null,
    max: v.length ? Math.max(...v) : null,
    avg: v.length ? sum(v) / v.length : null,
  }
}

export function seasonOf(dateStr) {
  const m = +dateStr.slice(5, 7)
  if (m === 12 || m <= 2) return 'Winter (Dec–Feb)'
  if (m <= 5) return 'Summer (Mar–May)'
  if (m <= 9) return 'Monsoon (Jun–Sep)'
  return 'Post-monsoon (Oct–Nov)'
}

export function groupIndexes(daily, keyFn) {
  const g = {}
  daily.time.forEach((t, i) => { (g[keyFn(t)] = g[keyFn(t)] || []).push(i) })
  return g
}

export function aggregate(daily, idx) {
  const col = (k) => idx.map((i) => daily[k][i])
  return {
    days: idx.length,
    tmean: summarize(col('tmean_c')).avg,
    tmax: summarize(col('tmax_c')).max,
    tmin: summarize(col('tmin_c')).min,
    humidity: summarize(col('humidity_pct')).avg,
    precip: sum(col('precip_mm')),
    wind: summarize(col('wind_kmh')).avg,
  }
}

export function toCsv(daily) {
  const keys = Object.keys(daily)
  const rows = daily.time.map((_, i) => keys.map((k) => (daily[k][i] == null ? '' : daily[k][i])).join(','))
  return [keys.join(','), ...rows].join('\n')
}

export function downloadCsv(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export const isoDate = (d) => d.toISOString().slice(0, 10)
export const addDays = (d, n) => new Date(d.getTime() + n * 86400e3)
