export default function Card({ title, right, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-navy-700 bg-navy-800 p-5 shadow-card ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-slate-100">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
