const TOKEN_KEY = 'queue_admin_token'
const USER_KEY = 'queue_admin_user'

export const PERMISSION_DENIED = 'אין לך הרשאה לבצע פעולה זו'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null')
  } catch {
    return null
  }
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  }
}

export function setSession(token, user) {
  setToken(token)
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
  else localStorage.removeItem(USER_KEY)
}

export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(path, { ...options, headers })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.message || 'הבקשה נכשלה')
    error.status = response.status
    error.payload = data
    throw error
  }
  return data
}

export const STAGES = [
  { id: 'start', label: 'התחלה' },
  { id: 'planning', label: 'תכנון' },
  { id: 'execution', label: 'ביצוע' },
  { id: 'completed', label: 'הושלם' },
]

export function stageLabel(stage) {
  return STAGES.find((item) => item.id === stage)?.label || stage
}
