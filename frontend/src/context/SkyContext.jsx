import { createContext, useContext, useMemo, useState } from 'react'
import { SKIES } from '../services/colors.js'

// The "sky" (colour mood) of the current place: set by pages that know the weather,
// read by the layout to tint the page background.
const Ctx = createContext(null)

export function SkyProvider({ children }) {
  const [sky, setSky] = useState({ key: 'default', ...SKIES.default })
  const value = useMemo(() => ({ sky, setSky }), [sky])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSky() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useSky must be used inside SkyProvider')
  return ctx
}
