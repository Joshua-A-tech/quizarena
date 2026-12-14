import { Link, useNavigate } from 'react-router-dom'
import { Trophy, LogOut } from 'lucide-react'
import api from '../api'

export const inputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 outline-none focus:border-amber-400'
export const buttonClass =
  'rounded-xl bg-amber-400 px-4 py-2.5 font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50'
export const secondaryButtonClass =
  'rounded-xl border border-slate-700 px-4 py-2.5 font-semibold text-slate-200 disabled:cursor-not-allowed disabled:opacity-50'
export const dangerButtonClass =
  'rounded-xl border border-red-800/70 bg-red-950/40 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-900/40'

export function errorText(error, fallback) {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) return detail[0]?.msg || fallback
  return fallback
}

export function Shell({ children }) {
  const navigate = useNavigate()
  const token = localStorage.getItem('qa_token')
  const role = localStorage.getItem('qa_role')

  const logout = async () => {
    const refreshToken = localStorage.getItem('qa_refresh_token')
    if (refreshToken) {
      try {
        await api.post('/auth/logout', { refresh_token: refreshToken })
      } catch {
        // Ignore network errors during client logout
      }
    }
    localStorage.removeItem('qa_token')
    localStorage.removeItem('qa_refresh_token')
    localStorage.removeItem('qa_role')
    localStorage.removeItem('qa_org_id')
    navigate('/')
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link to="/" className="flex items-center gap-2 text-xl font-black">
            <Trophy className="text-amber-400" /> QuizArena
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm text-slate-300">
            <Link to="/join">Join arena</Link>
            <Link to="/register">Create organization</Link>
            {token ? (
              <>
                {role === 'platform' ? (
                  <Link to="/platform">Platform</Link>
                ) : (
                  <>
                    <Link to="/workspace">Workspace</Link>
                    <Link to="/ai-generator">AI Generator</Link>
                  </>
                )}
                <button onClick={logout} className="flex items-center gap-1">
                  <LogOut size={15} /> Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login">Organization login</Link>
                <Link to="/platform-login">Platform login</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
    </div>
  )
}

export function PageTitle({ title, subtitle, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-black">{title}</h1>
        {subtitle && <p className="mt-2 text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Alert({ error, message }) {
  if (!error && !message) return null
  return (
    <p
      className={`mt-4 rounded-xl px-4 py-3 ${
        error ? 'bg-red-950/60 text-red-300' : 'bg-emerald-950/60 text-emerald-300'
      }`}
    >
      {error || message}
    </p>
  )
}
