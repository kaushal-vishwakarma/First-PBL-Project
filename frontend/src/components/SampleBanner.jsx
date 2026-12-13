import { FlaskConical } from 'lucide-react'
import { USE_SAMPLE } from '../services/api.js'

export default function SampleBanner() {
  if (!USE_SAMPLE) return null
  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
      <FlaskConical size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        <strong>Sample data mode.</strong> Every number on screen is generated for UI testing only.
        It is not real weather. Real data is connected in the backend steps.
      </p>
    </div>
  )
}
