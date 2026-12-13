import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { searchLocations } from '../services/api.js'

export default function CitySearch({ onSelect }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [error, setError] = useState(null)
  const seq = useRef(0)

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); setError(null); return }
    const mine = ++seq.current
    const timer = setTimeout(async () => {
      try {
        const r = await searchLocations(q)
        if (mine === seq.current) { setResults(r); setError(null) }
      } catch (e) {
        if (mine === seq.current) { setResults([]); setError(e.message) }
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [q])

  const pick = (p) => { onSelect(p); setQ(''); setResults([]) }

  return (
    <div className="relative w-full max-w-md">
      <label htmlFor="city" className="sr-only">Search city</label>
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
      <input
        id="city"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search a city…"
        autoComplete="off"
        className="w-full rounded-xl border border-navy-600 bg-navy-800 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500"
      />
      {(results.length > 0 || error || q.trim().length >= 2) && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-navy-600 bg-navy-800 shadow-card">
          {results.map((p) => (
            <li key={`${p.latitude},${p.longitude}`}>
              <button onClick={() => pick(p)} className="w-full px-3 py-2 text-left text-sm hover:bg-navy-700">
                {p.name}{p.admin1 ? `, ${p.admin1}` : ''} <span className="text-slate-500">· {p.country}</span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-500">{error || 'No matching cities'}</li>
          )}
        </ul>
      )}
    </div>
  )
}
