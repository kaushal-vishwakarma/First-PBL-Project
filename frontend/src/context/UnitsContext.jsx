import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const Ctx = createContext(null)

export function UnitsProvider({ children }) {
  const [unit, setUnitState] = useState(() => {
    try { return localStorage.getItem('wc.unit') === 'F' ? 'F' : 'C' } catch { return 'C' }
  })
  const setUnit = useCallback((u) => {
    setUnitState(u)
    try { localStorage.setItem('wc.unit', u) } catch { /* ignore */ }
  }, [])
  const toTemp = useCallback((c) => (c == null ? null : unit === 'F' ? (c * 9) / 5 + 32 : c), [unit])
  const value = useMemo(() => ({
    unit, setUnit, toTemp, unitLabel: `°${unit}`,
    fmtTemp: (c, d = 0) => (c == null ? '—' : `${toTemp(c).toFixed(d)}°`),
  }), [unit, setUnit, toTemp])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useUnits() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useUnits must be used inside UnitsProvider')
  return ctx
}
