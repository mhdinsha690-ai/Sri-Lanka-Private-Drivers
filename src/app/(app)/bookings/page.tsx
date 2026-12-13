import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { Card, Chip, EmptyState, PageHeader, cn } from '@/components/ui'
import { BookingChip } from '@/components/pipeline'
import { BOOKING_PAY_SELECT, balanceOf, type BookingWithPayments } from '@/lib/queries'
import { formatDate, formatDateShort, formatMoney, todayLK } from '@/lib/format'

export const metadata = { title: 'Bookings' }

const FILTERS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'ongoing', label: 'On tour now' },
  { key: 'past', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All' },
]

type Row = BookingWithPayments & { driver: { full_name: string } | null; vehicle: { model: string; plate_number: string } | null }

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ when?: string }> }) {
  const { when = 'upcoming' } = await searchParams
  const worker = await requirePermission('bookings.view')
  const supabase = await createClient()
  const today = todayLK()
  const showPrice = can(worker, 'price.view')

  let q = supabase.from('bookings').select(`${BOOKING_PAY_SELECT}, driver:drivers(full_name), vehicle:vehicles(model, plate_number)`)
  if (when === 'upcoming') q = q.eq('status', 'confirmed').gte('tour_end', today).order('tour_start')
  else if (when === 'ongoing') q = q.eq('status', 'ongoing').order('tour_start')
  else if (when === 'past') q = q.eq('status', 'completed').order('tour_start', { ascending: false })
  else if (when === 'cancelled') q = q.eq('status', 'cancelled').order('tour_start', { ascending: false })
  else q = q.order('tour_start', { ascending: false })
  const { data } = await q.limit(300)
  const rows = (data ?? []) as unknown as Row[]

  return (
    <div>
      <PageHeader title="Bookings" subtitle="Confirmed tours with tour numbers, drivers and payments" />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/bookings?when=${f.key}`}
            className={cn('inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ring-1', when === f.key ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-gray-300 hover:bg-gray-50')}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState title="No bookings here" />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tour</th>
                    <th>Guest</th>
                    <th>Dates</th>
                    <th>Driver / vehicle</th>
                    <th>Status</th>
                    {showPrice && <th className="text-right">Balance</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => {
                    const bal = balanceOf(b)
                    return (
                      <tr key={b.id}>
                        <td>
                          <Link href={`/bookings/${b.id}`} className="font-semibold underline-offset-2 hover:underline">
                            {b.tour_number}
                          </Link>
                        </td>
                        <td>{b.customer?.full_name}</td>
                        <td className="text-sm whitespace-nowrap">
                          {formatDateShort(b.tour_start)} – {formatDate(b.tour_end)}
                        </td>
                        <td className="text-sm">
                          {b.driver?.full_name ?? <Chip tone="red">No driver</Chip>}
                          <div className="text-xs text-gray-600">{b.vehicle ? `${b.vehicle.model} · ${b.vehicle.plate_number}` : 'No vehicle'}</div>
                        </td>
                        <td>
                          <BookingChip status={b.status} />
                        </td>
                        {showPrice && <td className={cn('text-right font-semibold', bal > 0 ? 'text-amber-700' : 'text-emerald-700')}>{bal > 0 ? formatMoney(bal, b.currency) : 'Paid'}</td>}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-gray-300/60 md:hidden">
              {rows.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {b.customer?.full_name} <span className="text-xs text-gray-600">{b.tour_number}</span>
                      </p>
                      <p className="truncate text-xs text-gray-600">
                        {formatDateShort(b.tour_start)} – {formatDateShort(b.tour_end)} · {b.driver?.full_name ?? 'No driver'}
                      </p>
                    </div>
                    <BookingChip status={b.status} />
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
