import type { ReactNode } from 'react'
import { Check, X, Star, MapPin, Clock, Languages, BadgeCheck } from 'lucide-react'
import { Avatar, Card, CardHeader, cn } from '@/components/ui'
import { VehicleAnimation } from '@/components/vehicle-animation'
import { addDays, formatDate, formatMoney, formatTime } from '@/lib/format'
import { categoryLabel } from '@/lib/constants'
import { kmPerDay } from '@/lib/geo'
import type { DocItem, DocStop, MapPoint, QuotationDoc, BookingDoc } from '@/lib/types'

export type AnyStop = (DocStop | DocItem) & { is_done?: boolean; item_date?: string | null; location_text?: string | null; district?: string | null }

/** Map points for RouteMap, numbered in visiting order. */
export function docPoints(stops: AnyStop[]): MapPoint[] {
  const out: MapPoint[] = []
  stops.forEach((s, i) => {
    if (s.lat !== null && s.lng !== null) out.push({ lat: Number(s.lat), lng: Number(s.lng), label: String(i + 1), title: s.title, subtitle: `Day ${s.day_number}`, done: !!s.is_done })
  })
  return out
}

export function photoKeysOf(doc: Pick<QuotationDoc, 'stops' | 'vehicle' | 'driver'> | Pick<BookingDoc, 'items' | 'vehicle' | 'driver'>): string[] {
  const stops = 'stops' in doc ? doc.stops : doc.items
  return [
    ...stops.map((s) => s.photo_key),
    doc.vehicle?.photo_key,
    doc.vehicle?.type_image_key,
    doc.driver?.photo_key,
  ].filter((k): k is string => !!k)
}

export function DayByDay({
  stops,
  startDate,
  photos,
  tracking = false,
  renderActions,
}: {
  stops: AnyStop[]
  startDate: string | null
  photos: Record<string, string>
  tracking?: boolean
  renderActions?: (s: AnyStop) => ReactNode
}) {
  const days = Array.from(new Set(stops.map((s) => s.day_number))).sort((a, b) => a - b)
  const km = kmPerDay(stops.map((s) => ({ day_number: s.day_number, lat: s.lat, lng: s.lng })))
  let n = 0
  return (
    <div className="space-y-4">
      {days.map((day) => {
        const items = stops.filter((s) => s.day_number === day)
        const date = items[0]?.item_date ?? (startDate ? addDays(startDate, day - 1) : null)
        const dayKm = km.find((k) => k.day === day)?.km ?? 0
        return (
          <section key={day} className="card overflow-hidden">
            <header className="flex items-center justify-between gap-2 bg-navy px-4 py-2.5 text-white">
              <h3 className="font-display text-lg font-bold text-white">
                Day {day}
                {date && <span className="ml-2 font-sans text-sm font-normal text-gold-light">{formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
              </h3>
              {dayKm > 0 && <span className="text-xs text-gold-light">≈ {dayKm} km</span>}
            </header>
            <ol className="divide-y divide-gray-300/60">
              {items.map((s) => {
                n += 1
                const photo = s.photo_key ? photos[s.photo_key] : null
                const done = tracking && s.is_done
                return (
                  <li key={`${day}-${n}`} className={cn('flex gap-3 p-4', done && 'bg-gold-light/40')}>
                    <span
                      className={cn(
                        'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                        tracking ? (done ? 'bg-gold text-navy' : 'bg-gray-50 text-gray-600 ring-1 ring-gray-300') : 'bg-gold text-navy',
                      )}
                    >
                      {done ? <Check className="size-4" /> : n}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <p className="font-semibold">{s.title}</p>
                        {s.start_time && (
                          <span className="inline-flex items-center gap-1 text-xs text-gray-600">
                            <Clock className="size-3" /> {formatTime(s.start_time)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-600">{[s.district ?? s.location_text, s.category ? categoryLabel(s.category) : null].filter(Boolean).join(' · ')}</p>
                      {s.description && <p className="mt-1 text-sm text-gray-600">{s.description}</p>}
                      {'note' in s && s.note && <p className="mt-1 text-sm italic">{s.note}</p>}
                      {renderActions?.(s)}
                    </div>
                    {photo && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo} alt={s.title} className="hidden size-20 shrink-0 rounded-lg object-cover sm:block" loading="lazy" />
                    )}
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </div>
  )
}

export function VehicleDriverCard({ doc, photos, showPlate = false }: { doc: Pick<QuotationDoc, 'vehicle' | 'driver'> | Pick<BookingDoc, 'vehicle' | 'driver'>; photos: Record<string, string>; showPlate?: boolean }) {
  const v = doc.vehicle
  const d = doc.driver
  if (!v && !d) return null
  const vPhoto = v?.photo_key ? photos[v.photo_key] : v?.type_image_key ? photos[v.type_image_key] : null
  return (
    <Card>
      <CardHeader title="Your vehicle and driver" />
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        {v && (
          <div className="space-y-2">
            {vPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={vPhoto} alt={v.model ?? v.type_name ?? 'Vehicle'} className="h-36 w-full rounded-lg object-cover" />
            ) : (
              <VehicleAnimation animationKey={v.animation_key} label={v.type_name ?? undefined} />
            )}
            <p className="font-semibold">{[v.type_name, v.model].filter(Boolean).join(' · ')}</p>
            <p className="text-sm text-gray-600">
              {[v.colour, v.seats ? `${v.seats} seats` : null, showPlate && 'plate_number' in v ? v.plate_number : null].filter(Boolean).join(' · ')}
            </p>
          </div>
        )}
        {d && (
          <div className="flex items-start gap-3">
            <Avatar name={d.full_name} src={d.photo_key ? photos[d.photo_key] : null} size={64} />
            <div>
              <p className="font-semibold">{d.full_name}</p>
              {d.sltda_license_no && (
                <p className="flex items-center gap-1 text-sm text-gray-600">
                  <BadgeCheck className="size-4 text-gold" /> SLTDA licensed guide-driver
                </p>
              )}
              {d.languages?.length > 0 && (
                <p className="flex items-center gap-1 text-sm text-gray-600">
                  <Languages className="size-4 text-gold" /> {d.languages.join(', ')}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  )
}

export function PriceBox({
  total,
  currency,
  complimentary,
  terms,
  hidePrice = false,
}: {
  total: number | null
  currency: string
  complimentary: string[]
  terms: QuotationDoc['terms']
  hidePrice?: boolean
}) {
  return (
    <Card className="overflow-hidden">
      {!hidePrice && (
        <div className="gold-line flex items-center justify-between gap-3 bg-navy px-5 py-4 text-white">
          <span className="text-sm text-gold-light uppercase">Total price</span>
          <span className="font-display text-3xl font-bold text-gold">{total !== null ? formatMoney(total, currency) : 'On request'}</span>
        </div>
      )}
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        {terms?.price_includes?.length ? (
          <div>
            <p className="label">Price includes</p>
            <ul className="space-y-1.5 text-sm">
              {terms.price_includes.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {terms?.price_excludes?.length ? (
          <div>
            <p className="label">Not included</p>
            <ul className="space-y-1.5 text-sm">
              {terms.price_excludes.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <X className="mt-0.5 size-4 shrink-0 text-red-600" /> {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {complimentary.length > 0 && (
          <div>
            <p className="label">Complimentary</p>
            <ul className="space-y-1.5 text-sm">
              {complimentary.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <Star className="mt-0.5 size-4 shrink-0 fill-gold text-gold" /> {x}
                </li>
              ))}
            </ul>
          </div>
        )}
        {terms?.payment_terms?.length ? (
          <div>
            <p className="label">Payment terms</p>
            <ul className="space-y-1.5 text-sm">
              {terms.payment_terms.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-gold" /> {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Card>
  )
}
