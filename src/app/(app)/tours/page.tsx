import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Car, MapPin } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireWorker } from '@/lib/auth'
import { Card, Chip, EmptyState, PageHeader } from '@/components/ui'
import { BookingChip } from '@/components/pipeline'
import { formatDate, formatDateShort, formatMoney, formatTime, todayLK } from '@/lib/format'

export const metadata = { title: 'My tours' }

type Tour = {
  booking_id: string
  tour_number: string
  status: string
  tour_start: string
  tour_end: string
  guest_name: string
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

export default async function ToursPage() {
  const worker = await requireWorker()
  if (!worker.driverId) redirect('/dashboard')
  const supabase = await createClient()
  const { data } = await supabase.rpc('driver_my_tours')
  const tours = (data ?? []) as Tour[]
  const today = todayLK()
  const current = tours.filter((t) => t.tour_end >= today && t.status !== 'completed')
  const past = tours.filter((t) => !(t.tour_end >= today && t.status !== 'completed')).reverse()

  return (
    <div className="space-y-5">
      <PageHeader title="My tours" subtitle="Tick stops as you go. The guest sees progress on their tracking page." />
      {tours.length === 0 && (
        <Card>
          <EmptyState title="No tours assigned yet" icon={<Car className="size-7" />} />
        </Card>
      )}
      {current.length > 0 && <TourList title="Current and upcoming" tours={current} />}
      {past.length > 0 && <TourList title="Past tours" tours={past} />}
    </div>
  )
}

function TourList({ title, tours }: { title: string; tours: Tour[] }) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold tracking-wide text-gray-600 uppercase">{title}</h2>
      {tours.map((t) => (
        <Link key={t.booking_id} href={`/tours/${t.booking_id}`} className="card block p-4 transition hover:ring-2 hover:ring-gold">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-display text-lg font-bold">{t.guest_name}</p>
              <p className="text-sm text-gray-600">
                {t.tour_number} · {formatDateShort(t.tour_start)} – {formatDate(t.tour_end)} · {t.passengers ?? '?'} pax
              </p>
            </div>
            <BookingChip status={t.status} />
          </div>
          {t.arrival_date && (
            <p className="mt-2 flex items-center gap-1 text-sm">
              <MapPin className="size-4 text-gold" /> Pickup {formatDateShort(t.arrival_date)} {formatTime(t.arrival_time)} · {t.pickup_point ?? 'Airport'}
              {t.flight_number && ` · flight ${t.flight_number}`}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3 text-xs text-gray-600">
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-50 ring-1 ring-gray-300/60">
              <span className="block h-full bg-gold" style={{ width: `${t.items_total ? (t.items_done / t.items_total) * 100 : 0}%` }} />
            </span>
            {t.items_done}/{t.items_total} stops
          </div>
          {Number(t.amount_due) > 0 && (
            <div className="mt-2">
              <Chip tone="amber">To collect: {formatMoney(t.amount_due, t.currency)}</Chip>
            </div>
          )}
        </Link>
      ))}
    </section>
  )
}
