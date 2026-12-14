import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Cpu,
  Edit3,
  FileText,
  History,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import api from '../api'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  PageTitle,
  Shell,
  buttonClass,
  errorText,
  inputClass,
  secondaryButtonClass,
  selectClass,
  textareaClass,
} from '../components/ui'

const STATUS_BADGE_VARIANT = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
}

export default function AIGenerator() {
  const token = localStorage.getItem('qa_token')
  const role = localStorage.getItem('qa_role')

  const [orgs, setOrgs] = useState([])
  const [orgId, setOrgId] = useState(localStorage.getItem('qa_org_id') || '')
  const [workspace, setWorkspace] = useState(null)
  const [competitions, setCompetitions] = useState([])
  const [providerInfo, setProviderInfo] = useState(null)
  const [jobs, setJobs] = useState([])
  const [usage, setUsage] = useState(null)

  const [inputMode, setInputMode] = useState('text')
  const [sourceName, setSourceName] = useState('')
  const [sourceText, setSourceText] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [config, setConfig] = useState({
    question_count: 5,
    topic: 'General',
    difficulty: 'mixed',
    cognitive_level: 'mixed',
    language: 'English',
    include_explanations: true,
    provider: '',
  })

  const [activeJob, setActiveJob] = useState(null)
  const [draftFilter, setDraftFilter] = useState('all')
  const [showPreview, setShowPreview] = useState(false)
  const [targetCompetitionId, setTargetCompetitionId] = useState('')
  const [timeLimitOverride, setTimeLimitOverride] = useState('')

  const [editingDraftId, setEditingDraftId] = useState(null)
  const [editForm, setEditForm] = useState(null)

  const [generating, setGenerating] = useState(false)
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const sourceInputRef = useRef(null)

  const canEdit = ['owner', 'admin', 'editor'].includes(workspace?.role)
  const orgActive = workspace?.organization?.status === 'active'

  const loadOrganizationData = async (id = orgId, preserveJobId = null) => {
    if (!id) return
    setError('')
    try {
      const [meRes, compRes, jobsRes, usageRes] = await Promise.all([
        api.get(`/organizations/${id}/me`),
        api.get(`/organizations/${id}/competitions`),
        api.get('/ai/generations', { params: { organization_id: id } }),
        api.get('/ai/usage', { params: { organization_id: id } }),
      ])
      setWorkspace(meRes.data)
      localStorage.setItem('qa_org_id', id)
      setCompetitions(compRes.data || [])
      setJobs(jobsRes.data || [])
      setUsage(usageRes.data || null)

      const jobToLoad = preserveJobId || jobsRes.data?.[0]?.id || null
      if (jobToLoad) {
        const jobRes = await api.get(`/ai/generations/${jobToLoad}`, {
          params: { organization_id: id },
        })
        setActiveJob(jobRes.data)
      } else {
        setActiveJob(null)
      }
    } catch (err) {
      setWorkspace(null)
      setError(errorText(err, 'Could not load AI workspace data'))
    }
  }

  useEffect(() => {
    if (!token || role === 'platform') return
    Promise.all([api.get('/auth/me'), api.get('/ai/providers')])
      .then(([meRes, provRes]) => {
        setProviderInfo(provRes.data)
        setConfig((prev) => ({
          ...prev,
          provider: provRes.data.default_provider || 'mock',
        }))
        const list = meRes.data.organizations || []
        setOrgs(list)
        const stored = localStorage.getItem('qa_org_id')
        const target =
          list.find((o) => o.id === stored)?.id ||
          list.find((o) => o.status === 'active')?.id ||
          list[0]?.id ||
          ''
        if (target) {
          setOrgId(target)
          loadOrganizationData(target)
        }
      })
      .catch((err) => {
        setError(errorText(err, 'Could not initialize AI Question Generator'))
      })
  }, [])

  const selectJob = async (jobId) => {
    setError('')
    setEditingDraftId(null)
    setEditForm(null)
    try {
      const res = await api.get(`/ai/generations/${jobId}`, {
        params: { organization_id: orgId },
      })
      setActiveJob(res.data)
    } catch (err) {
      setError(errorText(err, 'Could not load generation job'))
    }
  }

  const handleGenerate = async (e) => {
    e.preventDefault()
    if (!orgId) return
    setError('')
    setMessage('')
    setGenerating(true)
    setEditingDraftId(null)
    setEditForm(null)
    try {
      let res
      if (inputMode === 'file') {
        if (!selectedFile) {
          setError('Select a .pdf, .txt, or .md file to upload')
          setGenerating(false)
          return
        }
        const formData = new FormData()
        formData.append('organization_id', orgId)
        formData.append('file', selectedFile)
        formData.append('question_count', String(config.question_count))
        formData.append('topic', config.topic || 'General')
        formData.append('difficulty', config.difficulty)
        formData.append('cognitive_level', config.cognitive_level)
        formData.append('language', config.language || 'English')
        formData.append('include_explanations', String(config.include_explanations))
        if (config.provider) formData.append('provider', config.provider)
        res = await api.post('/ai/generations', formData)
      } else {
        res = await api.post('/ai/generations', {
          organization_id: orgId,
          source_text: sourceText,
          source_name: sourceName.trim() || 'Pasted text',
          question_count: Number(config.question_count),
          topic: config.topic || 'General',
          difficulty: config.difficulty,
          cognitive_level: config.cognitive_level,
          language: config.language || 'English',
          include_explanations: config.include_explanations,
          provider: config.provider || null,
        })
      }

      setActiveJob(res.data)
      setDraftFilter('all')
      setMessage(
        `Generated ${res.data.generated_count} draft question(s) using ${res.data.provider} (${res.data.model})${
          res.data.is_mock ? ' [Offline Mock]' : ''
        }.`
      )
      await loadOrganizationData(orgId, res.data.id)
    } catch (err) {
      setError(errorText(err, 'AI generation failed'))
    } finally {
      setGenerating(false)
    }
  }

  const startEdit = (draft) => {
    setEditingDraftId(draft.id)
    setEditForm({
      question_text: draft.question_text,
      options: (draft.options || []).map((o) => ({ id: o.id, text: o.text })),
      correct_option: draft.correct_option,
      explanation: draft.explanation || '',
      difficulty: draft.difficulty || 'medium',
      topic: draft.topic || 'General',
      cognitive_level: draft.cognitive_level || 'understanding',
      source_reference: draft.source_reference || 'Provided content',
    })
  }

  const saveEdit = async (draftId) => {
    setError('')
    setMessage('')
    setBusyAction(`save-${draftId}`)
    try {
      const res = await api.patch(
        `/ai/drafts/${draftId}`,
        {
          ...editForm,
          explanation: editForm.explanation.trim() ? editForm.explanation.trim() : null,
        },
        { params: { organization_id: orgId } }
      )
      setActiveJob((prev) =>
        prev
          ? {
              ...prev,
              drafts: (prev.drafts || []).map((d) => (d.id === draftId ? res.data : d)),
            }
          : prev
      )
      setEditingDraftId(null)
      setEditForm(null)
      setMessage('Draft updated')
    } catch (err) {
      setError(errorText(err, 'Could not update draft'))
    } finally {
      setBusyAction('')
    }
  }

  const approveDraft = async (draftId) => {
    setError('')
    setMessage('')
    setBusyAction(`approve-${draftId}`)
    try {
      const payload = {}
      if (targetCompetitionId) payload.competition_id = targetCompetitionId
      if (timeLimitOverride) payload.time_limit_seconds = Number(timeLimitOverride)
      const res = await api.post(`/ai/drafts/${draftId}/approve`, payload, {
        params: { organization_id: orgId },
      })
      setActiveJob((prev) =>
        prev
          ? {
              ...prev,
              drafts: (prev.drafts || []).map((d) => (d.id === draftId ? res.data.draft : d)),
            }
          : prev
      )
      setMessage(
        res.data.attached_competition_id
          ? 'Draft approved, saved to Question Bank, and attached to competition'
          : 'Draft approved and saved to Question Bank'
      )
      await loadOrganizationData(orgId, activeJob?.id)
    } catch (err) {
      setError(errorText(err, 'Could not approve draft'))
    } finally {
      setBusyAction('')
    }
  }

  const rejectDraft = async (draftId) => {
    setError('')
    setMessage('')
    setBusyAction(`reject-${draftId}`)
    try {
      const res = await api.post(`/ai/drafts/${draftId}/reject`, null, {
        params: { organization_id: orgId },
      })
      setActiveJob((prev) =>
        prev
          ? {
              ...prev,
              drafts: (prev.drafts || []).map((d) => (d.id === draftId ? res.data : d)),
            }
          : prev
      )
      setMessage('Draft rejected (edit it later to restore to pending)')
    } catch (err) {
      setError(errorText(err, 'Could not reject draft'))
    } finally {
      setBusyAction('')
    }
  }

  const approveAllPending = async () => {
    if (!activeJob) return
    setError('')
    setMessage('')
    setBusyAction('approve-all')
    try {
      const payload = {}
      if (targetCompetitionId) payload.competition_id = targetCompetitionId
      if (timeLimitOverride) payload.time_limit_seconds = Number(timeLimitOverride)
      const res = await api.post(`/ai/generations/${activeJob.id}/approve-all`, payload, {
        params: { organization_id: orgId },
      })
      const skipNote =
        res.data.skipped_count > 0 ? ` (${res.data.skipped_count} skipped, e.g. duplicates)` : ''
      setMessage(
        `Approved ${res.data.approved_count} draft(s) into Question Bank${
          res.data.attached_competition_id ? ' and attached to competition' : ''
        }${skipNote}.`
      )
      await loadOrganizationData(orgId, activeJob.id)
    } catch (err) {
      setError(errorText(err, 'Could not approve drafts'))
    } finally {
      setBusyAction('')
    }
  }

  if (!token) {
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

  if (role === 'platform') {
    return (
      <Shell>
        <Card className="mx-auto max-w-md p-6">
          <Alert error="AI Question Generator requires an organization workspace account." className="mt-0" />
          <div className="mt-4 flex gap-2">
            <Link className={buttonClass} to="/platform">
              Back to Platform Admin
            </Link>
            <Link className={secondaryButtonClass} to="/login">
              Organization login
            </Link>
          </div>
        </Card>
      </Shell>
    )
  }

  const selectedProviderMeta = (providerInfo?.providers || []).find(
    (p) => p.name === (config.provider || providerInfo?.default_provider)
  )
  const drafts = activeJob?.drafts || []
  const filteredDrafts =
    draftFilter === 'all' ? drafts : drafts.filter((d) => d.review_status === draftFilter)
  const pendingCount = drafts.filter((d) => d.review_status === 'pending').length

  return (
    <Shell wide>
      <PageTitle
        title="AI Question Generator"
        subtitle={
          workspace
            ? `${workspace.organization.name} · Role: ${workspace.role} · Drafts are staged for review before entering your Question Bank`
            : 'Generate structured multiple-choice question drafts from study material or documents'
        }
        action={
          <>
            {orgs.length > 0 && (
              <select
                aria-label="Select organization"
                value={orgId}
                onChange={(e) => {
                  setOrgId(e.target.value)
                  loadOrganizationData(e.target.value)
                }}
                className="h-9 rounded-lg border border-[#D9D5CB] bg-white px-3 text-sm text-[#242424] outline-none focus:border-[#253B53]"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.role} · {o.status})
                  </option>
                ))}
              </select>
            )}
            <Link to="/workspace?tab=questions" className={secondaryButtonClass}>
              Back to Question Bank
            </Link>
          </>
        }
      />

      {providerInfo && (
        <Card className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#E7E4DC] bg-[#F3F1EB] text-[#253B53]">
                <Cpu size={16} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#242424]">
                    Provider: {selectedProviderMeta?.name || providerInfo.default_provider}
                  </span>
                  <span className="text-xs text-[#686868]">({selectedProviderMeta?.model})</span>
                  {selectedProviderMeta?.is_mock ? (
                    <Badge variant="warning">Offline Mock Mode</Badge>
                  ) : (
                    <Badge variant="success">Live Provider</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#686868]">
                  {selectedProviderMeta?.is_mock
                    ? 'Deterministic offline drafts are generated locally without external API calls. Configure AI_DEFAULT_PROVIDER=gemini and GEMINI_API_KEY in backend/.env for live generation.'
                    : 'Drafts require explicit approval before saving to your Question Bank or attaching to a competition.'}
                </p>
              </div>
            </div>
            <Badge variant="neutral">
              Max {providerInfo.limits?.max_questions_per_generation ?? 20} Q/job ·{' '}
              {Math.round((providerInfo.limits?.max_file_size_bytes ?? 5242880) / (1024 * 1024))} MB upload
            </Badge>
          </div>
        </Card>
      )}

      {workspace && !orgActive && (
        <Alert
          error="This organization is not active. Platform approval is required before generating questions."
          className="mb-5 mt-0"
        />
      )}
      {workspace && orgActive && !canEdit && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-[#E7E4DC] bg-white px-4 py-3 text-sm text-[#686868]">
          <AlertTriangle size={16} className="shrink-0 text-[#B78335]" />
          <span>
            You have <strong className="text-[#242424]">{workspace.role}</strong> access. You can view jobs and drafts, while generating, editing, approving, or rejecting requires editor, admin, or owner permissions.
          </span>
        </div>
      )}

      <Alert error={error} message={message} className="mb-5 mt-0" />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* Left Authoring Column */}
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Source & Settings"
              description="Paste study material or upload a document."
            />
            <CardBody>
              <form onSubmit={handleGenerate} className="space-y-4">
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#E7E4DC] bg-[#F3F1EB] p-1">
                  <button
                    type="button"
                    onClick={() => setInputMode('text')}
                    className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                      inputMode === 'text' ? 'bg-white text-[#242424] shadow-xs' : 'text-[#686868] hover:text-[#242424]'
                    }`}
                  >
                    <FileText size={14} /> Paste text
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('file')}
                    className={`flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                      inputMode === 'file' ? 'bg-white text-[#242424] shadow-xs' : 'text-[#686868] hover:text-[#242424]'
                    }`}
                  >
                    <Upload size={14} /> Upload file
                  </button>
                </div>

                {inputMode === 'text' ? (
                  <div className="space-y-3">
                    <Field label="Source title (optional)" htmlFor="ai-source-name">
                      <input
                        id="ai-source-name"
                        placeholder="e.g. Biology Chapter 4 Notes"
                        value={sourceName}
                        onChange={(e) => setSourceName(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                    <Field
                      label="Learning material"
                      htmlFor="ai-source-text"
                      hint="Minimum 40 characters and 8 words."
                    >
                      <textarea
                        id="ai-source-text"
                        ref={sourceInputRef}
                        required
                        rows={6}
                        minLength={40}
                        placeholder="Paste your learning material here..."
                        value={sourceText}
                        onChange={(e) => setSourceText(e.target.value)}
                        className={textareaClass}
                      />
                    </Field>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#D9D5CB] bg-[#FAF9F6] p-4">
                    <label htmlFor="ai-file-upload" className="block cursor-pointer text-xs font-medium text-[#242424]">
                      Upload .pdf, .txt, or .md document
                      <input
                        id="ai-file-upload"
                        type="file"
                        accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                        className="mt-2 block w-full text-xs text-[#686868] file:mr-3 file:rounded-md file:border file:border-[#D9D5CB] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#242424] hover:file:bg-[#F3F1EB]"
                      />
                    </label>
                    {selectedFile && (
                      <p className="mt-2 text-xs font-medium text-[#34785B]">
                        Selected: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label={`Questions (1–${providerInfo?.limits?.max_questions_per_generation ?? 20})`}
                    htmlFor="ai-count"
                  >
                    <input
                      id="ai-count"
                      type="number"
                      min={1}
                      max={providerInfo?.limits?.max_questions_per_generation ?? 20}
                      value={config.question_count}
                      onChange={(e) => setConfig({ ...config, question_count: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Topic / focus" htmlFor="ai-topic">
                    <input
                      id="ai-topic"
                      value={config.topic}
                      onChange={(e) => setConfig({ ...config, topic: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Difficulty" htmlFor="ai-difficulty">
                    <select
                      id="ai-difficulty"
                      value={config.difficulty}
                      onChange={(e) => setConfig({ ...config, difficulty: e.target.value })}
                      className={selectClass}
                    >
                      <option value="mixed">mixed</option>
                      <option value="easy">easy</option>
                      <option value="medium">medium</option>
                      <option value="hard">hard</option>
                    </select>
                  </Field>
                  <Field label="Cognitive level" htmlFor="ai-cognitive">
                    <select
                      id="ai-cognitive"
                      value={config.cognitive_level}
                      onChange={(e) => setConfig({ ...config, cognitive_level: e.target.value })}
                      className={selectClass}
                    >
                      <option value="mixed">mixed</option>
                      <option value="remembering">remembering</option>
                      <option value="understanding">understanding</option>
                      <option value="applying">applying</option>
                      <option value="analyzing">analyzing</option>
                    </select>
                  </Field>
                  <Field label="Language" htmlFor="ai-language">
                    <input
                      id="ai-language"
                      value={config.language}
                      onChange={(e) => setConfig({ ...config, language: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Provider" htmlFor="ai-provider">
                    <select
                      id="ai-provider"
                      disabled={!providerInfo?.allow_provider_override}
                      value={config.provider}
                      onChange={(e) => setConfig({ ...config, provider: e.target.value })}
                      className={selectClass}
                    >
                      {(providerInfo?.providers || [{ name: 'mock', configured: true, is_mock: true }]).map((p) => (
                        <option key={p.name} value={p.name} disabled={!p.configured}>
                          {p.name} {p.is_mock ? '(Mock)' : p.configured ? '(Ready)' : '(No API key)'}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#242424]">
                  <input
                    type="checkbox"
                    checked={config.include_explanations}
                    onChange={(e) => setConfig({ ...config, include_explanations: e.target.checked })}
                    className="h-4 w-4 accent-[#253B53]"
                  />
                  Include answer explanations for each draft
                </label>

                <Button type="submit" disabled={generating || !canEdit || !orgActive} className="w-full !h-10">
                  <Sparkles size={15} />
                  {generating ? 'Generating drafts...' : 'Generate Questions'}
                </Button>
              </form>
            </CardBody>
          </Card>

          {usage && (
            <Card>
              <CardHeader title="Organization Usage" />
              <CardBody>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-3">
                    <p className="text-[11px] font-medium text-[#686868]">Jobs</p>
                    <p className="mt-1 text-lg font-semibold text-[#242424]">{usage.summary?.total_jobs ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-3">
                    <p className="text-[11px] font-medium text-[#686868]">Drafts</p>
                    <p className="mt-1 text-lg font-semibold text-[#253B53]">
                      {usage.summary?.total_generated_questions ?? 0}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-3">
                    <p className="text-[11px] font-medium text-[#686868]">Tokens</p>
                    <p className="mt-1 text-lg font-semibold text-[#242424]">
                      {usage.summary?.total_input_tokens != null || usage.summary?.total_output_tokens != null
                        ? (usage.summary?.total_input_tokens || 0) + (usage.summary?.total_output_tokens || 0)
                        : '—'}
                    </p>
                  </div>
                </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title={`Generation History (${jobs.length})`}
              action={<History size={16} className="text-[#686868]" />}
            />
            <CardBody>
              {jobs.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No AI generation jobs yet."
                  description="Submit pasted text or a document above to generate your first batch of drafts."
                  action={
                    <Button variant="secondary" size="sm" onClick={() => sourceInputRef.current?.focus()}>
                      Generate Questions
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2">
                  {jobs.slice(0, 12).map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => selectJob(j.id)}
                      className={`w-full rounded-lg border px-3 py-2.5 text-left text-xs transition-colors ${
                        activeJob?.id === j.id
                          ? 'border-[#253B53] bg-[#253B53]/5'
                          : 'border-[#E7E4DC] bg-[#FAF9F6] hover:bg-[#F3F1EB]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#242424]">
                          {j.source_metadata?.source_name || 'Generation job'}
                        </span>
                        <Badge variant={j.status === 'completed' ? 'success' : j.status === 'failed' ? 'danger' : 'warning'}>
                          {j.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[#686868]">
                        {j.generated_count}/{j.requested_count} Qs · {j.provider}
                        {j.is_mock ? ' (mock)' : ''} · {new Date(j.created_at).toLocaleString()}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Right Draft Review Queue */}
        <div className="min-w-0 space-y-4">
          {!activeJob ? (
            <EmptyState
              icon={Sparkles}
              title="Ready to generate question drafts"
              description="Paste study notes or upload a PDF, TXT, or Markdown document on the left. Drafts appear here for editing and approval before entering your Question Bank."
              className="py-16"
            />
          ) : (
            <>
              <Card>
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-semibold text-[#242424]">
                          {activeJob.source_metadata?.source_name || 'Generated Drafts'}
                        </h2>
                        {activeJob.is_mock && <Badge variant="warning">Offline Mock</Badge>}
                        <Badge
                          variant={
                            activeJob.status === 'completed'
                              ? 'success'
                              : activeJob.status === 'failed'
                              ? 'danger'
                              : 'warning'
                          }
                        >
                          {activeJob.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[#686868]">
                        Provider: {activeJob.provider} ({activeJob.model}) · {activeJob.generated_count}/
                        {activeJob.requested_count} generated · {activeJob.duration_ms ?? 0} ms
                        {activeJob.source_metadata?.char_count ? ` · ${activeJob.source_metadata.char_count} chars` : ''}
                        {activeJob.source_metadata?.truncated ? ' (truncated)' : ''}
                      </p>
                      {activeJob.error_message && (
                        <p className="mt-2 text-xs font-medium text-[#B94A48]">Error: {activeJob.error_message}</p>
                      )}
                    </div>
                    {activeJob.source_metadata?.extracted_preview && (
                      <Button variant="secondary" size="sm" onClick={() => setShowPreview((v) => !v)}>
                        {showPreview ? 'Hide source preview' : 'Show source preview'}
                      </Button>
                    )}
                  </div>

                  {showPreview && activeJob.source_metadata?.extracted_preview && (
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] p-3 text-xs text-[#686868]">
                      {activeJob.source_metadata.extracted_preview}
                    </pre>
                  )}

                  <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[#E7E4DC] pt-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label="Target competition (optional)" htmlFor="ai-target-comp">
                        <select
                          id="ai-target-comp"
                          value={targetCompetitionId}
                          onChange={(e) => setTargetCompetitionId(e.target.value)}
                          className={`${selectClass} !w-auto min-w-[230px]`}
                        >
                          <option value="">Question Bank only (do not attach)</option>
                          {competitions.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title} ({c.status} · {c.competition_code})
                            </option>
                          ))}
                        </select>
                      </Field>
                      {targetCompetitionId && (
                        <Field label="Time limit (sec)" htmlFor="ai-time-limit">
                          <input
                            id="ai-time-limit"
                            type="number"
                            min={5}
                            max={180}
                            placeholder="Default"
                            value={timeLimitOverride}
                            onChange={(e) => setTimeLimitOverride(e.target.value)}
                            className={`${inputClass} !w-28`}
                          />
                        </Field>
                      )}
                    </div>

                    <Button
                      disabled={!canEdit || pendingCount === 0 || busyAction === 'approve-all'}
                      onClick={approveAllPending}
                    >
                      <CheckCheck size={15} />
                      {busyAction === 'approve-all'
                        ? 'Approving...'
                        : `Approve all pending (${pendingCount})`}
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 border-t border-[#E7E4DC] pt-3">
                    {['all', 'pending', 'approved', 'rejected'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setDraftFilter(st)}
                        className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                          draftFilter === st
                            ? 'bg-[#253B53] text-white'
                            : 'border border-[#E7E4DC] bg-[#FAF9F6] text-[#686868] hover:text-[#242424]'
                        }`}
                      >
                        {st}{' '}
                        {st === 'all'
                          ? `(${drafts.length})`
                          : `(${drafts.filter((d) => d.review_status === st).length})`}
                      </button>
                    ))}
                  </div>
                </CardBody>
              </Card>

              {filteredDrafts.length === 0 ? (
                <Card className="p-6 text-sm text-[#686868]">No drafts match this filter.</Card>
              ) : (
                filteredDrafts.map((draft, idx) => {
                  const isEditing = editingDraftId === draft.id
                  return (
                    <Card key={draft.id}>
                      <CardBody className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 text-xs font-semibold text-[#929292]">#{idx + 1}</span>
                            <Badge variant={STATUS_BADGE_VARIANT[draft.review_status] || 'neutral'}>
                              {draft.review_status}
                            </Badge>
                            {activeJob.is_mock && <Badge variant="warning">Mock draft</Badge>}
                            <Badge variant="neutral">{draft.difficulty}</Badge>
                            <Badge variant="neutral">{draft.topic}</Badge>
                            <Badge variant="neutral">{draft.cognitive_level}</Badge>
                          </div>

                          {canEdit && draft.review_status !== 'approved' && !isEditing && (
                            <div className="flex flex-wrap gap-1.5">
                              <Button variant="secondary" size="sm" onClick={() => startEdit(draft)}>
                                <Edit3 size={13} /> Edit
                              </Button>
                              {draft.review_status === 'pending' && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={busyAction === `approve-${draft.id}`}
                                    onClick={() => approveDraft(draft.id)}
                                  >
                                    <Check size={13} /> Approve
                                  </Button>
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    disabled={busyAction === `reject-${draft.id}`}
                                    onClick={() => rejectDraft(draft.id)}
                                  >
                                    <X size={13} /> Reject
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {isEditing && editForm ? (
                          <div className="space-y-3 border-t border-[#E7E4DC] pt-3">
                            <Field label="Question text" htmlFor={`edit-q-${draft.id}`}>
                              <textarea
                                id={`edit-q-${draft.id}`}
                                rows={3}
                                value={editForm.question_text}
                                onChange={(e) => setEditForm({ ...editForm, question_text: e.target.value })}
                                className={textareaClass}
                              />
                            </Field>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {editForm.options.map((opt, oIdx) => (
                                <div key={opt.id} className="flex items-center gap-2">
                                  <span className="w-5 text-xs font-semibold text-[#686868]">{opt.id}</span>
                                  <input
                                    aria-label={`Option ${opt.id}`}
                                    value={opt.text}
                                    onChange={(e) =>
                                      setEditForm({
                                        ...editForm,
                                        options: editForm.options.map((item, i) =>
                                          i === oIdx ? { ...item, text: e.target.value } : item
                                        ),
                                      })
                                    }
                                    className={inputClass}
                                  />
                                  <label className="flex shrink-0 cursor-pointer items-center gap-1 text-xs font-medium text-[#686868]">
                                    <input
                                      type="radio"
                                      name={`correct-${draft.id}`}
                                      checked={editForm.correct_option === opt.id}
                                      onChange={() => setEditForm({ ...editForm, correct_option: opt.id })}
                                      className="h-4 w-4 accent-[#253B53]"
                                    />
                                    Correct
                                  </label>
                                </div>
                              ))}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-3">
                              <Field label="Topic" htmlFor={`edit-topic-${draft.id}`}>
                                <input
                                  id={`edit-topic-${draft.id}`}
                                  value={editForm.topic}
                                  onChange={(e) => setEditForm({ ...editForm, topic: e.target.value })}
                                  className={inputClass}
                                />
                              </Field>
                              <Field label="Difficulty" htmlFor={`edit-diff-${draft.id}`}>
                                <select
                                  id={`edit-diff-${draft.id}`}
                                  value={editForm.difficulty}
                                  onChange={(e) => setEditForm({ ...editForm, difficulty: e.target.value })}
                                  className={selectClass}
                                >
                                  <option value="easy">easy</option>
                                  <option value="medium">medium</option>
                                  <option value="hard">hard</option>
                                </select>
                              </Field>
                              <Field label="Cognitive level" htmlFor={`edit-cog-${draft.id}`}>
                                <select
                                  id={`edit-cog-${draft.id}`}
                                  value={editForm.cognitive_level}
                                  onChange={(e) => setEditForm({ ...editForm, cognitive_level: e.target.value })}
                                  className={selectClass}
                                >
                                  <option value="remembering">remembering</option>
                                  <option value="understanding">understanding</option>
                                  <option value="applying">applying</option>
                                  <option value="analyzing">analyzing</option>
                                </select>
                              </Field>
                            </div>
                            <Field label="Source reference" htmlFor={`edit-ref-${draft.id}`}>
                              <input
                                id={`edit-ref-${draft.id}`}
                                value={editForm.source_reference}
                                onChange={(e) => setEditForm({ ...editForm, source_reference: e.target.value })}
                                className={inputClass}
                              />
                            </Field>
                            <Field label="Explanation" htmlFor={`edit-exp-${draft.id}`}>
                              <textarea
                                id={`edit-exp-${draft.id}`}
                                rows={2}
                                value={editForm.explanation}
                                onChange={(e) => setEditForm({ ...editForm, explanation: e.target.value })}
                                className={textareaClass}
                              />
                            </Field>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                disabled={busyAction === `save-${draft.id}`}
                                onClick={() => saveEdit(draft.id)}
                              >
                                {busyAction === `save-${draft.id}` ? 'Saving...' : 'Save changes'}
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setEditingDraftId(null)
                                  setEditForm(null)
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <h3 className="text-base font-semibold leading-snug text-[#242424]">
                              {draft.question_text}
                            </h3>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {(draft.options || []).map((opt) => {
                                const isCorrect = opt.id === draft.correct_option
                                return (
                                  <div
                                    key={opt.id}
                                    className={`flex items-center justify-between rounded-lg border px-3.5 py-2 text-sm ${
                                      isCorrect
                                        ? 'border-[#34785B] bg-[#34785B]/8 font-medium text-[#242424]'
                                        : 'border-[#E7E4DC] bg-[#FAF9F6] text-[#686868]'
                                    }`}
                                  >
                                    <span>
                                      <strong className="mr-2 font-semibold text-[#242424]">{opt.id}.</strong>
                                      {opt.text}
                                    </span>
                                    {isCorrect && <Check size={14} className="shrink-0 text-[#34785B]" />}
                                  </div>
                                )
                              })}
                            </div>
                            {draft.explanation && (
                              <p className="rounded-lg border border-[#E7E4DC] bg-[#FAF9F6] px-3.5 py-2.5 text-xs leading-relaxed text-[#686868]">
                                <strong className="text-[#242424]">Explanation:</strong> {draft.explanation}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E4DC] pt-2.5 text-xs text-[#686868]">
                              <span>Source: {draft.source_reference}</span>
                              {draft.saved_question_id && (
                                <span className="font-medium text-[#34785B]">
                                  Saved Question ID: <code>{draft.saved_question_id}</code>
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </CardBody>
                    </Card>
                  )
                })
              )}
            </>
          )}
        </div>
      </div>
    </Shell>
  )
}
