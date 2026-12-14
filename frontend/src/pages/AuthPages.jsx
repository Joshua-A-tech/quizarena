import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import api from '../api'
import { Alert, PageTitle, Shell, buttonClass, errorText, inputClass, secondaryButtonClass } from '../components/ui'

export function Register() {
  const [form, setForm] = useState({
    name: '',
    slug: '',
    contact_email: '',
    owner_name: '',
    owner_email: '',
    password: '',
  })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const r = await api.post('/organizations/register', form)
      setMessage(`Organization registered (${r.data.organization_id}). Status: ${r.data.status}. Await platform approval.`)
      setForm({ name: '', slug: '', contact_email: '', owner_name: '', owner_email: '', password: '' })
    } catch (err) {
      setError(errorText(err, 'Registration failed'))
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <PageTitle title="Create your organization" subtitle="Register your workspace on QuizArena." />
        <form onSubmit={submit} className="space-y-3">
          {[
            ['name', 'Organization name'],
            ['slug', 'Workspace slug (lowercase, e.g. my-school)'],
            ['contact_email', 'Organization email'],
            ['owner_name', 'Owner full name'],
            ['owner_email', 'Owner email'],
            ['password', 'Password (min 10 characters)'],
          ].map(([name, label]) => (
            <input
              key={name}
              required
              name={name}
              type={name === 'password' ? 'password' : name.includes('email') ? 'email' : 'text'}
              minLength={name === 'password' ? 10 : undefined}
              placeholder={label}
              value={form[name]}
              onChange={update}
              className={inputClass}
            />
          ))}
          <button className={`w-full ${buttonClass}`}>Register organization</button>
        </form>
        <Alert error={error} message={message} />
      </div>
    </Shell>
  )
}

export function Login({ platform = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [resetMode, setResetMode] = useState(false)
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const navigate = useNavigate()

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const r = await api.post(platform ? '/auth/platform/login' : '/auth/login', { email, password })
      localStorage.setItem('qa_token', r.data.access_token)
      if (r.data.refresh_token) {
        localStorage.setItem('qa_refresh_token', r.data.refresh_token)
      }
      localStorage.setItem('qa_role', platform ? 'platform' : 'organization')
      if (!platform && Array.isArray(r.data.organizations) && r.data.organizations.length > 0) {
        const active = r.data.organizations.find((o) => o.status === 'active') || r.data.organizations[0]
        localStorage.setItem('qa_org_id', active.id)
      }
      navigate(platform ? '/platform' : '/workspace')
    } catch (err) {
      setError(errorText(err, 'Login failed'))
    }
  }

  const requestReset = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const r = await api.post('/auth/password-reset/request', { email })
      if (r.data.reset_token) setResetToken(r.data.reset_token)
      setMessage(r.data.message)
    } catch (err) {
      setError(errorText(err, 'Could not request reset'))
    }
  }

  const confirmReset = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const r = await api.post('/auth/password-reset/confirm', { token: resetToken, new_password: newPassword })
      setMessage(r.data.message)
      setResetMode(false)
      setNewPassword('')
      setResetToken('')
    } catch (err) {
      setError(errorText(err, 'Could not reset password'))
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <PageTitle title={platform ? 'Platform administrator' : resetMode ? 'Reset password' : 'Organization login'} />
        {!resetMode ? (
          <form onSubmit={submit} className="space-y-3">
            <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            <input type="password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            <button className={`w-full ${buttonClass}`}>
              <LogIn className="mr-2 inline" size={17} /> Sign in
            </button>
            {!platform && (
              <button type="button" onClick={() => setResetMode(true)} className={`w-full ${secondaryButtonClass}`}>
                Forgot password?
              </button>
            )}
          </form>
        ) : (
          <div className="space-y-4">
            <form onSubmit={requestReset} className="space-y-3">
              <input type="email" required placeholder="Account email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              <button className={`w-full ${secondaryButtonClass}`}>Request reset token</button>
            </form>
            <form onSubmit={confirmReset} className="space-y-3 border-t border-slate-800 pt-4">
              <input required placeholder="Reset token" value={resetToken} onChange={(e) => setResetToken(e.target.value)} className={inputClass} />
              <input type="password" required minLength={10} placeholder="New password (min 10 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />
              <button className={`w-full ${buttonClass}`}>Confirm password reset</button>
              <button type="button" onClick={() => setResetMode(false)} className={`w-full ${secondaryButtonClass}`}>
                Back to sign in
              </button>
            </form>
          </div>
        )}
        <Alert error={error} message={message} />
      </div>
    </Shell>
  )
}
