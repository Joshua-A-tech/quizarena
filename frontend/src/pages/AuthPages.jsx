import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import api from '../api'
import {
  Alert,
  Button,
  Card,
  CardBody,
  Field,
  Shell,
  errorText,
  inputClass,
} from '../components/ui'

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
  const [submitting, setSubmitting] = useState(false)

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setSubmitting(true)
    try {
      const r = await api.post('/organizations/register', form)
      setMessage(
        `Organization registered (${r.data.organization_id}). Status: ${r.data.status}. Await platform approval before signing in.`
      )
      setForm({ name: '', slug: '', contact_email: '', owner_name: '', owner_email: '', password: '' })
    } catch (err) {
      setError(errorText(err, 'Registration failed'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Shell>
      <div className="mx-auto max-w-lg py-4">
        <Card>
          <CardBody className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-[#242424]">
                Create your organization
              </h1>
              <p className="mt-1 text-sm text-[#686868]">
                Register an isolated QuizArena workspace for your team or institution.
              </p>
            </div>
            <form onSubmit={submit} className="space-y-4">
              {[
                ['name', 'Organization name', 'e.g. Lincoln Science Department'],
                ['slug', 'Workspace slug', 'e.g. lincoln-science (lowercase letters, numbers, hyphens)'],
                ['contact_email', 'Organization contact email', 'quiz@organization.edu'],
                ['owner_name', 'Owner full name', 'Full name'],
                ['owner_email', 'Owner email', 'owner@organization.edu'],
                ['password', 'Password', 'Minimum 10 characters'],
              ].map(([name, label, placeholder]) => (
                <Field key={name} label={label} htmlFor={`reg-${name}`}>
                  <input
                    id={`reg-${name}`}
                    required
                    name={name}
                    type={name === 'password' ? 'password' : name.includes('email') ? 'email' : 'text'}
                    minLength={name === 'password' ? 10 : undefined}
                    placeholder={placeholder}
                    value={form[name]}
                    onChange={update}
                    className={inputClass}
                  />
                </Field>
              ))}
              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? 'Registering...' : 'Register organization'}
              </Button>
            </form>
            <Alert error={error} message={message} />
            <p className="mt-5 border-t border-[#E7E4DC] pt-4 text-center text-xs text-[#686868]">
              Already have an approved organization?{' '}
              <Link to="/login" className="font-medium text-[#253B53] hover:underline">
                Log in
              </Link>
            </p>
          </CardBody>
        </Card>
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
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setSubmitting(true)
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
    } finally {
      setSubmitting(false)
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

  const heading = platform ? 'Platform administrator sign in' : resetMode ? 'Reset password' : 'Organization login'
  const subheading = platform
    ? 'Manage organization approvals, suspensions, and platform audit logs.'
    : resetMode
    ? 'Request a reset token and choose a new password.'
    : 'Sign in to manage competitions, questions, and live sessions.'

  return (
    <Shell>
      <div className="mx-auto max-w-md py-6">
        <Card>
          <CardBody className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-[#242424]">{heading}</h1>
              <p className="mt-1 text-sm text-[#686868]">{subheading}</p>
            </div>

            {!resetMode ? (
              <form onSubmit={submit} className="space-y-4">
                <Field label="Email address" htmlFor="login-email">
                  <input
                    id="login-email"
                    type="email"
                    required
                    placeholder="you@organization.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Password" htmlFor="login-password">
                  <input
                    id="login-password"
                    type="password"
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Button type="submit" disabled={submitting} className="w-full">
                  <LogIn size={15} /> {submitting ? 'Signing in...' : 'Sign in'}
                </Button>
                {!platform && (
                  <Button type="button" variant="secondary" onClick={() => setResetMode(true)} className="w-full">
                    Forgot password?
                  </Button>
                )}
              </form>
            ) : (
              <div className="space-y-5">
                <form onSubmit={requestReset} className="space-y-3">
                  <Field label="Account email" htmlFor="reset-email">
                    <input
                      id="reset-email"
                      type="email"
                      required
                      placeholder="you@organization.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Button type="submit" variant="secondary" className="w-full">
                    Request reset token
                  </Button>
                </form>
                <form onSubmit={confirmReset} className="space-y-3 border-t border-[#E7E4DC] pt-4">
                  <Field label="Reset token" htmlFor="reset-token">
                    <input
                      id="reset-token"
                      required
                      placeholder="Paste reset token"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="New password" htmlFor="reset-password">
                    <input
                      id="reset-password"
                      type="password"
                      required
                      minLength={10}
                      placeholder="Minimum 10 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Button type="submit" className="w-full">
                    Confirm password reset
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setResetMode(false)} className="w-full">
                    Back to sign in
                  </Button>
                </form>
              </div>
            )}

            <Alert error={error} message={message} />

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E4DC] pt-4 text-xs text-[#686868]">
              {!platform ? (
                <>
                  <Link to="/register" className="font-medium text-[#253B53] hover:underline">
                    Create organization
                  </Link>
                  <Link to="/platform-login" className="hover:text-[#242424]">
                    Platform admin login
                  </Link>
                </>
              ) : (
                <Link to="/login" className="font-medium text-[#253B53] hover:underline">
                  Organization workspace login
                </Link>
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    </Shell>
  )
}
