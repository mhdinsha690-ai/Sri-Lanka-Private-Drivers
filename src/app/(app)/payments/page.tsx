import Link from 'next/link'
import { Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { Card, Chip, EmptyState, ExtLinkButton, PageHeader, Stat, cn } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { confirmPayment } from '@/lib/actions/misc'
import { paymentMethodLabel, paymentTypeLabel } from '@/lib/constants'
import { formatDateTime, formatMoney } from '@/lib/format'

export const metadata = { title: 'Payments' }

type Row = {
  id: string
  type: string
  amount: number
  currency: string
  method: string
  received_by: string | null
  received_at: string
  confirmed_at: string | null
  note: string | null
  booking: { id: string; tour_number: string; customer: { full_name: string } | null } | null
  confirmer: { full_name: string } | null
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter = 'unconfirmed' } = await searchParams
  const worker = await requirePermission('payments.view')
  const supabase = await createClient()

  let q = supabase
    .from('payments')
    .select('id, type, amount, currency, method, received_by, received_at, confirmed_at, note, booking:bookings(id, tour_number, customer:customers(full_name)), confirmer:workers!payments_confirmed_by_fkey(full_name)')
    .order('received_at', { ascending: false })
    .limit(300)
  if (filter === 'unconfirmed') q = q.is('confirmed_by', null)
  if (filter === 'confirmed') q = q.not('confirmed_by', 'is', null)
  const { data } = await q
  const rows = (data ?? []) as unknown as Row[]

  const totals: Record<string, number> = {}
  for (const r of rows) totals[r.currency] = (totals[r.currency] ?? 0) + Number(r.amount)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payments"
        subtitle="Staff and drivers record payments. The accountant confirms them."
        actions={
          <ExtLinkButton href="/api/reports/payments" variant="secondary">
            <Download className="size-4" /> Export CSV
          </ExtLinkButton>
        }
      />
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'unconfirmed', label: 'To confirm' },
          { key: 'confirmed', label: 'Confirmed' },
          { key: 'all', label: 'All' },
        ].map((f) => (
          <Link
            key={f.key}
            href={`/payments?filter=${f.key}`}
            className={cn('inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ring-1', filter === f.key ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-gray-300 hover:bg-gray-50')}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {Object.keys(totals).length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Object.entries(totals).map(([cur, amount]) => (
            <Stat key={cur} label={`Shown · ${cur}`} value={formatMoney(amount, cur)} />
          ))}
        </div>
      )}
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title={filter === 'unconfirmed' ? 'Nothing to confirm' : 'No payments'} />
        ) : (
          <ul className="divide-y divide-gray-300/60">
            {rows.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {formatMoney(p.amount, p.currency)} <span className="text-sm font-normal text-gray-600">· {paymentTypeLabel(p.type)} · {paymentMethodLabel(p.method)}</span>
                  </p>
                  <p className="text-xs text-gray-600">
                    <Link href={`/bookings/${p.booking?.id}?tab=payments`} className="font-medium text-navy underline">
                      {p.booking?.tour_number}
                    </Link>{' '}
                    · {p.booking?.customer?.full_name} · received by {p.received_by ?? '—'} · {formatDateTime(p.received_at)}
                    {p.note && ` · ${p.note}`}
                  </p>
                </div>
                {p.confirmed_at ? (
                  <Chip tone="green">
                    Confirmed {formatDateTime(p.confirmed_at)}
                    {p.confirmer ? ` · ${p.confirmer.full_name}` : ''}
                  </Chip>
                ) : can(worker, 'payments.confirm') ? (
                  <InlineAction action={confirmPayment} fields={{ payment_id: p.id }} label="Confirm" variant="primary" size="md" />
                ) : (
                  <Chip tone="amber">Waiting confirmation</Chip>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
