import { createClient, hasAdminKey } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Avatar, Card, Chip, Notice, PageHeader } from '@/components/ui'
import { getRoles } from '@/lib/queries'
import { formatDateTime } from '@/lib/format'
import { CreateWorker, WorkerActions } from './worker-tools'

export const metadata = { title: 'Workers' }

type Row = {
  id: string
  username: string
  full_name: string
  phone: string | null
  email: string | null
  is_active: boolean
  must_change_password: boolean
  last_login_at: string | null
  role_id: string
  role: { name: string } | null
}

export default async function WorkersPage() {
  const me = await requirePermission('workers.manage')
  const supabase = await createClient()
  const [{ data }, roles, { data: freeDrivers }] = await Promise.all([
    supabase.from('workers').select('id, username, full_name, phone, email, is_active, must_change_password, last_login_at, role_id, role:roles(name)').order('is_active', { ascending: false }).order('full_name'),
    getRoles(supabase),
    supabase.from('drivers').select('id, full_name').is('worker_id', null).eq('status', 'active').order('full_name'),
  ])
  const workers = (data ?? []) as unknown as Row[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Workers"
        subtitle="Workers log in with a username. Only Admin creates accounts — there is no public sign-up."
        actions={<CreateWorker roles={roles.map((r) => ({ id: r.id, name: r.name }))} drivers={(freeDrivers ?? []) as { id: string; full_name: string }[]} />}
      />
      {!hasAdminKey() && <Notice tone="red">SUPABASE_SERVICE_ROLE_KEY is not set on the server, so workers cannot be created or reset yet.</Notice>}
      <Card className="overflow-hidden">
        <ul className="divide-y divide-gray-300/60">
          {workers.map((w) => (
            <li key={w.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={w.full_name} size={40} />
                <div className="min-w-0">
                  <p className="font-medium">
                    {w.full_name} <span className="text-sm font-normal text-gray-600">@{w.username}</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
                    <Chip tone="navy">{w.role?.name}</Chip>
                    {!w.is_active && <Chip tone="red">Disabled</Chip>}
                    {w.must_change_password && <Chip tone="amber">Must set password</Chip>}
                    <span>{w.last_login_at ? `Last login ${formatDateTime(w.last_login_at)}` : 'Never logged in'}</span>
                  </p>
                </div>
              </div>
              <WorkerActions worker={w} roles={roles.map((r) => ({ id: r.id, name: r.name }))} isSelf={w.id === me.id} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
