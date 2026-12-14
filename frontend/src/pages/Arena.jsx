import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Eye, Radio, Trophy, XCircle } from 'lucide-react'
import api, { wsUrlForSession } from '../api'
import { Alert, PageTitle, Shell, buttonClass, errorText, secondaryButtonClass } from '../components/ui'

export default function Arena() {
  const { sessionId } = useParams()
  const [searchParams] = useSearchParams()
  const isSpectator = searchParams.get('spectator') === '1'
  const token = localStorage.getItem('qa_participant_token')
  const hasAdminToken = Boolean(localStorage.getItem('qa_token'))

  const [question, setQuestion] = useState(null)
  const [reveal, setReveal] = useState(null)
  const [myAnswers, setMyAnswers] = useState({})
  const [selected, setSelected] = useState('')
  const [submittedForQuestion, setSubmittedForQuestion] = useState('')
  const [leaderboard, setLeaderboard] = useState([])
  const [finalResults, setFinalResults] = useState([])
  const [status, setStatus] = useState('waiting')
  const [secondsLeft, setSecondsLeft] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const seqRef = useRef(0)
  const clockOffsetRef = useRef(0)

  const syncQuestionState = async () => {
    try {
      const stateRes = await api.get(`/sessions/${sessionId}/state`)
      const st = stateRes.data
      setStatus(st.status)
      if (st.server_time) {
        clockOffsetRef.current = new Date(st.server_time).getTime() - Date.now()
      }
      if (st.status === 'completed') {
        setQuestion(null)
        const res = await api.get(`/sessions/${sessionId}/results`)
        setFinalResults(res.data.results || [])
        return
      }
      if (st.status === 'live' && (token || hasAdminToken)) {
        const headers = token ? { 'X-Participant-Token': token } : {}
        const qRes = await api.get(`/sessions/${sessionId}/question`, { headers })
        setQuestion(qRes.data)
        setReveal(null)
        if (qRes.data.server_time) {
          clockOffsetRef.current = new Date(qRes.data.server_time).getTime() - Date.now()
        }
      } else if (st.status !== 'live') {
        setQuestion(null)
      }
    } catch (err) {
      if (err.response?.status === 404) {
        setQuestion(null)
      } else {
        setError(errorText(err, 'Could not load session state'))
      }
    }
  }

  const loadLeaderboard = async () => {
    try {
      const r = await api.get(`/sessions/${sessionId}/leaderboard`)
      setLeaderboard(r.data)
    } catch {
      // Ignore transient leaderboard errors
    }
  }

  const loadMyAnswers = async () => {
    if (!token || isSpectator) return
    try {
      const r = await api.get(`/sessions/${sessionId}/my-answers`, {
        headers: { 'X-Participant-Token': token },
      })
      const byQ = {}
      for (const item of r.data) byQ[item.question_id] = item
      setMyAnswers(byQ)
    } catch {
      // Ignore
    }
  }

  useEffect(() => {
    syncQuestionState()
    loadLeaderboard()
    loadMyAnswers()

    let ws = null
    let closed = false
    let reconnectTimer = null

    const connect = async () => {
      try {
        const role = !isSpectator && token ? 'participant' : 'spectator'
        const headers = role === 'participant' ? { 'X-Participant-Token': token } : {}
        const ticketRes = await api.post(`/sessions/${sessionId}/ws-ticket`, { role }, { headers })
        if (closed) return
        ws = new WebSocket(
          wsUrlForSession(sessionId, {
            ticket: ticketRes.data.ticket,
            since_seq: seqRef.current,
          })
        )
        ws.onmessage = async (e) => {
          const event = JSON.parse(e.data)
          if (typeof event.seq === 'number') seqRef.current = Math.max(seqRef.current, event.seq)
          if (typeof event.current_seq === 'number') seqRef.current = Math.max(seqRef.current, event.current_seq)

          if (event.type === 'question.released') {
            setStatus('live')
            setReveal(null)
            setSelected('')
            setMessage('')
            setError('')
            setQuestion({
              question_id: event.question_id,
              sequence: event.sequence,
              text: event.text,
              category: event.category,
              difficulty: event.difficulty,
              options: event.options,
              deadline: event.deadline,
              server_time: event.server_time,
            })
            if (event.server_time) {
              clockOffsetRef.current = new Date(event.server_time).getTime() - Date.now()
            }
          } else if (event.type === 'answer.revealed') {
            setReveal(event)
            loadLeaderboard()
            loadMyAnswers()
          } else if (event.type === 'session.paused') {
            setStatus('paused')
          } else if (event.type === 'session.resumed') {
            setStatus('live')
            if (event.deadline) {
              setQuestion((prev) => (prev ? { ...prev, deadline: event.deadline } : prev))
            }
          } else if (event.type === 'competition.completed') {
            setStatus('completed')
            setQuestion(null)
            loadLeaderboard()
            try {
              const res = await api.get(`/sessions/${sessionId}/results`)
              setFinalResults(res.data.results || [])
            } catch {
              // Ignore
            }
          }
        }
        ws.onclose = () => {
          if (!closed) {
            reconnectTimer = setTimeout(connect, 2000)
          }
        }
      } catch {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3000)
        }
      }
    }

    connect()
    return () => {
      closed = true
      clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [sessionId, isSpectator, token])

  useEffect(() => {
    if (!question?.deadline || status !== 'live') {
      setSecondsLeft(null)
      return
    }
    const tick = () => {
      const serverNow = Date.now() + clockOffsetRef.current
      const diff = Math.max(0, Math.ceil((new Date(question.deadline).getTime() - serverNow) / 1000))
      setSecondsLeft(diff)
    }
    tick()
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [question?.deadline, question?.question_id, status])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    if (!token) {
      setError('Participant token missing. Register again to join.')
      return
    }
    try {
      const r = await api.post(
        `/sessions/${sessionId}/answer`,
        { selected_option_id: selected },
        { headers: { 'X-Participant-Token': token } }
      )
      setSubmittedForQuestion(question.question_id)
      setMessage(r.data.message)
    } catch (err) {
      setError(errorText(err, 'Could not submit answer'))
    }
  }

  const currentAnswerResult = question && reveal ? myAnswers[question.question_id] : null
  const canPlay = !isSpectator && Boolean(token)

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <PageTitle
          title={isSpectator ? 'Live arena (Spectator)' : 'Live arena'}
          subtitle={`Session ${sessionId}`}
          action={
            <div className="flex items-center gap-2">
              {secondsLeft !== null && status === 'live' && (
                <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${secondsLeft <= 5 ? 'border-red-500/40 bg-red-500/10 text-red-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>
                  <Clock size={13} /> {secondsLeft}s
                </span>
              )}
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs uppercase text-emerald-300">
                {status}
              </span>
            </div>
          }
        />

        {!canPlay && status !== 'completed' && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm text-slate-300">
            <span className="flex items-center gap-2"><Eye size={16} className="text-amber-400" /> Spectator view — live questions, reveals, and rankings update automatically.</span>
            <Link to="/join" className={secondaryButtonClass}>Join as player</Link>
          </div>
        )}

        {status === 'completed' ? (
          <div className="rounded-3xl border border-amber-500/30 bg-slate-900 p-8">
            <div className="mb-6 flex items-center gap-3">
              <Trophy className="text-amber-400" size={28} />
              <div>
                <h2 className="text-2xl font-black">Final Results</h2>
                <p className="text-sm text-slate-400">Competition completed</p>
              </div>
            </div>
            {finalResults.length === 0 ? (
              <p className="text-slate-400">No scores recorded.</p>
            ) : (
              <div className="space-y-2">
                {finalResults.map((row) => (
                  <div key={row.rank} className={`flex items-center justify-between rounded-xl px-4 py-3 ${row.rank <= 3 ? 'border border-amber-500/30 bg-amber-500/10' : 'bg-slate-950'}`}>
                    <div>
                      <span className="font-bold">#{row.rank} {row.display_name}</span>
                      <span className="ml-3 text-xs text-slate-400">{row.correct_answers} correct · best streak {row.longest_streak}</span>
                    </div>
                    <strong className="text-amber-300">{row.points} pts</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : question ? (
          <form onSubmit={submit} className="rounded-3xl border border-slate-800 bg-slate-900 p-8">
            <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
              <span>{question.category || 'Trivia'} · {question.difficulty || 'medium'}</span>
              {question.sequence && <span>Question #{question.sequence}</span>}
            </div>
            <h2 className="text-2xl font-bold">{question.text}</h2>
            <div className="mt-6 grid gap-3 md:grid-cols-2">
              {question.options.map((option) => {
                const isCorrectOpt = reveal?.correct_option_id === option.id
                const isWrongPick = reveal && selected === option.id && !isCorrectOpt
                let cardStyle = 'border-slate-700 bg-slate-950'
                if (isCorrectOpt) cardStyle = 'border-emerald-400 bg-emerald-500/15'
                else if (isWrongPick) cardStyle = 'border-red-400 bg-red-500/15'
                else if (selected === option.id) cardStyle = 'border-amber-400 bg-amber-400/10'

                return (
                  <label key={option.id} className={`flex cursor-pointer items-center justify-between rounded-xl border p-4 ${cardStyle}`}>
                    <span>
                      {canPlay && !reveal && (
                        <input
                          type="radio"
                          name="answer"
                          value={option.id}
                          checked={selected === option.id}
                          disabled={submittedForQuestion === question.question_id || status !== 'live'}
                          onChange={() => setSelected(option.id)}
                          className="mr-3"
                        />
                      )}
                      {option.text}
                    </span>
                    {isCorrectOpt && <CheckCircle2 className="text-emerald-400" size={18} />}
                    {isWrongPick && <XCircle className="text-red-400" size={18} />}
                  </label>
                )
              })}
            </div>

            {reveal && (
              <div className="mt-6 rounded-2xl border border-slate-700 bg-slate-950 p-4 text-sm">
                <p className="font-semibold text-amber-300">Answer revealed</p>
                {reveal.explanation && <p className="mt-1 text-slate-300">{reveal.explanation}</p>}
                {currentAnswerResult && (
                  <p className="mt-2 font-semibold text-emerald-300">
                    {currentAnswerResult.is_correct
                      ? `Correct! +${currentAnswerResult.points_awarded} points`
                      : 'Incorrect (+0 points)'}
                  </p>
                )}
              </div>
            )}

            {canPlay && !reveal && (
              <button
                disabled={!selected || submittedForQuestion === question.question_id || status !== 'live'}
                className={`mt-6 w-full ${buttonClass}`}
              >
                {submittedForQuestion === question.question_id ? 'Answer submitted' : status === 'paused' ? 'Session paused' : 'Submit answer'}
              </button>
            )}
          </form>
        ) : (
          <div className="rounded-3xl border border-slate-800 bg-slate-900 p-12 text-center">
            <Radio className="mx-auto mb-4 text-amber-400" />
            <h2 className="text-xl font-bold">
              {status === 'paused' ? 'Session paused' : 'Waiting for the host'}
            </h2>
            <p className="mt-2 text-slate-400">
              This arena updates automatically when a question is released.
            </p>
          </div>
        )}

        <Alert error={error} message={message} />

        {leaderboard.length > 0 && status !== 'completed' && (
          <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="mb-4 font-bold">Live Leaderboard</h2>
            {leaderboard.map((row) => (
              <div key={row.rank} className="flex justify-between border-b border-slate-800 py-3 last:border-0">
                <span>
                  {row.rank}. {row.display_name}
                  <span className="ml-2 text-xs text-slate-400">({row.correct_answers} correct)</span>
                </span>
                <strong>{row.points} pts</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </Shell>
  )
}
