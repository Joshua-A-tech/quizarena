import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye } from 'lucide-react'
import api from '../api'
import { Alert, PageTitle, Shell, buttonClass, errorText, inputClass, secondaryButtonClass } from '../components/ui'

export default function JoinArena() {
  const [code, setCode] = useState(localStorage.getItem('qa_join_code') || '')
  const [competition, setCompetition] = useState(null)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const lookup = async (e) => {
    e?.preventDefault()
    setError('')
    try {
      const r = await api.get(`/public/competitions/${code.trim().toUpperCase()}`)
      setCompetition(r.data)
      localStorage.setItem('qa_join_code', r.data.code)
    } catch (err) {
      setCompetition(null)
      setError(errorText(err, 'Competition not found'))
    }
  }

  const register = async (e) => {
    e.preventDefault()
    setError('')
    try {
      const r = await api.post(`/public/competitions/${competition.code}/register`, { display_name: displayName })
      localStorage.setItem('qa_participant_token', r.data.participant_token)
      const sessionId = r.data.session_id || competition.session_id
      localStorage.setItem('qa_session_id', sessionId || '')
      if (sessionId) navigate(`/arena/${sessionId}`)
      else setError('You are registered. The host has not created a session yet.')
    } catch (err) {
      setError(errorText(err, 'Could not register'))
    }
  }

  const watchAsSpectator = () => {
    if (!competition?.session_id) {
      setError('No active session exists for this competition yet.')
      return
    }
    navigate(`/arena/${competition.session_id}?spectator=1`)
  }

  return (
    <Shell>
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <PageTitle title="Join a competition" subtitle="Enter the six-character arena code." />
        <form onSubmit={lookup} className="flex gap-2">
          <input
            required
            maxLength={12}
            placeholder="ARENA CODE"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className={inputClass}
          />
          <button className={buttonClass}>Find</button>
        </form>
        <Alert error={error} />
        {competition && (
          <form onSubmit={register} className="mt-6 space-y-3">
            <div className="rounded-xl bg-slate-950 p-4">
              <h2 className="font-bold">{competition.title}</h2>
              <p className="mt-1 text-sm text-slate-400">
                Session: {competition.session_status || 'not created'}
              </p>
            </div>
            <input
              required
              minLength={2}
              maxLength={80}
              placeholder="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputClass}
            />
            <button className={`w-full ${buttonClass}`}>Enter arena as player</button>
            {competition.session_id && (
              <button type="button" onClick={watchAsSpectator} className={`w-full ${secondaryButtonClass}`}>
                <Eye className="mr-2 inline" size={16} /> Watch as spectator
              </button>
            )}
          </form>
        )}
      </div>
    </Shell>
  )
}
