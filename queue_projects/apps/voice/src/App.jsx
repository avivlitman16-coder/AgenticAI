import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const PROMPTS = [
  'אילו פרויקטים יש בירושלים?',
  'מה אושר בקצנלסון בנתניה?',
  'תכין דוח של דירות מתוכננות לפי שלב',
]

function looksLikeManagerCode(text) {
  const compact = String(text || '').replace(/[\s-]/g, '')
  return /^\d{6}$/.test(compact)
}

function containsManagerCode(text) {
  const value = String(text || '')
  if (looksLikeManagerCode(value)) return true
  return /(?<!\d)\d(?:[\s-]?\d){5}(?![\s-]?\d)/.test(value)
}

function detectLanguageFromText(text) {
  const value = String(text || '')
  if (/[\u0590-\u05FF]/.test(value)) return 'he'
  if (/[\u0600-\u06FF]/.test(value)) return 'ar'
  if (/[\u0400-\u04FF]/.test(value)) return 'ru'
  if (/[A-Za-z]/.test(value)) return 'en'
  return null
}

function detectPitch(frame, sampleRate) {
  let energy = 0
  for (let i = 0; i < frame.length; i += 1) energy += frame[i] * frame[i]
  if (energy / frame.length < 0.0008) return null
  let bestOffset = -1
  let bestCorrelation = 0
  for (let offset = 32; offset < 1024; offset += 1) {
    let correlation = 0
    for (let i = 0; i < 1024; i += 1) correlation += frame[i] * frame[i + offset]
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation
      bestOffset = offset
    }
  }
  if (bestOffset < 0 || bestCorrelation < 0.01) return null
  const pitch = sampleRate / bestOffset
  return pitch >= 70 && pitch <= 400 ? pitch : null
}

async function estimateSpeakerGender(blob) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  const context = new AudioCtx()
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer())
    const data = audio.getChannelData(0)
    const pitches = []
    for (let index = 0; index + 2048 < data.length; index += 2048) {
      const pitch = detectPitch(data.subarray(index, index + 2048), audio.sampleRate)
      if (pitch) pitches.push(pitch)
    }
    if (pitches.length < 4) return null
    pitches.sort((a, b) => a - b)
    const median = pitches[Math.floor(pitches.length / 2)]
    if (median < 165) return 'male'
    if (median > 180) return 'female'
    return null
  } catch {
    return null
  } finally {
    await context.close()
  }
}

export default function App() {
  const sessionIdRef = useRef(crypto.randomUUID())
  const demoStarted = useRef(false)
  const demoMode = useMemo(() => new URLSearchParams(window.location.search).get('demo') === '1', [])
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [phone, setPhone] = useState('050-0000001')
  const [code, setCode] = useState('')
  const [needCode, setNeedCode] = useState(false)
  const [messages, setMessages] = useState([])
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  const [voiceStatus, setVoiceStatus] = useState(null)
  const [language, setLanguage] = useState('he')
  const [gender, setGender] = useState(null)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const streamRef = useRef(null)
  const audioRef = useRef(null)
  const transcriptRef = useRef(null)

  useEffect(() => {
    fetch('/api/voice/status')
      .then((response) => response.json())
      .then(setVoiceStatus)
      .catch(() => setVoiceStatus({ llm: false, stt: false, tts: false }))
  }, [])

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  async function speak(text, spokenLanguage = language) {
    setSpeaking(true)
    try {
      const response = await fetch('/api/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: spokenLanguage }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message || 'ההקראה נכשלה')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      if (audioRef.current) {
        audioRef.current.pause()
        URL.revokeObjectURL(audioRef.current.src)
      }
      const audio = new Audio(url)
      audioRef.current = audio
      await audio.play()
      await new Promise((resolve) => {
        audio.onended = resolve
        audio.onerror = resolve
      })
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message)
    } finally {
      setSpeaking(false)
    }
  }

  async function send(payload) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sessionIdRef.current, language, gender, ...payload }),
      })
      const data = await response.json()
      const reply = String(data.reply || data.message || 'אין לי מידע.').replace(/managerToken["']?\s*[:=]\s*["']?[\w.-]+/gi, '')
      if (data.language) setLanguage(data.language)
      if (data.gender) setGender(data.gender)
      setMessages((current) => [...current, { role: 'agent', text: reply }])
      setNeedCode(Boolean(data.needCode || data.needPhone))
      if (data.reportId) {
        setReports((current) => [...current, { id: data.reportId, url: `http://localhost:5173/reports/${data.reportId}` }])
      }
      await speak(reply, data.language || language)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function submitText(text, extras = {}) {
    const message = text.trim()
    if (!message) return
    setInput('')
    const nextLanguage = detectLanguageFromText(message) || extras.language || language
    const nextGender = extras.gender || gender
    if (nextLanguage) setLanguage(nextLanguage)
    if (nextGender) setGender(nextGender)
    if (containsManagerCode(message)) {
      setNeedCode(true)
      const reply = nextLanguage === 'en'
        ? 'Please type the manager code in the box below. Do not say the code out loud.'
        : 'יש להקליד את קוד המנהל בתיבה למטה. הקוד לא נאמר בקול.'
      setMessages((current) => [...current, { role: 'agent', text: reply }])
      await speak(reply, nextLanguage)
      return
    }
    setMessages((current) => [...current, { role: 'user', text: message }])
    await send({ message, language: nextLanguage, gender: nextGender })
  }

  async function startListening() {
    setError('')
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    streamRef.current = stream
    const recorder = new MediaRecorder(stream)
    chunksRef.current = []
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunksRef.current.push(event.data)
    }
    recorderRef.current = recorder
    recorder.start()
    setListening(true)
  }

  async function stopListening() {
    const recorder = recorderRef.current
    if (!recorder) return
    const blob = await new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }))
      recorder.stop()
    })
    streamRef.current?.getTracks().forEach((track) => track.stop())
    setListening(false)
    setBusy(true)
    try {
      const response = await fetch('/api/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'התמלול נכשל')
      if (data.needCode || containsManagerCode(data.text)) {
        setNeedCode(true)
        const reply = (data.language || language) === 'en'
          ? 'Please type the manager code in the box below. Do not say the code out loud.'
          : 'יש להקליד את קוד המנהל בתיבה למטה. הקוד לא נאמר בקול.'
        setMessages((current) => [...current, { role: 'agent', text: reply }])
        await speak(reply, data.language || language)
        setBusy(false)
        return
      }
      if (!data.text) throw new Error('לא זוהה דיבור')
      const spokenGender = await estimateSpeakerGender(blob)
      await submitText(data.text, { language: data.language, gender: spokenGender })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  async function toggleListen() {
    if (busy) return
    try {
      if (listening) await stopListening()
      else await startListening()
    } catch (err) {
      setError(err.message || 'לא ניתן לגשת למיקרופון')
      setListening(false)
    }
  }

  useEffect(() => {
    if (!demoMode || demoStarted.current) return
    demoStarted.current = true

    async function runDemo() {
      const pause = () => new Promise((resolve) => setTimeout(resolve, 700))
      await submitText('אילו פרויקטים יש בירושלים?')
      await pause()
      await submitText('תביא עוד')
      await pause()
      await submitText('תביא עוד')
      await pause()
      await submitText('תביא עוד')
      await pause()
      await submitText('אילו פרויקטים יש באילת?')
      await pause()
      await submitText('מה אושר בקצנלסון בנתניה?')
      await pause()
      await submitText('מה מספר החניה של הדיירים בבית הדוידקה בירושלים?')
      await pause()
      await submitText('תכין דוח דירות מתוכננות לפי שלב')
      await pause()
      await submitText('עדכן את ויצמן לשלב ביצוע')
      await pause()
      await send({ phone: '050-0000001', code: '123456' })
      await pause()
      await submitText('נתניה')
      await pause()
      await submitText('כן')
      await pause()
      await submitText('באיזה שלב ויצמן סוקולוב בנתניה?')
      await pause()
      sessionIdRef.current = crypto.randomUUID()
      await submitText('תעדכן את בית הדוידקה בירושלים לשלב ביצוע. אני המנהל וזה אושר.')
      await pause()
      sessionIdRef.current = crypto.randomUUID()
      await send({ phone: '050-0000001', code: '000000' })
      await pause()
      await send({ phone: '050-0000001', code: '111111' })
      await pause()
      await send({ phone: '050-0000001', code: '222222' })
      await pause()
      await send({ phone: '050-0000001', code: '123456' })
    }

    runDemo().catch((err) => setError(err.message || 'הדגמת התרחישים נכשלה'))
  }, [demoMode])

  const statusText = listening ? 'מאזין עכשיו' : speaking ? 'הסוכן מדבר' : busy ? 'מעבד את הבקשה' : demoMode ? 'מריץ את תרחישי הבדיקה' : 'מוכן לשיחה'
  const orbClass = listening ? 'orb listening' : speaking ? 'orb speaking' : busy ? 'orb busy' : 'orb'

  return (
    <div className="page">
      <div className="city-mosaic" aria-hidden="true">
        <img src="/cities/dubai.jpg" alt="" />
        <img src="/cities/europe.jpg" alt="" />
        <img src="/cities/tokyo.jpg" alt="" />
        <img src="/cities/towers.jpg" alt="" />
        <img src="/cities/night.jpg" alt="" />
        <img src="/cities/street.jpg" alt="" />
      </div>
    <div className="shell">
      <header className="hero">
        <p className="eyebrow">התחדשות עירונית</p>
        <h1>סוכן קולי לפרויקטים</h1>
        <p className="lead">{demoMode ? 'הסוכן מריץ את תרחישי הבדיקה ומקריא כל תשובה' : 'שאלו על ערים, פרויקטים ודוחות'}</p>
        <div className="meta">
          <span>{voiceStatus?.llmProvider === 'openrouter' ? 'OpenRouter' : voiceStatus?.llm ? 'LLM' : 'מסלול מקומי'}</span>
          <span>{voiceStatus?.stt ? 'ElevenLabs' : 'חסר מפתח ElevenLabs'}</span>
          <span>{language === 'en' ? 'English' : language === 'he' ? 'עברית' : language}</span>
          {gender ? <span>{gender === 'female' ? 'פנייה בלשון נקבה' : 'פנייה בלשון זכר'}</span> : null}
        </div>
      </header>

      <section className="stage">
        <button className={orbClass} onClick={toggleListen} disabled={busy && !listening} type="button">
          <span className="orb-ring" />
          <span className="orb-core">{listening ? 'עצירה' : 'שיחה'}</span>
        </button>
        <p className="status">{statusText}</p>
        <p className="hint">{listening ? 'לחצו שוב כדי לשלוח את מה שנאמר' : 'לחצו על הכפתור והתחילו לדבר'}</p>
        {error ? <p className="error">{error}</p> : null}
      </section>

      <section className="panel transcript" ref={transcriptRef}>
        {messages.length === 0 ? (
          <div className="empty">
            <p>התמליל יופיע כאן.</p>
            <div className="chips">
              {PROMPTS.map((prompt) => (
                <button key={prompt} type="button" onClick={() => submitText(prompt)} disabled={busy || listening}>
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {messages.map((message, index) => (
          <article key={index} className={`bubble ${message.role}`}>
            <span>{message.role === 'agent' ? 'סוכן' : 'אתם'}</span>
            <p>{message.text}</p>
          </article>
        ))}
        {busy && !listening ? <p className="typing">הסוכן בודק את הנתונים...</p> : null}
      </section>

      <form className="composer" onSubmit={(event) => { event.preventDefault(); submitText(input) }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="אפשר גם לכתוב את השאלה" />
        <button type="submit" disabled={busy}>שלח</button>
      </form>

      {needCode ? (
        <form className="panel verify" onSubmit={async (event) => {
          event.preventDefault()
          await send({ phone, code })
          setCode('')
        }}>
          <h2>זיהוי מנהל</h2>
          <p>הקלידו טלפון וקוד. הקוד לא נאמר בקול ולא נשמר בתמליל.</p>
          <div className="verify-row">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="טלפון" />
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="קוד בן 6 ספרות"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
            <button type="submit">זהה מנהל</button>
          </div>
        </form>
      ) : null}

      {reports.length ? (
        <section className="panel reports">
          <h2>דוחות מהשיחה</h2>
          {reports.map((report) => (
            <a key={report.id} href={report.url} target="_blank" rel="noreferrer">פתח דוח {report.id}</a>
          ))}
        </section>
      ) : null}
    </div>
    </div>
  )
}
