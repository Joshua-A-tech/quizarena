import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Radio,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react'
import api, { wsUrlForSession } from '../api'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Shell,
  errorText,
  secondaryButtonClass,
} from '../components/ui'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']

function getOptionLetter(index) {
  return OPTION_LETTERS[index] || String.fromCharCode(65 + index)
}

export default function Arena() {
  const { sessionId } = useParams()
  const [searchParams] = useSearchParams()
  const isSpectator = searchParams.get('spectator') === '1'
  const competitionTitle = searchParams.get('title') || 'QuizArena'
  const token = localStorage.getItem('qa_participant_token')
  const storedDisplayName = localStorage.getItem('qa_display_name') || ''
  const hasAdminToken = Boolean(localStorage.getItem('qa_token'))

  const [question, setQuestion] = useState(null)
  const [reveal, setReveal] = useState(null)
  const [myAnswers, setMyAnswers] = useState({})
  const [selected, setSelected] = useState('')
  const [submittedForQuestion, setSubmittedForQuestion] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [leaderboard, setLeaderboard] = useState([])
  const [boardDeltas, setBoardDeltas] = useState({})
  const [finalResults, setFinalResults] = useState([])
  const [status, setStatus] = useState('waiting')
  const [secondsLeft, setSecondsLeft] = useState(null)
  const [timerMaxSeconds, setTimerMaxSeconds] = useState(30)
  const [stateDeadline, setStateDeadline] = useState(null)
  const [stateQuestionIndex, setStateQuestionIndex] = useState(0)
  const [participantCount, setParticipantCount] = useState(0)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [connected, setConnected] = useState(false)
  const [lastReveal, setLastReveal] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const seqRef = useRef(0)
  const clockOffsetRef = useRef(0)
  const questionRef = useRef(null)
  const prevBoardRef = useRef({})
  const hasOpenedOnceRef = useRef(false)

  const syncQuestionState = useCallback(async () => {
    try {
      const stateRes = await api.get(`/sessions/${sessionId}/state`)
      const st = stateRes.data
      setStatus(st.status)
      setParticipantCount(st.participant_count || 0)
      setAnsweredCount(st.answered_count || 0)
      setTotalQuestions(st.total_questions || 0)
      setStateQuestionIndex(st.current_question_index || 0)
      setStateDeadline(st.question_deadline || null)
      if (st.server_time) {
        clockOffsetRef.current = new Date(st.server_time).getTime() - Date.now()
      }
      if (st.status === 'completed') {
        setQuestion(null)
        questionRef.current = null
        const res = await api.get(`/sessions/${sessionId}/results`)
        setFinalResults(res.data.results || [])
        return
      }
      if (st.status === 'live' && (token || hasAdminToken)) {
        const headers = token ? { 'X-Participant-Token': token } : {}
        const qRes = await api.get(`/sessions/${sessionId}/question`, { headers })
        setQuestion(qRes.data)
        questionRef.current = qRes.data
        setReveal(null)
        if (qRes.data.server_time) {
          clockOffsetRef.current = new Date(qRes.data.server_time).getTime() - Date.now()
        }
        if (qRes.data.deadline) {
          const serverNow = qRes.data.server_time
            ? new Date(qRes.data.server_time).getTime()
            : Date.now() + clockOffsetRef.current
          const rem = Math.max(1, Math.ceil((new Date(qRes.data.deadline).getTime() - serverNow) / 1000))
          setTimerMaxSeconds((prev) => Math.max(prev, rem))
        }
      } else if (st.status !== 'live') {
        setQuestion(null)
        questionRef.current = null
      }
    } catch (err) {
      if (err.response?.status === 404) {
        setQuestion(null)
      } else {
        setError(errorText(err, 'Could not load session state'))
      }
    }
  }, [sessionId, token, hasAdminToken])

  const loadLeaderboard = useCallback(async () => {
    try {
      const r = await api.get(`/sessions/${sessionId}/leaderboard`)
      const rows = Array.isArray(r.data) ? r.data : []
      const prev = prevBoardRef.current
      const prevKeys = Object.keys(prev)

      if (prevKeys.length > 0 && rows.length > 0) {
        let changed = false
        const nextDeltas = {}
        for (const row of rows) {
          const key = row.display_name.toLowerCase()
          const before = prev[key]
          if (before) {
            const pointsDelta = row.points - before.points
            const rankDelta = before.rank - row.rank
            if (pointsDelta !== 0 || rankDelta !== 0) {
              changed = true
              nextDeltas[key] = { pointsDelta, rankDelta }
            }
          } else if (row.points > 0) {
            changed = true
            nextDeltas[key] = { pointsDelta: row.points, rankDelta: 0 }
          }
        }
        if (changed) {
          setBoardDeltas(nextDeltas)
        }
      }

      if (rows.length > 0) {
        const snapshot = {}
        for (const row of rows) {
          snapshot[row.display_name.toLowerCase()] = { points: row.points, rank: row.rank }
        }
        prevBoardRef.current = snapshot
      }
      setLeaderboard(rows)
    } catch {
      // Ignore transient leaderboard errors
    }
  }, [sessionId])

  const loadMyAnswers = useCallback(async () => {
    if (!token || isSpectator) return
    try {
      const r = await api.get(`/sessions/${sessionId}/my-answers`, {
        headers: { 'X-Participant-Token': token },
      })
      const byQ = {}
      for (const item of r.data) byQ[item.question_id] = item
      setMyAnswers(byQ)
      const activeId = questionRef.current?.question_id
      if (activeId && byQ[activeId]) {
        setSubmittedForQuestion(activeId)
        setSelected(byQ[activeId].selected_option_id || '')
      }
    } catch {
      // Ignore transient answer lookup errors
    }
  }, [sessionId, token, isSpectator])

  useEffect(() => {
    syncQuestionState()
    loadLeaderboard()
    loadMyAnswers()

    let ws = null
    let closed = false
    let reconnectTimer = null
    const statsTimer = setInterval(async () => {
      try {
        const res = await api.get(`/sessions/${sessionId}/state`)
        setParticipantCount(res.data.participant_count || 0)
        setAnsweredCount(res.data.answered_count || 0)
        setTotalQuestions(res.data.total_questions || 0)
        setStateQuestionIndex(res.data.current_question_index || 0)
        setStateDeadline(res.data.question_deadline || null)
      } catch {
        // Keep the last known counts during transient network errors.
      }
    }, 10000)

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
        ws.onopen = () => {
          setConnected(true)
          if (hasOpenedOnceRef.current) {
            syncQuestionState()
            loadLeaderboard()
            loadMyAnswers()
          }
          hasOpenedOnceRef.current = true
        }
        ws.onmessage = async (e) => {
          const event = JSON.parse(e.data)
          if (typeof event.seq === 'number') seqRef.current = Math.max(seqRef.current, event.seq)
          if (typeof event.current_seq === 'number') seqRef.current = Math.max(seqRef.current, event.current_seq)

          if (event.type === 'question.released') {
            setStatus('live')
            setReveal(null)
            setAnsweredCount(0)
            questionRef.current = {
              question_id: event.question_id,
              sequence: event.sequence,
              text: event.text,
              category: event.category,
              difficulty: event.difficulty,
              options: event.options,
              deadline: event.deadline,
              server_time: event.server_time,
              time_limit_seconds: event.time_limit_seconds,
            }
            if (event.time_limit_seconds) {
              setTimerMaxSeconds(event.time_limit_seconds)
            }
            setStateDeadline(event.deadline || null)
            setSelected('')
            setMessage('')
            setError('')
            setSubmittedForQuestion('')
            setSubmitting(false)
            setQuestion(questionRef.current)
            loadMyAnswers()
            if (event.server_time) {
              clockOffsetRef.current = new Date(event.server_time).getTime() - Date.now()
            }
          } else if (event.type === 'answer.revealed') {
            setReveal(event)
            setLastReveal({ event, question: questionRef.current })
            loadLeaderboard()
            loadMyAnswers()
          } else if (event.type === 'session.paused') {
            setStatus('paused')
          } else if (event.type === 'session.resumed') {
            setStatus('live')
            if (event.deadline) {
              setStateDeadline(event.deadline)
              setQuestion((prev) => {
                if (!prev) return prev
                const updated = { ...prev, deadline: event.deadline }
                questionRef.current = updated
                return updated
              })
            }
          } else if (event.type === 'competition.completed') {
            setStatus('completed')
            setQuestion(null)
            questionRef.current = null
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
          setConnected(false)
          if (!closed) {
            reconnectTimer = setTimeout(connect, 2000)
          }
        }
      } catch {
        setConnected(false)
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3000)
        }
      }
    }

    connect()
    return () => {
      closed = true
      clearTimeout(reconnectTimer)
      clearInterval(statsTimer)
      ws?.close()
    }
  }, [sessionId, isSpectator, token, syncQuestionState, loadLeaderboard, loadMyAnswers])

  const activeDeadline = question?.deadline || (status === 'live' ? stateDeadline : null)

  useEffect(() => {
    if (!activeDeadline || status !== 'live') {
      setSecondsLeft(null)
      return
    }
    const tick = () => {
      const serverNow = Date.now() + clockOffsetRef.current
      const diff = Math.max(0, Math.ceil((new Date(activeDeadline).getTime() - serverNow) / 1000))
      setSecondsLeft(diff)
    }
    tick()
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [activeDeadline, question?.question_id, status])

  const submit = async (e) => {
    e.preventDefault()
    if (submitting || answerClosed || !selected || !question) return
    setError('')
    setMessage('')
    if (!token) {
      setError('Participant token missing. Register again to join.')
      return
    }
    setSubmitting(true)
    try {
      const r = await api.post(
        `/sessions/${sessionId}/answer`,
        { selected_option_id: selected },
        { headers: { 'X-Participant-Token': token } }
      )
      setSubmittedForQuestion(question.question_id)
      setMessage(r.data.message)
      setAnsweredCount((c) => Math.max(c, 1))
      loadMyAnswers()
    } catch (err) {
      setError(errorText(err, 'Could not submit answer'))
    } finally {
      setSubmitting(false)
    }
  }

  const currentAnswerResult =
    question && reveal && myAnswers[question.question_id]?.is_correct !== null
      ? myAnswers[question.question_id]
      : null
  const canPlay = !isSpectator && Boolean(token)
  const hasSubmittedCurrent = Boolean(question && submittedForQuestion === question.question_id)
  const answerClosed =
    status !== 'live' ||
    secondsLeft === 0 ||
    hasSubmittedCurrent ||
    Boolean(reveal)
  const timerState =
    secondsLeft === null ? '' : secondsLeft <= 5 ? 'critical' : secondsLeft <= 10 ? 'warning' : 'normal'
  const timerPercent =
    secondsLeft === null || timerMaxSeconds <= 0
      ? 0
      : Math.min(100, Math.max(0, (secondsLeft / timerMaxSeconds) * 100))

  const currentSequence =
    question?.sequence || (status === 'live' || status === 'paused' ? stateQuestionIndex + 1 : 0)
  const progressPercent = totalQuestions > 0 ? Math.min(100, (currentSequence / totalQuestions) * 100) : 0

  const selectedOptionIndex = question?.options?.findIndex((opt) => opt.id === selected) ?? -1
  const selectedOptionLetter = selectedOptionIndex >= 0 ? getOptionLetter(selectedOptionIndex) : ''

  const normalizedName = storedDisplayName.trim().toLowerCase()
  const activeBoard = status === 'completed' ? finalResults : leaderboard
  const myStanding = normalizedName
    ? activeBoard.find((row) => row.display_name.toLowerCase() === normalizedName) || null
    : null

  const renderLeaderboard = (rows, final = false) => {
    const podiumRows = final ? rows.slice(0, 3) : []
    const podiumDisplayOrder =
      podiumRows.length === 3 ? [podiumRows[1], podiumRows[0], podiumRows[2]] : podiumRows

    return (
      <div className="space-y-4">
        {final && podiumRows.length > 0 && (
          <div className="arena-podium-grid" aria-label="Top three podium">
            {podiumDisplayOrder.map((row) => {
              const isMe = normalizedName && row.display_name.toLowerCase() === normalizedName
              return (
                <div
                  key={`podium-${row.rank}-${row.display_name}`}
                  className={`arena-podium-card rank-${row.rank} ${isMe ? 'is-me' : ''}`}
                >
                  <div className="arena-podium-rank">
                    {row.rank === 1 ? <Crown size={20} /> : <Award size={18} />}
                    <span>#{row.rank}</span>
                  </div>
                  <p className="arena-podium-name">
                    {row.display_name}
                    {isMe && <span className="arena-you-pill">You</span>}
                  </p>
                  <strong className="arena-podium-points">{row.points} pts</strong>
                  <div className="arena-podium-meta">
                    <span>{row.correct_answers} correct</span>
                    <span>{row.longest_streak} best streak</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <ol className="arena-leaderboard" aria-label={final ? 'Final results' : 'Live leaderboard'}>
          {rows.map((row) => {
            const key = row.display_name.toLowerCase()
            const delta = !final ? boardDeltas[key] : null
            const isMe = normalizedName && key === normalizedName

            return (
              <li
                key={`${row.rank}-${row.display_name}`}
                className={`arena-leaderboard-row ${final ? 'is-final' : ''} ${
                  row.rank <= 3 ? `rank-${row.rank}` : ''
                } ${isMe ? 'is-me' : ''}`}
              >
                <span className="arena-rank">
                  {row.rank === 1 ? <Crown size={17} /> : row.rank <= 3 ? <Trophy size={16} /> : `#${row.rank}`}
                </span>
                <span className="arena-player-name-wrap">
                  <span className="arena-player-name">{row.display_name}</span>
                  {isMe && <span className="arena-you-pill">You</span>}
                  {delta && delta.rankDelta !== 0 && (
                    <span
                      className={`arena-rank-delta ${delta.rankDelta > 0 ? 'is-up' : 'is-down'}`}
                      title={`Rank ${delta.rankDelta > 0 ? 'up' : 'down'} ${Math.abs(delta.rankDelta)}`}
                    >
                      {delta.rankDelta > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      {Math.abs(delta.rankDelta)}
                    </span>
                  )}
                </span>
                <span className="arena-player-stat">{row.correct_answers} correct</span>
                <span className="arena-player-stat arena-streak-stat">
                  <Flame size={13} className="inline-block mr-0.5 -mt-0.5" aria-hidden="true" />
                  {final ? row.longest_streak : row.current_streak} streak
                </span>
                <span className="arena-player-score-wrap">
                  {delta && delta.pointsDelta > 0 && (
                    <span className="arena-score-delta">+{delta.pointsDelta}</span>
                  )}
                  <strong className="arena-player-score">{row.points} pts</strong>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    )
  }

  const renderRevealFeedback = (revealEvent, revealQuestion, answerRecord) => {
    if (!revealEvent || !revealQuestion) return null
    const gradedRecord =
      answerRecord && answerRecord.is_correct !== null && answerRecord.is_correct !== undefined
        ? answerRecord
        : null
    const correctIndex = revealQuestion.options?.findIndex((o) => o.id === revealEvent.correct_option_id) ?? -1
    const correctOpt = correctIndex >= 0 ? revealQuestion.options[correctIndex] : null
    const correctLetter = correctIndex >= 0 ? getOptionLetter(correctIndex) : ''

    return (
      <div className="arena-reveal" role="status" aria-live="polite">
        <span className="arena-reveal-icon" aria-hidden="true">
          <CheckCircle2 size={24} />
        </span>
        <div className="arena-reveal-body">
          <div className="arena-reveal-header-row">
            <p className="arena-reveal-title">Official answer revealed</p>
            {canPlay && gradedRecord && (
              <span className={`arena-feedback-tag ${gradedRecord.is_correct ? 'is-correct' : 'is-incorrect'}`}>
                {gradedRecord.is_correct ? (
                  <>
                    <CheckCircle2 size={14} /> Correct
                  </>
                ) : (
                  <>
                    <XCircle size={14} /> Incorrect
                  </>
                )}
              </span>
            )}
          </div>
          <p className="arena-reveal-answer">
            {correctLetter && <span className="arena-reveal-letter">{correctLetter}</span>}
            <span>{correctOpt?.text || 'Correct answer confirmed'}</span>
          </p>
          {revealEvent.explanation && <p className="arena-reveal-explanation">{revealEvent.explanation}</p>}
        </div>
        {(gradedRecord || myStanding) && (
          <div className="arena-reveal-rewards">
            {gradedRecord && (
              <strong className={`arena-points-result ${gradedRecord.is_correct ? 'is-correct' : 'is-incorrect'}`}>
                {gradedRecord.is_correct ? `+${gradedRecord.points_awarded} pts` : '0 pts'}
              </strong>
            )}
            {myStanding && (
              <span className="arena-streak-pill">
                <Flame size={13} /> {myStanding.current_streak} streak
              </span>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <Shell>
      <div className="arena-page mx-auto max-w-5xl">
        {!canPlay && status !== 'completed' && (
          <Card className="arena-spectator-banner mb-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-[#495460]">
              <span className="flex items-center gap-2 font-medium">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#477C76]/12 text-[#34615C]">
                  <Eye size={15} />
                </span>
                {isSpectator
                  ? 'Spectator Mode — Read-only live view of questions, timer, reveals, and standings.'
                  : 'Read-only preview — join with an arena code to lock in answers and earn points.'}
              </span>
              {!isSpectator && (
                <Link to="/join" className={secondaryButtonClass}>
                  Join as player
                </Link>
              )}
            </div>
          </Card>
        )}

        <section className="arena-game-header" aria-label="Competition status">
          <div className="arena-game-title">
            <span
              className={`arena-live-indicator ${
                status === 'paused' ? 'is-paused' : status === 'completed' ? 'is-completed' : status === 'waiting' ? 'is-waiting' : ''
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="arena-eyebrow">
                  {status === 'completed'
                    ? 'COMPETITION COMPLETE'
                    : status === 'paused'
                    ? 'SESSION PAUSED'
                    : isSpectator
                    ? 'SPECTATOR VIEW'
                    : 'LIVE ARENA'}
                </p>
                {storedDisplayName && canPlay && (
                  <span className="arena-player-chip">
                    {storedDisplayName}
                    {myStanding ? ` · ${myStanding.points} pts` : ''}
                  </span>
                )}
              </div>
              <h1 className="arena-competition-title">{competitionTitle}</h1>
            </div>
          </div>

          <div className="arena-header-stats">
            <div className="arena-header-stat">
              <span className="arena-eyebrow">QUESTION</span>
              <strong>
                {currentSequence}
                <span className="arena-stat-divider">/</span>
                {totalQuestions || '—'}
              </strong>
            </div>

            <div className="arena-header-stat">
              <span className="arena-eyebrow">PLAYERS</span>
              <strong>
                <Users size={15} aria-hidden="true" />
                {participantCount}
              </strong>
              {status === 'live' && participantCount > 0 && answeredCount > 0 && (
                <span className="arena-answered-sub">{answeredCount} answered</span>
              )}
            </div>

            <div className={`arena-timer ${timerState}`} aria-live="polite" aria-label="Time remaining">
              <div className="arena-timer-row">
                <Clock size={18} aria-hidden="true" />
                <div>
                  <span className="arena-eyebrow">TIME LEFT</span>
                  <strong>{secondsLeft === null ? '--' : `${secondsLeft}s`}</strong>
                </div>
              </div>
              {secondsLeft !== null && (
                <div className="arena-timer-bar" aria-hidden="true">
                  <span style={{ width: `${timerPercent}%` }} />
                </div>
              )}
            </div>

            <div
              className={`arena-connection ${connected ? 'is-connected' : ''}`}
              title={connected ? 'WebSocket connected' : 'Reconnecting to live session'}
            >
              {connected ? <Wifi size={15} /> : <WifiOff size={15} />}
              <span>{connected ? 'Live' : 'Syncing'}</span>
            </div>
          </div>
        </section>

        {totalQuestions > 0 && (
          <div className="arena-progress-wrap" aria-label={`Question ${currentSequence} of ${totalQuestions}`}>
            <div className="arena-progress-label">
              <span>Match progress</span>
              <strong>
                Question {currentSequence} of {totalQuestions}
              </strong>
            </div>
            {totalQuestions <= 20 ? (
              <div
                className="arena-progress-segments"
                role="progressbar"
                aria-valuenow={currentSequence}
                aria-valuemin={0}
                aria-valuemax={totalQuestions}
              >
                {Array.from({ length: totalQuestions }, (_, idx) => {
                  const num = idx + 1
                  const segState =
                    status === 'completed' || num < currentSequence
                      ? 'is-done'
                      : num === currentSequence
                      ? 'is-current'
                      : ''
                  return <span key={num} className={`arena-progress-segment ${segState}`} title={`Question ${num}`} />
                })}
              </div>
            ) : (
              <div
                className="arena-progress-track"
                role="progressbar"
                aria-valuenow={currentSequence}
                aria-valuemin={0}
                aria-valuemax={totalQuestions}
              >
                <span style={{ width: `${progressPercent}%` }} />
              </div>
            )}
          </div>
        )}

        {status === 'completed' ? (
          <div className="space-y-5">
            {lastReveal?.event && lastReveal?.question && (
              <Card className="arena-surface">
                <CardBody className="p-4 sm:p-6">
                  {renderRevealFeedback(
                    lastReveal.event,
                    lastReveal.question,
                    canPlay ? myAnswers[lastReveal.question.question_id] : null
                  )}
                </CardBody>
              </Card>
            )}

            <Card className="arena-surface">
              <CardHeader
                title="Final Standings"
                description="Competition completed — official server-validated results."
                action={<Trophy size={22} className="text-[#D49B27]" />}
              />
              <CardBody className="p-4 sm:p-6">
                {finalResults.length === 0 ? (
                  <p className="text-sm text-[#686868]">No participant scores were recorded for this session.</p>
                ) : (
                  renderLeaderboard(finalResults, true)
                )}
              </CardBody>
            </Card>
          </div>
        ) : question ? (
          <Card className="arena-surface arena-question-surface">
            <div className="arena-spectrum-bar" aria-hidden="true">
              <span className="bar-a" />
              <span className="bar-b" />
              <span className="bar-c" />
              <span className="bar-d" />
            </div>
            <CardBody className="p-4 sm:p-7 lg:p-10">
              <form onSubmit={submit}>
                <div className="arena-question-meta">
                  <span className="arena-category">{question.category || 'General'}</span>
                  <span className={`arena-difficulty diff-${(question.difficulty || 'medium').toLowerCase()}`}>
                    {question.difficulty || 'medium'}
                  </span>
                  {canPlay ? (
                    <span className="arena-mode-label">
                      {hasSubmittedCurrent ? (
                        <>
                          <Lock size={13} /> Answer locked
                        </>
                      ) : (
                        <>
                          <Sparkles size={13} /> Choose an answer
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="arena-mode-label is-spectator">
                      <Eye size={13} /> Read only
                    </span>
                  )}
                </div>

                <div className="arena-question-stage">
                  <h2 className="arena-question-text">{question.text}</h2>
                </div>

                <fieldset className="arena-options-grid" disabled={!canPlay || answerClosed || submitting}>
                  <legend className="sr-only">Choose one answer</legend>
                  {question.options.map((option, index) => {
                    const letter = getOptionLetter(index)
                    const isCorrectOpt = reveal?.correct_option_id === option.id
                    const isWrongPick = reveal && selected === option.id && !isCorrectOpt
                    const isSelected = selected === option.id
                    const stateClass = isCorrectOpt
                      ? 'is-correct'
                      : isWrongPick
                      ? 'is-incorrect'
                      : isSelected
                      ? 'is-selected'
                      : ''
                    const disabled = !canPlay || answerClosed || submitting

                    return (
                      <label
                        key={option.id}
                        className={`arena-option option-${letter.toLowerCase()} ${stateClass} ${
                          disabled ? 'is-disabled' : ''
                        } ${!canPlay ? 'is-spectator-card' : ''}`}
                      >
                        <input
                          type="radio"
                          name="answer"
                          value={option.id}
                          checked={isSelected}
                          disabled={disabled}
                          onChange={() => setSelected(option.id)}
                        />
                        <span className="arena-option-letter" aria-hidden="true">
                          {letter}
                        </span>
                        <span className="arena-option-text">{option.text}</span>
                        {isCorrectOpt && (
                          <span className="arena-option-result is-correct">
                            <CheckCircle2 size={17} /> {isSelected ? 'Your pick · Correct' : 'Correct'}
                          </span>
                        )}
                        {isWrongPick && (
                          <span className="arena-option-result is-incorrect">
                            <XCircle size={17} /> Incorrect
                          </span>
                        )}
                        {!reveal && isSelected && (
                          <span className="arena-option-state-pill">
                            <CheckCircle2 size={16} />
                            <span>{hasSubmittedCurrent ? 'Locked' : 'Selected'}</span>
                          </span>
                        )}
                        {!reveal && !isSelected && canPlay && answerClosed && (
                          <span className="arena-option-closed-tag">
                            <Lock size={14} /> Closed
                          </span>
                        )}
                      </label>
                    )
                  })}
                </fieldset>

                {reveal && renderRevealFeedback(reveal, question, currentAnswerResult)}

                {lastReveal && lastReveal.question?.question_id !== question.question_id && (
                  <div className="arena-previous-reveal" role="status">
                    <CheckCircle2 size={18} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span>
                        Previous question answer:{' '}
                        <strong>
                          {lastReveal.question?.options?.find(
                            (option) => option.id === lastReveal.event.correct_option_id
                          )?.text || 'Correct answer revealed'}
                        </strong>
                      </span>
                      {lastReveal.event.explanation && (
                        <p className="mt-0.5 text-xs text-[#3b614b]">{lastReveal.event.explanation}</p>
                      )}
                    </div>
                    {canPlay &&
                      myAnswers[lastReveal.question?.question_id] &&
                      myAnswers[lastReveal.question?.question_id].is_correct !== null && (
                        <strong
                          className={`arena-points-result ${
                            myAnswers[lastReveal.question.question_id].is_correct ? 'is-correct' : 'is-incorrect'
                          }`}
                        >
                          {myAnswers[lastReveal.question.question_id].is_correct
                            ? `+${myAnswers[lastReveal.question.question_id].points_awarded} pts`
                            : '0 pts'}
                        </strong>
                      )}
                  </div>
                )}

                {canPlay && hasSubmittedCurrent && !reveal && (
                  <div className="arena-submit-confirmation" role="status">
                    <CheckCircle2 size={19} className="shrink-0" />
                    <span>
                      Answer locked in{selectedOptionLetter ? ` (Option ${selectedOptionLetter})` : ''}. Results will
                      be revealed when the question closes.
                    </span>
                  </div>
                )}

                {canPlay && secondsLeft === 0 && !hasSubmittedCurrent && !reveal && (
                  <div className="arena-submit-confirmation is-closed" role="status">
                    <Clock size={18} className="shrink-0" />
                    <span>Time is up — answering is closed. Waiting for the official answer reveal.</span>
                  </div>
                )}

                {canPlay && !reveal && (
                  <Button
                    type="submit"
                    disabled={!selected || answerClosed || submitting}
                    className="arena-submit-button mt-6 w-full !h-13 !text-base !font-semibold"
                  >
                    {submitting
                      ? 'Submitting answer...'
                      : hasSubmittedCurrent
                      ? `Answer submitted${selectedOptionLetter ? ` (${selectedOptionLetter})` : ''}`
                      : status === 'paused'
                      ? 'Session paused'
                      : secondsLeft === 0
                      ? 'Question closed'
                      : selectedOptionLetter
                      ? `Lock in Option ${selectedOptionLetter}`
                      : 'Select an option above'}
                  </Button>
                )}
              </form>
            </CardBody>
          </Card>
        ) : (
          <Card className="arena-surface">
            <CardBody className="py-12 px-6 text-center">
              <div className="arena-waiting-icon">
                {isSpectator && status === 'live' ? <Eye size={20} /> : <Radio size={20} />}
              </div>
              <h2 className="text-lg font-semibold text-[#242424]">
                {status === 'paused'
                  ? 'Session paused by host'
                  : isSpectator && status === 'live'
                  ? `Question ${currentSequence || 1} is live`
                  : 'Waiting for the host to start'}
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[#686868]">
                {isSpectator && status === 'live'
                  ? 'Spectator view joined mid-question. The next broadcast event will automatically display the question and official reveal here.'
                  : 'Keep this screen open — questions, timers, and reveals appear automatically in real time.'}
              </p>
            </CardBody>
          </Card>
        )}

        <Alert error={error} message={message} />

        {leaderboard.length > 0 && status !== 'completed' && (
          <Card className="arena-surface arena-leaderboard-card mt-6">
            <CardHeader
              title="Live Leaderboard"
              description={
                myStanding
                  ? `Your rank: #${myStanding.rank} · ${myStanding.points} pts · ${myStanding.current_streak} streak`
                  : 'Official server-validated standings'
              }
              action={<Trophy size={20} className="text-[#D49B27]" />}
            />
            <CardBody className="p-3 sm:p-5">{renderLeaderboard(leaderboard)}</CardBody>
          </Card>
        )}
      </div>
    </Shell>
  )
}
