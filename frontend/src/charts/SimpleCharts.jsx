import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const tip = { background: '#0b1220', border: '1px solid #26345a', borderRadius: 8 }
const axis = { stroke: '#64748b', tick: { fontSize: 11 } }

export function LineCard({ data, series, unit = '', label = 'Chart' }) {
  return (
    <div className="h-60 w-full" role="img" aria-label={label}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#26345a" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={32} />
          <YAxis {...axis} unit={unit} domain={['auto', 'auto']} />
          <Tooltip contentStyle={tip} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function BarCard({ data, dataKey, name, color = '#38bdf8', unit = '', label = 'Chart' }) {
  return (
    <div className="h-60 w-full" role="img" aria-label={label}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#26345a" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={32} />
          <YAxis {...axis} unit={unit} />
          <Tooltip contentStyle={tip} />
          <Bar dataKey={dataKey} name={name} fill={color} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
