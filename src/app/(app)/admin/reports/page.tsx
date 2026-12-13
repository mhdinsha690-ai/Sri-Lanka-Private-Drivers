import Link from 'next/link'
import { Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, CardHeader, EmptyState, ExtLinkButton, PageHeader, Stat, cn } from '@/components/ui'
import { formatMoney } from '@/lib/format'
import { stageLabel } from '@/lib/constants'

export const metadata = { title: 'Reports' }

type Report = {
  from: string
  bookings_per_month: { month: string; count: number }[]
  booked_by_currency: { currency: string; amount: number; count: number }[]
  received_by_currency: { currency: string; amount: number }[]
  quotation_rate: { leads_quoted: number; leads_booked: number } | null
  busiest_destinations: { name: string; count: number }[]
  leads_by_source: { source: string; count: number }[]
  pipeline: Record<string, number>
}

function Bars({ rows, format }: { rows: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <EmptyState title="No data yet" />
  return (
    <div className="space-y-2 p-4 sm:p-5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 text-sm">
          <span className="w-32 shrink-0 truncate">{r.label}</span>
          <span className="h-3 flex-1 overflow-hidden rounded-full bg-gray-50 ring-1 ring-gray-300/60">
            <span className="block h-full rounded-full bg-gold" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="w-24 text-right font-semibold">{format ? format(r.value) : r.value}</span>
        </div>
      ))}
    </div>
  )
}

function monthName(m: string) {
  const [y, mm] = m.split('-')
  return new Date(Date.UTC(Number(y), Number(mm) - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' })
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  const { months = '12' } = await searchParams
  await requirePermission('reports.view')
  const supabase = await createClient()
  const m = [3, 6, 12, 24].includes(Number(months)) ? Number(months) : 12
  const { data, error } = await supabase.rpc('report_summary', { p_months: m })
  const r = data as Report | null

  const rate = r?.quotation_rate && r.quotation_rate.leads_quoted > 0 ? Math.round((r.quotation_rate.leads_booked / r.quotation_rate.leads_quoted) * 100) : null
  const totalBookings = r?.bookings_per_month.reduce((s, x) => s + x.count, 0) ?? 0

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Reports"
        subtitle={r ? `Since ${r.from}` : undefined}
        actions={
          <ExtLinkButton href={`/api/reports/payments${r ? `?from=${r.from}` : ''}`} variant="secondary">
            <Download className="size-4" /> Payments CSV
          </ExtLinkButton>
        }
      />
      <div className="flex gap-2">
        {[3, 6, 12, 24].map((x) => (
          <Link key={x} href={`/admin/reports?months=${x}`} className={cn('inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ring-1', m === x ? 'bg-navy text-white ring-navy' : 'bg-white ring-gray-300')}>
            {x} months
          </Link>
        ))}
      </div>
      {error && <EmptyState title={error.message} />}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Bookings" value={totalBookings} tone="navy" />
            <Stat label="Quote → booking" value={rate === null ? '—' : `${rate}%`} hint={r.quotation_rate ? `${r.quotation_rate.leads_booked} of ${r.quotation_rate.leads_quoted} quoted cases` : undefined} tone="gold" />
            {r.booked_by_currency.slice(0, 1).map((c) => (
              <Stat key={c.currency} label={`Booked value (${c.currency})`} value={formatMoney(c.amount, c.currency)} />
            ))}
            {r.received_by_currency.slice(0, 1).map((c) => (
              <Stat key={c.currency} label={`Received, confirmed (${c.currency})`} value={formatMoney(c.amount, c.currency)} />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Bookings per month" subtitle="By tour start" />
              <Bars rows={r.bookings_per_month.map((x) => ({ label: monthName(x.month), value: x.count }))} />
            </Card>
            <Card>
              <CardHeader title="Revenue" subtitle="Booked vs confirmed received, per currency" />
              <Bars
                rows={[
                  ...r.booked_by_currency.map((x) => ({ label: `Booked ${x.currency}`, value: Number(x.amount) })),
                  ...r.received_by_currency.map((x) => ({ label: `Received ${x.currency}`, value: Number(x.amount) })),
                ]}
                format={(n) => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })}
              />
            </Card>
            <Card>
              <CardHeader title="Busiest destinations" />
              <Bars rows={r.busiest_destinations.map((x) => ({ label: x.name, value: x.count }))} />
            </Card>
            <Card>
              <CardHeader title="Where new entries come from" />
              <Bars rows={r.leads_by_source.map((x) => ({ label: x.source, value: x.count }))} />
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="All cases by stage" />
              <Bars rows={Object.entries(r.pipeline).map(([k, v]) => ({ label: stageLabel(k), value: v }))} />
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
