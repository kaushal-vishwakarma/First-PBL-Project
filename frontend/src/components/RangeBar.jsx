import { tempColor } from '../services/colors.js'

// Where a day's low-high range sits inside the period's overall range (values in °C).
export default function RangeBar({ lo, hi, min, max }) {
  if (lo == null || hi == null) return <div className="h-1.5 w-full rounded-full bg-navy-700" aria-hidden="true" />
  const span = Math.max(max - min, 1e-6)
  const left = ((lo - min) / span) * 100
  const width = Math.max(((hi - lo) / span) * 100, 6)
  return (
    <div className="relative h-1.5 w-full rounded-full bg-navy-700" aria-hidden="true">
      <div className="absolute h-full rounded-full" style={{ left: `${Math.min(left, 94)}%`, width: `${width}%`, background: `linear-gradient(90deg, ${tempColor(lo)}, ${tempColor(hi)})` }} />
    </div>
  )
}
