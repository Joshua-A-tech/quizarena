import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, Search } from 'lucide-react'
import api from '../api'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Field,
  Shell,
  errorText,
  inputClass,
} from '../components/ui'

export default function JoinArena() {
  const [code, setCode] = useState(localStorage.getItem('qa_join_code') || '')
  const [competition, setCompetition] = useState(null)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const lookup = async (e) => {
    e?.preventDefault()
    setError('')
    setLoading(true)
    try {
      const r = await api.get(`/public/competitions/${code.trim().toUpperCase()}`)
      setCompetition(r.data)
      localStorage.setItem('qa_join_code', r.data.code)
      const savedToken = localStorage.getItem('qa_participant_token')
      const savedSessionId = localStorage.getItem('qa_session_id')
      if (savedToken && r.data.session_id) {
        try {
          const reconnect = await api.post(
            `/public/competitions/${r.data.code}/reconnect`,
            {},
            { headers: { 'X-Participant-Token': savedToken } },
          )
          const restored = reconnect.data
          localStorage.setItem('qa_display_name', restored.display_name)
          localStorage.setItem('qa_session_id', restored.session_id || r.data.session_id)
          navigate(`/arena/${restored.session_id || r.data.session_id}?title=${encodeURIComponent(r.data.title)}`)
          return
        } catch (err) {
          if (err.response?.status === 401 || err.response?.status === 403) {
            localStorage.removeItem('qa_participant_token')
          }
        }
      } else if (savedSessionId && r.data.session_id === savedSessionId) {
        navigate(`/arena/${r.data.session_id}?title=${encodeURIComponent(r.data.title)}`)
        return
      }
    } catch (err) {
      setCompetition(null)
      setError(errorText(err, 'Competition not found'))
    } finally {
      setLoading(false)
    }
  }

  const register = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const savedToken = localStorage.getItem('qa_participant_token')
      const r = await api.post(`/public/competitions/${competition.code}/register`, {
        display_name: displayName,
        participant_token: savedToken || undefined,
      })
      localStorage.setItem('qa_participant_token', r.data.participant_token)
      localStorage.setItem('qa_display_name', r.data.display_name || displayName.trim())
      const sessionId = r.data.session_id || competition.session_id
      localStorage.setItem('qa_session_id', sessionId || '')
      if (sessionId) navigate(`/arena/${sessionId}?title=${encodeURIComponent(competition.title)}`)
      else setError('You are registered. The host has not created a session yet.')
    } catch (err) {
      setError(errorText(err, 'Could not register'))
    } finally {
      setLoading(false)
    }
  }

  const watchAsSpectator = () => {
    if (!competition?.session_id) {
      setError('No active session exists for this competition yet.')
      return
    }
    navigate(`/arena/${competition.session_id}?spectator=1&title=${encodeURIComponent(competition.title)}`)
  }

  return (
    <Shell>
      <div className="mx-auto max-w-lg py-6">
        <Card>
          <CardBody className="p-6 sm:p-8">
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-[#242424]">Join a competition</h1>
              <p className="mt-1 text-sm text-[#686868]">
                Enter the six-character arena code provided by your host.
              </p>
            </div>

            <form onSubmit={lookup} className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="arena-code-input" className="sr-only">
                Arena code
              </label>
              <input
                id="arena-code-input"
                required
                maxLength={12}
                placeholder="Enter arena code (e.g. A1B2C3)"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className={`${inputClass} uppercase tracking-wider font-medium`}
              />
              <Button type="submit" disabled={loading} className="shrink-0 sm:h-10">
                <Search size={15} /> Find
              </Button>
            </form>

            <Alert error={error} />

            {competition && (
              <form onSubmit={register} className="mt-6 space-y-4 border-t border-[#E7E4DC] pt-5">
                <div className="flex items-start justify-between gap-3 rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#242424]">{competition.title}</h2>
                    <p className="mt-0.5 text-xs text-[#686868]">Code: {competition.code}</p>
                  </div>
                  <Badge variant={competition.session_status === 'live' ? 'success' : 'neutral'}>
                    {competition.session_status || 'not created'}
                  </Badge>
                </div>

                <Field label="Display name" htmlFor="player-display-name" hint="Visible to the host and on the leaderboard.">
                  <input
                    id="player-display-name"
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder="Enter your name or team name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className={inputClass}
                  />
                </Field>

                <div className="space-y-2">
                  <Button type="submit" disabled={loading} className="w-full">
                    Enter arena as player <ArrowRight size={15} />
                  </Button>
                  {competition.session_id && (
                    <Button type="button" variant="secondary" onClick={watchAsSpectator} className="w-full">
                      <Eye size={15} /> Watch as spectator
                    </Button>
                  )}
                </div>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </Shell>
  )
}
