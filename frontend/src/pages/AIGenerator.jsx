import { useEffect, useState } from 'react'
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
  PageTitle,
  Shell,
  buttonClass,
  dangerButtonClass,
  errorText,
  inputClass,
  secondaryButtonClass,
} from '../components/ui'

const STATUS_BADGE = {
  pending: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  approved: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  rejected: 'border-red-500/40 bg-red-500/10 text-red-300',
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
      setMessage('Draft rejected (you can edit it later to restore to pending)')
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
        <Alert error="Organization authentication required" />
        <div className="mt-4">
          <Link className={buttonClass} to="/login">
            Sign in
          </Link>
        </div>
      </Shell>
    )
  }

  if (role === 'platform') {
    return (
      <Shell>
        <Alert error="AI Question Generator requires an organization workspace account." />
        <div className="mt-4 flex gap-3">
          <Link className={buttonClass} to="/platform">
            Back to Platform Admin
          </Link>
          <Link className={secondaryButtonClass} to="/login">
            Organization login
          </Link>
        </div>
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
    <Shell>
      <PageTitle
        title="AI Question Generator"
        subtitle={
          workspace
            ? `${workspace.organization.name} · Role: ${workspace.role} · Review drafts before saving to Question Bank`
            : 'Generate multiple-choice question drafts from study material or documents'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {orgs.length > 0 && (
              <select
                value={orgId}
                onChange={(e) => {
                  setOrgId(e.target.value)
                  loadOrganizationData(e.target.value)
                }}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm text-slate-100"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.role} · {o.status})
                  </option>
                ))}
              </select>
            )}
            <Link to="/workspace" className={secondaryButtonClass}>
              Back to Workspace
            </Link>
          </div>
        }
      />

      {providerInfo && (
        <div
          className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 text-sm ${
            selectedProviderMeta?.is_mock || providerInfo.is_mock_active
              ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
              : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <Cpu size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                Active AI Provider: <span className="uppercase">{selectedProviderMeta?.name || providerInfo.default_provider}</span>{' '}
                <span className="text-xs opacity-80">({selectedProviderMeta?.model})</span>
              </p>
              {selectedProviderMeta?.is_mock ? (
                <p className="mt-0.5 text-xs text-amber-300/90">
                  Offline Mock Mode is active — drafts are deterministically generated from your text without calling an external LLM. Set{' '}
                  <code>AI_DEFAULT_PROVIDER=gemini</code> and <code>GEMINI_API_KEY</code> in backend environment to switch to live generation.
                </p>
              ) : (
                <p className="mt-0.5 text-xs opacity-80">
                  Live provider enabled. Drafts are never auto-published; review and approve before adding to a competition.
                </p>
              )}
            </div>
          </div>
          <span className="rounded-full border border-current/30 px-3 py-1 text-xs font-semibold">
            Max {providerInfo.limits?.max_questions_per_generation ?? 20} Q/job ·{' '}
            {Math.round((providerInfo.limits?.max_file_size_bytes ?? 5242880) / (1024 * 1024))} MB max upload
          </span>
        </div>
      )}

      {workspace && !orgActive && (
        <Alert error="This organization is not active. Platform approval is required before generating questions." />
      )}
      {workspace && orgActive && !canEdit && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">
          <AlertTriangle size={16} className="text-amber-400" />
          You have <strong>{workspace.role}</strong> access. Viewing history and drafts is allowed; generating, editing, approving, or rejecting requires editor, admin, or owner role.
        </div>
      )}

      <Alert error={error} message={message} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[400px_1fr]">
        <div className="space-y-6">
          <form onSubmit={handleGenerate} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Sparkles size={18} className="text-amber-400" /> Source & Settings
            </h2>

            <div className="mb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInputMode('text')}
                className={inputMode === 'text' ? buttonClass : secondaryButtonClass}
              >
                <FileText size={14} className="mr-1.5 inline" /> Paste text
              </button>
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={inputMode === 'file' ? buttonClass : secondaryButtonClass}
              >
                <Upload size={14} className="mr-1.5 inline" /> Upload file
              </button>
            </div>

            <div className="space-y-3">
              {inputMode === 'text' ? (
                <>
                  <input
                    placeholder="Source title (optional, e.g. Biology Ch. 4)"
                    value={sourceName}
                    onChange={(e) => setSourceName(e.target.value)}
                    className={inputClass}
                  />
                  <textarea
                    required
                    rows={7}
                    minLength={40}
                    placeholder="Paste study notes, lecture material, or reference text (at least 40 characters / 8 words)..."
                    value={sourceText}
                    onChange={(e) => setSourceText(e.target.value)}
                    className={inputClass}
                  />
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950 p-4 text-sm">
                  <label className="block cursor-pointer text-slate-300">
                    <span className="font-semibold text-amber-300">Choose .pdf, .txt, or .md file</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="mt-2 block w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-slate-200"
                    />
                  </label>
                  {selectedFile && (
                    <p className="mt-2 text-xs text-emerald-300">
                      Selected: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
                <label>
                  Questions (1–{providerInfo?.limits?.max_questions_per_generation ?? 20})
                  <input
                    type="number"
                    min={1}
                    max={providerInfo?.limits?.max_questions_per_generation ?? 20}
                    value={config.question_count}
                    onChange={(e) => setConfig({ ...config, question_count: Number(e.target.value) })}
                    className={`mt-1 ${inputClass}`}
                  />
                </label>
                <label>
                  Topic / focus
                  <input
                    value={config.topic}
                    onChange={(e) => setConfig({ ...config, topic: e.target.value })}
                    className={`mt-1 ${inputClass}`}
                  />
                </label>
                <label>
                  Difficulty
                  <select
                    value={config.difficulty}
                    onChange={(e) => setConfig({ ...config, difficulty: e.target.value })}
                    className={`mt-1 ${inputClass}`}
                  >
                    <option value="mixed">mixed</option>
                    <option value="easy">easy</option>
                    <option value="medium">medium</option>
                    <option value="hard">hard</option>
                  </select>
                </label>
                <label>
                  Cognitive level
                  <select
                    value={config.cognitive_level}
                    onChange={(e) => setConfig({ ...config, cognitive_level: e.target.value })}
                    className={`mt-1 ${inputClass}`}
                  >
                    <option value="mixed">mixed</option>
                    <option value="remembering">remembering</option>
                    <option value="understanding">understanding</option>
                    <option value="applying">applying</option>
                    <option value="analyzing">analyzing</option>
                  </select>
                </label>
                <label>
                  Language
                  <input
                    value={config.language}
                    onChange={(e) => setConfig({ ...config, language: e.target.value })}
                    className={`mt-1 ${inputClass}`}
                  />
                </label>
                <label>
                  Provider
                  <select
                    disabled={!providerInfo?.allow_provider_override}
                    value={config.provider}
                    onChange={(e) => setConfig({ ...config, provider: e.target.value })}
                    className={`mt-1 ${inputClass}`}
                  >
                    {(providerInfo?.providers || [{ name: 'mock', configured: true, is_mock: true }]).map((p) => (
                      <option key={p.name} value={p.name} disabled={!p.configured}>
                        {p.name} {p.is_mock ? '(Mock)' : p.configured ? '(Ready)' : '(No API key)'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={config.include_explanations}
                  onChange={(e) => setConfig({ ...config, include_explanations: e.target.checked })}
                />
                Include explanations for each question
              </label>

              <button
                type="submit"
                disabled={generating || !canEdit || !orgActive}
                className={`w-full ${buttonClass}`}
              >
                {generating ? 'Generating drafts...' : 'Generate draft questions'}
              </button>
            </div>
          </form>

          {usage && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h3 className="font-bold">Organization AI Usage</h3>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-slate-950 p-3">
                  <p className="text-slate-400">Jobs</p>
                  <p className="mt-1 text-lg font-bold">{usage.summary?.total_jobs ?? 0}</p>
                </div>
                <div className="rounded-xl bg-slate-950 p-3">
                  <p className="text-slate-400">Generated</p>
                  <p className="mt-1 text-lg font-bold text-amber-300">{usage.summary?.total_generated_questions ?? 0}</p>
                </div>
                <div className="rounded-xl bg-slate-950 p-3">
                  <p className="text-slate-400">Tokens</p>
                  <p className="mt-1 text-lg font-bold">
                    {usage.summary?.total_input_tokens != null || usage.summary?.total_output_tokens != null
                      ? (usage.summary?.total_input_tokens || 0) + (usage.summary?.total_output_tokens || 0)
                      : 'Mock'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h3 className="mb-3 flex items-center gap-2 font-bold">
              <History size={16} className="text-amber-400" /> Recent Generations ({jobs.length})
            </h3>
            {jobs.length === 0 ? (
              <p className="text-sm text-slate-400">No generation jobs yet for this organization.</p>
            ) : (
              <div className="space-y-2">
                {jobs.slice(0, 12).map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => selectJob(j.id)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      activeJob?.id === j.id
                        ? 'border-amber-400 bg-amber-400/10'
                        : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-200">
                        {j.source_metadata?.source_name || 'Generation job'}
                      </span>
                      <span className="rounded-full border border-slate-700 px-2 py-0.5 uppercase text-[10px] text-amber-300">
                        {j.status}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-400">
                      {j.generated_count}/{j.requested_count} Qs · {j.provider}
                      {j.is_mock ? ' (mock)' : ''} · {new Date(j.created_at).toLocaleString()}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {!activeJob ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
              <Sparkles size={32} className="mx-auto text-amber-400" />
              <h2 className="mt-3 text-xl font-bold">Ready to generate question drafts</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                Paste study notes or upload a PDF, TXT, or Markdown document on the left. Drafts appear here for editing and approval before entering your Question Bank.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold">
                        {activeJob.source_metadata?.source_name || 'Generated Drafts'}
                      </h2>
                      {activeJob.is_mock && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                          OFFLINE MOCK
                        </span>
                      )}
                      <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-xs uppercase text-slate-300">
                        {activeJob.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Provider: {activeJob.provider} ({activeJob.model}) · {activeJob.generated_count}/{activeJob.requested_count} generated ·{' '}
                      {activeJob.duration_ms ?? 0} ms
                      {activeJob.source_metadata?.char_count ? ` · ${activeJob.source_metadata.char_count} chars` : ''}
                      {activeJob.source_metadata?.truncated ? ' (truncated)' : ''}
                    </p>
                    {activeJob.error_message && (
                      <p className="mt-2 text-xs text-red-300">Error: {activeJob.error_message}</p>
                    )}
                  </div>
                  {activeJob.source_metadata?.extracted_preview && (
                    <button
                      type="button"
                      onClick={() => setShowPreview((v) => !v)}
                      className={secondaryButtonClass}
                    >
                      {showPreview ? 'Hide source preview' : 'Show source preview'}
                    </button>
                  )}
                </div>

                {showPreview && activeJob.source_metadata?.extracted_preview && (
                  <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300">
                    {activeJob.source_metadata.extracted_preview}
                  </pre>
                )}

                <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-slate-800 pt-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-xs text-slate-400">
                      Optional: Attach approved questions to competition
                      <select
                        value={targetCompetitionId}
                        onChange={(e) => setTargetCompetitionId(e.target.value)}
                        className="mt-1 block rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                      >
                        <option value="">Question Bank only (do not attach)</option>
                        {competitions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({c.status} · {c.competition_code})
                          </option>
                        ))}
                      </select>
                    </label>
                    {targetCompetitionId && (
                      <label className="text-xs text-slate-400">
                        Time limit (sec)
                        <input
                          type="number"
                          min={5}
                          max={180}
                          placeholder="Default"
                          value={timeLimitOverride}
                          onChange={(e) => setTimeLimitOverride(e.target.value)}
                          className="mt-1 block w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                        />
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canEdit || pendingCount === 0 || busyAction === 'approve-all'}
                    onClick={approveAllPending}
                    className={buttonClass}
                  >
                    <CheckCheck size={15} className="mr-1.5 inline" />
                    {busyAction === 'approve-all'
                      ? 'Approving...'
                      : `Approve all pending (${pendingCount})`}
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {['all', 'pending', 'approved', 'rejected'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDraftFilter(st)}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize ${
                        draftFilter === st
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-slate-700 text-slate-300'
                      }`}
                    >
                      {st}{' '}
                      {st === 'all'
                        ? `(${drafts.length})`
                        : `(${drafts.filter((d) => d.review_status === st).length})`}
                    </button>
                  ))}
                </div>
              </div>

              {filteredDrafts.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
                  No drafts match this filter.
                </div>
              ) : (
                filteredDrafts.map((draft, idx) => {
                  const isEditing = editingDraftId === draft.id
                  return (
                    <div key={draft.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-400">#{idx + 1}</span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 font-semibold uppercase ${
                              STATUS_BADGE[draft.review_status] || 'border-slate-700 text-slate-300'
                            }`}
                          >
                            {draft.review_status}
                          </span>
                          {activeJob.is_mock && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                              Mock draft
                            </span>
                          )}
                          <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-slate-300">
                            {draft.difficulty}
                          </span>
                          <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-slate-300">
                            {draft.topic}
                          </span>
                          <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-slate-300">
                            {draft.cognitive_level}
                          </span>
                        </div>

                        {canEdit && draft.review_status !== 'approved' && !isEditing && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => startEdit(draft)}
                              className={secondaryButtonClass}
                            >
                              <Edit3 size={14} className="mr-1 inline" /> Edit
                            </button>
                            {draft.review_status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyAction === `approve-${draft.id}`}
                                  onClick={() => approveDraft(draft.id)}
                                  className={buttonClass}
                                >
                                  <Check size={14} className="mr-1 inline" /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction === `reject-${draft.id}`}
                                  onClick={() => rejectDraft(draft.id)}
                                  className={dangerButtonClass}
                                >
                                  <X size={14} className="mr-1 inline" /> Reject
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {isEditing && editForm ? (
                        <div className="mt-4 space-y-3">
                          <textarea
                            rows={3}
                            value={editForm.question_text}
                            onChange={(e) => setEditForm({ ...editForm, question_text: e.target.value })}
                            className={inputClass}
                          />
                          <div className="grid gap-2 sm:grid-cols-2">
                            {editForm.options.map((opt, oIdx) => (
                              <div key={opt.id} className="flex items-center gap-2">
                                <span className="w-6 text-xs font-bold text-slate-400">{opt.id}</span>
                                <input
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
                                <label className="flex shrink-0 items-center gap-1 text-xs text-slate-300">
                                  <input
                                    type="radio"
                                    name={`correct-${draft.id}`}
                                    checked={editForm.correct_option === opt.id}
                                    onChange={() => setEditForm({ ...editForm, correct_option: opt.id })}
                                  />
                                  Correct
                                </label>
                              </div>
                            ))}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <input
                              placeholder="Topic"
                              value={editForm.topic}
                              onChange={(e) => setEditForm({ ...editForm, topic: e.target.value })}
                              className={inputClass}
                            />
                            <select
                              value={editForm.difficulty}
                              onChange={(e) => setEditForm({ ...editForm, difficulty: e.target.value })}
                              className={inputClass}
                            >
                              <option value="easy">easy</option>
                              <option value="medium">medium</option>
                              <option value="hard">hard</option>
                            </select>
                            <select
                              value={editForm.cognitive_level}
                              onChange={(e) => setEditForm({ ...editForm, cognitive_level: e.target.value })}
                              className={inputClass}
                            >
                              <option value="remembering">remembering</option>
                              <option value="understanding">understanding</option>
                              <option value="applying">applying</option>
                              <option value="analyzing">analyzing</option>
                            </select>
                          </div>
                          <input
                            placeholder="Source reference"
                            value={editForm.source_reference}
                            onChange={(e) => setEditForm({ ...editForm, source_reference: e.target.value })}
                            className={inputClass}
                          />
                          <textarea
                            rows={2}
                            placeholder="Explanation (optional)"
                            value={editForm.explanation}
                            onChange={(e) => setEditForm({ ...editForm, explanation: e.target.value })}
                            className={inputClass}
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyAction === `save-${draft.id}`}
                              onClick={() => saveEdit(draft.id)}
                              className={buttonClass}
                            >
                              {busyAction === `save-${draft.id}` ? 'Saving...' : 'Save changes'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDraftId(null)
                                setEditForm(null)
                              }}
                              className={secondaryButtonClass}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h3 className="mt-3 text-lg font-bold">{draft.question_text}</h3>
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            {(draft.options || []).map((opt) => {
                              const isCorrect = opt.id === draft.correct_option
                              return (
                                <div
                                  key={opt.id}
                                  className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                                    isCorrect
                                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                                      : 'border-slate-800 bg-slate-950 text-slate-300'
                                  }`}
                                >
                                  <span className="mr-2 font-bold">{opt.id}.</span>
                                  {opt.text}
                                </div>
                              )
                            })}
                          </div>
                          {draft.explanation && (
                            <p className="mt-3 text-sm text-slate-300">
                              <strong className="text-slate-200">Explanation:</strong> {draft.explanation}
                            </p>
                          )}
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                            <span>Source: {draft.source_reference}</span>
                            {draft.saved_question_id && (
                              <span className="text-emerald-300">
                                Saved Question ID: <code>{draft.saved_question_id}</code>
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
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
