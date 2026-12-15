import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Clock, Eye, Radio, Trophy, Users, Wifi, WifiOff, XCircle } from 'lucide-react'
import api, { wsUrlForSession } from '../api'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageTitle,
  Shell,
  errorText,
  secondaryButtonClass,
} from '../components/ui'

export default function Arena() {
  const { sessionId } = useParams()
  const [searchParams] = useSearchParams()
  const isSpectator = searchParams.get('spectator') === '1'
  const competitionTitle = searchParams.get('title') || 'QuizArena'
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
  const [participantCount, setParticipantCount] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [connected, setConnected] = useState(false)
  const [lastReveal, setLastReveal] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const seqRef = useRef(0)
  const clockOffsetRef = useRef(0)
  const questionRef = useRef(null)

  const syncQuestionState = async () => {
    try {
      const stateRes = await api.get(`/sessions/${sessionId}/state`)
      const st = stateRes.data
      setStatus(st.status)
      setParticipantCount(st.participant_count || 0)
      setTotalQuestions(st.total_questions || 0)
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
      if (questionRef.current && byQ[questionRef.current.question_id]) {
        setSubmittedForQuestion(questionRef.current.question_id)
      }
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
    const statsTimer = setInterval(async () => {
      try {
        const res = await api.get(`/sessions/${sessionId}/state`)
        setParticipantCount(res.data.participant_count || 0)
        setTotalQuestions(res.data.total_questions || 0)
      } catch {
        // Keep the last known counts during transient network errors.
      }
    }, 15000)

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
        ws.onopen = () => setConnected(true)
        ws.onmessage = async (e) => {
          const event = JSON.parse(e.data)
          if (typeof event.seq === 'number') seqRef.current = Math.max(seqRef.current, event.seq)
          if (typeof event.current_seq === 'number') seqRef.current = Math.max(seqRef.current, event.current_seq)

          if (event.type === 'question.released') {
            setStatus('live')
            setReveal(null)
            questionRef.current = {
              question_id: event.question_id,
              sequence: event.sequence,
              text: event.text,
              category: event.category,
              difficulty: event.difficulty,
              options: event.options,
              deadline: event.deadline,
              server_time: event.server_time,
            }
            setSelected('')
            setMessage('')
            setError('')
            setSubmittedForQuestion('')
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
  const answerClosed =
    status !== 'live' ||
    secondsLeft === 0 ||
    submittedForQuestion === question?.question_id ||
    Boolean(reveal)
  const timerState =
    secondsLeft === null ? '' : secondsLeft <= 5 ? 'critical' : secondsLeft <= 10 ? 'warning' : 'normal'

  const renderLeaderboard = (rows, final = false) => (
    <ol className="arena-leaderboard" aria-label={final ? 'Final results' : 'Live leaderboard'}>
      {rows.map((row) => (
        <li
          key={`${row.rank}-${row.display_name}`}
          className={`arena-leaderboard-row ${final ? 'is-final' : ''} ${row.rank <= 3 ? `rank-${row.rank}` : ''}`}
        >
          <span className="arena-rank">{row.rank <= 3 ? <Trophy size={17} /> : `#${row.rank}`}</span>
          <span className="arena-player-name">{row.display_name}</span>
          <span className="arena-player-stat">{row.correct_answers} correct</span>
          <span className="arena-player-stat arena-streak-stat">
            {final ? row.longest_streak : row.current_streak} streak
          </span>
          <strong className="arena-player-score">{row.points} pts</strong>
        </li>
      ))}
    </ol>
  )

  return (
    <Shell>
      <div className="arena-page mx-auto max-w-5xl">
        <PageTitle
          title={isSpectator ? 'Live Arena (Spectator)' : 'Live Arena'}
          subtitle={`Session ID: ${sessionId}`}
        />

        {!canPlay && status !== 'completed' && (
          <Card className="arena-spectator-banner mb-5">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-[#686868]">
              <span className="flex items-center gap-2">
                <Eye size={16} className="text-[#477C76]" />
                {isSpectator
                  ? 'Spectator view — follow the live question, reveal, and leaderboard.'
                  : 'Read-only view — join the competition to submit answers.'}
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
            <span className="arena-live-indicator" />
            <div>
              <p className="arena-eyebrow">{isSpectator ? 'SPECTATOR MODE' : 'LIVE COMPETITION'}</p>
              <h2>{competitionTitle}</h2>
            </div>
          </div>
          <div className="arena-header-stats">
            <div className="arena-header-stat">
              <span className="arena-eyebrow">QUESTION</span>
              <strong>
                {question?.sequence || 0}<span className="arena-stat-divider">/</span>{totalQuestions || '—'}
              </strong>
            </div>
            <div className="arena-header-stat">
              <span className="arena-eyebrow">PLAYERS</span>
              <strong><Users size={16} aria-hidden="true" />{participantCount}</strong>
            </div>
            <div className={`arena-timer ${timerState}`} aria-live="polite">
              <Clock size={19} />
              <div>
                <span className="arena-eyebrow">TIME LEFT</span>
                <strong>{secondsLeft === null ? '--' : `${secondsLeft}s`}</strong>
              </div>
            </div>
            <div className={`arena-connection ${connected ? 'is-connected' : ''}`} title={connected ? 'Connected' : 'Reconnecting'}>
              {connected ? <Wifi size={16} /> : <WifiOff size={16} />}
              <span>{connected ? 'Live' : 'Connecting'}</span>
            </div>
          </div>
        </section>

        {totalQuestions > 0 && (
          <div className="arena-progress-wrap" aria-label={`Question ${question?.sequence || 0} of ${totalQuestions}`}>
            <div className="arena-progress-label">
              <span>Game progress</span>
              <strong>Question {question?.sequence || 0} of {totalQuestions}</strong>
            </div>
            <div
              className="arena-progress-track"
              role="progressbar"
              aria-valuenow={question?.sequence || 0}
              aria-valuemin={0}
              aria-valuemax={totalQuestions}
            >
              <span style={{ width: `${Math.min(100, ((question?.sequence || 0) / totalQuestions) * 100)}%` }} />
            </div>
          </div>
        )}

        {status === 'completed' ? (
          <Card className="arena-surface">
            <CardHeader
              title="Final Standings"
              description="Competition completed — official server-validated results."
              action={<Trophy size={22} className="text-[#B78335]" />}
            />
            <CardBody>
              {finalResults.length === 0 ? (
                <p className="text-sm text-[#686868]">No participant scores were recorded for this session.</p>
              ) : renderLeaderboard(finalResults, true)}
            </CardBody>
          </Card>
        ) : question ? (
          <Card className="arena-surface arena-question-surface">
            <CardBody className="p-4 sm:p-7 lg:p-9">
              <form onSubmit={submit}>
                <div className="arena-question-meta">
                  <span className="arena-category">{question.category || 'Trivia'}</span>
                  <span className="arena-difficulty">{question.difficulty || 'medium'}</span>
                  {canPlay ? (
                    <span className="arena-mode-label"><Radio size={14} /> Player</span>
                  ) : (
                    <span className="arena-mode-label"><Eye size={14} /> Read only</span>
                  )}
                </div>

                <h2 className="arena-question-text">{question.text}</h2>

                <fieldset className="arena-options-grid" disabled={!canPlay || answerClosed}>
                  <legend className="sr-only">Choose one answer</legend>
                  {question.options.map((option, index) => {
                    const letter = String.fromCharCode(65 + index)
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
                    const disabled = !canPlay || answerClosed

                    return (
                      <label
                        key={option.id}
                        className={`arena-option option-${letter.toLowerCase()} ${stateClass} ${disabled ? 'is-disabled' : ''}`}
                      >
                        <input
                          type="radio"
                          name="answer"
                          value={option.id}
                          checked={isSelected}
                          disabled={disabled}
                          onChange={() => setSelected(option.id)}
                        />
                        <span className="arena-option-letter" aria-hidden="true">{letter}</span>
                        <span className="arena-option-text">{option.text}</span>
                        {isCorrectOpt && <span className="arena-option-result"><CheckCircle2 size={18} /> Correct</span>}
                        {isWrongPick && <span className="arena-option-result"><XCircle size={18} /> Your answer</span>}
                        {isSelected && !reveal && <CheckCircle2 className="arena-selected-check" size={20} aria-label="Selected" />}
                      </label>
                    )
                  })}
                </fieldset>

                {reveal && (
                  <div className="arena-reveal" role="status" aria-live="polite">
                    <span className="arena-reveal-icon"><CheckCircle2 size={24} /></span>
                    <div>
                      <p className="arena-reveal-title">Correct answer revealed</p>
                      <p className="arena-reveal-answer">
                        {question.options.find((option) => option.id === reveal.correct_option_id)?.text}
                      </p>
                      {reveal.explanation && <p className="arena-reveal-explanation">{reveal.explanation}</p>}
                    </div>
                    {currentAnswerResult && (
                      <strong className={`arena-points-result ${currentAnswerResult.is_correct ? 'is-correct' : 'is-incorrect'}`}>
                        {currentAnswerResult.is_correct
                          ? `+${currentAnswerResult.points_awarded} pts`
                          : '0 pts'}
                      </strong>
                    )}
                  </div>
                )}

                {lastReveal && lastReveal.question?.question_id !== question.question_id && (
                  <div className="arena-previous-reveal" role="status">
                    <CheckCircle2 size={18} />
                    <span>
                      Previous answer: <strong>
                        {lastReveal.question?.options?.find(
                          (option) => option.id === lastReveal.event.correct_option_id
                        )?.text || 'Correct answer revealed'}
                      </strong>
                    </span>
                    {canPlay && myAnswers[lastReveal.question?.question_id] && (
                      <strong className={`arena-points-result ${myAnswers[lastReveal.question.question_id].is_correct ? 'is-correct' : 'is-incorrect'}`}>
                        {myAnswers[lastReveal.question.question_id].is_correct
                          ? `+${myAnswers[lastReveal.question.question_id].points_awarded} pts`
                          : '0 pts'}
                      </strong>
                    )}
                  </div>
                )}

                {canPlay && submittedForQuestion === question.question_id && !reveal && (
                  <div className="arena-submit-confirmation" role="status">
                    <CheckCircle2 size={19} />
                    <span>Answer submitted. Results will appear when the host closes this question.</span>
                  </div>
                )}
                {canPlay && secondsLeft === 0 && !reveal && (
                  <div className="arena-submit-confirmation is-closed" role="status">
                    <Clock size={18} />
                    <span>Time is up — waiting for the official answer reveal.</span>
                  </div>
                )}

                {canPlay && !reveal && (
                  <Button
                    type="submit"
                    disabled={!selected || answerClosed}
                    className="arena-submit-button mt-6 w-full !h-12 !text-base"
                  >
                    {submittedForQuestion === question.question_id
                      ? 'Answer submitted'
                      : status === 'paused'
                      ? 'Session paused'
                      : secondsLeft === 0
                      ? 'Question closed'
                      : 'Submit answer'}
                  </Button>
                )}
              </form>
            </CardBody>
          </Card>
        ) : (
          <Card>
            <CardBody className="py-12 text-center">
              <div className="arena-waiting-icon">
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
          <Card className="arena-surface arena-leaderboard-card mt-6">
            <CardHeader
              title="Live Leaderboard"
              description="Official points from the server"
              action={<Trophy size={20} className="text-[#B78335]" />}
            />
            <CardBody className="p-3 sm:p-5">
              {renderLeaderboard(leaderboard)}
            </CardBody>
          </Card>
        )}
      </div>
    </Shell>
  )
}
