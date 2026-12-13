import type { Metadata } from 'next'
import { CalendarDays, MessageCircle, Plane } from 'lucide-react'
import { createAnonClient } from '@/lib/supabase/server'
import { fileUrl, fileUrls } from '@/lib/b2'
import { PublicMessage, PublicShell } from '@/components/public-shell'
import { RouteMap } from '@/components/maps'
import { AutoRefresh } from '@/components/client-bits'
import { DayByDay, VehicleDriverCard, docPoints, photoKeysOf } from '@/components/doc-view'
import { Card, CardHeader, ExtLinkButton, Notice } from '@/components/ui'
import { ChangeRequestForm } from './change-request'
import { formatDate, formatTime, todayLK, tourDays, whatsappLink, daysBetween } from '@/lib/format'
import type { BookingDoc } from '@/lib/types'

export const metadata: Metadata = { title: 'Your tour', robots: { index: false, follow: false } }

export default async function TrackingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const supabase = createAnonClient()
  const { data } = await supabase.rpc('get_public_tracking', { p_token: token })
  const doc = data as BookingDoc | null

  if (!doc) {
    return (
      <PublicShell company={null}>
        <PublicMessage title="This link is not valid">Please ask us on WhatsApp for your tracking link.</PublicMessage>
      </PublicShell>
    )
  }
  const logoUrl = await fileUrl(doc.company?.logo_key)
  if (doc.expired) {
    return (
      <PublicShell company={doc.company} logoUrl={logoUrl}>
        <PublicMessage title={`Tour ${doc.tour_number}`}>This tracking page has closed. Thank you for travelling with us!</PublicMessage>
      </PublicShell>
    )
  }

  const photos = await fileUrls(photoKeysOf(doc))
  const done = doc.items.filter((i) => i.is_done).length
  const total = doc.items.length
  const next = doc.items.find((i) => !i.is_done)
  const today = todayLK()
  const dayNow = today >= doc.tour_start && today <= doc.tour_end ? daysBetween(doc.tour_start, today) + 1 : null
  const c = doc.confirmation

  return (
    <PublicShell company={doc.company} logoUrl={logoUrl}>
      <AutoRefresh seconds={60} />
      <div className="space-y-6">
        <section className="space-y-2">
          <p className="text-sm font-medium tracking-wide text-gold uppercase">Tour {doc.tour_number}</p>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Welcome to Sri Lanka, {doc.guest_name.split(' ')[0]}</h1>
          <p className="inline-flex items-center gap-1.5 text-sm text-gray-600">
            <CalendarDays className="size-4 text-gold" /> {formatDate(doc.tour_start)} – {formatDate(doc.tour_end)} · {tourDays(doc.tour_start, doc.tour_end)} days
            {dayNow && <strong className="ml-1 text-navy">· Today is day {dayNow}</strong>}
          </p>
        </section>

        {doc.status === 'cancelled' && <Notice tone="red">This tour was cancelled.</Notice>}

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-semibold">
              {done} of {total} stops done
            </span>
            {next && <span className="truncate text-gray-600">Next: {next.title}</span>}
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-gray-50 ring-1 ring-gray-300">
            <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
        </Card>

        {c && (c.arrival_date || c.pickup_point) && (
          <Card>
            <CardHeader title="Pickup" />
            <p className="flex items-start gap-2 p-4 text-sm sm:p-5">
              <Plane className="mt-0.5 size-4 text-gold" />
              <span>
                {formatDate(c.arrival_date)} {formatTime(c.arrival_time)} {c.flight_number && `· flight ${c.flight_number}`}
                <br />
                {c.pickup_point}
                {c.first_hotel && ` → ${c.first_hotel}`}
              </span>
            </p>
          </Card>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold">Your itinerary</h2>
            <DayByDay stops={doc.items} startDate={doc.tour_start} photos={photos} tracking />
          </div>
          <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
            <RouteMap points={docPoints(doc.items)} height={380} tracking />
            <VehicleDriverCard doc={doc} photos={photos} />
            {doc.driver?.whatsapp && (
              <ExtLinkButton href={whatsappLink(doc.driver.whatsapp)} variant="gold" className="w-full">
                <MessageCircle className="size-4" /> WhatsApp your driver
              </ExtLinkButton>
            )}
            {doc.status !== 'cancelled' && doc.status !== 'completed' && (
              <Card>
                <CardHeader title="Want to change something?" subtitle={doc.open_requests ? `${doc.open_requests} request(s) waiting for our team` : 'Our team will reply on WhatsApp'} />
                <div className="p-4 sm:p-5">
                  <ChangeRequestForm token={token} items={doc.items.map((i) => ({ id: i.id, label: `Day ${i.day_number}: ${i.title}` }))} />
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  )
}
