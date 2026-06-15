import { useState, useMemo, useEffect, useRef } from 'react'
import {
  AreaChart, Area,
  LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine,
  ResponsiveContainer,
} from 'recharts'
import './App.css'

// ─── Formatters ───────────────────────────────────────────────────────────────

const fmt = (value) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value)

const fmtThousands = (raw) => {
  if (raw === '' || raw === undefined) return ''
  const digits = String(raw).replace(/\D/g, '')
  return digits === '' ? '' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Number(digits))
}

const parseNum = (formatted) =>
  formatted.replace(/\./g, '').replace(/,/g, '').replace(/\s/g, '')

const fmtAxis = (v) =>
  v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M`
  : v >= 1_000   ? `$${(v / 1_000).toFixed(0)}K`
  : `$${v}`

// ─── Tooltip ─────────────────────────────────────────────────────────────────

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null
  return (
    <div className="tooltip">
      <p className="tooltip-label">Año {label}</p>
      {payload.map((e) => (
        <p key={e.dataKey} style={{ color: e.color }}>{e.name}: {fmt(e.value)}</p>
      ))}
    </div>
  )
}

// ─── Calculations ─────────────────────────────────────────────────────────────

function buildProjectionData(principal, monthly, rate, years) {
  const mr = rate / 100 / 12
  let balance = principal, contributed = principal
  const data = [{ year: 0, balance: Math.round(balance), aportado: Math.round(contributed), intereses: 0 }]
  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      balance = balance * (1 + mr) + monthly
      contributed += monthly
    }
    data.push({ year: y, balance: Math.round(balance), aportado: Math.round(contributed), intereses: Math.round(balance - contributed) })
  }
  return data
}

function calcGoal(target, rate, years, existing) {
  const mr = rate / 100 / 12, n = years * 12, gf = Math.pow(1 + mr, n)
  const monthlyOnly   = mr === 0 ? target / n : (target * mr) / (gf - 1)
  const capitalOnly   = target / gf
  const gap           = target - existing * gf
  const monthlyWithCapital = existing <= 0 ? null : gap <= 0 ? 0 : mr === 0 ? gap / n : (gap * mr) / (gf - 1)

  let balA = 0, balB = existing
  const chart = [{ year: 0, sinCapital: 0, conCapital: existing > 0 ? Math.round(existing) : null }]
  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      balA = balA * (1 + mr) + monthlyOnly
      if (existing > 0 && monthlyWithCapital !== null)
        balB = balB * (1 + mr) + (monthlyWithCapital > 0 ? monthlyWithCapital : 0)
    }
    chart.push({ year: y, sinCapital: Math.round(balA), conCapital: existing > 0 ? Math.round(balB) : null })
  }
  return { monthlyOnly, capitalOnly, monthlyWithCapital, chart }
}

function calcRenta(capital, rate, years) {
  const mr = rate / 100 / 12
  const ingresoMensual = capital * mr
  const ingresoAnual   = capital * rate / 100

  // Chart: reinvirtiendo (compuesto) vs retirando intereses (capital plano)
  let balReinvirt = capital, acum = 0
  const chart = [{ year: 0, reinvirtiendo: Math.round(capital), retirando: Math.round(capital), acumulado: 0 }]
  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      balReinvirt = balReinvirt * (1 + mr)
      acum += ingresoMensual
    }
    chart.push({ year: y, reinvirtiendo: Math.round(balReinvirt), retirando: Math.round(capital), acumulado: Math.round(acum) })
  }

  // Comparación de tasas: 50% → 150% de la tasa ingresada
  const rateTable = [0.5, 0.75, 1.0, 1.25, 1.5].map((mult) => ({
    tasa: rate * mult,
    mensual: Math.round(capital * (rate * mult) / 100 / 12),
    anual:   Math.round(capital * (rate * mult) / 100),
    isBase:  mult === 1.0,
  }))

  return { ingresoMensual, ingresoAnual, chart, rateTable }
}

// ─── useLoading hook ─────────────────────────────────────────────────────────

function useLoading(deps, delay = 420) {
  const [loading, setLoading] = useState(false)
  const isFirst = useRef(true)

  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return }
    setLoading(true)
    const t = setTimeout(() => setLoading(false), delay)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return loading
}

// ─── Skeleton components ──────────────────────────────────────────────────────

function Sk({ w = '100%', h = 16, radius = 6, mb = 0 }) {
  return <div className="skeleton" style={{ width: w, height: h, borderRadius: radius, marginBottom: mb }} />
}

function SkeletonResults({ count = 4, className = '' }) {
  return (
    <section className={`results-grid ${className}`} style={{ marginBottom: '1.25rem' }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="result-card" style={{ gap: '0.75rem' }}>
          <Sk w="55%" h={11} />
          <Sk w="80%" h={28} radius={8} />
        </div>
      ))}
    </section>
  )
}

function SkeletonChart() {
  return (
    <section className="card chart-card" style={{ marginBottom: '1.25rem' }}>
      <Sk w={180} h={14} mb={24} />
      <Sk w="100%" h={300} radius={10} />
    </section>
  )
}

function SkeletonTable({ rows = 6 }) {
  return (
    <section className="card">
      <Sk w={140} h={14} mb={20} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Sk w="100%" h={32} radius={4} mb={4} />
        {Array.from({ length: rows }).map((_, i) => (
          <Sk key={i} w="100%" h={40} radius={4} />
        ))}
      </div>
    </section>
  )
}

function SkeletonBanner() {
  return (
    <div className="goal-banner" style={{ marginBottom: '1.25rem' }}>
      <Sk w={70} h={11} />
      <Sk w={200} h={28} radius={8} />
      <Sk w={80} h={11} />
    </div>
  )
}

// ─── Shared input component ───────────────────────────────────────────────────

function Field({ label, prefix, suffix, value, onChange, placeholder, type = 'text', step, hint }) {
  return (
    <div className="input-group">
      <label>{label}</label>
      <div className="input-wrapper">
        {prefix && <span className="input-prefix">{prefix}</span>}
        <input
          type={type}
          inputMode={type === 'text' ? 'numeric' : undefined}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          step={step}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'proyeccion', label: 'Proyección' },
  { id: 'objetivo',   label: 'Calculá tu objetivo' },
  { id: 'renta',      label: 'Renta mensual' },
]

export default function App() {
  const [mode, setMode] = useState('proyeccion')

  // Proyección
  const [capital, setCapital]   = useState('')
  const [mensual, setMensual]   = useState('')
  const [tasa,    setTasa]      = useState('')
  const [anios,   setAnios]     = useState('')

  // Objetivo
  const [objetivo,    setObjetivo]    = useState('')
  const [tasaObj,     setTasaObj]     = useState('')
  const [aniosObj,    setAniosObj]    = useState('')
  const [capitalObj,  setCapitalObj]  = useState('')

  // Renta
  const [capitalRenta,  setCapitalRenta]  = useState('')
  const [tasaRenta,     setTasaRenta]     = useState('')
  const [rentaDeseada,  setRentaDeseada]  = useState('')

  // ── Proyección ───────────────────────────────────────────────────────────────
  const projData = useMemo(() => {
    const p = parseFloat(parseNum(capital)) || 0
    const m = parseFloat(parseNum(mensual)) || 0
    const r = parseFloat(tasa)  || 0
    const y = parseInt(anios)   || 0
    if (y <= 0 || y > 100) return []
    return buildProjectionData(p, m, r, y)
  }, [capital, mensual, tasa, anios])

  const projLast       = projData[projData.length - 1]
  const projAportado   = projLast?.aportado  ?? 0
  const projIntereses  = projLast?.intereses ?? 0
  const projFinal      = projLast?.balance   ?? 0

  // ── Objetivo ─────────────────────────────────────────────────────────────────
  const goalResults = useMemo(() => {
    const target   = parseFloat(parseNum(objetivo))   || 0
    const rate     = parseFloat(tasaObj)              || 0
    const years    = parseInt(aniosObj)               || 0
    const existing = parseFloat(parseNum(capitalObj)) || 0
    if (!target || !rate || !years || years > 100) return null
    return { ...calcGoal(target, rate, years, existing), target, years, existing }
  }, [objetivo, tasaObj, aniosObj, capitalObj])

  // ── Renta ────────────────────────────────────────────────────────────────────
  const rentaResults = useMemo(() => {
    const cap     = parseFloat(parseNum(capitalRenta)) || 0
    const rate    = parseFloat(tasaRenta)              || 0
    const years   = 20
    const deseada = parseFloat(parseNum(rentaDeseada)) || 0
    if (!cap || !rate) return null
    const base = calcRenta(cap, rate, Math.min(years, 50))
    const capitalParaRenta = deseada > 0 ? Math.round(deseada / (rate / 100 / 12)) : null
    return { ...base, capitalParaRenta, deseada, cap }
  }, [capitalRenta, tasaRenta, rentaDeseada])

  // ── Loading ───────────────────────────────────────────────────────────────────
  const projLoading  = useLoading([capital, mensual, tasa, anios])
  const goalLoading  = useLoading([objetivo, tasaObj, aniosObj, capitalObj])
  const rentaLoading = useLoading([capitalRenta, tasaRenta, rentaDeseada])

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="app">
      <header className="header">
        <h1>Calculadora de Interés Compuesto</h1>
        <p>Visualizá el crecimiento de tu inversión a lo largo del tiempo</p>
      </header>

      <nav className="mode-tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab-btn ${mode === t.id ? 'active' : ''}`} onClick={() => setMode(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="main">

        {/* ══════════════════════ PROYECCIÓN ══════════════════════ */}
        {mode === 'proyeccion' && (
          <div className="layout">
            <aside className="layout-left">
              <section className="card inputs-card">
                <h2>Parámetros</h2>
                <div className="inputs-grid">
                  <Field label="Capital inicial"      prefix="$"    placeholder="100.000" value={fmtThousands(capital)} onChange={(e) => setCapital(parseNum(e.target.value))} />
                  <Field label="Inversión mensual"    prefix="$"    placeholder="10.000"  value={fmtThousands(mensual)} onChange={(e) => setMensual(parseNum(e.target.value))} />
                  <Field label="Tasa de interés anual" suffix="%"   placeholder="12"      value={tasa}  onChange={(e) => setTasa(e.target.value)}  type="number" step="0.1" />
                  <Field label="Cantidad de años"      suffix="años" placeholder="10"     value={anios} onChange={(e) => setAnios(e.target.value)} type="number" />
                </div>
              </section>
            </aside>

            <div className="layout-right">
              {projLoading && (
                <>
                  <SkeletonResults count={4} />
                  <SkeletonChart />
                  <SkeletonTable />
                </>
              )}
              {!projLoading && projData.length <= 1 && (
                <EmptyState icon="📈" text="Ingresá los parámetros para ver la proyección de tu inversión." />
              )}
              {!projLoading && projData.length > 1 && (
                <>
                  <section className="results-grid">
                    <div className="result-card">
                      <span className="result-label">Capital final</span>
                      <span className="result-value highlight">{fmt(projFinal)}</span>
                    </div>
                    <div className="result-card">
                      <span className="result-label">Total aportado</span>
                      <span className="result-value">{fmt(projAportado)}</span>
                    </div>
                    <div className="result-card">
                      <span className="result-label">Intereses ganados</span>
                      <span className="result-value accent">{fmt(projIntereses)}</span>
                    </div>
                    <div className="result-card">
                      <span className="result-label">Rentabilidad</span>
                      <span className="result-value accent">
                        {projAportado > 0 ? ((projIntereses / projAportado) * 100).toFixed(1) : '0'}%
                      </span>
                    </div>
                  </section>

                  <section className="card chart-card">
                    <h2>Evolución del capital</h2>
                    <ResponsiveContainer width="100%" height={320}>
                      <AreaChart data={projData} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gBal"  x1="0" y1="0" x2="0" y2="1"><stop offset="5%"  stopColor="#6366f1" stopOpacity={0.4}/><stop offset="95%" stopColor="#6366f1" stopOpacity={0}/></linearGradient>
                          <linearGradient id="gAport" x1="0" y1="0" x2="0" y2="1"><stop offset="5%"  stopColor="#22d3ee" stopOpacity={0.3}/><stop offset="95%" stopColor="#22d3ee" stopOpacity={0}/></linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="year" stroke="#64748b" tickFormatter={(v) => `Año ${v}`} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                        <YAxis stroke="#64748b" tickFormatter={fmtAxis} tick={{ fill: '#94a3b8', fontSize: 12 }} width={72} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend wrapperStyle={{ color: '#94a3b8', paddingTop: '16px' }} formatter={(v) => v === 'balance' ? 'Capital total' : 'Total aportado'} />
                        <Area type="monotone" dataKey="aportado" stroke="#22d3ee" strokeWidth={2} fill="url(#gAport)" name="aportado" />
                        <Area type="monotone" dataKey="balance"  stroke="#6366f1" strokeWidth={2} fill="url(#gBal)"   name="balance" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </section>

                  <section className="card">
                    <h2>Detalle por año</h2>
                    <div className="table-wrapper">
                      <table>
                        <thead><tr><th>Año</th><th>Capital total</th><th>Total aportado</th><th>Intereses</th><th>Rentabilidad</th></tr></thead>
                        <tbody>
                          {projData.map((row) => (
                            <tr key={row.year}>
                              <td>{row.year}</td>
                              <td>{fmt(row.balance)}</td>
                              <td>{fmt(row.aportado)}</td>
                              <td className="accent">{fmt(row.intereses)}</td>
                              <td className="accent">{row.aportado > 0 ? ((row.intereses / row.aportado) * 100).toFixed(1) : '0'}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════ OBJETIVO ══════════════════════ */}
        {mode === 'objetivo' && (
          <div className="layout">
            <aside className="layout-left">
              <section className="card inputs-card">
                <h2>¿Cuánto querés tener?</h2>
                <div className="inputs-grid">
                  <Field label="Capital objetivo"     prefix="$"    placeholder="10.000.000" value={fmtThousands(objetivo)} onChange={(e) => setObjetivo(parseNum(e.target.value))} />
                  <Field label="Tasa de interés anual" suffix="%"   placeholder="12"         value={tasaObj}  onChange={(e) => setTasaObj(e.target.value)}  type="number" step="0.1" />
                  <Field label="Plazo"                 suffix="años" placeholder="10"        value={aniosObj} onChange={(e) => setAniosObj(e.target.value)} type="number" />
                </div>
                <div className="section-divider"><span>Opcional</span></div>
                <div className="inputs-grid">
                  <Field
                    label="Capital inicial disponible" prefix="$" placeholder="500.000"
                    value={fmtThousands(capitalObj)} onChange={(e) => setCapitalObj(parseNum(e.target.value))}
                    hint="Si ya tenés capital, calculamos cuánto menos aportás por mes."
                  />
                </div>
              </section>
            </aside>

            <div className="layout-right">
              {goalLoading && (
                <>
                  <SkeletonBanner />
                  <SkeletonResults count={2} />
                  <SkeletonChart />
                </>
              )}
              {!goalLoading && (goalResults ? (
                <>
                  <div className="goal-banner">
                    <span className="goal-banner-label">Objetivo</span>
                    <span className="goal-banner-value">{fmt(goalResults.target)}</span>
                    <span className="goal-banner-meta">en {goalResults.years} años</span>
                  </div>

                  <section className="results-grid">
                    <div className="result-card scenario-card">
                      <span className="scenario-badge">Solo mensual</span>
                      <span className="result-label">Aportación mensual necesaria</span>
                      <span className="result-value highlight">{fmt(Math.round(goalResults.monthlyOnly))}</span>
                      <span className="scenario-note">Sin capital inicial</span>
                    </div>
                    <div className="result-card scenario-card">
                      <span className="scenario-badge">Solo capital</span>
                      <span className="result-label">Capital inicial necesario</span>
                      <span className="result-value highlight">{fmt(Math.round(goalResults.capitalOnly))}</span>
                      <span className="scenario-note">Sin aportaciones mensuales</span>
                    </div>
                    {goalResults.existing > 0 && goalResults.monthlyWithCapital !== null && (
                      <div className="result-card scenario-card featured">
                        <span className="scenario-badge badge-accent">Con tu capital</span>
                        <span className="result-label">Aportación mensual necesaria</span>
                        {goalResults.monthlyWithCapital <= 0 ? (
                          <>
                            <span className="result-value accent">$0</span>
                            <span className="scenario-note success">¡Tu capital ya alcanza el objetivo!</span>
                          </>
                        ) : (
                          <>
                            <span className="result-value accent">{fmt(Math.round(goalResults.monthlyWithCapital))}</span>
                            <span className="scenario-note">Ahorrás {fmt(Math.round(goalResults.monthlyOnly - goalResults.monthlyWithCapital))}/mes</span>
                          </>
                        )}
                      </div>
                    )}
                  </section>

                  <section className="card chart-card">
                    <h2>Camino al objetivo</h2>
                    <ResponsiveContainer width="100%" height={320}>
                      <AreaChart data={goalResults.chart} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gGoal1" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6366f1" stopOpacity={0.4}/><stop offset="95%" stopColor="#6366f1" stopOpacity={0}/></linearGradient>
                          <linearGradient id="gGoal2" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3}/><stop offset="95%" stopColor="#22d3ee" stopOpacity={0}/></linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="year" stroke="#64748b" tickFormatter={(v) => `Año ${v}`} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                        <YAxis stroke="#64748b" tickFormatter={fmtAxis} tick={{ fill: '#94a3b8', fontSize: 12 }} width={72} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend wrapperStyle={{ color: '#94a3b8', paddingTop: '16px' }} formatter={(v) => v === 'sinCapital' ? 'Solo mensual' : 'Con capital inicial'} />
                        <ReferenceLine y={goalResults.target} stroke="#f59e0b" strokeDasharray="6 3" label={{ value: 'Objetivo', fill: '#f59e0b', fontSize: 11, position: 'insideTopRight' }} />
                        <Area type="monotone" dataKey="sinCapital" stroke="#6366f1" strokeWidth={2} fill="url(#gGoal1)" name="sinCapital" />
                        {goalResults.existing > 0 && <Area type="monotone" dataKey="conCapital" stroke="#22d3ee" strokeWidth={2} fill="url(#gGoal2)" name="conCapital" />}
                      </AreaChart>
                    </ResponsiveContainer>
                  </section>
                </>
              ) : (
                <EmptyState icon="🎯" text="Ingresá tu capital objetivo, la tasa y el plazo para ver cuánto necesitás invertir." />
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════ RENTA MENSUAL ══════════════════════ */}
        {mode === 'renta' && (
          <div className="layout">
            <aside className="layout-left">
              <section className="card inputs-card">
                <h2>Tu capital</h2>
                <div className="inputs-grid">
                  <Field label="Capital invertido"    prefix="$"    placeholder="1.000.000" value={fmtThousands(capitalRenta)} onChange={(e) => setCapitalRenta(parseNum(e.target.value))} />
                  <Field label="Tasa de interés anual" suffix="%"   placeholder="40"        value={tasaRenta}  onChange={(e) => setTasaRenta(e.target.value)}  type="number" step="0.1" />
                </div>

                <div className="section-divider"><span>Inversa</span></div>
                <div className="inputs-grid">
                  <Field
                    label="Renta mensual deseada" prefix="$" placeholder="200.000"
                    value={fmtThousands(rentaDeseada)} onChange={(e) => setRentaDeseada(parseNum(e.target.value))}
                    hint="¿Cuánto capital necesitás para obtener esa renta?"
                  />
                </div>
              </section>
            </aside>

            <div className="layout-right">
              {rentaLoading && (
                <>
                  <SkeletonResults count={3} className="renta-grid" />
                  <SkeletonChart />
                  <SkeletonTable rows={5} />
                </>
              )}
              {!rentaLoading && (rentaResults ? (
                <>
                  {/* Hero metrics */}
                  <section className="results-grid renta-grid">
                    <div className="result-card renta-hero">
                      <span className="result-label">Ingreso mensual</span>
                      <span className="result-value highlight">{fmt(Math.round(rentaResults.ingresoMensual))}</span>
                      <span className="renta-sub">con {fmt(rentaResults.cap)} al {parseFloat(tasaRenta)}% anual</span>
                    </div>
                    <div className="result-card">
                      <span className="result-label">Ingreso anual</span>
                      <span className="result-value accent">{fmt(Math.round(rentaResults.ingresoAnual))}</span>
                    </div>
                    <div className="result-card">
                      <span className="result-label">Tasa mensual efectiva</span>
                      <span className="result-value">{(parseFloat(tasaRenta) / 12).toFixed(2)}%</span>
                    </div>
                    {rentaResults.capitalParaRenta !== null && (
                      <div className="result-card scenario-card featured">
                        <span className="scenario-badge badge-accent">Inversa</span>
                        <span className="result-label">Capital para {fmt(rentaResults.deseada)}/mes</span>
                        <span className="result-value accent">{fmt(rentaResults.capitalParaRenta)}</span>
                        <span className="scenario-note">
                          {rentaResults.capitalParaRenta <= rentaResults.cap
                            ? '✓ Ya tenés suficiente capital'
                            : `Necesitás ${fmt(rentaResults.capitalParaRenta - rentaResults.cap)} más`}
                        </span>
                      </div>
                    )}
                  </section>

                  {/* Reinvertir vs retirar */}
                  <section className="card chart-card">
                    <div className="chart-header">
                      <h2>Reinvertir vs retirar intereses</h2>
                      <p className="chart-subtitle">Comparación a 20 años con el mismo capital inicial</p>
                    </div>
                    <ResponsiveContainer width="100%" height={320}>
                      <LineChart data={rentaResults.chart} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="year" stroke="#64748b" tickFormatter={(v) => `Año ${v}`} tick={{ fill: '#94a3b8', fontSize: 12 }} />
                        <YAxis stroke="#64748b" tickFormatter={fmtAxis} tick={{ fill: '#94a3b8', fontSize: 12 }} width={72} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend wrapperStyle={{ color: '#94a3b8', paddingTop: '16px' }} formatter={(v) => v === 'reinvirtiendo' ? 'Reinvirtiendo (capital crece)' : v === 'retirando' ? 'Retirando intereses (capital plano)' : 'Intereses retirados acumulados'} />
                        <Line type="monotone" dataKey="reinvirtiendo" stroke="#6366f1" strokeWidth={2.5} dot={false} name="reinvirtiendo" />
                        <Line type="monotone" dataKey="retirando"     stroke="#334155" strokeWidth={2}   dot={false} name="retirando" strokeDasharray="5 3" />
                        <Line type="monotone" dataKey="acumulado"     stroke="#22d3ee" strokeWidth={2}   dot={false} name="acumulado" />
                      </LineChart>
                    </ResponsiveContainer>
                  </section>

                  {/* Comparación de tasas */}
                  <section className="card">
                    <h2>Comparación de escenarios de tasa</h2>
                    <div className="table-wrapper">
                      <table>
                        <thead>
                          <tr>
                            <th>Tasa anual</th>
                            <th>Ingreso mensual</th>
                            <th>Ingreso anual</th>
                            <th>Diferencia vs base</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rentaResults.rateTable.map((row) => (
                            <tr key={row.tasa} className={row.isBase ? 'row-base' : ''}>
                              <td>{row.isBase ? <strong>{row.tasa.toFixed(1)}% ← base</strong> : `${row.tasa.toFixed(1)}%`}</td>
                              <td className={row.isBase ? 'accent' : ''}>{fmt(row.mensual)}</td>
                              <td className={row.isBase ? 'accent' : ''}>{fmt(row.anual)}</td>
                              <td className={row.mensual >= rentaResults.rateTable[2].mensual ? 'success' : 'warn'}>
                                {row.isBase ? '—' : (row.mensual > rentaResults.rateTable[2].mensual ? '+' : '') + fmt(row.mensual - rentaResults.rateTable[2].mensual)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              ) : (
                <EmptyState icon="💰" text="Ingresá tu capital y la tasa de interés para ver cuánto generás por mes." />
              ))}
            </div>
          </div>
        )}

      </main>
    </div>
  )
}

function EmptyState({ icon, text }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <p>{text}</p>
    </div>
  )
}
