import { useEffect, useState } from 'react'
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet'
import MarkerClusterGroup from 'react-leaflet-cluster'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import { api, getToken, getUser, PERMISSION_DENIED, setSession, setToken, STAGES, stageLabel } from './api'
import './App.css'

const STAGE_COLORS = {
  start: '#ffffff',
  planning: '#2f86d6',
  execution: '#d33a0a',
  completed: '#14202b',
}

function markerIcon(stage, approximate) {
  return L.divIcon({
    className: 'stage-marker',
    html: `<span style="background:${STAGE_COLORS[stage]};border:${approximate ? '2px dashed' : '2px solid'} #14202b"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}

function Login({ onLogin }) {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('phone')
  const [error, setError] = useState('')

  function requestCode(event) {
    event.preventDefault()
    setError('')
    if (!phone.trim()) {
      setError('יש להזין מספר טלפון')
      return
    }
    setStep('code')
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, code }),
      })
      setSession(data.token, data.manager)
      onLogin(data.manager)
    } catch (err) {
      setError(err.message)
    }
  }

  async function enterAsGuest() {
    setError('')
    try {
      const data = await api('/api/auth/guest', { method: 'POST' })
      setSession(data.token, data.manager)
      onLogin(data.manager)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="login-page">
      <div className="login-mosaic" aria-hidden="true">
        <img src="/login/dubai.jpg" alt="" />
        <img src="/login/europe.jpg" alt="" />
        <img src="/login/tokyo.jpg" alt="" />
        <img src="/login/towers.jpg" alt="" />
        <img src="/login/night.jpg" alt="" />
        <img src="/login/street.jpg" alt="" />
      </div>
      <form className="login-card" onSubmit={step === 'phone' ? requestCode : submit}>
        <p className="login-kicker">ניהול פרויקטי התחדשות</p>
        <h1>כניסת מנהל</h1>
        {step === 'phone' ? (
          <>
            <p className="login-lead">הכנס מספר טלפון לקבלת קוד לאימות</p>
            <label>טלפון
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="050-0000000"
              />
            </label>
            {error ? <p className="error">{error}</p> : null}
            <button className="primary" type="submit">קבלת קוד</button>
          </>
        ) : (
          <>
            <p className="login-lead">הכנס את קוד האימות עבור המספר {phone}</p>
            <label>קוד אימות
              <input
                type="password"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
              />
            </label>
            {error ? <p className="error">{error}</p> : null}
            <button className="primary" type="submit">התחברות</button>
            <button className="login-back" type="button" onClick={() => { setStep('phone'); setCode(''); setError('') }}>
              שינוי מספר טלפון
            </button>
          </>
        )}
        <button className="login-guest" type="button" onClick={enterAsGuest}>כניסה כמשתמש רגיל</button>
      </form>
    </div>
  )
}

function PublicReport({ id }) {
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch(`/api/reports/${id}`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'הדוח לא נמצא')
        setReport(data)
      })
      .catch((err) => setError(err.message))
  }, [id])
  if (error) return <div className="page"><p className="error">{error}</p></div>
  if (!report) return <div className="page"><p>טוען דוח...</p></div>
  return (
    <div className="page">
      <ReportView report={report} />
    </div>
  )
}

function ReportView({ report }) {
  const max = Math.max(...report.rows.map((row) => row.value), 1)
  return (
    <div className="card">
      <h2>דוח {report.params.metric} לפי {report.params.groupBy}</h2>
      <p className="muted">מזהה: {report.id}</p>
      <table>
        <thead><tr><th>קבוצה</th><th>ערך</th></tr></thead>
        <tbody>
          {report.rows.map((row) => (
            <tr key={row.key}><td>{stageLabel(row.key) || row.key}</td><td>{row.value.toLocaleString('he-IL')}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="bars" style={{ marginTop: 16 }}>
        {report.rows.map((row) => (
          <div className="bar" key={row.key}>
            <span>{stageLabel(row.key) || row.key}</span>
            <u style={{ width: `${(row.value / max) * 100}%` }} />
            <b>{row.value.toLocaleString('he-IL')}</b>
          </div>
        ))}
      </div>
      {report.missingCount ? <p>ב-{report.missingCount} פרויקטים חסר נתון, והם לא נכללו בסכום.</p> : null}
    </div>
  )
}

const NO_PERMISSION_HOVER = 'אין הרשאה לביצוע פעולה'

function DeniedAction({ denied, children }) {
  if (!denied) return children
  return (
    <span className="denied-action" title={NO_PERMISSION_HOVER}>
      {children}
    </span>
  )
}

function StageButtons({ project, onUpdated, canUpdate }) {
  const [error, setError] = useState('')
  async function change(to) {
    setError('')
    if (!canUpdate) return
    try {
      const updated = await api(`/api/projects/${project.id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ from: project.stage, to }),
      })
      onUpdated(updated)
    } catch (err) {
      if (err.status === 409) {
        setError(`השלב כבר השתנה. המצב העדכני: ${stageLabel(err.payload.project?.stage)}`)
        onUpdated(err.payload.project)
      } else if (err.status === 403) {
        window.alert(err.message || PERMISSION_DENIED)
      } else {
        setError(err.message)
      }
    }
  }
  return (
    <div>
      <div className="filters">
        {STAGES.filter((stage) => stage.id !== project.stage).map((stage) => (
          <DeniedAction key={stage.id} denied={!canUpdate}>
            <button
              className="ghost"
              type="button"
              disabled={!canUpdate}
              title={!canUpdate ? NO_PERMISSION_HOVER : undefined}
              onClick={() => change(stage.id)}
            >
              העבר ל{stage.label}
            </button>
          </DeniedAction>
        ))}
      </div>
      {error ? <p className="error">{error}</p> : null}
    </div>
  )
}

export default function App() {
  const reportMatch = window.location.pathname.match(/^\/reports\/([^/]+)$/)
  const [manager, setManager] = useState(null)
  const [view, setView] = useState('map')
  const [projects, setProjects] = useState([])
  const [cities, setCities] = useState([])
  const [city, setCity] = useState('')
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [selected, setSelected] = useState(null)
  const [reports, setReports] = useState([])
  const [reportForm, setReportForm] = useState({ metric: 'unitsPlanned', groupBy: 'stage' })
  const [activeReport, setActiveReport] = useState(null)

  async function loadProjects() {
    const params = new URLSearchParams()
    if (city) params.set('city', city)
    if (stage) params.set('stage', stage)
    if (q) params.set('q', q)
    const data = await api(`/api/projects?${params}`)
    setProjects(data.items)
  }

  useEffect(() => {
    if (reportMatch || !getToken()) return
    const stored = getUser()
    if (stored) {
      setManager(stored)
      return
    }
    api('/api/auth/me')
      .then((data) => {
        setSession(getToken(), data.user)
        setManager(data.user)
      })
      .catch(() => {
        setToken(null)
        setManager(null)
      })
  }, [reportMatch])

  useEffect(() => {
    if (!manager || reportMatch) return
    api('/api/projects').then((data) => {
      setCities([...new Set(data.items.map((project) => project.city))].sort())
    }).catch(() => {})
  }, [manager, reportMatch])

  useEffect(() => {
    if (!manager || reportMatch) return undefined
    loadProjects().catch(() => {
      setToken(null)
      setManager(null)
    })
    const timer = setInterval(() => {
      loadProjects().catch(() => {})
      if (selectedId) api(`/api/projects/${selectedId}`).then(setSelected).catch(() => {})
    }, 4000)
    return () => clearInterval(timer)
  }, [manager, city, stage, q, selectedId, reportMatch])

  useEffect(() => {
    if (!selectedId) {
      setSelected(null)
      return
    }
    api(`/api/projects/${selectedId}`).then(setSelected).catch(() => setSelected(null))
  }, [selectedId])

  useEffect(() => {
    if (view === 'reports' && manager) {
      api('/api/reports').then(setReports).catch(() => setReports([]))
    }
  }, [view, manager])

  if (reportMatch) return <PublicReport id={reportMatch[1]} />
  if (!manager) return <Login onLogin={setManager} />

  return (
    <div className="shell">
      <header className="topbar">
        <strong>ניהול פרויקטי התחדשות</strong>
        <nav>
          <button className={view === 'map' ? 'active' : ''} onClick={() => setView('map')}>מפה ורשימה</button>
          <button className={view === 'reports' ? 'active' : ''} onClick={() => setView('reports')}>דוחות</button>
          <button onClick={() => { setToken(null); setManager(null) }}>יציאה</button>
        </nav>
      </header>

      {view === 'map' ? (
        <div className="page">
          <div className="card filters">
            <label>עיר
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                <option value="">כל הערים</option>
                {cities.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label>שלב
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">כל השלבים</option>
                {STAGES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label>חיפוש
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="שם, עיר או תוכנית" />
            </label>
            <div className="legend">
              {STAGES.map((item) => (
                <span key={item.id}><i className={`dot s-${item.id}`} />{item.label}</span>
              ))}
              <span className="muted">מסגרת מקווקוות = מיקום מקורב למרכז העיר</span>
            </div>
          </div>

          <div className="layout">
            <div className="card map">
              <MapContainer center={[31.8, 34.9]} zoom={8} style={{ height: '100%', width: '100%' }}>
                <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <MarkerClusterGroup chunkedLoading>
                  {projects.filter((project) => project.lat && project.lng).map((project) => (
                    <Marker
                      key={`${project.id}-${project.stage}`}
                      position={[project.lat, project.lng]}
                      icon={markerIcon(project.stage, project.locationPrecision === 'city')}
                      eventHandlers={{ click: () => setSelectedId(project.id) }}
                    >
                      <Popup>
                        <b>{project.name}</b><br />
                        {project.city}<br />
                        {stageLabel(project.stage)}
                        {project.locationPrecision === 'city' ? <><br />מיקום מקורב</> : null}
                      </Popup>
                    </Marker>
                  ))}
                </MarkerClusterGroup>
              </MapContainer>
            </div>
            <div className="card">
              <h2>{selected ? selected.name : `רשימה (${projects.length})`}</h2>
              {selected ? (
                <div className="history">
                  <p>{selected.city} · {selected.track} · {stageLabel(selected.stage)}</p>
                  <p>דירות מתוכננות: {selected.unitsPlanned ?? 'חסר נתון'}</p>
                  <p className="muted">סטטוס שדווח במקור: {selected.reportedStatus}</p>
                  <StageButtons
                    project={selected}
                    canUpdate={manager.role === 'manager'}
                    onUpdated={(project) => { setSelected(project); loadProjects() }}
                  />
                  <h3>אירועים</h3>
                  {(selected.timeline || []).map((event) => <p key={`${event.date}-${event.event}`}>{event.date}: {event.event}</p>)}
                  <h3>הערות</h3>
                  {(selected.notes || []).map((note) => <p key={note}>{note}</p>)}
                  <h3>בעלי תפקידים</h3>
                  {(selected.roles || []).map((role, index) => <p key={`${role.role}-${index}`}>{role.role}: {role.name}</p>)}
                  <h3>היסטוריית שלבים</h3>
                  {(selected.history || []).map((row) => (
                    <p key={row.id}>{new Date(row.changedAt).toLocaleString('he-IL')} · {row.managerName} · {stageLabel(row.fromStage)} → {stageLabel(row.toStage)} · {row.channel === 'voice' ? 'קול' : 'מערכת'}</p>
                  ))}
                  <button className="ghost" onClick={() => setSelectedId(null)}>חזרה לרשימה</button>
                </div>
              ) : (
                <div className="list">
                  {projects.map((project) => (
                    <article className="item" key={project.id}>
                      <b>{project.name}</b>
                      <span className="muted">{project.city} · {stageLabel(project.stage)} · {project.unitsPlanned ?? 'חסר נתון'} דירות</span>
                      <button className="ghost" onClick={() => setSelectedId(project.id)}>פרטים ועדכון</button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="page">
          <form className="card filters" onSubmit={async (event) => {
            event.preventDefault()
            if (manager.role !== 'manager') return
            try {
              const report = await api('/api/reports', { method: 'POST', body: JSON.stringify(reportForm) })
              setActiveReport(report)
              setReports(await api('/api/reports'))
            } catch (err) {
              if (err.status === 403) window.alert(err.message || PERMISSION_DENIED)
              else window.alert(err.message)
            }
          }}>
            <label>מדד
              <select value={reportForm.metric} onChange={(e) => setReportForm({ ...reportForm, metric: e.target.value })}>
                <option value="projectCount">מספר פרויקטים</option>
                <option value="unitsExisting">דירות קיימות</option>
                <option value="unitsPlanned">דירות מתוכננות</option>
              </select>
            </label>
            <label>קיבוץ
              <select value={reportForm.groupBy} onChange={(e) => setReportForm({ ...reportForm, groupBy: e.target.value })}>
                <option value="stage">שלב</option>
                <option value="city">עיר</option>
                <option value="track">מסלול</option>
              </select>
            </label>
            <DeniedAction denied={manager.role !== 'manager'}>
              <button
                className="primary"
                type="submit"
                disabled={manager.role !== 'manager'}
                title={manager.role !== 'manager' ? NO_PERMISSION_HOVER : undefined}
              >
                הפק דוח
              </button>
            </DeniedAction>
          </form>
          {activeReport ? <ReportView report={activeReport} /> : null}
          <div className="card">
            <h2>דוחות שמורים</h2>
            {reports.map((report) => (
              <p key={report.id}>
                <button className="ghost" onClick={() => setActiveReport(report)}>{report.params.metric} / {report.params.groupBy}</button>
                {' '}
                <a href={`/reports/${report.id}`} target="_blank" rel="noreferrer">קישור ציבורי</a>
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
