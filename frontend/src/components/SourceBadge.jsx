export default function SourceBadge({ children, tone = 'api' }) {
  const styles =
    tone === 'ml'
      ? 'bg-violet-500/10 text-violet-300 ring-violet-500/30'
      : 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30'
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${styles}`}>
      {children}
    </span>
  )
}
