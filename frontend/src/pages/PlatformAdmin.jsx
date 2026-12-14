import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Building2, ScrollText } from 'lucide-react'
import api from '../api'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  ConfirmModal,
  DataTable,
  EmptyState,
  PageTitle,
  Shell,
  buttonClass,
  errorText,
} from '../components/ui'

export default function PlatformAdmin() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'audit' ? 'audit' : 'orgs'
  const setTab = (next) => setSearchParams(next === 'audit' ? { tab: 'audit' } : {})

  const [organizations, setOrganizations] = useState([])
  const [auditLogs, setAuditLogs] = useState([])
  const [error, setError] = useState('')
  const [confirmOrg, setConfirmOrg] = useState(null)
  const [busy, setBusy] = useState(false)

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
    setError('')
    try {
      await api.post(`/platform/organizations/${org.id}/${status}`)
      await load()
    } catch (err) {
      setError(errorText(err, 'Could not update organization'))
    }
  }

  const handleConfirmSuspend = async () => {
    if (!confirmOrg) return
    setBusy(true)
    try {
      await changeStatus(confirmOrg, 'suspend')
    } finally {
      setBusy(false)
      setConfirmOrg(null)
    }
  }

  if (localStorage.getItem('qa_role') !== 'platform') {
    return (
      <Shell>
        <Card className="mx-auto max-w-md p-6">
          <Alert error="Platform administrator authentication required" className="mt-0" />
          <div className="mt-4">
            <Link to="/platform-login" className={buttonClass}>
              Platform admin login
            </Link>
          </div>
        </Card>
      </Shell>
    )
  }

  const activeCount = organizations.filter((o) => o.status === 'active').length
  const pendingCount = organizations.filter((o) => o.status === 'pending').length
  const suspendedCount = organizations.filter((o) => o.status === 'suspended').length

  return (
    <Shell wide>
      <PageTitle
        title="Platform Administration"
        subtitle="Review organization registrations, manage workspace status, and inspect platform audit logs."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-[#686868]">Total Organizations</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#242424]">{organizations.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[#686868]">Pending Approval</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#B78335]">{pendingCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[#686868]">Active Workspaces</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#34785B]">{activeCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-[#686868]">Suspended</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#B94A48]">{suspendedCount}</p>
        </Card>
      </div>

      <div className="mb-5 flex gap-2">
        <Button variant={tab === 'orgs' ? 'primary' : 'secondary'} onClick={() => setTab('orgs')}>
          Organizations ({organizations.length})
        </Button>
        <Button variant={tab === 'audit' ? 'primary' : 'secondary'} onClick={() => setTab('audit')}>
          Audit logs ({auditLogs.length})
        </Button>
      </div>

      <Alert error={error} className="mb-5 mt-0" />

      {tab === 'orgs' ? (
        <DataTable
          rows={organizations}
          rowKey={(o) => o.id}
          empty={
            <EmptyState
              icon={Building2}
              title="No organizations registered yet"
              description="New organization registrations will appear here for approval."
            />
          }
          columns={[
            {
              key: 'name',
              header: 'Organization',
              render: (org) => (
                <div>
                  <p className="font-medium text-[#242424]">{org.name}</p>
                  <p className="text-xs text-[#686868]">
                    {org.slug} · {org.contact_email}
                  </p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (org) => (
                <Badge
                  variant={
                    org.status === 'active' ? 'success' : org.status === 'suspended' ? 'danger' : 'warning'
                  }
                >
                  {org.status}
                </Badge>
              ),
            },
            {
              key: 'id',
              header: 'Organization ID',
              render: (org) => <code className="text-xs text-[#686868]">{org.id}</code>,
            },
            {
              key: 'actions',
              header: 'Actions',
              headerClass: 'text-right',
              cellClass: 'text-right',
              render: (org) => (
                <div className="inline-flex gap-2">
                  {org.status !== 'active' && (
                    <Button size="sm" onClick={() => changeStatus(org, 'approve')}>
                      Approve
                    </Button>
                  )}
                  {org.status !== 'suspended' && (
                    <Button variant="danger" size="sm" onClick={() => setConfirmOrg(org)}>
                      Suspend
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          rows={auditLogs}
          rowKey={(log) => log.id}
          empty={
            <EmptyState
              icon={ScrollText}
              title="No platform audit logs yet"
              description="Administrative actions will be recorded here."
            />
          }
          columns={[
            {
              key: 'action',
              header: 'Action',
              render: (log) => <Badge variant="navy">{log.action}</Badge>,
            },
            {
              key: 'actor',
              header: 'Actor',
              render: (log) => (
                <span className="text-xs text-[#686868]">
                  {log.actor_type} ({log.actor_id})
                </span>
              ),
            },
            {
              key: 'resource',
              header: 'Resource',
              render: (log) => (
                <span className="text-xs text-[#686868]">
                  {log.resource_type} ({log.resource_id})
                </span>
              ),
            },
            {
              key: 'time',
              header: 'Timestamp',
              headerClass: 'text-right',
              cellClass: 'text-right',
              render: (log) => (
                <span className="text-xs text-[#686868]">{new Date(log.created_at).toLocaleString()}</span>
              ),
            },
          ]}
        />
      )}

      <ConfirmModal
        open={Boolean(confirmOrg)}
        title={`Suspend "${confirmOrg?.name || ''}"?`}
        description="Members of a suspended organization will be blocked from creating or running competitions until reactivated."
        confirmLabel="Suspend organization"
        busy={busy}
        onConfirm={handleConfirmSuspend}
        onCancel={() => setConfirmOrg(null)}
      />
    </Shell>
  )
}
