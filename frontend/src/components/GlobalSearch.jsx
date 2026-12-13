import { useEffect, useRef, useState } from 'react'
import { Clock, Loader2, LocateFixed, MapPin, Search, Star, X } from 'lucide-react'
import { placeSubtitle, usePlace } from '../context/PlaceContext.jsx'
import { searchLocations } from '../services/api.js'

function Highlight({ text, query }) {
  const q = query.trim()
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (i < 0) return <>{text}</>
  return <>{text.slice(0, i)}<mark className="rounded bg-cyan-500/20 text-cyan-200">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>
}

function Row({ place, query, active, id, onChoose, onHover }) {
  return (
    <li role="option" id={id} aria-selected={active}>
      <button type="button" onClick={() => onChoose(place)} onMouseEnter={onHover}
        className={`flex w-full items-center gap-3 px-3 py-2 text-left text-sm ${active ? 'bg-navy-700' : 'hover:bg-navy-700'}`}>
        <MapPin size={16} className="shrink-0 text-slate-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-slate-100"><Highlight text={place.name} query={query} /></span>
          <span className="block truncate text-xs text-slate-500">{placeSubtitle(place) || 'Selected point'}</span>
        </span>
        {place.country_code && <span className="rounded bg-navy-600 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">{place.country_code}</span>}
      </button>
    </li>
  )
}

export default function GlobalSearch() {
  const { place, setPlace, selectPoint, recent, saved, toggleSaved, isSaved, clearRecent } = usePlace()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle') // idle | loading | done | error
  const [error, setError] = useState(null)
  const [active, setActive] = useState(-1)
  const input = useRef(null)
  const box = useRef(null)
  const seq = useRef(0)

  const term = q.trim()
  const searching = term.length >= 2

  useEffect(() => {
    if (!searching) { setResults([]); setStatus('idle'); return }
    const mine = ++seq.current
    setStatus('loading')
    const timer = setTimeout(async () => {
      try {
        const r = await searchLocations(term)
        if (mine !== seq.current) return
        setResults(r); setStatus('done'); setError(null); setActive(r.length ? 0 : -1)
      } catch (e) {
        if (mine !== seq.current) return
        setResults([]); setError(e.message); setStatus('error')
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [term, searching])

  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault(); input.current?.focus(); setOpen(true)
      }
    }
    const onClick = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick) }
  }, [])

  const choose = (p) => { setPlace(p); setQ(''); setResults([]); setOpen(false); input.current?.blur() }

  const locate = () => {
    if (!navigator.geolocation) { setError('Your browser does not support location access.'); setStatus('error'); return }
    setStatus('loading')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { selectPoint(coords.latitude, coords.longitude, 'My location'); setQ(''); setResults([]); setOpen(false); setStatus('idle'); input.current?.blur() },
      (err) => { setError(err.code === 1 ? 'Location permission was denied.' : 'Could not get your location.'); setStatus('error') },
      { timeout: 10000 }
    )
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { setOpen(false); return }
    if (!searching || results.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]) }
  }

  const saved_ = isSaved(place)
  return (
    <div ref={box} className="relative flex w-full max-w-xl items-center gap-2">
      <div className="relative flex-1">
        <label htmlFor="global-search" className="sr-only">Search for a place</label>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          id="global-search" ref={input} value={q} autoComplete="off" spellCheck="false"
          role="combobox" aria-expanded={open} aria-controls="search-listbox" aria-autocomplete="list"
          aria-activedescendant={active >= 0 && searching ? `opt-${active}` : undefined}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
          placeholder="Search any city, town or region…"
          className="w-full rounded-xl border border-navy-600 bg-navy-800 py-2.5 pl-9 pr-16 text-sm text-white placeholder:text-slate-500"
        />
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {status === 'loading' && <Loader2 size={16} className="animate-spin text-slate-400" aria-label="Searching" />}
          {q ? (
            <button type="button" onClick={() => { setQ(''); input.current?.focus() }} aria-label="Clear search" className="rounded p-1 text-slate-400 hover:text-white"><X size={14} /></button>
          ) : (
            <kbd className="hidden rounded border border-navy-600 px-1.5 py-0.5 text-[10px] text-slate-500 sm:block">Ctrl K</kbd>
          )}
        </div>

        {open && (
          <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-navy-600 bg-navy-800 shadow-card">
            {searching ? (
              <ul id="search-listbox" role="listbox" aria-label="Search results">
                {results.map((p, i) => (
                  <Row key={`${p.id ?? ''}-${p.latitude}-${p.longitude}`} id={`opt-${i}`} place={p} query={term} active={i === active} onChoose={choose} onHover={() => setActive(i)} />
                ))}
                {status === 'loading' && results.length === 0 && <li className="px-3 py-3 text-sm text-slate-400">Searching…</li>}
                {status === 'error' && <li role="alert" className="px-3 py-3 text-sm text-red-300">{error}</li>}
                {status === 'done' && results.length === 0 && (
                  <li className="px-3 py-3 text-sm text-slate-400">No places found for “{term}”. Check the spelling, or try a nearby larger town.</li>
                )}
              </ul>
            ) : (
              <div>
                <button type="button" onClick={locate} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-cyan-300 hover:bg-navy-700">
                  <LocateFixed size={16} aria-hidden="true" /> Use my current location
                </button>
                {status === 'error' && <p role="alert" className="px-3 pb-2 text-xs text-red-300">{error}</p>}
                {saved.length > 0 && (
                  <section aria-label="Saved places">
                    <h3 className="flex items-center gap-1 px-3 pt-2 text-[11px] font-medium uppercase tracking-wide text-slate-500"><Star size={11} /> Saved</h3>
                    <ul>{saved.map((p) => <Row key={`s-${p.latitude}-${p.longitude}`} place={p} query="" active={false} onChoose={choose} onHover={() => {}} />)}</ul>
                  </section>
                )}
                {recent.length > 0 && (
                  <section aria-label="Recent searches">
                    <div className="flex items-center justify-between px-3 pt-2">
                      <h3 className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-500"><Clock size={11} /> Recent</h3>
                      <button type="button" onClick={clearRecent} className="text-[11px] text-slate-500 hover:text-slate-300">Clear</button>
                    </div>
                    <ul>{recent.map((p) => <Row key={`r-${p.latitude}-${p.longitude}`} place={p} query="" active={false} onChoose={choose} onHover={() => {}} />)}</ul>
                  </section>
                )}
                <p className="px-3 py-2 text-xs text-slate-500">Searches cities, towns and regions worldwide (not street addresses).</p>
              </div>
            )}
          </div>
        )}
      </div>
      <button type="button" onClick={() => toggleSaved(place)} aria-pressed={saved_} aria-label={saved_ ? `Remove ${place.name} from saved places` : `Save ${place.name}`}
        title={saved_ ? 'Remove from saved places' : 'Save this place'}
        className={`rounded-xl border border-navy-600 bg-navy-800 p-2.5 hover:bg-navy-700 ${saved_ ? 'text-amber-300' : 'text-slate-400'}`}>
        <Star size={16} fill={saved_ ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}
