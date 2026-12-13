export default function StatCard({ icon: Icon, label, value, unit, hint, accent }) {
  return (
    <div className="rounded-2xl border border-navy-700 bg-navy-800 p-4 shadow-card" style={accent ? { borderTop: `3px solid ${accent}` } : undefined}>
      <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-400">
        {Icon && <Icon size={14} aria-hidden="true" />}
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold text-white" style={accent ? { color: accent } : undefined}>
        {value ?? '—'}
        {value != null && unit && <span className="ml-1 text-sm font-normal text-slate-400">{unit}</span>}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}
