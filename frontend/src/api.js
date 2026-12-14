import axios from 'axios'

const configuredApiBase = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL
if (import.meta.env.PROD && (!configuredApiBase || !configuredApiBase.startsWith('https://'))) {
  throw new Error('Production requires VITE_API_BASE_URL to be an HTTPS URL')
}
const normalizedApiBase = configuredApiBase || 'http://localhost:8000'
const baseURL = normalizedApiBase.replace(/\/+$/, '').endsWith('/api/v1')
  ? normalizedApiBase.replace(/\/+$/, '')
  : `${normalizedApiBase.replace(/\/+$/, '')}/api/v1`
const api = axios.create({ baseURL })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('qa_token')
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshingPromise = null

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const url = original?.url || ''
    const isAuthCall =
      url.includes('/auth/login') ||
      url.includes('/auth/platform/login') ||
      url.includes('/auth/refresh')

    if (error.response?.status === 401 && !original?._retry && !isAuthCall) {
      const refreshToken = localStorage.getItem('qa_refresh_token')
      if (refreshToken) {
        original._retry = true
        try {
          if (!refreshingPromise) {
            refreshingPromise = axios
              .post(`${baseURL}/auth/refresh`, { refresh_token: refreshToken })
              .finally(() => {
                refreshingPromise = null
              })
          }
          const res = await refreshingPromise
          localStorage.setItem('qa_token', res.data.access_token)
          localStorage.setItem('qa_refresh_token', res.data.refresh_token)
          original.headers.Authorization = `Bearer ${res.data.access_token}`
          return api(original)
        } catch {
          localStorage.removeItem('qa_token')
          localStorage.removeItem('qa_refresh_token')
          localStorage.removeItem('qa_role')
        }
      }
    }
    return Promise.reject(error)
  }
)

export function wsUrlForSession(sessionId, params = {}) {
  const parsed = new URL(baseURL)
  const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
  const qs = new URLSearchParams(params).toString()
  return `${protocol}//${parsed.host}/ws/v1/sessions/${sessionId}${qs ? `?${qs}` : ''}`
}

export default api
