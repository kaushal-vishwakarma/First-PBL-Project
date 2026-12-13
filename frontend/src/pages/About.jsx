import { useEffect, useState } from 'react'
import Card from '../components/Card.jsx'
import { getModelInfo, getSummary } from '../services/api.js'

const Row = ({ k, v }) => (
  <div className="flex flex-col gap-1 border-b border-navy-700 py-2 text-sm last:border-0 sm:flex-row sm:gap-6">
    <dt className="w-56 shrink-0 text-slate-500">{k}</dt>
    <dd className="text-slate-200">{v}</dd>
  </div>
)

export default function About() {
  const [summary, setSummary] = useState(null)
  const [info, setInfo] = useState(null)
  useEffect(() => {
    getSummary().then(setSummary).catch(() => setSummary(null))
    getModelInfo().then(setInfo).catch(() => setInfo(null))
  }, [])
  const trained = info?.trained === true
  const has = summary && summary.total_records > 0
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Dataset & Model Information</h1>
        <p className="text-sm text-slate-400">
          Items marked <em>pending</em> are filled from real data once the dataset is downloaded and the model is trained.
          Methodology below describes the design, not results.
        </p>
      </div>

      <Card title="Data source & attribution">
        <dl>
          <Row k="Provider" v={<>Weather data by <a className="text-cyan-300 underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a></>} />
          <Row k="Services used" v="Geocoding API, Forecast API, Historical Weather API (hourly values aggregated to daily by our backend)" />
          <Row k="Licence & terms" v="Open-Meteo weather data is CC BY 4.0 (attribution required). The free API is for non-commercial use, limited to 600 calls/minute, 5,000/hour and 10,000/day (checked against open-meteo.com/en/pricing on 10 Oct 2026). Location search uses GeoNames data." />
          <Row k="Dataset date range" v={has ? `${summary.first_date} to ${summary.last_date}` : 'Pending (run the history download first)'} />
          <Row k="Stored daily records" v={has ? `${summary.total_records} across ${summary.locations.length} cities` : 'Pending'} />
          <Row k="Missing-value days" v={has ? summary.locations.map((l) => `${l.name}: ${l.days_missing}`).join(' · ') : 'Pending'} />
          <Row k="Air quality" v="Open-Meteo Air Quality API (CAMS): US AQI and pollutant concentrations. Contains modified Copernicus Atmosphere Monitoring Service information." />
          <Row k="Variables" v="Max / min / mean temperature, humidity, precipitation, wind speed, surface pressure" />
        </dl>
      </Card>

      <Card title="Preprocessing & feature engineering (planned)">
        <dl>
          <Row k="Cleaning" v="Timestamp parsing, duplicate removal, unit checks, range validation, outlier inspection" />
          <Row k="Missing values" v="Short gaps handled explicitly and logged; no silent filling of long gaps" />
          <Row k="Features" v="Lagged tmax/tmin (1, 2, 3, 7 days), 3- and 7-day rolling means, humidity, precipitation, wind, pressure, sin/cos of day of year" />
          <Row k="Leakage control" v="Only information available on day t is used to predict day t+1; rolling windows never include the future" />
        </dl>
      </Card>

      <Card title="Training & evaluation (planned)">
        <dl>
          <Row k="Target" v="Next-day maximum temperature (°C)" />
          <Row k="Split" v={trained ? `Train ${info.train_range} (${info.n_train} rows) · Validation ${info.validation_range} (${info.n_validation}) · Test ${info.test_range} (${info.n_test})` : 'Chronological train / validation / test. No shuffling. Exact dates: pending'} />
          <Row k="Models compared" v="Persistence baseline, Linear Regression, Random Forest, Gradient Boosting (HistGradientBoostingRegressor)" />
          <Row k="Metrics" v={trained ? `Test period: MAE ${info.metrics.mae.toFixed(2)} °C · RMSE ${info.metrics.rmse.toFixed(2)} °C · R² ${info.metrics.r2?.toFixed(3)} (selected model: ${info.model_name.replaceAll('_', ' ')}). Baseline MAE ${info.baseline_metrics.mae.toFixed(2)} °C.` : 'MAE, RMSE, R² on held-out test data. Values: pending (computed, never typed in)'} />
          <Row k="Model training date" v={trained ? new Date(info.trained_at).toLocaleString() : 'Pending'} />
        </dl>
      </Card>

      <Card title="Known limitations">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-400">
          <li>Our model is a small statistical model and is not a replacement for operational forecasts.</li>
          <li>Archive data and recent forecast-API inputs come from different sources, adding some error.</li>
          <li>Predictions cover one day ahead only and are validated on a limited set of cities.</li>
        </ul>
      </Card>
    </div>
  )
}
