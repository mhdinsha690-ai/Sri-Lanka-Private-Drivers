import Link from 'next/link'
import { Plus, FileText, Car, MapPin, Phone } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, isAdmin, requireWorker } from '@/lib/auth'
import { Card, CardHeader, Chip, EmptyState, LinkButton, Notice, PageHeader, Stat } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { AutoRefresh } from '@/components/client-bits'
import { BookingChip, QuotationChip } from '@/components/pipeline'
import { ActivityCard, PipelineCounts, QueueCard, RemindersCard, type ActivityRow } from '@/components/dashboard-parts'
import { BOOKING_PAY_SELECT, OPEN_STAGES, balanceOf, getMyQueue, getMyReminders, type BookingWithPayments } from '@/lib/queries'
import { addDays, formatDate, formatDateShort, formatMoney, formatTime, timeAgo, todayLK, whatsappLink } from '@/lib/format'
import { paymentMethodLabel } from '@/lib/constants'
import { approve } from '@/lib/actions/admin'
import { confirmPayment } from '@/lib/actions/misc'

export const metadata = { title: 'Dashboard' }

type DriverTour = {
  booking_id: string
  tour_number: string
  status: string
  tour_start: string
  tour_end: string
  guest_name: string
  guest_whatsapp: string | null
  passengers: number | null
  vehicle_model: string | null
  plate_number: string | null
  pickup_point: string | null
  arrival_date: string | null
  arrival_time: string | null
  flight_number: string | null
  amount_due: number
  currency: string
  items_total: number
  items_done: number
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams
  const worker = await requireWorker()
  const supabase = await createClient()
  const today = todayLK()
  const admin = isAdmin(worker)

  const showCases = can(worker, 'cases.view')
  const showQuotes = can(worker, 'quotations.view')
  const showBookings = can(worker, 'bookings.view')
  const showPayments = can(worker, 'payments.confirm') || can(worker, 'payments.view')
  const isDriver = !!worker.driverId

  const [queue, reminders, counts, awaiting, upcoming, unconfirmed, openChanges, approvals, activity, driverTours] = await Promise.all([
    showCases ? getMyQueue(supabase, worker) : Promise.resolve([]),
    getMyReminders(supabase, worker),
    showCases
      ? supabase
          .from('leads')
          .select('stage')
          .in('stage', OPEN_STAGES)
          .then(({ data }) => {
            const out: Record<string, number> = {}
            for (const r of (data ?? []) as { stage: string }[]) out[r.stage] = (out[r.stage] ?? 0) + 1
            return out
          })
      : Promise.resolve({} as Record<string, number>),
    showQuotes
      ? supabase
          .from('quotations')
          .select('id, version, status, sent_at, last_viewed_at, view_count, total_price, currency, link_expires_at, lead:leads(id, code, customer:customers(full_name))')
          .in('status', ['sent', 'viewed'])
          .order('sent_at', { ascending: true })
          .limit(8)
          .then(({ data }) => (data ?? []) as unknown as AwaitingRow[])
      : Promise.resolve([] as AwaitingRow[]),
    showBookings
      ? supabase
          .from('bookings')
          .select('id, tour_number, status, tour_start, tour_end, driver_id, vehicle_id, customer:customers(full_name), driver:drivers(full_name), vehicle:vehicles(model, plate_number)')
          .in('status', ['confirmed', 'ongoing'])
          .lte('tour_start', addDays(today, 14))
          .gte('tour_end', today)
          .order('tour_start')
          .limit(10)
          .then(({ data }) => (data ?? []) as unknown as UpcomingRow[])
      : Promise.resolve([] as UpcomingRow[]),
    showPayments
      ? supabase
          .from('payments')
          .select('id, amount, currency, method, type, received_by, received_at, booking:bookings(id, tour_number, customer:customers(full_name))')
          .is('confirmed_by', null)
          .order('received_at')
          .limit(10)
          .then(({ data }) => (data ?? []) as unknown as UnconfirmedRow[])
      : Promise.resolve([] as UnconfirmedRow[]),
    showBookings
      ? supabase
          .from('itinerary_change_requests')
          .select('id, message, created_at, booking:bookings(id, tour_number)')
          .eq('status', 'open')
          .order('created_at')
          .limit(5)
          .then(({ data }) => (data ?? []) as unknown as ChangeRow[])
      : Promise.resolve([] as ChangeRow[]),
    can(worker, 'fleet.approve')
      ? Promise.all([
          supabase.from('drivers').select('id, full_name, created_at').eq('status', 'pending_review'),
          supabase.from('vehicles').select('id, model, plate_number, created_at').eq('status', 'pending_review'),
        ]).then(([d, v]) => ({
          drivers: (d.data ?? []) as { id: string; full_name: string; created_at: string }[],
          vehicles: (v.data ?? []) as { id: string; model: string; plate_number: string; created_at: string }[],
        }))
      : Promise.resolve({ drivers: [], vehicles: [] }),
    admin
      ? supabase
          .from('lead_events')
          .select('id, title, created_at, actor_type, lead_id, lead:leads(code), actor:workers(full_name)')
          .order('created_at', { ascending: false })
          .limit(10)
          .then(({ data }) => (data ?? []) as unknown as ActivityRow[])
      : Promise.resolve([] as ActivityRow[]),
    isDriver ? supabase.rpc('driver_my_tours').then(({ data }) => (data ?? []) as DriverTour[]) : Promise.resolve([] as DriverTour[]),
  ])

  let balances: BookingWithPayments[] = []
  if (showPayments) {
    const { data } = await supabase.from('bookings').select(BOOKING_PAY_SELECT).neq('status', 'cancelled').lte('tour_start', addDays(today, 30)).order('tour_start').limit(40)
    balances = ((data ?? []) as unknown as BookingWithPayments[]).filter((b) => balanceOf(b) > 0).slice(0, 8)
  }

  const openCases = Object.values(counts).reduce((a, b) => a + b, 0)
  const hello = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Colombo' }).format(new Date())
  const greeting = Number(hello) < 12 ? 'Good morning' : Number(hello) < 17 ? 'Good afternoon' : 'Good evening'
  const myDriverTours = driverTours.filter((t) => t.tour_end >= today)
  const pendingApprovals = approvals.drivers.length + approvals.vehicles.length

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={120} />
      <PageHeader
        title={`${greeting}, ${worker.full_name.split(' ')[0]}`}
        subtitle={`${worker.role.name} · ${formatDate(today, { weekday: 'long' })}`}
        actions={
          <>
            {can(worker, 'customers.create') && (
              <LinkButton href="/cases/new" variant="gold">
                <Plus className="size-4" /> New entry
              </LinkButton>
            )}
            {can(worker, 'quotations.create') && (
              <LinkButton href="/quotations/new" variant="secondary">
                <FileText className="size-4" /> New quotation
              </LinkButton>
            )}
          </>
        }
      />

      {denied && <Notice tone="red">You do not have permission to open that page.</Notice>}

      {(showCases || showQuotes || showBookings || showPayments) && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {showCases && <Stat label="Open cases" value={openCases} href="/cases" tone="navy" />}
          {showCases && <Stat label="In my queue" value={queue.length} href="/cases?view=mine" tone="gold" />}
          {showQuotes && <Stat label="Quotes awaiting reply" value={awaiting.length} href="/quotations?status=open" />}
          {showBookings && <Stat label="Tours next 14 days" value={upcoming.length} href="/bookings?when=upcoming" />}
          {showPayments && <Stat label="Payments to confirm" value={unconfirmed.length} href="/payments?filter=unconfirmed" tone={unconfirmed.length ? 'red' : undefined} />}
          {admin && pendingApprovals > 0 && <Stat label="Waiting approval" value={pendingApprovals} href="/admin/drivers" tone="red" />}
        </div>
      )}

      {isDriver && (
        <Card>
          <CardHeader title="My tours" action={<Link href="/tours" className="text-sm font-medium text-navy underline">All</Link>} />
          {myDriverTours.length === 0 ? (
            <EmptyState title="No tours assigned yet" icon={<Car className="size-7" />} />
          ) : (
            <ul className="divide-y divide-gray-300/60">
              {myDriverTours.slice(0, 5).map((t) => (
                <li key={t.booking_id} className="space-y-2 px-4 py-3 sm:px-5">
                  <Link href={`/tours/${t.booking_id}`} className="block">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">
                        {t.guest_name} <span className="text-xs font-normal text-gray-600">{t.tour_number}</span>
                      </p>
                      <BookingChip status={t.status} />
                    </div>
                    <p className="text-sm text-gray-600">
                      {formatDateShort(t.tour_start)} – {formatDate(t.tour_end)} · {t.passengers ?? '?'} pax · {t.vehicle_model ?? ''} {t.plate_number ?? ''}
                    </p>
                    {t.arrival_date && (
                      <p className="mt-1 flex items-center gap-1 text-sm">
                        <MapPin className="size-4 text-gold" /> Pickup {formatDateShort(t.arrival_date)} {formatTime(t.arrival_time)} · {t.pickup_point ?? 'Airport'}
                        {t.flight_number ? ` · ${t.flight_number}` : ''}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-3 text-xs text-gray-600">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-50 ring-1 ring-gray-300/60">
                        <span className="block h-full bg-gold" style={{ width: `${t.items_total ? (t.items_done / t.items_total) * 100 : 0}%` }} />
                      </span>
                      {t.items_done}/{t.items_total} stops
                      {Number(t.amount_due) > 0 && <Chip tone="amber">To collect {formatMoney(t.amount_due, t.currency)}</Chip>}
                    </div>
                  </Link>
                  {t.guest_whatsapp && (
                    <a href={whatsappLink(t.guest_whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-navy underline">
                      <Phone className="size-4" /> WhatsApp guest
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {showCases && <QueueCard leads={queue} />}
        <RemindersCard reminders={reminders} />

        {showQuotes && (
          <Card>
            <CardHeader title="Quotations awaiting reply" subtitle="Sent or viewed, oldest first" action={<Link href="/quotations?status=open" className="text-sm font-medium text-navy underline">All</Link>} />
            {awaiting.length === 0 ? (
              <EmptyState title="Nothing waiting" />
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {awaiting.map((q) => (
                  <li key={q.id}>
                    <Link href={`/quotations/${q.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {q.lead?.customer?.full_name} <span className="text-xs font-normal text-gray-600">{q.lead?.code} v{q.version}</span>
                        </p>
                        <p className="text-xs text-gray-600">
                          Sent {q.sent_at ? timeAgo(q.sent_at) : '—'}
                          {q.view_count > 0 ? ` · viewed ${q.view_count}× (last ${timeAgo(q.last_viewed_at!)})` : ' · not opened yet'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <QuotationChip status={q.status} />
                        <span className="text-xs font-semibold">{formatMoney(q.total_price, q.currency)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {showBookings && (
          <Card>
            <CardHeader title="Tours in the next 14 days" action={<Link href="/bookings?when=upcoming" className="text-sm font-medium text-navy underline">All</Link>} />
            {upcoming.length === 0 ? (
              <EmptyState title="No tours coming up" />
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {upcoming.map((b) => (
                  <li key={b.id}>
                    <Link href={`/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {b.customer?.full_name} <span className="text-xs font-normal text-gray-600">{b.tour_number}</span>
                        </p>
                        <p className="truncate text-xs text-gray-600">
                          {formatDateShort(b.tour_start)} – {formatDateShort(b.tour_end)} · {b.driver?.full_name ?? 'No driver'} · {b.vehicle ? `${b.vehicle.model} ${b.vehicle.plate_number}` : 'No vehicle'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <BookingChip status={b.status} />
                        {(!b.driver_id || !b.vehicle_id) && <Chip tone="red">Assign</Chip>}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {showBookings && openChanges.length > 0 && (
          <Card>
            <CardHeader title="Guest change requests" action={<Chip tone="amber">{openChanges.length}</Chip>} />
            <ul className="divide-y divide-gray-300/60">
              {openChanges.map((c) => (
                <li key={c.id}>
                  <Link href={`/bookings/${c.booking?.id}?tab=itinerary`} className="block px-4 py-3 hover:bg-gray-50 sm:px-5">
                    <p className="text-sm font-medium">{c.booking?.tour_number}</p>
                    <p className="line-clamp-2 text-sm text-gray-600">{c.message}</p>
                    <p className="text-xs text-gray-600">{timeAgo(c.created_at)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {showPayments && (
          <Card>
            <CardHeader title="Payments to confirm" subtitle="Recorded by staff or drivers" action={<Link href="/payments?filter=unconfirmed" className="text-sm font-medium text-navy underline">All</Link>} />
            {unconfirmed.length === 0 ? (
              <EmptyState title="All payments confirmed" />
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {unconfirmed.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {formatMoney(p.amount, p.currency)} <span className="text-xs font-normal text-gray-600">{paymentMethodLabel(p.method)}</span>
                      </p>
                      <p className="truncate text-xs text-gray-600">
                        <Link href={`/bookings/${p.booking?.id}?tab=payments`} className="underline">
                          {p.booking?.tour_number}
                        </Link>{' '}
                        · {p.booking?.customer?.full_name} · by {p.received_by ?? '—'} · {formatDateShort(p.received_at)}
                      </p>
                    </div>
                    {can(worker, 'payments.confirm') && <InlineAction action={confirmPayment} fields={{ payment_id: p.id }} label="Confirm" variant="primary" />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {showPayments && balances.length > 0 && (
          <Card>
            <CardHeader title="Balances due" subtitle="Tours starting within 30 days with money still to collect" />
            <ul className="divide-y divide-gray-300/60">
              {balances.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}?tab=payments`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {b.customer?.full_name} <span className="text-xs font-normal text-gray-600">{b.tour_number}</span>
                      </p>
                      <p className="text-xs text-gray-600">Starts {formatDate(b.tour_start)}</p>
                    </div>
                    <span className="font-semibold text-amber-700">{formatMoney(balanceOf(b), b.currency)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {pendingApprovals > 0 && (
          <Card>
            <CardHeader title="Waiting approval" subtitle="Submitted through driver invite links" />
            <ul className="divide-y divide-gray-300/60">
              {approvals.drivers.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <Link href={`/admin/drivers/${d.id}`} className="min-w-0 underline-offset-2 hover:underline">
                    <p className="font-medium">Driver: {d.full_name}</p>
                    <p className="text-xs text-gray-600">{timeAgo(d.created_at)}</p>
                  </Link>
                  <InlineAction action={approve} fields={{ table: 'drivers', id: d.id }} label="Approve" variant="primary" />
                </li>
              ))}
              {approvals.vehicles.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <Link href={`/admin/vehicles/${v.id}`} className="min-w-0 underline-offset-2 hover:underline">
                    <p className="font-medium">
                      Vehicle: {v.model} {v.plate_number}
                    </p>
                    <p className="text-xs text-gray-600">{timeAgo(v.created_at)}</p>
                  </Link>
                  <InlineAction action={approve} fields={{ table: 'vehicles', id: v.id }} label="Approve" variant="primary" />
                </li>
              ))}
            </ul>
          </Card>
        )}

        {showCases && admin && <PipelineCounts counts={counts} />}
        {admin && <ActivityCard events={activity} />}
      </div>
    </div>
  )
}

type AwaitingRow = {
  id: string
  version: number
  status: string
  sent_at: string | null
  last_viewed_at: string | null
  view_count: number
  total_price: number | null
  currency: string
  link_expires_at: string | null
  lead: { id: string; code: string; customer: { full_name: string } | null } | null
}

type UpcomingRow = {
  id: string
  tour_number: string
  status: string
  tour_start: string
  tour_end: string
  driver_id: string | null
  vehicle_id: string | null
  customer: { full_name: string } | null
  driver: { full_name: string } | null
  vehicle: { model: string; plate_number: string } | null
}

type UnconfirmedRow = {
  id: string
  amount: number
  currency: string
  method: string
  type: string
  received_by: string | null
  received_at: string
  booking: { id: string; tour_number: string; customer: { full_name: string } | null } | null
}

type ChangeRow = { id: string; message: string; created_at: string; booking: { id: string; tour_number: string } | null }
