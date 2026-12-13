export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-navy-700 ${className}`} aria-hidden="true" />
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading weather" className="space-y-6">
      <Skeleton className="h-40" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <Skeleton className="h-72" />
    </div>
  )
}
