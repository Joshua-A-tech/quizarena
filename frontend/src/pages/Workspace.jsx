import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, Pause, Play, PlusCircle, Radio, Sparkles, Square, Trash2, Users } from 'lucide-react'
import api from '../api'
import {
  Alert,
  PageTitle,
  Shell,
  buttonClass,
  dangerButtonClass,
  errorText,
  inputClass,
  secondaryButtonClass,
} from '../components/ui'

const emptyQuestion = () => ({
  text: '',
  category: 'General',
  difficulty: 'medium',
  explanation: '',
  options: [
    { text: '', is_correct: true },
    { text: '', is_correct: false },
    { text: '', is_correct: false },
    { text: '', is_correct: false },
  ],
})

export default function Workspace() {
  const [orgs, setOrgs] = useState([])
  const [orgId, setOrgId] = useState(localStorage.getItem('qa_org_id') || '')
  const [workspace, setWorkspace] = useState(null)
  const [competitions, setCompetitions] = useState([])
  const [questions, setQuestions] = useState([])
  const [members, setMembers] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [tab, setTab] = useState('competitions')

  const [competitionForm, setCompetitionForm] = useState({
    title: '',
    description: '',
    question_time_limit: 30,
    base: 10,
    speed_max: 5,
    streak_step: 2,
    streak_cap: 10,
  })
  const [editingComp, setEditingComp] = useState(null)
  const [selectedCompetition, setSelectedCompetition] = useState(null)

  const [questionForm, setQuestionForm] = useState(emptyQuestion())
  const [editingQuestionId, setEditingQuestionId] = useState(null)
  const [questionSearch, setQuestionSearch] = useState('')

  const [session, setSession] = useState(null)
  const [sessionState, setSessionState] = useState(null)
  const [participants, setParticipants] = useState([])
  const [autoAdvance, setAutoAdvance] = useState(false)
  const [leaderboard, setLeaderboard] = useState([])

  const [inviteForm, setInviteForm] = useState({ email: '', full_name: '', password: '', role: 'editor' })
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const navigate = useNavigate()

  const loadOrganization = async (id = orgId) => {
    if (!id) return
    setError('')
    try {
      const me = await api.get(`/organizations/${id}/me`)
      setWorkspace(me.data)
      localStorage.setItem('qa_org_id', id)
      const [cs, qs, ms] = await Promise.all([
        api.get(`/organizations/${id}/competitions`),
        api.get(`/organizations/${id}/questions`, { params: questionSearch ? { search: questionSearch } : {} }),
        api.get(`/organizations/${id}/members`),
      ])
      setCompetitions(cs.data)
      setQuestions(qs.data)
      setMembers(ms.data)

      if (['owner', 'admin'].includes(me.data.role)) {
        try {
          const logsRes = await api.get(`/organizations/${id}/audit-logs`)
          setAuditLogs(logsRes.data)
        } catch {
          setAuditLogs([])
        }
      }

      if (selectedCompetition) {
        const stillExists = cs.data.find((c) => c.id === selectedCompetition.id)
        if (stillExists) await selectCompetition(stillExists.id, id)
        else setSelectedCompetition(null)
      }
    } catch (err) {
      setWorkspace(null)
      setError(errorText(err, 'Could not load organization'))
    }
  }

  useEffect(() => {
    if (!localStorage.getItem('qa_token')) return
    api
      .get('/auth/me')
      .then((res) => {
        const list = res.data.organizations || []
        setOrgs(list)
        const stored = localStorage.getItem('qa_org_id')
        const target =
          list.find((o) => o.id === stored)?.id ||
          list.find((o) => o.status === 'active')?.id ||
          list[0]?.id ||
          ''
        if (target) {
          setOrgId(target)
          loadOrganization(target)
        }
      })
      .catch(() => {
        if (orgId) loadOrganization(orgId)
      })
  }, [])

  const selectCompetition = async (compId, id = orgId) => {
    try {
      const [compRes, sessRes] = await Promise.all([
        api.get(`/organizations/${id}/competitions/${compId}`),
        api.get(`/organizations/${id}/competitions/${compId}/sessions`),
      ])
      setSelectedCompetition(compRes.data)
      if (sessRes.data.length > 0) {
        setSession(sessRes.data[0])
        await refreshSessionPanel(sessRes.data[0].id)
      }
    } catch (err) {
      setError(errorText(err, 'Could not load competition details'))
    }
  }

  const refreshSessionPanel = async (sid = session?.id) => {
    if (!sid) return
    try {
      const [stRes, lbRes, pRes] = await Promise.all([
        api.get(`/sessions/${sid}/state`),
        api.get(`/sessions/${sid}/leaderboard`),
        api.get(`/sessions/${sid}/participants`),
      ])
      setSessionState(stRes.data)
      setSession((prev) => (prev ? { ...prev, status: stRes.data.status } : { id: sid, status: stRes.data.status }))
      setLeaderboard(lbRes.data)
      setParticipants(pRes.data.participants || [])
    } catch (err) {
      setError(errorText(err, 'Could not refresh session state'))
    }
  }

  const createCompetition = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const payload = {
        title: competitionForm.title,
        description: competitionForm.description || null,
        question_time_limit: competitionForm.question_time_limit,
        scoring_config: {
          base: Number(competitionForm.base),
          speed_max: Number(competitionForm.speed_max),
          streak_step: Number(competitionForm.streak_step),
          streak_cap: Number(competitionForm.streak_cap),
        },
      }
      if (editingComp) {
        await api.patch(`/organizations/${orgId}/competitions/${editingComp.id}`, payload)
        setEditingComp(null)
        setMessage('Competition updated')
      } else {
        const r = await api.post(`/organizations/${orgId}/competitions`, payload)
        setMessage(`Competition created: ${r.data.competition_code}`)
      }
      setCompetitionForm({ title: '', description: '', question_time_limit: 30, base: 10, speed_max: 5, streak_step: 2, streak_cap: 10 })
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not save competition'))
    }
  }

  const deleteCompetition = async (comp) => {
    setError('')
    setMessage('')
    try {
      await api.delete(`/organizations/${orgId}/competitions/${comp.id}`)
      setMessage('Competition removed')
      if (selectedCompetition?.id === comp.id) setSelectedCompetition(null)
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not delete competition'))
    }
  }

  const saveQuestion = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      if (editingQuestionId) {
        await api.patch(`/organizations/${orgId}/questions/${editingQuestionId}`, questionForm)
        setEditingQuestionId(null)
        setMessage('Question updated')
      } else {
        await api.post(`/organizations/${orgId}/questions`, questionForm)
        setMessage('Question created')
      }
      setQuestionForm(emptyQuestion())
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not save question'))
    }
  }

  const deleteQuestion = async (q) => {
    setError('')
    setMessage('')
    try {
      await api.delete(`/organizations/${orgId}/questions/${q.id}`)
      setMessage('Question deleted')
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not delete question'))
    }
  }

  const updateCorrect = (index) =>
    setQuestionForm({
      ...questionForm,
      options: questionForm.options.map((o, i) => ({ ...o, is_correct: i === index })),
    })

  const publish = async (competition) => {
    setError('')
    setMessage('')
    try {
      await api.post(`/organizations/${orgId}/competitions/${competition.id}/publish`)
      setMessage('Competition published')
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not publish competition'))
    }
  }

  const attachQuestion = async (questionId) => {
    if (!selectedCompetition) return
    setError('')
    setMessage('')
    try {
      await api.post(`/organizations/${orgId}/competitions/${selectedCompetition.id}/questions`, {
        question_id: questionId,
        time_limit_seconds: selectedCompetition.question_time_limit || 30,
      })
      setMessage('Question attached')
      await selectCompetition(selectedCompetition.id)
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not attach question'))
    }
  }

  const detachQuestion = async (cqId) => {
    if (!selectedCompetition) return
    try {
      await api.delete(`/organizations/${orgId}/competitions/${selectedCompetition.id}/questions/${cqId}`)
      await selectCompetition(selectedCompetition.id)
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not detach question'))
    }
  }

  const moveQuestion = async (index, delta) => {
    const items = [...(selectedCompetition?.questions || [])]
    const target = index + delta
    if (target < 0 || target >= items.length) return
    ;[items[index], items[target]] = [items[target], items[index]]
    try {
      await api.patch(`/organizations/${orgId}/competitions/${selectedCompetition.id}/questions/reorder`, {
        competition_question_ids: items.map((i) => i.competition_question_id),
      })
      await selectCompetition(selectedCompetition.id)
    } catch (err) {
      setError(errorText(err, 'Could not reorder questions'))
    }
  }

  const createSession = async (competition) => {
    setError('')
    setMessage('')
    try {
      const r = await api.post(
        `/sessions/competitions/${competition.id}/create`,
        { auto_advance: autoAdvance },
        { params: { organization_id: orgId } }
      )
      setSession(r.data)
      setTab('live')
      setMessage(`Session created: ${r.data.id}`)
      await refreshSessionPanel(r.data.id)
    } catch (err) {
      setError(errorText(err, 'Could not create session'))
    }
  }

  const sessionAction = async (action) => {
    if (!session) return
    setError('')
    setMessage('')
    try {
      const r = await api.post(`/sessions/${session.id}/${action}`)
      setMessage(`Session ${action}: ${r.data.status || 'ok'}`)
      await refreshSessionPanel(session.id)
    } catch (err) {
      setError(errorText(err, `Could not ${action} session`))
    }
  }

  const inviteMember = async (e) => {
    e.preventDefault()
    setError('')
    setMessage('')
    try {
      const payload = {
        email: inviteForm.email,
        role: inviteForm.role,
        ...(inviteForm.full_name ? { full_name: inviteForm.full_name } : {}),
        ...(inviteForm.password ? { password: inviteForm.password } : {}),
      }
      await api.post(`/organizations/${orgId}/members`, payload)
      setInviteForm({ email: '', full_name: '', password: '', role: 'editor' })
      setMessage('Member added')
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not invite member'))
    }
  }

  const updateMemberRole = async (membershipId, role) => {
    try {
      await api.patch(`/organizations/${orgId}/members/${membershipId}`, { role })
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not update member role'))
    }
  }

  const removeMember = async (membershipId) => {
    try {
      await api.delete(`/organizations/${orgId}/members/${membershipId}`)
      loadOrganization()
    } catch (err) {
      setError(errorText(err, 'Could not remove member'))
    }
  }

  if (!localStorage.getItem('qa_token')) {
    return (
      <Shell>
        <Alert error="Organization authentication required" />
        <Link className={buttonClass} to="/login">Sign in</Link>
      </Shell>
    )
  }

  return (
    <Shell>
      <PageTitle
        title={workspace ? workspace.organization.name : 'Organization workspace'}
        subtitle={
          workspace
            ? `Role: ${workspace.role} · Status: ${workspace.organization.status}`
            : 'Select your organization workspace'
        }
        action={
          orgs.length > 0 ? (
            <select
              value={orgId}
              onChange={(e) => {
                setOrgId(e.target.value)
                loadOrganization(e.target.value)
              }}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-slate-100"
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} ({o.role} · {o.status})
                </option>
              ))}
            </select>
          ) : (
            <input
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              onBlur={() => loadOrganization()}
              placeholder="Organization UUID"
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2"
            />
          )
        }
      />

      <div className="mb-6 flex flex-wrap gap-2">
        {['competitions', 'questions', 'live', 'team'].map((value) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={tab === value ? buttonClass : secondaryButtonClass}
          >
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </div>

      <Alert error={error} message={message} />

      {tab === 'competitions' && (
        <div className="mt-4 grid gap-6 md:grid-cols-[340px_1fr]">
          <form onSubmit={createCompetition} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold">
              <PlusCircle size={18} className="text-amber-400" /> {editingComp ? 'Edit competition' : 'New competition'}
            </h2>
            <div className="space-y-3">
              <input required minLength={3} placeholder="Competition title" value={competitionForm.title} onChange={(e) => setCompetitionForm({ ...competitionForm, title: e.target.value })} className={inputClass} />
              <textarea placeholder="Description" value={competitionForm.description} onChange={(e) => setCompetitionForm({ ...competitionForm, description: e.target.value })} className={inputClass} />
              <label className="block text-xs text-slate-400">
                Question time limit (seconds)
                <input type="number" min="5" max="180" value={competitionForm.question_time_limit} onChange={(e) => setCompetitionForm({ ...competitionForm, question_time_limit: Number(e.target.value) })} className={`mt-1 ${inputClass}`} />
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-400">
                <label>Base pts<input type="number" min="0" value={competitionForm.base} onChange={(e) => setCompetitionForm({ ...competitionForm, base: Number(e.target.value) })} className={`mt-1 ${inputClass}`} /></label>
                <label>Speed max<input type="number" min="0" value={competitionForm.speed_max} onChange={(e) => setCompetitionForm({ ...competitionForm, speed_max: Number(e.target.value) })} className={`mt-1 ${inputClass}`} /></label>
                <label>Streak step<input type="number" min="0" value={competitionForm.streak_step} onChange={(e) => setCompetitionForm({ ...competitionForm, streak_step: Number(e.target.value) })} className={`mt-1 ${inputClass}`} /></label>
                <label>Streak cap<input type="number" min="0" value={competitionForm.streak_cap} onChange={(e) => setCompetitionForm({ ...competitionForm, streak_cap: Number(e.target.value) })} className={`mt-1 ${inputClass}`} /></label>
              </div>
              <button className={`w-full ${buttonClass}`}>{editingComp ? 'Update competition' : 'Create competition'}</button>
              {editingComp && (
                <button type="button" onClick={() => setEditingComp(null)} className={`w-full ${secondaryButtonClass}`}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>

          <div className="space-y-4">
            {competitions.map((comp) => (
              <div key={comp.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold">{comp.title}</h2>
                    <p className="text-sm text-slate-400">
                      {comp.description || 'No description'} · Code: <strong className="text-slate-200">{comp.competition_code}</strong> · {comp.question_count ?? 0} questions
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-700 px-3 py-1 text-xs uppercase text-amber-300">
                    {comp.status}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {comp.status === 'draft' && (
                    <button className={secondaryButtonClass} onClick={() => publish(comp)}>Publish</button>
                  )}
                  <button className={secondaryButtonClass} onClick={() => selectCompetition(comp.id)}>
                    Manage questions
                  </button>
                  <button
                    className={secondaryButtonClass}
                    onClick={() => {
                      setEditingComp(comp)
                      setCompetitionForm({
                        title: comp.title,
                        description: comp.description || '',
                        question_time_limit: comp.question_time_limit,
                        ...(comp.scoring_config || { base: 10, speed_max: 5, streak_step: 2, streak_cap: 10 }),
                      })
                    }}
                  >
                    Edit
                  </button>
                  {comp.status === 'published' && (
                    <button className={buttonClass} onClick={() => createSession(comp)}>
                      <Play className="mr-1 inline" size={15} /> Create session
                    </button>
                  )}
                  <button className={dangerButtonClass} onClick={() => deleteCompetition(comp)}>
                    <Trash2 size={14} className="inline" />
                  </button>
                </div>
              </div>
            ))}

            {selectedCompetition && (
              <div className="rounded-2xl border border-amber-500/30 bg-slate-900 p-5">
                <h3 className="font-bold text-amber-300">Questions in: {selectedCompetition.title}</h3>
                <p className="mt-1 text-xs text-slate-400">Switch to the Questions tab to attach more questions.</p>
                <div className="mt-4 space-y-2">
                  {(selectedCompetition.questions || []).map((q, idx) => (
                    <div key={q.competition_question_id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 px-4 py-3 text-sm">
                      <span>{q.sequence}. {q.text}</span>
                      <div className="flex gap-1">
                        <button className={secondaryButtonClass} onClick={() => moveQuestion(idx, -1)}><ArrowUp size={14} /></button>
                        <button className={secondaryButtonClass} onClick={() => moveQuestion(idx, 1)}><ArrowDown size={14} /></button>
                        <button className={dangerButtonClass} onClick={() => detachQuestion(q.competition_question_id)}><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'questions' && (
        <div className="mt-4 grid gap-6 md:grid-cols-[420px_1fr]">
          <form onSubmit={saveQuestion} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 font-bold">{editingQuestionId ? 'Edit question' : 'New question'}</h2>
            <div className="space-y-3">
              <textarea required minLength={5} placeholder="Question text" value={questionForm.text} onChange={(e) => setQuestionForm({ ...questionForm, text: e.target.value })} className={inputClass} />
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="Category" value={questionForm.category} onChange={(e) => setQuestionForm({ ...questionForm, category: e.target.value })} className={inputClass} />
                <select value={questionForm.difficulty} onChange={(e) => setQuestionForm({ ...questionForm, difficulty: e.target.value })} className={inputClass}>
                  <option>easy</option>
                  <option>medium</option>
                  <option>hard</option>
                </select>
              </div>
              {questionForm.options.map((option, index) => (
                <div key={index} className="flex gap-2">
                  <input required placeholder={`Option ${index + 1}`} value={option.text} onChange={(e) => setQuestionForm({ ...questionForm, options: questionForm.options.map((o, i) => (i === index ? { ...o, text: e.target.value } : o)) })} className={inputClass} />
                  <label className="flex shrink-0 items-center gap-1 text-xs text-slate-300">
                    <input type="radio" name="correct" checked={option.is_correct} onChange={() => updateCorrect(index)} />
                    Correct
                  </label>
                </div>
              ))}
              <textarea placeholder="Explanation" value={questionForm.explanation} onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })} className={inputClass} />
              <button className={`w-full ${buttonClass}`}>{editingQuestionId ? 'Update question' : 'Create question'}</button>
              {editingQuestionId && (
                <button type="button" onClick={() => { setEditingQuestionId(null); setQuestionForm(emptyQuestion()) }} className={`w-full ${secondaryButtonClass}`}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-1 gap-2">
                <input placeholder="Search questions..." value={questionSearch} onChange={(e) => setQuestionSearch(e.target.value)} className={inputClass} />
                <button className={secondaryButtonClass} onClick={() => loadOrganization()}>Filter</button>
              </div>
              <Link to="/ai-generator" className={buttonClass}>
                <Sparkles size={15} className="mr-1.5 inline" /> Generate with AI
              </Link>
            </div>
            {questions.map((q) => (
              <div key={q.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-bold">{q.text}</h2>
                    <p className="mt-1 text-sm text-slate-400">{q.category} · {q.difficulty}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      className={secondaryButtonClass}
                      onClick={() => {
                        setEditingQuestionId(q.id)
                        setQuestionForm({
                          text: q.text,
                          category: q.category,
                          difficulty: q.difficulty,
                          explanation: q.explanation || '',
                          options: (q.options || []).map((o, i) => ({ text: o.text, is_correct: i === 0 })),
                        })
                      }}
                    >
                      Edit
                    </button>
                    <button className={dangerButtonClass} onClick={() => deleteQuestion(q)}><Trash2 size={14} /></button>
                  </div>
                </div>
                {selectedCompetition && (
                  <button className={`${secondaryButtonClass} mt-3`} onClick={() => attachQuestion(q.id)}>
                    Attach to {selectedCompetition.title}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'live' && (
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Live session</h2>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} />
                Auto-advance new sessions
              </label>
            </div>
            {session ? (
              <div className="mt-4 space-y-3">
                <code className="block break-all text-sm text-amber-300">{session.id}</code>
                <p>
                  Status: <strong className="uppercase">{sessionState?.status || session.status}</strong>
                  {sessionState && (
                    <span className="ml-3 text-sm text-slate-400">
                      Q {(sessionState.current_question_index ?? 0) + 1}/{sessionState.total_questions} · Answered {sessionState.answered_count}/{sessionState.participant_count}
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button className={buttonClass} onClick={() => sessionAction('start')}><Radio className="mr-1 inline" size={15} />Start</button>
                  <button className={secondaryButtonClass} onClick={() => sessionAction('pause')}><Pause className="mr-1 inline" size={15} />Pause</button>
                  <button className={secondaryButtonClass} onClick={() => sessionAction('resume')}><Play className="mr-1 inline" size={15} />Resume</button>
                  <button className={secondaryButtonClass} onClick={() => sessionAction('advance')}>Advance / reveal</button>
                  <button className={dangerButtonClass} onClick={() => sessionAction('end')}><Square className="mr-1 inline" size={14} />End</button>
                  <button className={secondaryButtonClass} onClick={() => navigate(`/arena/${session.id}?spectator=1`)}>Open arena</button>
                </div>
                <div className="pt-4">
                  <h3 className="text-sm font-bold text-slate-300">Registered participants ({participants.length})</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {participants.map((p) => (
                      <span key={p.id} className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs">{p.display_name}</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-slate-400">Create or select a published competition session to manage live delivery.</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Leaderboard</h2>
              <button className={secondaryButtonClass} onClick={() => refreshSessionPanel()}>Refresh</button>
            </div>
            <div className="mt-4 space-y-2">
              {leaderboard.map((row) => (
                <div key={row.rank} className="flex justify-between rounded-xl bg-slate-950 px-4 py-3">
                  <span>{row.rank}. {row.display_name}</span>
                  <strong>{row.points} pts</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'team' && (
        <div className="mt-4 grid gap-6 md:grid-cols-[360px_1fr]">
          <form onSubmit={inviteMember} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold"><Users size={18} className="text-amber-400" /> Add team member</h2>
            <div className="space-y-3">
              <input type="email" required placeholder="Member email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} className={inputClass} />
              <input placeholder="Full name (if new user)" value={inviteForm.full_name} onChange={(e) => setInviteForm({ ...inviteForm, full_name: e.target.value })} className={inputClass} />
              <input type="password" placeholder="Initial password (if new user, min 10 chars)" value={inviteForm.password} onChange={(e) => setInviteForm({ ...inviteForm, password: e.target.value })} className={inputClass} />
              <select value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })} className={inputClass}>
                <option value="editor">editor</option>
                <option value="admin">admin</option>
                <option value="viewer">viewer</option>
                <option value="owner">owner</option>
              </select>
              <button className={`w-full ${buttonClass}`}>Add / invite member</button>
            </div>
          </form>

          <div className="space-y-4">
            <div className="space-y-2">
              {members.map((m) => (
                <div key={m.membership_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
                  <div>
                    <p className="font-bold">{m.full_name} {!m.is_active && <span className="text-xs text-red-400">(inactive)</span>}</p>
                    <p className="text-sm text-slate-400">{m.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select value={m.role} onChange={(e) => updateMemberRole(m.membership_id, e.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm">
                      <option value="owner">owner</option>
                      <option value="admin">admin</option>
                      <option value="editor">editor</option>
                      <option value="viewer">viewer</option>
                    </select>
                    <button className={dangerButtonClass} onClick={() => removeMember(m.membership_id)}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>

            {auditLogs.length > 0 && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h3 className="mb-3 font-bold">Recent audit logs</h3>
                <div className="space-y-2 text-xs">
                  {auditLogs.slice(0, 15).map((log) => (
                    <div key={log.id} className="flex justify-between rounded-lg bg-slate-950 px-3 py-2">
                      <span className="text-amber-300">{log.action} ({log.resource_type})</span>
                      <span className="text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </Shell>
  )
}
