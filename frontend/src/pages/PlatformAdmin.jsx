import { useEffect, useState } from 'react'
import api from '../api'
import { Alert, PageTitle, Shell, buttonClass, errorText, secondaryButtonClass } from '../components/ui'

export default function PlatformAdmin() {
  const [organizations, setOrganizations] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [tab, setTab] = useState('orgs')
  const [error, setError] = useState('')

  const load = async () => {
    try {
      const [orgsRes, logsRes] = await Promise.all([
        api.get('/platform/organizations'),
        api.get('/platform/audit-logs'),
      ])
      setOrganizations(orgsRes.data)
      setAuditLogs(logsRes.data)
    } catch (err) {
      setError(errorText(err, 'Could not load platform data'))
    }
  }

  useEffect(() => {
    if (localStorage.getItem('qa_role') === 'platform') load()
  }, [])

  const changeStatus = async (org, status) => {
    try {
      await api.post(`/platform/organizations/${org.id}/${status}`)
      load()
    } catch (err) {
      setError(errorText(err, 'Could not update organization'))
    }
  }

  return (
    <Shell>
      {localStorage.getItem('qa_role') !== 'platform' ? (
        <Alert error="Platform administrator authentication required" />
      ) : (
        <>
          <PageTitle
            title="Platform administration"
            subtitle="Approve or suspend organization workspaces and review platform audit logs."
          />
          <div className="mb-6 flex gap-2">
            <button onClick={() => setTab('orgs')} className={tab === 'orgs' ? buttonClass : secondaryButtonClass}>
              Organizations ({organizations.length})
            </button>
            <button onClick={() => setTab('audit')} className={tab === 'audit' ? buttonClass : secondaryButtonClass}>
              Audit logs ({auditLogs.length})
            </button>
          </div>
          {tab === 'orgs' ? (
            <div className="space-y-3">
              {organizations.map((org) => (
                <div key={org.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
                  <div>
                    <h2 className="font-bold">{org.name}</h2>
                    <p className="text-sm text-slate-400">
                      {org.slug} · {org.contact_email}
                    </p>
                    <p className="mt-1 text-xs uppercase tracking-wider text-amber-300">
                      {org.status} · <span className="text-slate-500">{org.id}</span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {org.status !== 'active' && (
                      <button className={buttonClass} onClick={() => changeStatus(org, 'approve')}>
                        Approve
                      </button>
                    )}
                    {org.status !== 'suspended' && (
                      <button className={secondaryButtonClass} onClick={() => changeStatus(org, 'suspend')}>
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div key={log.id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-amber-300">{log.action}</span>
                    <span className="text-xs text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-slate-400">
                    Actor: {log.actor_type} ({log.actor_id}) · Resource: {log.resource_type} ({log.resource_id})
                  </p>
                </div>
              ))}
            </div>
          )}
          <Alert error={error} />
        </>
      )}
    </Shell>
  )
}
