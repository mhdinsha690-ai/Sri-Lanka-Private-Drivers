import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { Card, EmptyState, LinkButton, PageHeader, cn } from '@/components/ui'
import { QuotationChip } from '@/components/pipeline'
import { formatDate, formatDateShort, formatMoney, timeAgo } from '@/lib/format'

export const metadata = { title: 'Quotations' }

const FILTERS = [
  { key: 'open', label: 'Awaiting reply', statuses: ['sent', 'viewed'] },
  { key: 'draft', label: 'Drafts', statuses: ['draft'] },
  { key: 'accepted', label: 'Accepted', statuses: ['accepted'] },
  { key: 'closed', label: 'Declined / expired', statuses: ['declined', 'expired'] },
  { key: 'all', label: 'All', statuses: [] as string[] },
]

type Row = {
  id: string
  version: number
  status: string
  sent_at: string | null
  link_expires_at: string | null
  view_count: number
  last_viewed_at: string | null
  total_price: number | null
  currency: string
  tour_start: string | null
  tour_end: string | null
  created_at: string
  lead: { id: string; code: string; customer: { full_name: string } | null } | null
}

export default async function QuotationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'open' } = await searchParams
  const worker = await requirePermission('quotations.view')
  const supabase = await createClient()
  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0]!

  let q = supabase
    .from('quotations')
    .select('id, version, status, sent_at, link_expires_at, view_count, last_viewed_at, total_price, currency, tour_start, tour_end, created_at, lead:leads(id, code, customer:customers(full_name))')
    .order('created_at', { ascending: false })
    .limit(200)
  if (filter.statuses.length) q = q.in('status', filter.statuses)
  const { data } = await q
  const rows = (data ?? []) as unknown as Row[]

  return (
    <div>
      <PageHeader
        title="Quotations"
        subtitle="Every version is kept. A new version replaces the old link."
        actions={
          can(worker, 'quotations.create') && (
            <LinkButton href="/quotations/new" variant="gold">
              <Plus className="size-4" /> New quotation
            </LinkButton>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/quotations?status=${f.key}`}
            className={cn('inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ring-1', filter.key === f.key ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-gray-300 hover:bg-gray-50')}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title="No quotations here" />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Version</th>
                    <th>Status</th>
                    <th>Tour</th>
                    <th>Sent</th>
                    <th>Views</th>
                    <th className="text-right">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/quotations/${r.id}`} className="font-semibold underline-offset-2 hover:underline">
                          {r.lead?.customer?.full_name}
                        </Link>
                        <div className="text-xs text-gray-600">{r.lead?.code}</div>
                      </td>
                      <td>v{r.version}</td>
                      <td>
                        <QuotationChip status={r.status} />
                      </td>
                      <td className="text-sm whitespace-nowrap">{r.tour_start ? `${formatDateShort(r.tour_start)} – ${formatDate(r.tour_end)}` : '—'}</td>
                      <td className="text-sm">{r.sent_at ? timeAgo(r.sent_at) : '—'}</td>
                      <td className="text-sm">{r.view_count > 0 ? `${r.view_count}× · ${timeAgo(r.last_viewed_at!)}` : '—'}</td>
                      <td className="text-right font-semibold">{formatMoney(r.total_price, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-gray-300/60 md:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/quotations/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {r.lead?.customer?.full_name} <span className="text-xs text-gray-600">v{r.version}</span>
                      </p>
                      <p className="text-xs text-gray-600">{r.sent_at ? `Sent ${timeAgo(r.sent_at)}` : 'Draft'}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <QuotationChip status={r.status} />
                      <span className="text-xs font-semibold">{formatMoney(r.total_price, r.currency)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}
