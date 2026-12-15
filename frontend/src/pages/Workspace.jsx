import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  LayoutDashboard,
  Layers,
  Pause,
  Play,
  PlusCircle,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Users,
} from 'lucide-react'
import api from '../api'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmModal,
  DataTable,
  EmptyState,
  Field,
  LoadingState,
  PageTitle,
  Shell,
  buttonClass,
  errorText,
  inputClass,
  secondaryButtonClass,
  selectClass,
  textareaClass,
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

const VALID_TABS = new Set(['overview', 'competitions', 'questions', 'live', 'team'])

const WORKSPACE_NAV = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'competitions', label: 'Competitions', icon: Layers },
  { id: 'questions', label: 'Questions', icon: BookOpen },
  { id: 'live', label: 'Live & Participants', icon: Radio },
  { id: 'team', label: 'Team & Audit', icon: Users },
]

export default function Workspace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab') || 'overview'
  const tab = VALID_TABS.has(rawTab) ? rawTab : 'overview'

  const setTab = (nextTab) => {
    if (nextTab === 'overview') {
      setSearchParams({})
    } else {
      setSearchParams({ tab: nextTab })
    }
  }

  const [orgs, setOrgs] = useState([])
  const [orgId, setOrgId] = useState(localStorage.getItem('qa_org_id') || '')
  const [workspace, setWorkspace] = useState(null)
  const [loadingOrg, setLoadingOrg] = useState(false)
  const [competitions, setCompetitions] = useState([])
  const [questions, setQuestions] = useState([])
  const [members, setMembers] = useState([])
  const [auditLogs, setAuditLogs] = useState([])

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
  const [confirmState, setConfirmState] = useState(null)
  const [confirmBusy, setConfirmBusy] = useState(false)

  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const navigate = useNavigate()
  const compTitleRef = useRef(null)
  const questionTextRef = useRef(null)

  const canEdit = ['owner', 'admin', 'editor'].includes(workspace?.role)

  const loadOrganization = async (id = orgId) => {
    if (!id) return
    setError('')
    setLoadingOrg(true)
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
      } else {
        setAuditLogs([])
      }

      if (selectedCompetition) {
        const stillExists = cs.data.find((c) => c.id === selectedCompetition.id)
        if (stillExists) await selectCompetition(stillExists.id, id)
        else setSelectedCompetition(null)
      }
    } catch (err) {
      setWorkspace(null)
      setError(errorText(err, 'Could not load organization'))
    } finally {
      setLoadingOrg(false)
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
      setCompetitionForm({
        title: '',
        description: '',
        question_time_limit: 30,
        base: 10,
        speed_max: 5,
        streak_step: 2,
        streak_cap: 10,
      })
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

  const runConfirmedAction = async () => {
    if (!confirmState?.action) return
    setConfirmBusy(true)
    try {
      await confirmState.action()
    } finally {
      setConfirmBusy(false)
      setConfirmState(null)
    }
  }

  if (!localStorage.getItem('qa_token')) {
    return (
      <Shell>
        <Card className="mx-auto max-w-md p-6">
          <Alert error="Organization authentication required" className="mt-0" />
          <div className="mt-4">
            <Link className={buttonClass} to="/login">
              Sign in
            </Link>
          </div>
        </Card>
      </Shell>
    )
  }

  const publishedCount = competitions.filter((c) => c.status === 'published').length
  const activeMembersCount = members.filter((m) => m.is_active).length

  return (
    <Shell wide>
      <PageTitle
        title={workspace ? workspace.organization.name : 'Organization Workspace'}
        subtitle={
          workspace ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span>Role:</span>
              <Badge variant="navy">{workspace.role}</Badge>
              <span>Status:</span>
              <Badge variant={workspace.organization.status === 'active' ? 'success' : 'warning'}>
                {workspace.organization.status}
              </Badge>
            </span>
          ) : (
            'Select and manage your organization workspace'
          )
        }
        action={
          <>
            {orgs.length > 0 ? (
              <select
                aria-label="Select organization"
                value={orgId}
                onChange={(e) => {
                  setOrgId(e.target.value)
                  loadOrganization(e.target.value)
                }}
                className="h-9 rounded-lg border border-[#D9D5CB] bg-white px-3 text-sm text-[#242424] outline-none focus:border-[#253B53]"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.role} · {o.status})
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="Organization UUID"
                value={orgId}
                onChange={(e) => setOrgId(e.target.value)}
                onBlur={() => loadOrganization()}
                placeholder="Organization UUID"
                className="h-9 rounded-lg border border-[#D9D5CB] bg-white px-3 text-sm"
              />
            )}
            <Link to="/ai-generator" className={secondaryButtonClass}>
              <Sparkles size={15} className="text-[#477C76]" /> AI Generator
            </Link>
          </>
        }
      />

      <Alert error={error} message={message} className="mb-5 mt-0" />

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        {/* Workspace sidebar / mobile horizontal nav */}
        <aside aria-label="Workspace sections">
          <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:rounded-lg lg:border lg:border-[#E7E4DC] lg:bg-white lg:p-2">
            {WORKSPACE_NAV.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#253B53] text-white'
                      : 'border border-[#E7E4DC] bg-white text-[#686868] hover:bg-[#F3F1EB] hover:text-[#242424] lg:border-0'
                  }`}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">
          {loadingOrg && !workspace ? (
            <LoadingState label="Loading workspace..." />
          ) : (
            <>
              {/* OVERVIEW / DASHBOARD TAB */}
              {tab === 'overview' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card className="p-4">
                      <p className="text-xs font-medium text-[#686868]">Competitions</p>
                      <p className="mt-1.5 text-2xl font-semibold text-[#242424]">{competitions.length}</p>
                      <p className="mt-1 text-xs text-[#686868]">{publishedCount} published</p>
                    </Card>
                    <Card className="p-4">
                      <p className="text-xs font-medium text-[#686868]">Question Bank</p>
                      <p className="mt-1.5 text-2xl font-semibold text-[#242424]">{questions.length}</p>
                      <p className="mt-1 text-xs text-[#686868]">Reusable questions</p>
                    </Card>
                    <Card className="p-4">
                      <p className="text-xs font-medium text-[#686868]">Team Members</p>
                      <p className="mt-1.5 text-2xl font-semibold text-[#242424]">{activeMembersCount}</p>
                      <p className="mt-1 text-xs text-[#686868]">{members.length} total memberships</p>
                    </Card>
                    <Card className="p-4">
                      <p className="text-xs font-medium text-[#686868]">Active Session</p>
                      <p className="mt-1.5 text-lg font-semibold capitalize text-[#242424]">
                        {sessionState?.status || session?.status || 'None'}
                      </p>
                      <p className="mt-1 text-xs text-[#686868]">
                        {session ? `${participants.length} registered players` : 'Select a competition to host'}
                      </p>
                    </Card>
                  </div>

                  <Card>
                    <CardHeader
                      title="Quick Actions"
                      description="Jump directly to authoring, AI question generation, or live session control."
                    />
                    <CardBody className="flex flex-wrap gap-2.5">
                      <Button onClick={() => setTab('competitions')}>
                        <PlusCircle size={15} /> Create Competition
                      </Button>
                      <Button variant="secondary" onClick={() => setTab('questions')}>
                        <BookOpen size={15} /> Add Questions
                      </Button>
                      <Link to="/ai-generator" className={secondaryButtonClass}>
                        <Sparkles size={15} className="text-[#477C76]" /> Generate with AI
                      </Link>
                      <Button variant="secondary" onClick={() => setTab('live')}>
                        <Radio size={15} /> Live Session Control
                      </Button>
                    </CardBody>
                  </Card>

                  <Card>
                    <CardHeader
                      title="Competitions"
                      description="Recent competitions in this organization."
                      action={
                        <Button variant="ghost" size="sm" onClick={() => setTab('competitions')}>
                          Manage all
                        </Button>
                      }
                    />
                    <CardBody className="p-0">
                      <DataTable
                        className="!border-0 !rounded-none"
                        rows={competitions.slice(0, 6)}
                        rowKey={(c) => c.id}
                        empty={
                          <div className="p-5">
                            <EmptyState
                              icon={Layers}
                              title="You haven't created a competition yet."
                              description="Create your first competition to organize questions, configure scoring, and host a live session."
                              action={
                                <Button onClick={() => setTab('competitions')}>
                                  <PlusCircle size={15} /> Create Competition
                                </Button>
                              }
                            />
                          </div>
                        }
                        columns={[
                          {
                            key: 'title',
                            header: 'Title',
                            render: (c) => (
                              <div>
                                <p className="font-medium text-[#242424]">{c.title}</p>
                                {c.description && <p className="text-xs text-[#686868]">{c.description}</p>}
                              </div>
                            ),
                          },
                          {
                            key: 'code',
                            header: 'Code',
                            render: (c) => (
                              <code className="rounded bg-[#F3F1EB] px-2 py-0.5 text-xs font-semibold text-[#253B53]">
                                {c.competition_code}
                              </code>
                            ),
                          },
                          {
                            key: 'questions',
                            header: 'Questions',
                            render: (c) => <span className="text-[#686868]">{c.question_count ?? 0}</span>,
                          },
                          {
                            key: 'status',
                            header: 'Status',
                            render: (c) => (
                              <Badge variant={c.status === 'published' ? 'success' : 'warning'}>{c.status}</Badge>
                            ),
                          },
                          {
                            key: 'actions',
                            header: 'Action',
                            headerClass: 'text-right',
                            cellClass: 'text-right',
                            render: (c) => (
                              <div className="inline-flex gap-2">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    selectCompetition(c.id)
                                    setTab('competitions')
                                  }}
                                >
                                  Open
                                </Button>
                                {c.status === 'published' && (
                                  <Button size="sm" onClick={() => createSession(c)}>
                                    Host
                                  </Button>
                                )}
                              </div>
                            ),
                          },
                        ]}
                      />
                    </CardBody>
                  </Card>
                </>
              )}

              {/* COMPETITIONS TAB */}
              {tab === 'competitions' && (
                <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
                  <Card className="h-fit">
                    <CardHeader
                      title={editingComp ? 'Edit competition' : 'New competition'}
                      description="Configure timing and scoring parameters."
                    />
                    <CardBody>
                      <form onSubmit={createCompetition} className="space-y-3.5">
                        <Field label="Competition title" htmlFor="comp-title">
                          <input
                            id="comp-title"
                            ref={compTitleRef}
                            required
                            minLength={3}
                            placeholder="Enter competition name"
                            value={competitionForm.title}
                            onChange={(e) => setCompetitionForm({ ...competitionForm, title: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Description" htmlFor="comp-desc">
                          <textarea
                            id="comp-desc"
                            rows={2}
                            placeholder="Optional short summary"
                            value={competitionForm.description}
                            onChange={(e) => setCompetitionForm({ ...competitionForm, description: e.target.value })}
                            className={textareaClass}
                          />
                        </Field>
                        <Field label="Question time limit (seconds)" htmlFor="comp-limit">
                          <input
                            id="comp-limit"
                            type="number"
                            min="5"
                            max="180"
                            value={competitionForm.question_time_limit}
                            onChange={(e) =>
                              setCompetitionForm({ ...competitionForm, question_time_limit: Number(e.target.value) })
                            }
                            className={inputClass}
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Base pts" htmlFor="comp-base">
                            <input
                              id="comp-base"
                              type="number"
                              min="0"
                              value={competitionForm.base}
                              onChange={(e) => setCompetitionForm({ ...competitionForm, base: Number(e.target.value) })}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Speed max" htmlFor="comp-speed">
                            <input
                              id="comp-speed"
                              type="number"
                              min="0"
                              value={competitionForm.speed_max}
                              onChange={(e) =>
                                setCompetitionForm({ ...competitionForm, speed_max: Number(e.target.value) })
                              }
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Streak step" htmlFor="comp-step">
                            <input
                              id="comp-step"
                              type="number"
                              min="0"
                              value={competitionForm.streak_step}
                              onChange={(e) =>
                                setCompetitionForm({ ...competitionForm, streak_step: Number(e.target.value) })
                              }
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Streak cap" htmlFor="comp-cap">
                            <input
                              id="comp-cap"
                              type="number"
                              min="0"
                              value={competitionForm.streak_cap}
                              onChange={(e) =>
                                setCompetitionForm({ ...competitionForm, streak_cap: Number(e.target.value) })
                              }
                              className={inputClass}
                            />
                          </Field>
                        </div>
                        <div className="space-y-2 pt-1">
                          <Button type="submit" disabled={!canEdit} className="w-full">
                            {editingComp ? 'Update competition' : 'Create competition'}
                          </Button>
                          {editingComp && (
                            <Button variant="secondary" onClick={() => setEditingComp(null)} className="w-full">
                              Cancel edit
                            </Button>
                          )}
                        </div>
                      </form>
                    </CardBody>
                  </Card>

                  <div className="min-w-0 space-y-5">
                    <DataTable
                      rows={competitions}
                      rowKey={(c) => c.id}
                      empty={
                        <EmptyState
                          icon={Layers}
                          title="You haven't created a competition yet."
                          description="Fill in the competition form to create a draft, attach questions, and publish when ready."
                          action={
                            <Button onClick={() => compTitleRef.current?.focus()}>
                              <PlusCircle size={15} /> Create Competition
                            </Button>
                          }
                        />
                      }
                      columns={[
                        {
                          key: 'title',
                          header: 'Competition',
                          render: (comp) => (
                            <div>
                              <p className="font-medium text-[#242424]">{comp.title}</p>
                              <p className="text-xs text-[#686868]">
                                {comp.description || 'No description'} · {comp.question_count ?? 0} questions
                              </p>
                            </div>
                          ),
                        },
                        {
                          key: 'code',
                          header: 'Code',
                          render: (comp) => (
                            <code className="rounded bg-[#F3F1EB] px-2 py-0.5 text-xs font-semibold text-[#253B53]">
                              {comp.competition_code}
                            </code>
                          ),
                        },
                        {
                          key: 'status',
                          header: 'Status',
                          render: (comp) => (
                            <Badge variant={comp.status === 'published' ? 'success' : 'warning'}>{comp.status}</Badge>
                          ),
                        },
                        {
                          key: 'actions',
                          header: 'Actions',
                          headerClass: 'text-right',
                          cellClass: 'text-right',
                          render: (comp) => (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {comp.status === 'draft' && canEdit && (
                                <Button variant="secondary" size="sm" onClick={() => publish(comp)}>
                                  Publish
                                </Button>
                              )}
                              <Button variant="secondary" size="sm" onClick={() => selectCompetition(comp.id)}>
                                Manage questions
                              </Button>
                              {canEdit && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setEditingComp(comp)
                                    setCompetitionForm({
                                      title: comp.title,
                                      description: comp.description || '',
                                      question_time_limit: comp.question_time_limit,
                                      ...(comp.scoring_config || {
                                        base: 10,
                                        speed_max: 5,
                                        streak_step: 2,
                                        streak_cap: 10,
                                      }),
                                    })
                                  }}
                                >
                                  Edit
                                </Button>
                              )}
                              {comp.status === 'published' && canEdit && (
                                <Button size="sm" onClick={() => createSession(comp)}>
                                  <Play size={13} /> Create session
                                </Button>
                              )}
                              {canEdit && (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  aria-label={`Delete ${comp.title}`}
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Delete "${comp.title}"?`,
                                      description:
                                        'Competitions with past sessions will be archived; draft competitions without sessions will be permanently deleted.',
                                      confirmLabel: 'Delete competition',
                                      action: () => deleteCompetition(comp),
                                    })
                                  }
                                >
                                  <Trash2 size={13} />
                                </Button>
                              )}
                            </div>
                          ),
                        },
                      ]}
                    />

                    {selectedCompetition && (
                      <Card>
                        <CardHeader
                          title={`Questions in: ${selectedCompetition.title}`}
                          description="Reorder or detach assigned questions. Switch to Questions to attach more."
                          action={
                            <Button variant="secondary" size="sm" onClick={() => setTab('questions')}>
                              Attach from Question Bank
                            </Button>
                          }
                        />
                        <CardBody>
                          {(selectedCompetition.questions || []).length === 0 ? (
                            <EmptyState
                              icon={BookOpen}
                              title="No questions attached yet."
                              description="Attach questions from your Question Bank or generate new ones with AI."
                              action={
                                <Button variant="secondary" onClick={() => setTab('questions')}>
                                  Browse Question Bank
                                </Button>
                              }
                            />
                          ) : (
                            <div className="divide-y divide-[#E7E4DC] rounded-lg border border-[#E7E4DC]">
                              {(selectedCompetition.questions || []).map((q, idx) => (
                                <div
                                  key={q.competition_question_id}
                                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                                >
                                  <span className="font-medium text-[#242424]">
                                    <span className="mr-2 text-[#929292]">{q.sequence}.</span>
                                    {q.text}
                                  </span>
                                  {canEdit && (
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        aria-label="Move question up"
                                        disabled={idx === 0}
                                        onClick={() => moveQuestion(idx, -1)}
                                      >
                                        <ArrowUp size={13} />
                                      </Button>
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        aria-label="Move question down"
                                        disabled={idx === selectedCompetition.questions.length - 1}
                                        onClick={() => moveQuestion(idx, 1)}
                                      >
                                        <ArrowDown size={13} />
                                      </Button>
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        aria-label="Detach question"
                                        onClick={() => detachQuestion(q.competition_question_id)}
                                      >
                                        <Trash2 size={13} />
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </CardBody>
                      </Card>
                    )}
                  </div>
                </div>
              )}

              {/* QUESTIONS TAB */}
              {tab === 'questions' && (
                <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
                  <Card className="h-fit">
                    <CardHeader
                      title={editingQuestionId ? 'Edit question' : 'New question'}
                      description="All questions require 4 options with 1 correct answer."
                    />
                    <CardBody>
                      <form onSubmit={saveQuestion} className="space-y-3.5">
                        <Field label="Question text" htmlFor="q-text">
                          <textarea
                            id="q-text"
                            ref={questionTextRef}
                            required
                            rows={3}
                            minLength={5}
                            placeholder="Enter question prompt"
                            value={questionForm.text}
                            onChange={(e) => setQuestionForm({ ...questionForm, text: e.target.value })}
                            className={textareaClass}
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Category" htmlFor="q-cat">
                            <input
                              id="q-cat"
                              placeholder="e.g. Science"
                              value={questionForm.category}
                              onChange={(e) => setQuestionForm({ ...questionForm, category: e.target.value })}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Difficulty" htmlFor="q-diff">
                            <select
                              id="q-diff"
                              value={questionForm.difficulty}
                              onChange={(e) => setQuestionForm({ ...questionForm, difficulty: e.target.value })}
                              className={selectClass}
                            >
                              <option value="easy">easy</option>
                              <option value="medium">medium</option>
                              <option value="hard">hard</option>
                            </select>
                          </Field>
                        </div>

                        <div className="space-y-2">
                          <span className="block text-xs font-medium text-[#242424]">
                            Answer options {editingQuestionId ? '(confirm correct option before saving)' : ''}
                          </span>
                          {questionForm.options.map((option, index) => (
                            <div key={index} className="flex items-center gap-2">
                              <input
                                required
                                aria-label={`Option ${index + 1}`}
                                placeholder={`Option ${index + 1}`}
                                value={option.text}
                                onChange={(e) =>
                                  setQuestionForm({
                                    ...questionForm,
                                    options: questionForm.options.map((o, i) =>
                                      i === index ? { ...o, text: e.target.value } : o
                                    ),
                                  })
                                }
                                className={inputClass}
                              />
                              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-medium text-[#686868]">
                                <input
                                  type="radio"
                                  name="correct"
                                  checked={option.is_correct}
                                  onChange={() => updateCorrect(index)}
                                  className="h-4 w-4 accent-[#253B53]"
                                />
                                Correct
                              </label>
                            </div>
                          ))}
                        </div>

                        <Field label="Explanation (optional)" htmlFor="q-exp">
                          <textarea
                            id="q-exp"
                            rows={2}
                            placeholder="Shown after answer reveal"
                            value={questionForm.explanation}
                            onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })}
                            className={textareaClass}
                          />
                        </Field>

                        <div className="space-y-2 pt-1">
                          <Button type="submit" disabled={!canEdit} className="w-full">
                            {editingQuestionId ? 'Update question' : 'Create question'}
                          </Button>
                          {editingQuestionId && (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setEditingQuestionId(null)
                                setQuestionForm(emptyQuestion())
                              }}
                              className="w-full"
                            >
                              Cancel edit
                            </Button>
                          )}
                        </div>
                      </form>
                    </CardBody>
                  </Card>

                  <div className="min-w-0 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-[220px] flex-1 gap-2">
                        <input
                          aria-label="Search questions"
                          placeholder="Search question bank..."
                          value={questionSearch}
                          onChange={(e) => setQuestionSearch(e.target.value)}
                          className={inputClass}
                        />
                        <Button variant="secondary" onClick={() => loadOrganization()} className="shrink-0 h-10">
                          <Search size={15} /> Filter
                        </Button>
                      </div>
                      <Link to="/ai-generator" className={`${buttonClass} !h-10`}>
                        <Sparkles size={15} /> Generate with AI
                      </Link>
                    </div>

                    {questions.length === 0 ? (
                      <EmptyState
                        icon={BookOpen}
                        title="Your question bank is empty."
                        description="Create questions manually on the left or generate reviewed drafts from notes and PDFs."
                        action={
                          <div className="flex flex-wrap justify-center gap-2">
                            <Button onClick={() => questionTextRef.current?.focus()}>
                              <PlusCircle size={15} /> Add Questions
                            </Button>
                            <Link to="/ai-generator" className={secondaryButtonClass}>
                              <Sparkles size={15} className="text-[#477C76]" /> Generate with AI
                            </Link>
                          </div>
                        }
                      />
                    ) : (
                      <DataTable
                        rows={questions}
                        rowKey={(q) => q.id}
                        columns={[
                          {
                            key: 'text',
                            header: 'Question',
                            render: (q) => (
                              <div className="max-w-md">
                                <p className="font-medium text-[#242424]">{q.text}</p>
                                <p className="mt-0.5 text-xs text-[#686868]">
                                  {(q.options || []).map((o) => o.text).join(' · ')}
                                </p>
                              </div>
                            ),
                          },
                          {
                            key: 'meta',
                            header: 'Category & Difficulty',
                            render: (q) => (
                              <div className="flex flex-wrap gap-1.5">
                                <Badge variant="neutral">{q.category}</Badge>
                                <Badge
                                  variant={
                                    q.difficulty === 'hard'
                                      ? 'danger'
                                      : q.difficulty === 'easy'
                                      ? 'success'
                                      : 'warning'
                                  }
                                >
                                  {q.difficulty}
                                </Badge>
                              </div>
                            ),
                          },
                          {
                            key: 'actions',
                            header: 'Actions',
                            headerClass: 'text-right',
                            cellClass: 'text-right',
                            render: (q) => (
                              <div className="flex flex-wrap justify-end gap-1.5">
                                {selectedCompetition && canEdit && (
                                  <Button variant="teal" size="sm" onClick={() => attachQuestion(q.id)}>
                                    Attach
                                  </Button>
                                )}
                                {canEdit && (
                                  <>
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => {
                                        setEditingQuestionId(q.id)
                                        setQuestionForm({
                                          text: q.text,
                                          category: q.category,
                                          difficulty: q.difficulty,
                                          explanation: q.explanation || '',
                                          options: (q.options || []).map((o, i) => ({
                                            text: o.text,
                                            is_correct: i === 0,
                                          })),
                                        })
                                      }}
                                    >
                                      Edit
                                    </Button>
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      aria-label={`Delete question ${q.text}`}
                                      onClick={() =>
                                        setConfirmState({
                                          title: 'Delete this question?',
                                          description:
                                            'Questions used in competitions or past sessions will be archived to preserve historical records.',
                                          confirmLabel: 'Delete question',
                                          action: () => deleteQuestion(q),
                                        })
                                      }
                                    >
                                      <Trash2 size={13} />
                                    </Button>
                                  </>
                                )}
                              </div>
                            ),
                          },
                        ]}
                      />
                    )}
                  </div>
                </div>
              )}

              {/* LIVE & PARTICIPANTS TAB */}
              {tab === 'live' && (
                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader
                      title="Live session control"
                      description="Release questions, pause/resume, or end the active session."
                      action={
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#686868]">
                          <input
                            type="checkbox"
                            checked={autoAdvance}
                            onChange={(e) => setAutoAdvance(e.target.checked)}
                            className="h-4 w-4 accent-[#253B53]"
                          />
                          Auto-advance new sessions
                        </label>
                      }
                    />
                    <CardBody>
                      {session ? (
                        <div className="space-y-4">
                          <div className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-3.5">
                            <p className="text-xs text-[#686868]">Session ID</p>
                            <code className="mt-0.5 block break-all text-xs font-medium text-[#253B53]">
                              {session.id}
                            </code>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <Badge
                                variant={
                                  (sessionState?.status || session.status) === 'live'
                                    ? 'success'
                                    : (sessionState?.status || session.status) === 'paused'
                                    ? 'warning'
                                    : 'navy'
                                }
                              >
                                {(sessionState?.status || session.status).toUpperCase()}
                              </Badge>
                              {sessionState && (
                                <span className="text-xs text-[#686868]">
                                  Question {(sessionState.current_question_index ?? 0) + 1}/
                                  {sessionState.total_questions} · Answered {sessionState.answered_count}/
                                  {sessionState.participant_count}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button disabled={!canEdit} onClick={() => sessionAction('start')}>
                              <Radio size={14} /> Start
                            </Button>
                            <Button variant="secondary" disabled={!canEdit} onClick={() => sessionAction('pause')}>
                              <Pause size={14} /> Pause
                            </Button>
                            <Button variant="secondary" disabled={!canEdit} onClick={() => sessionAction('resume')}>
                              <Play size={14} /> Resume
                            </Button>
                            <Button variant="teal" disabled={!canEdit} onClick={() => sessionAction('advance')}>
                              Advance / reveal
                            </Button>
                            <Button
                              variant="danger"
                              disabled={!canEdit}
                              onClick={() =>
                                setConfirmState({
                                  title: 'End live session?',
                                  description:
                                    'Ending the session closes active play and finalizes the results leaderboard.',
                                  confirmLabel: 'End session',
                                  action: () => sessionAction('end'),
                                })
                              }
                            >
                              <Square size={13} /> End
                            </Button>
                            <Button
                              variant="secondary"
                              onClick={() =>
                                navigate(
                                  `/arena/${session.id}?spectator=1&title=${encodeURIComponent(selectedCompetition.title)}`
                                )
                              }
                            >
                              Open arena
                            </Button>
                          </div>

                          <div className="border-t border-[#E7E4DC] pt-4">
                            <h3 className="text-xs font-semibold text-[#242424]">
                              Registered participants ({participants.length})
                            </h3>
                            {participants.length === 0 ? (
                              <p className="mt-1.5 text-xs text-[#686868]">
                                No players have joined yet. Share the competition code via Join Arena.
                              </p>
                            ) : (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {participants.map((p) => (
                                  <Badge key={p.id} variant="neutral">
                                    {p.display_name}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <EmptyState
                          icon={Radio}
                          title="No active session selected"
                          description="Publish a competition and click Create session to manage live delivery and participants."
                          action={
                            <Button variant="secondary" onClick={() => setTab('competitions')}>
                              Go to Competitions
                            </Button>
                          }
                        />
                      )}
                    </CardBody>
                  </Card>

                  <Card>
                    <CardHeader
                      title="Leaderboard"
                      description="Current session rankings."
                      action={
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={!session}
                          onClick={() => refreshSessionPanel()}
                        >
                          <RefreshCw size={13} /> Refresh
                        </Button>
                      }
                    />
                    <CardBody className="p-0">
                      <DataTable
                        className="!border-0 !rounded-none"
                        rows={leaderboard}
                        rowKey={(row) => row.rank}
                        empty={
                          <div className="p-5">
                            <EmptyState
                              icon={Users}
                              title="No leaderboard entries yet"
                              description="Rankings will appear once participants register and answer questions."
                            />
                          </div>
                        }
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
                </div>
              )}

              {/* TEAM & AUDIT TAB */}
              {tab === 'team' && (
                <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
                  <Card className="h-fit">
                    <CardHeader title="Add team member" description="Grant workspace access by role." />
                    <CardBody>
                      <form onSubmit={inviteMember} className="space-y-3.5">
                        <Field label="Member email" htmlFor="invite-email">
                          <input
                            id="invite-email"
                            type="email"
                            required
                            placeholder="colleague@organization.edu"
                            value={inviteForm.email}
                            onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Full name (if new user)" htmlFor="invite-name">
                          <input
                            id="invite-name"
                            placeholder="Optional for existing users"
                            value={inviteForm.full_name}
                            onChange={(e) => setInviteForm({ ...inviteForm, full_name: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Initial password (if new user)" htmlFor="invite-pass">
                          <input
                            id="invite-pass"
                            type="password"
                            placeholder="Minimum 10 characters"
                            value={inviteForm.password}
                            onChange={(e) => setInviteForm({ ...inviteForm, password: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Role" htmlFor="invite-role">
                          <select
                            id="invite-role"
                            value={inviteForm.role}
                            onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                            className={selectClass}
                          >
                            <option value="editor">editor</option>
                            <option value="admin">admin</option>
                            <option value="viewer">viewer</option>
                            <option value="owner">owner</option>
                          </select>
                        </Field>
                        <Button type="submit" className="w-full">
                          Add / invite member
                        </Button>
                      </form>
                    </CardBody>
                  </Card>

                  <div className="min-w-0 space-y-6">
                    <Card>
                      <CardHeader title="Organization members" description={`${members.length} member(s)`} />
                      <CardBody className="p-0">
                        <DataTable
                          className="!border-0 !rounded-none"
                          rows={members}
                          rowKey={(m) => m.membership_id}
                          columns={[
                            {
                              key: 'member',
                              header: 'Member',
                              render: (m) => (
                                <div>
                                  <p className="font-medium text-[#242424]">
                                    {m.full_name}{' '}
                                    {!m.is_active && <Badge variant="danger">inactive</Badge>}
                                  </p>
                                  <p className="text-xs text-[#686868]">{m.email}</p>
                                </div>
                              ),
                            },
                            {
                              key: 'role',
                              header: 'Role',
                              render: (m) => (
                                <select
                                  aria-label={`Role for ${m.email}`}
                                  value={m.role}
                                  onChange={(e) => updateMemberRole(m.membership_id, e.target.value)}
                                  className="h-8 rounded-md border border-[#D9D5CB] bg-white px-2 text-xs text-[#242424]"
                                >
                                  <option value="owner">owner</option>
                                  <option value="admin">admin</option>
                                  <option value="editor">editor</option>
                                  <option value="viewer">viewer</option>
                                </select>
                              ),
                            },
                            {
                              key: 'actions',
                              header: 'Action',
                              headerClass: 'text-right',
                              cellClass: 'text-right',
                              render: (m) => (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  aria-label={`Remove ${m.email}`}
                                  onClick={() =>
                                    setConfirmState({
                                      title: `Remove ${m.full_name || m.email}?`,
                                      description: 'This revokes their access to the organization workspace.',
                                      confirmLabel: 'Remove member',
                                      action: () => removeMember(m.membership_id),
                                    })
                                  }
                                >
                                  <Trash2 size={13} />
                                </Button>
                              ),
                            },
                          ]}
                        />
                      </CardBody>
                    </Card>

                    {auditLogs.length > 0 && (
                      <Card>
                        <CardHeader title="Recent audit logs" description="Latest administrative and authoring events." />
                        <CardBody className="p-0">
                          <DataTable
                            className="!border-0 !rounded-none"
                            rows={auditLogs.slice(0, 15)}
                            rowKey={(log) => log.id}
                            columns={[
                              {
                                key: 'action',
                                header: 'Event',
                                render: (log) => <Badge variant="navy">{log.action}</Badge>,
                              },
                              {
                                key: 'resource',
                                header: 'Resource',
                                render: (log) => <span className="text-xs text-[#686868]">{log.resource_type}</span>,
                              },
                              {
                                key: 'time',
                                header: 'Timestamp',
                                headerClass: 'text-right',
                                cellClass: 'text-right',
                                render: (log) => (
                                  <span className="text-xs text-[#686868]">
                                    {new Date(log.created_at).toLocaleString()}
                                  </span>
                                ),
                              },
                            ]}
                          />
                        </CardBody>
                      </Card>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        busy={confirmBusy}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />
    </Shell>
  )
}
