import { Hammer } from 'lucide-react'

export default function ComingSoon({ title }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-navy-600 p-16 text-center">
      <Hammer className="mb-3 text-slate-500" aria-hidden="true" />
      <h1 className="text-lg font-semibold text-white">{title}</h1>
      <p className="mt-1 text-sm text-slate-400">This page is built in the next frontend stage.</p>
    </div>
  )
}
