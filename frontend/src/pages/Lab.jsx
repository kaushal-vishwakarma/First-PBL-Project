import { useEffect, useState } from 'react'
import { FlaskConical, Info } from 'lucide-react'
import Card from '../components/Card.jsx'
import SourceBadge from '../components/SourceBadge.jsx'
import { Skeleton } from '../components/Skeleton.jsx'
import ErrorState from '../components/ErrorState.jsx'
import { LineCard } from '../charts/SimpleCharts.jsx'
import { usePlace, placeSubtitle } from '../context/PlaceContext.jsx'
import { createPrediction, getBacktest, getModelInfo, getSummary } from '../services/api.js'

const dash = (v) => (v == null ? '—' : v)
const f2 = (v, unit = '') => (v == null ? '—' : `${v.toFixed(2)}${unit}`)
const nice = (s) => (s ? s.replaceAll('_', ' ') : s)

function Field({ label, value }) {
  return (
    <div className="rounded-xl border border-navy-700 bg-navy-900 p-3">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-slate-200">{dash(value)}</p>
    </div>
  )
}

export default function Lab() {
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [places, setPlaces] = useState([])
  const { place: searched } = usePlace()
  const [placeId, setPlaceId] = useState('current')
  const [pred, setPred] = useState({ loading: false, error: null, data: null })
  const [bt, setBt] = useState({ loading: false, error: null, data: null })

  useEffect(() => {
    getModelInfo().then(setInfo).catch(() => setInfo({ trained: false })).finally(() => setLoading(false))
    getSummary()
      .then((s) => {
        const list = (s?.locations || []).filter((l) => l.records > 0)
        setPlaces(list)
      })
      .catch(() => setPlaces([]))
  }, [])

  // 'current' = the place chosen in the global search bar; otherwise a city from the stored dataset
  const near = (a, b) => Math.abs(a.latitude - b.latitude) < 0.05 && Math.abs(a.longitude - b.longitude) < 0.05
  const storedMatch = places.find((p) => near(p, searched))
  const place = placeId === 'current' ? searched : places.find((p) => String(p.id) === placeId)
  const backtestId = placeId === 'current' ? storedMatch?.id : placeId

  useEffect(() => {
    if (info?.trained !== true) return
    let alive = true
    setPred({ loading: false, error: null, data: null })
    if (!backtestId) { setBt({ loading: false, error: null, data: null }); return }
    setBt({ loading: true, error: null, data: null })
    getBacktest(backtestId)
      .then((data) => alive && setBt({ loading: false, error: null, data }))
      .catch((e) => alive && setBt({ loading: false, error: e.message, data: null }))
    return () => { alive = false }
  }, [info, backtestId, searched])

  const generate = async () => {
    if (!place) return
    setPred({ loading: true, error: null, data: null })
    try {
      const data = await createPrediction({ latitude: place.latitude, longitude: place.longitude, name: place.name, country: place.country })
      setPred({ loading: false, error: null, data })
    } catch (e) {
      setPred({ loading: false, error: e.message, data: null })
    }
  }

  const trained = info?.trained === true
  const m = info?.metrics || {}

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">ML Prediction Lab</h1>
          <p className="text-sm text-slate-400">Predictions from WeatherCast AI's own trained model, separate from the external forecast.</p>
        </div>
        <SourceBadge tone="ml">WeatherCast ML model</SourceBadge>
      </div>

      {loading ? <Skeleton className="h-24" /> : !trained && (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-sm text-violet-100">
          <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p>
            <strong>No trained model is available yet.</strong> Predictions are disabled until a model has been trained
            and evaluated on held-out data (Step 6). No predictions or accuracy figures are shown, so nothing here is made up.
          </p>
        </div>
      )}

      <Card title="Generate a prediction">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="loc" className="mb-1 block text-xs text-slate-400">Place (any searched place, or a city with stored data)</label>
            <select id="loc" disabled={!trained} value={placeId} onChange={(e) => setPlaceId(e.target.value)}
              className="w-full rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm disabled:opacity-50">
              {!trained ? <option>Available after training</option> : <>
                <option value="current">Searched place: {searched.name}{placeSubtitle(searched) ? ` (${placeSubtitle(searched)})` : ''}</option>
                {places.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.country} (stored data)</option>)}
              </>}
            </select>
          </div>
          <div>
            <label htmlFor="tgt" className="mb-1 block text-xs text-slate-400">Target</label>
            <select id="tgt" disabled className="w-full rounded-xl border border-navy-600 bg-navy-800 px-3 py-2 text-sm disabled:opacity-50"><option>Next-day maximum temperature (°C)</option></select>
          </div>
          <div className="flex items-end">
            <button onClick={generate} disabled={!trained || !place || pred.loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/15 px-3 py-2 text-sm text-cyan-300 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40">
              <FlaskConical size={14} aria-hidden="true" /> {pred.loading ? 'Predicting…' : 'Generate prediction'}
            </button>
          </div>
        </div>
        {pred.error && <div className="mt-4"><ErrorState message={pred.error} onRetry={generate} /></div>}
        {pred.data && (
          <div className="mt-5 rounded-2xl border border-violet-500/30 bg-violet-500/5 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-400">{pred.data.location.name} · {pred.data.description}</p>
                <p className="mt-1 text-5xl font-semibold text-white">{pred.data.value.toFixed(1)}<span className="ml-1 text-xl text-slate-400">{pred.data.unit}</span></p>
                <p className="mt-2 text-sm text-slate-300">Prediction for <strong>{pred.data.target_date}</strong> using observations up to {pred.data.as_of_date}</p>
              </div>
              <SourceBadge tone="ml">WeatherCast ML model · {nice(pred.data.model_name)} · {pred.data.model_version}</SourceBadge>
            </div>
            <p className="mt-3 text-sm text-slate-400">
              Typical error on held-out test data: about ±{pred.data.expected_error_mae_c.toFixed(2)} °C (average, not a guarantee). Generated {new Date(pred.data.created_at).toLocaleString()}.
            </p>
            {pred.data.interval && (
              <p className="mt-2 text-sm text-slate-300">
                Likely range: <strong className="text-white">{pred.data.interval.low.toFixed(1)} to {pred.data.interval.high.toFixed(1)} °C</strong> ({Math.round(pred.data.interval.level * 100)}% prediction range
                {pred.data.interval.test_coverage != null && `; on held-out test days the real value fell inside such a range ${Math.round(pred.data.interval.test_coverage * 100)}% of the time`}).
              </p>
            )}
            {pred.data.provider_forecast_tmax_c != null && (
              <p className="mt-2 text-sm text-slate-400">
                For comparison, the external provider forecasts a maximum of {pred.data.provider_forecast_tmax_c.toFixed(1)} °C for the same day <SourceBadge>Open-Meteo forecast</SourceBadge>
              </p>
            )}
            {pred.data.outside_training_region && (
              <p role="alert" className="mt-2 text-sm text-amber-300">
                This place is about {pred.data.distance_to_training_km} km from the nearest city the model was trained on ({pred.data.nearest_training_city}).
                The model only saw five Indian cities, so predictions this far away are much less reliable.
              </p>
            )}
            {!pred.data.beats_baseline && <p className="mt-2 text-sm text-amber-300">This model did not beat the simple baseline on the test period. Use with caution.</p>}
            <details className="mt-3 text-sm text-slate-400">
              <summary className="cursor-pointer text-slate-300">Model inputs used</summary>
              <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {Object.entries(pred.data.inputs).map(([k, v]) => (<div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className="text-slate-200">{v}</dd></div>))}
              </dl>
            </details>
          </div>
        )}
      </Card>

      <Card title="Actual vs predicted (held-out test period)" right={trained && <SourceBadge tone="ml">WeatherCast ML model</SourceBadge>}>
        {!trained && (
          <div className="grid h-52 place-items-center rounded-xl border border-dashed border-navy-600 text-center text-sm text-slate-500">
            This chart will show real held-out observations next to model predictions once the model is evaluated.
          </div>
        )}
        {trained && bt.loading && <Skeleton className="h-60" />}
        {trained && bt.error && <ErrorState message={bt.error} />}
        {trained && bt.data && bt.data.n > 0 && (
          <>
            <LineCard unit="°" label="Actual versus predicted maximum temperature"
              data={bt.data.series.map((r) => ({ label: r.date, actual: r.actual, predicted: r.predicted, baseline: r.baseline }))}
              series={[{ key: 'actual', name: 'Actual (observed)', color: '#e2e8f0' }, { key: 'predicted', name: 'ML model', color: '#a78bfa' }, { key: 'baseline', name: 'Baseline (tomorrow = today)', color: '#475569' }]} />
            <div className="mt-3 grid gap-3 sm:grid-cols-3 text-sm text-slate-300">
              <p>{bt.data.location.name}: model MAE <strong>{bt.data.model.mae.toFixed(2)} °C</strong>, RMSE {bt.data.model.rmse.toFixed(2)} °C</p>
              <p>Baseline MAE {bt.data.baseline.mae.toFixed(2)} °C</p>
              <p>{bt.data.n} days · {bt.data.period[0]} to {bt.data.period[1]}</p>
            </div>
            <p className="mt-2 text-xs text-slate-500">{bt.data.note}{!bt.data.in_training_data && ' This city was not part of the training data.'}</p>
          </>
        )}
        {trained && !backtestId && <p className="text-sm text-slate-500">No stored history for {place?.name}, so no backtest chart is available. Backtests exist only for cities in the downloaded dataset; you can still generate a prediction above.</p>}
        {trained && bt.data && bt.data.n === 0 && <p className="text-sm text-slate-500">No stored observations cover the test period for this city.</p>}
      </Card>

      <Card title="Model card">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Model" value={info?.model_name} />
          <Field label="Version" value={info?.version} />
          <Field label="Target" value={info?.target} />
          <Field label="Horizon" value={info?.horizon} />
          <Field label="Training range" value={info?.train_range} />
          <Field label="Test range" value={info?.test_range} />
          <Field label="MAE (test)" value={m.mae != null ? `${m.mae.toFixed(2)} °C` : null} />
          <Field label="RMSE (test)" value={m.rmse != null ? `${m.rmse.toFixed(2)} °C` : null} />
          <Field label="R² (test)" value={m.r2 != null ? m.r2.toFixed(3) : null} />
          <Field label="Validation range" value={info?.validation_range} />
          <Field label="Trained at" value={info?.trained_at ? new Date(info.trained_at).toLocaleString() : null} />
          <Field label="Test rows" value={info?.n_test} />
          <Field label="Range coverage (test)" value={info?.interval?.test_coverage != null ? `${Math.round(info.interval.test_coverage * 100)}% (target ${Math.round(info.interval.level * 100)}%)` : null} />
        </div>
      </Card>

      {trained && info.beats_baseline === false && (
        <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <strong>Warning:</strong> on the held-out test period this model did not beat the simple "tomorrow = today" baseline.
          Treat its predictions with extra caution.
        </div>
      )}

      {trained && info.comparison && (
        <Card title="Model comparison (all values from held-out data)">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="px-2 py-2">Model</th><th className="px-2 py-2">Val MAE</th><th className="px-2 py-2">Val RMSE</th><th className="px-2 py-2">Test MAE</th><th className="px-2 py-2">Test RMSE</th><th className="px-2 py-2">Test R²</th></tr>
              </thead>
              <tbody className="divide-y divide-navy-700">
                {info.comparison.map((c) => (
                  <tr key={c.model} className={c.model === info.model_name ? 'text-cyan-200' : 'text-slate-400'}>
                    <td className="px-2 py-2 capitalize">{nice(c.model)}{c.model === info.model_name ? ' (selected)' : ''}</td>
                    <td className="px-2 py-2">{f2(c.validation.mae, ' °C')}</td><td className="px-2 py-2">{f2(c.validation.rmse, ' °C')}</td>
                    <td className="px-2 py-2">{f2(c.test.mae, ' °C')}</td><td className="px-2 py-2">{f2(c.test.rmse, ' °C')}</td>
                    <td className="px-2 py-2">{c.test.r2 != null ? c.test.r2.toFixed(3) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">The model is selected by validation MAE only. The test period is scored once and never used for selection.</p>
        </Card>
      )}

      <Card title="Limitations">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-400">
          <li>The planned model predicts only the next day's maximum temperature; it is not a long-range forecast.</li>
          <li>It is a small statistical model trained on limited historical data and will be less accurate than operational weather models.</li>
          <li>Training data and recent inputs come from different Open-Meteo products, which adds some error.</li>
          <li>Accuracy shown here will always be measured on later, unseen data, never on training data.</li>
        </ul>
      </Card>
    </div>
  )
}
