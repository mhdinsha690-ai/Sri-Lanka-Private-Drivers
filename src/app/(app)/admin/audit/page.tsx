import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Chip, EmptyState, PageHeader, cn } from '@/components/ui'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Audit log' }

const PAGE = 50

type Row = { id: number; actor_worker_id: string | null; action: string; table_name: string; record_id: string | null; changes: Record<string, unknown> | null; created_at: string }

function summarise(changes: Record<string, unknown> | null): string {
  if (!changes) return ''
  const keys = Object.keys(changes).filter((k) => !['updated_at', 'created_at'].includes(k))
  return keys.slice(0, 6).join(', ') + (keys.length > 6 ? ` +${keys.length - 6}` : '')
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ table?: string; page?: string }> }) {
  const sp = await searchParams
  await requirePermission('audit.view')
  const supabase = await createClient()
  const page = Math.max(0, Number(sp.page ?? 0) || 0)
  let q = supabase.from('audit_log').select('id, actor_worker_id, action, table_name, record_id, changes, created_at').order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
  if (sp.table) q = q.eq('table_name', sp.table)
  const [{ data }, { data: workers }] = await Promise.all([q, supabase.from('workers').select('id, full_name')])
  const rows = (data ?? []) as Row[]
  const names = Object.fromEntries(((workers ?? []) as { id: string; full_name: string }[]).map((w) => [w.id, w.full_name]))
  const tables = ['leads', 'customers', 'quotations', 'bookings', 'payments', 'itinerary_items', 'workers', 'roles', 'role_permissions', 'drivers', 'vehicles', 'places', 'settings', 'agreement_terms']
  const href = (over: { table?: string; page?: number }) => {
    const p = new URLSearchParams()
    const t = 'table' in over ? over.table : sp.table
    if (t) p.set('table', t)
    if (over.page) p.set('page', String(over.page))
    return `/admin/audit?${p.toString()}`
  }

  return (
    <div className="space-y-5">
      <PageHeader back={{ href: '/admin', label: 'Admin' }} title="Audit log" subtitle="Who changed what and when. Entries cannot be edited or deleted." />
      <div className="flex flex-wrap gap-2">
        <Link href={href({ table: undefined })} className={cn('inline-flex min-h-9 items-center rounded-full px-3 text-sm ring-1', !sp.table ? 'bg-navy text-white ring-navy' : 'bg-white ring-gray-300')}>
          All
        </Link>
        {tables.map((t) => (
          <Link key={t} href={href({ table: t })} className={cn('inline-flex min-h-9 items-center rounded-full px-3 text-sm ring-1', sp.table === t ? 'bg-navy text-white ring-navy' : 'bg-white ring-gray-300')}>
            {t.replace('_', ' ')}
          </Link>
        ))}
      </div>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title="Nothing logged" />
        ) : (
          <ul className="divide-y divide-gray-300/60">
            {rows.map((r) => (
              <li key={r.id} className="px-4 py-2.5 text-sm sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={r.action === 'DELETE' ? 'red' : r.action === 'INSERT' ? 'green' : 'navy'}>{r.action.toLowerCase()}</Chip>
                  <span className="font-medium">{r.table_name}</span>
                  <span className="text-gray-600">by {r.actor_worker_id ? (names[r.actor_worker_id] ?? 'unknown') : 'system / guest'}</span>
                  <span className="ml-auto text-xs text-gray-600">{formatDateTime(r.created_at)}</span>
                </div>
                {r.action === 'UPDATE' && summarise(r.changes) && <p className="mt-0.5 text-xs text-gray-600">Changed: {summarise(r.changes)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="flex justify-between">
        {page > 0 ? (
          <Link href={href({ page: page - 1 })} className="text-sm font-medium text-navy underline">
            ← Newer
          </Link>
        ) : (
          <span />
        )}
        {rows.length === PAGE && (
          <Link href={href({ page: page + 1 })} className="text-sm font-medium text-navy underline">
            Older →
          </Link>
        )}
      </div>
    </div>
  )
}
