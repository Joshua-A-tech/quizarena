import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronDown,
  Loader2,
  LogOut,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react'
import api from '../api'

export const inputClass =
  'w-full h-10 rounded-lg border border-[#D9D5CB] bg-white px-3.5 text-sm text-[#242424] placeholder:text-[#929292] transition-colors outline-none focus:border-[#253B53] focus:ring-2 focus:ring-[#253B53]/15 disabled:cursor-not-allowed disabled:bg-[#F3F1EB] disabled:text-[#686868]'

export const textareaClass =
  'w-full rounded-lg border border-[#D9D5CB] bg-white px-3.5 py-2.5 text-sm text-[#242424] placeholder:text-[#929292] transition-colors outline-none focus:border-[#253B53] focus:ring-2 focus:ring-[#253B53]/15 disabled:cursor-not-allowed disabled:bg-[#F3F1EB] disabled:text-[#686868]'

export const selectClass =
  'w-full h-10 rounded-lg border border-[#D9D5CB] bg-white px-3 text-sm text-[#242424] transition-colors outline-none focus:border-[#253B53] focus:ring-2 focus:ring-[#253B53]/15 disabled:cursor-not-allowed disabled:bg-[#F3F1EB] disabled:text-[#686868]'

export const buttonClass =
  'inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-[#253B53] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1C2E41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#253B53]/30 disabled:cursor-not-allowed disabled:opacity-50'

export const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-[#D9D5CB] bg-white px-4 text-sm font-medium text-[#242424] transition-colors hover:bg-[#F3F1EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#253B53]/20 disabled:cursor-not-allowed disabled:opacity-50'

export const dangerButtonClass =
  'inline-flex items-center justify-center gap-1.5 h-9 rounded-lg border border-[#B94A48]/30 bg-white px-3.5 text-sm font-medium text-[#B94A48] transition-colors hover:bg-[#B94A48]/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B94A48]/25 disabled:cursor-not-allowed disabled:opacity-50'

const BUTTON_VARIANTS = {
  primary: buttonClass,
  secondary: secondaryButtonClass,
  danger: dangerButtonClass,
  teal: 'inline-flex items-center justify-center gap-1.5 h-9 rounded-lg bg-[#477C76] px-4 text-sm font-medium text-white transition-colors hover:bg-[#3A6762] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#477C76]/30 disabled:cursor-not-allowed disabled:opacity-50',
  ghost: 'inline-flex items-center justify-center gap-1.5 h-9 rounded-lg px-3 text-sm font-medium text-[#686868] transition-colors hover:bg-[#F3F1EB] hover:text-[#242424] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#253B53]/20 disabled:cursor-not-allowed disabled:opacity-50',
}

export function Button({ variant = 'primary', size = 'md', className = '', type = 'button', ...props }) {
  const sizeCls = size === 'sm' ? '!h-8 !px-3 !text-xs' : size === 'lg' ? '!h-10 !px-5' : ''
  return <button type={type} className={`${BUTTON_VARIANTS[variant] || buttonClass} ${sizeCls} ${className}`} {...props} />
}

export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-lg border border-[#E7E4DC] bg-white shadow-[0_1px_2px_rgba(36,36,36,0.03)] ${className}`}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, description, action, className = '' }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E4DC] px-5 py-4 ${className}`}>
      <div>
        <h2 className="text-base font-semibold text-[#242424]">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-[#686868]">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardBody({ children, className = '' }) {
  return <div className={`p-5 ${className}`}>{children}</div>
}

const BADGE_VARIANTS = {
  neutral: 'border-[#E7E4DC] bg-[#F3F1EB] text-[#686868]',
  navy: 'border-[#253B53]/20 bg-[#253B53]/8 text-[#253B53]',
  teal: 'border-[#477C76]/25 bg-[#477C76]/10 text-[#34615C]',
  success: 'border-[#34785B]/25 bg-[#34785B]/10 text-[#2A624A]',
  warning: 'border-[#B78335]/30 bg-[#B78335]/12 text-[#8E6322]',
  danger: 'border-[#B94A48]/25 bg-[#B94A48]/10 text-[#9B3937]',
}

export function Badge({ variant = 'neutral', children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral
      } ${className}`}
    >
      {children}
    </span>
  )
}

export function Field({ label, htmlFor, hint, error, children, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label htmlFor={htmlFor} className="block text-xs font-medium text-[#242424]">
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="text-xs text-[#686868]">{hint}</p>}
      {error && <p className="text-xs font-medium text-[#B94A48]">{error}</p>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action, className = '' }) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-[#D9D5CB] bg-white px-6 py-10 text-center ${className}`}
    >
      {Icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#E7E4DC] bg-[#F3F1EB] text-[#686868]">
          <Icon size={18} />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#242424]">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-[#686868]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-lg border border-[#E7E4DC] bg-white px-4 py-8 text-sm text-[#686868]">
      <Loader2 size={16} className="animate-spin text-[#253B53]" />
      <span>{label}</span>
    </div>
  )
}

export function DataTable({ columns, rows, rowKey, empty, className = '' }) {
  if (!rows || rows.length === 0) {
    return empty || null
  }
  return (
    <div className={`overflow-x-auto rounded-lg border border-[#E7E4DC] bg-white ${className}`}>
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[#E7E4DC] bg-[#F3F1EB]/70">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-[#686868] ${col.headerClass || ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E7E4DC]">
          {rows.map((row, idx) => (
            <tr key={rowKey ? rowKey(row, idx) : idx} className="transition-colors hover:bg-[#FAF9F6]">
              {columns.map((col) => (
                <td key={col.key} className={`px-4 py-3 align-middle text-[#242424] ${col.cellClass || ''}`}>
                  {col.render(row, idx)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])

  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#242424]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => !busy && onCancel?.()}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#E7E4DC] bg-white p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-modal-title" className="text-base font-semibold text-[#242424]">
          {title}
        </h3>
        {description && <p className="mt-2 text-sm text-[#686868]">{description}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            className={variant === 'danger' ? '!bg-[#B94A48] !text-white !border-[#B94A48] hover:!bg-[#A03E3C]' : ''}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Working...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function errorText(error, fallback) {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) return detail[0]?.msg || fallback
  return fallback
}

function QuizArenaMark() {
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#253B53] text-xs font-bold text-white">
      Q
    </span>
  )
}

export function Shell({ children, fullBleed = false, wide = false, showFooter = true }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const accountRef = useRef(null)

  const token = localStorage.getItem('qa_token')
  const role = localStorage.getItem('qa_role')
  const isPlatform = token && role === 'platform'
  const isOrg = token && role !== 'platform'

  const searchParams = new URLSearchParams(location.search)
  const activeWsTab = searchParams.get('tab') || 'overview'
  const activePlatformTab = searchParams.get('tab') || 'orgs'

  useEffect(() => {
    setMobileOpen(false)
    setAccountOpen(false)
  }, [location.pathname, location.search, location.hash])

  useEffect(() => {
    if (!accountOpen) return
    const handleOutside = (e) => {
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountOpen(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setAccountOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [accountOpen])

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

  const publicLinks = [
    { label: 'Home', to: '/', active: location.pathname === '/' && !location.hash },
    { label: 'How It Works', to: '/#how-it-works', active: location.pathname === '/' && location.hash === '#how-it-works' },
    { label: 'Features', to: '/#features', active: location.pathname === '/' && location.hash === '#features' },
    { label: 'Join Arena', to: '/join', active: location.pathname === '/join' },
    { label: 'About', to: '/#about', active: location.pathname === '/' && location.hash === '#about' },
  ]

  const orgLinks = [
    { label: 'Dashboard', to: '/workspace', active: location.pathname === '/workspace' && activeWsTab === 'overview' },
    { label: 'Competitions', to: '/workspace?tab=competitions', active: location.pathname === '/workspace' && activeWsTab === 'competitions' },
    { label: 'Questions', to: '/workspace?tab=questions', active: location.pathname === '/workspace' && activeWsTab === 'questions' },
    { label: 'AI Generator', to: '/ai-generator', active: location.pathname === '/ai-generator' },
    { label: 'Live & Participants', to: '/workspace?tab=live', active: location.pathname === '/workspace' && activeWsTab === 'live' },
  ]

  const platformLinks = [
    { label: 'Organizations', to: '/platform', active: location.pathname === '/platform' && activePlatformTab === 'orgs' },
    { label: 'Audit Logs', to: '/platform?tab=audit', active: location.pathname === '/platform' && activePlatformTab === 'audit' },
  ]

  const navItems = isPlatform ? platformLinks : isOrg ? orgLinks : publicLinks

  const navLinkClass = (active) =>
    `rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
      active
        ? 'bg-[#F3F1EB] text-[#242424]'
        : 'text-[#686868] hover:bg-[#F3F1EB]/70 hover:text-[#242424]'
    }`

  return (
    <div className="bg-grid-cream flex min-h-screen flex-col text-[#242424]">
      <header className="sticky top-0 z-40 border-b border-[#E7E4DC] bg-[#FAF9F6]/90 backdrop-blur-md">
        <div className={`mx-auto flex h-16 items-center justify-between gap-4 px-4 sm:px-6 ${wide ? 'max-w-7xl' : 'max-w-6xl'}`}>
          <Link to="/" className="flex shrink-0 items-center gap-2.5 text-base font-semibold tracking-tight text-[#242424]">
            <QuizArenaMark />
            <span>QuizArena</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <Link key={item.label} to={item.to} className={navLinkClass(item.active)}>
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            {isPlatform ? (
              <>
                <Badge variant="navy">
                  <Shield size={12} /> Platform Admin
                </Badge>
                <Button variant="secondary" size="sm" onClick={logout}>
                  <LogOut size={14} /> Log out
                </Button>
              </>
            ) : isOrg ? (
              <div className="relative" ref={accountRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#D9D5CB] bg-white px-3 text-sm font-medium text-[#242424] transition-colors hover:bg-[#F3F1EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#253B53]/25"
                >
                  <Building2 size={15} className="text-[#253B53]" />
                  <span>Account</span>
                  <ChevronDown size={14} className="text-[#686868]" />
                </button>
                {accountOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 rounded-lg border border-[#E7E4DC] bg-white py-1.5 shadow-md"
                  >
                    <Link
                      role="menuitem"
                      to="/workspace?tab=team"
                      className="flex items-center gap-2 px-3.5 py-2 text-sm text-[#242424] hover:bg-[#F3F1EB]"
                    >
                      <Users size={15} className="text-[#686868]" /> Team & Audit Logs
                    </Link>
                    <Link
                      role="menuitem"
                      to="/join"
                      className="flex items-center gap-2 px-3.5 py-2 text-sm text-[#242424] hover:bg-[#F3F1EB]"
                    >
                      <Building2 size={15} className="text-[#686868]" /> Join Arena
                    </Link>
                    <div className="my-1 border-t border-[#E7E4DC]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={logout}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-[#B94A48] hover:bg-[#F3F1EB]"
                    >
                      <LogOut size={15} /> Log out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-[#242424] transition-colors hover:bg-[#F3F1EB]"
                >
                  Log in
                </Link>
                <Link to="/register" className={buttonClass}>
                  Get Started
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label="Toggle navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D9D5CB] bg-white text-[#242424] hover:bg-[#F3F1EB] md:hidden"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {mobileOpen && (
          <div id="mobile-nav-drawer" className="border-t border-[#E7E4DC] bg-white px-4 py-3 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navItems.map((item) => (
                <Link key={item.label} to={item.to} className={navLinkClass(item.active)}>
                  {item.label}
                </Link>
              ))}
              {isOrg && (
                <>
                  <Link
                    to="/workspace?tab=team"
                    className={navLinkClass(location.pathname === '/workspace' && activeWsTab === 'team')}
                  >
                    Team & Audit Logs
                  </Link>
                  <Link to="/join" className={navLinkClass(location.pathname === '/join')}>
                    Join Arena
                  </Link>
                </>
              )}
            </nav>
            <div className="mt-3 flex flex-col gap-2 border-t border-[#E7E4DC] pt-3">
              {token ? (
                <Button variant="danger" onClick={logout} className="w-full justify-center">
                  <LogOut size={15} /> Log out
                </Button>
              ) : (
                <>
                  <Link to="/login" className={`${secondaryButtonClass} w-full justify-center`}>
                    Log in
                  </Link>
                  <Link to="/register" className={`${buttonClass} w-full justify-center`}>
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className={fullBleed ? 'flex-1' : `mx-auto w-full flex-1 px-4 py-8 sm:px-6 ${wide ? 'max-w-7xl' : 'max-w-6xl'}`}>
        {children}
      </main>

      {showFooter && (
        <footer className="border-t border-[#E7E4DC] bg-[#FAF9F6]">
          <div
            className={`mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#686868] sm:px-6 ${
              wide ? 'max-w-7xl' : 'max-w-6xl'
            }`}
          >
            <div className="flex items-center gap-2">
              <QuizArenaMark />
              <span className="font-medium text-[#242424]">QuizArena</span>
              <span>· Multi-tenant live quiz platform</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/join" className="hover:text-[#242424]">
                Join Arena
              </Link>
              <Link to="/register" className="hover:text-[#242424]">
                Create Organization
              </Link>
              <Link to="/login" className="hover:text-[#242424]">
                Organization Login
              </Link>
              <Link to="/platform-login" className="hover:text-[#242424]">
                Platform Admin
              </Link>
            </div>
          </div>
        </footer>
      )}
    </div>
  )
}

export function PageTitle({ title, subtitle, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#242424] sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#686868]">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  )
}

export function Alert({ error, message, className = '' }) {
  if (!error && !message) return null
  const isError = Boolean(error)
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`mt-4 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
        isError
          ? 'border-[#B94A48]/30 bg-[#B94A48]/8 text-[#8C3331]'
          : 'border-[#34785B]/30 bg-[#34785B]/8 text-[#265A43]'
      } ${className}`}
    >
      {isError ? <AlertCircle size={17} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
      <span>{error || message}</span>
    </div>
  )
}
