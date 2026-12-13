import { useUnits } from '../context/UnitsContext.jsx'
import { tempColor } from '../services/colors.js'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

// The line is coloured by the temperature scale: warm values glow orange/red, cool values blue.
export default function TemperatureChart({ time, values }) {
  const { toTemp, unitLabel } = useUnits()
  const data = time.map((t, i) => ({
    label: new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }),
    temp: toTemp(values[i]),
  }))
  const real = values.filter((v) => v != null)
  const hi = real.length ? Math.max(...real) : 0
  const lo = real.length ? Math.min(...real) : 0
  const stops = Array.from({ length: 6 }, (_, i) => ({ offset: `${(i / 5) * 100}%`, color: tempColor(hi - ((hi - lo) * i) / 5) }))
  return (
    <div className="h-64 w-full" role="img" aria-label="Hourly temperature chart">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="tempStroke" x1="0" y1="0" x2="0" y2="1">
              {stops.map((s) => <stop key={s.offset} offset={s.offset} stopColor={s.color} />)}
            </linearGradient>
            <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tempColor(hi)} stopOpacity={0.32} />
              <stop offset="100%" stopColor={tempColor(lo)} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#26345a" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 11 }} interval={5} />
          <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit="°" domain={['dataMin - 2', 'dataMax + 2']} />
          <Tooltip contentStyle={{ background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }} formatter={(v) => [`${Number(v).toFixed(1)} ${unitLabel}`, 'Temperature']} />
          <Area type="monotone" dataKey="temp" stroke="url(#tempStroke)" strokeWidth={2.5} fill="url(#tempFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
