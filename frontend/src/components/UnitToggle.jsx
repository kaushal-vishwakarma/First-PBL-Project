import { useUnits } from '../context/UnitsContext.jsx'

export default function UnitToggle() {
  const { unit, setUnit } = useUnits()
  return (
    <div role="group" aria-label="Temperature unit" className="inline-flex rounded-xl border border-navy-600 bg-navy-800 p-0.5 text-sm">
      {['C', 'F'].map((u) => (
        <button key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}
          className={`rounded-lg px-3 py-1.5 ${unit === u ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:text-white'}`}>
          °{u}
        </button>
      ))}
    </div>
  )
}
