import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Eye, Radio, Trophy, XCircle } from 'lucide-react'
import api, { wsUrlForSession } from '../api'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  PageTitle,
  Shell,
  errorText,
  secondaryButtonClass,
} from '../components/ui'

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

  const statusBadgeVariant =
    status === 'live' ? 'success' : status === 'paused' ? 'warning' : status === 'completed' ? 'navy' : 'neutral'

  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <PageTitle
          title={isSpectator ? 'Live Arena (Spectator)' : 'Live Arena'}
          subtitle={`Session ID: ${sessionId}`}
          action={
            <>
              {secondsLeft !== null && status === 'live' && (
                <Badge variant={secondsLeft <= 5 ? 'danger' : 'navy'} className="!px-3 !py-1 !text-xs">
                  <Clock size={13} /> {secondsLeft}s remaining
                </Badge>
              )}
              <Badge variant={statusBadgeVariant} className="!px-3 !py-1 uppercase">
                {status}
              </Badge>
            </>
          }
        />

        {!canPlay && status !== 'completed' && (
          <Card className="mb-5">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-[#686868]">
              <span className="flex items-center gap-2">
                <Eye size={16} className="text-[#477C76]" />
                Spectator view — questions, reveals, and leaderboard updates stream automatically.
              </span>
              <Link to="/join" className={secondaryButtonClass}>
                Join as player
              </Link>
            </div>
          </Card>
        )}

        {status === 'completed' ? (
          <Card>
            <CardHeader
              title="Final Results"
              description="Competition completed. Official server-validated standings."
              action={<Trophy size={20} className="text-[#253B53]" />}
            />
            <CardBody>
              {finalResults.length === 0 ? (
                <p className="text-sm text-[#686868]">No participant scores were recorded for this session.</p>
              ) : (
                <DataTable
                  rows={finalResults}
                  rowKey={(row) => row.rank}
                  columns={[
                    {
                      key: 'rank',
                      header: 'Rank',
                      render: (row) => (
                        <span className="font-semibold text-[#242424]">
                          #{row.rank}
                        </span>
                      ),
                    },
                    {
                      key: 'name',
                      header: 'Participant',
                      render: (row) => <span className="font-medium text-[#242424]">{row.display_name}</span>,
                    },
                    {
                      key: 'correct',
                      header: 'Correct',
                      render: (row) => <span className="text-[#686868]">{row.correct_answers}</span>,
                    },
                    {
                      key: 'streak',
                      header: 'Best Streak',
                      render: (row) => <span className="text-[#686868]">{row.longest_streak}</span>,
                    },
                    {
                      key: 'points',
                      header: 'Score',
                      headerClass: 'text-right',
                      cellClass: 'text-right',
                      render: (row) => <strong className="text-[#253B53]">{row.points} pts</strong>,
                    },
                  ]}
                />
              )}
            </CardBody>
          </Card>
        ) : question ? (
          <Card>
            <CardBody className="p-6 sm:p-8">
              <form onSubmit={submit}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#686868]">
                  <span className="font-medium">
                    {question.category || 'Trivia'} · {question.difficulty || 'medium'}
                  </span>
                  {question.sequence && <Badge variant="neutral">Question {question.sequence}</Badge>}
                </div>

                <h2 className="text-xl font-semibold leading-snug text-[#242424] sm:text-2xl">{question.text}</h2>

                <div className="mt-6 grid gap-3 md:grid-cols-2">
                  {question.options.map((option) => {
                    const isCorrectOpt = reveal?.correct_option_id === option.id
                    const isWrongPick = reveal && selected === option.id && !isCorrectOpt
                    let cardStyle = 'border-[#D9D5CB] bg-white hover:bg-[#FAF9F6]'
                    if (isCorrectOpt) cardStyle = 'border-[#34785B] bg-[#34785B]/8'
                    else if (isWrongPick) cardStyle = 'border-[#B94A48] bg-[#B94A48]/8'
                    else if (selected === option.id) cardStyle = 'border-[#253B53] bg-[#253B53]/5 ring-1 ring-[#253B53]'

                    return (
                      <label
                        key={option.id}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-4 text-sm transition-colors ${cardStyle}`}
                      >
                        <span className="flex items-center gap-3 text-[#242424]">
                          {canPlay && !reveal && (
                            <input
                              type="radio"
                              name="answer"
                              value={option.id}
                              checked={selected === option.id}
                              disabled={submittedForQuestion === question.question_id || status !== 'live'}
                              onChange={() => setSelected(option.id)}
                              className="h-4 w-4 accent-[#253B53]"
                            />
                          )}
                          <span className="font-medium">{option.text}</span>
                        </span>
                        {isCorrectOpt && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34785B]">
                            <CheckCircle2 size={16} /> Correct
                          </span>
                        )}
                        {isWrongPick && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B94A48]">
                            <XCircle size={16} /> Your pick
                          </span>
                        )}
                      </label>
                    )
                  })}
                </div>

                {reveal && (
                  <div className="mt-6 rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-4 text-sm">
                    <p className="font-semibold text-[#242424]">Answer revealed</p>
                    {reveal.explanation && <p className="mt-1 text-[#686868]">{reveal.explanation}</p>}
                    {currentAnswerResult && (
                      <p
                        className={`mt-2 font-medium ${
                          currentAnswerResult.is_correct ? 'text-[#34785B]' : 'text-[#B94A48]'
                        }`}
                      >
                        {currentAnswerResult.is_correct
                          ? `Correct — +${currentAnswerResult.points_awarded} points`
                          : 'Incorrect — +0 points'}
                      </p>
                    )}
                  </div>
                )}

                {canPlay && !reveal && (
                  <Button
                    type="submit"
                    disabled={!selected || submittedForQuestion === question.question_id || status !== 'live'}
                    className="mt-6 w-full !h-10"
                  >
                    {submittedForQuestion === question.question_id
                      ? 'Answer submitted'
                      : status === 'paused'
                      ? 'Session paused'
                      : 'Submit answer'}
                  </Button>
                )}
              </form>
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardBody className="py-12 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#E7E4DC] bg-[#F3F1EB] text-[#253B53]">
                <Radio size={18} />
              </div>
              <h2 className="text-base font-semibold text-[#242424]">
                {status === 'paused' ? 'Session paused' : 'Waiting for the host'}
              </h2>
              <p className="mt-1 text-sm text-[#686868]">
                This screen updates automatically as soon as the host releases the next question.
              </p>
            </CardBody>
          </Card>
        )}

        <Alert error={error} message={message} />

        {leaderboard.length > 0 && status !== 'completed' && (
          <Card className="mt-6">
            <CardHeader title="Live Leaderboard" />
            <CardBody className="p-0">
              <DataTable
                className="!border-0 !rounded-none"
                rows={leaderboard}
                rowKey={(row) => row.rank}
                columns={[
                  {
                    key: 'rank',
                    header: 'Rank',
                    render: (row) => <span className="font-semibold text-[#686868]">#{row.rank}</span>,
                  },
                  {
                    key: 'name',
                    header: 'Participant',
                    render: (row) => <span className="font-medium text-[#242424]">{row.display_name}</span>,
                  },
                  {
                    key: 'correct',
                    header: 'Correct',
                    render: (row) => <span className="text-[#686868]">{row.correct_answers}</span>,
                  },
                  {
                    key: 'points',
                    header: 'Points',
                    headerClass: 'text-right',
                    cellClass: 'text-right',
                    render: (row) => <strong className="text-[#253B53]">{row.points} pts</strong>,
                  },
                ]}
              />
            </CardBody>
          </Card>
        )}
      </div>
    </Shell>
  )
}
