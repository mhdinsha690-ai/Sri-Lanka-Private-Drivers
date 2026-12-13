import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { CalendarDays, Download, Users } from 'lucide-react'
import { createAnonClient } from '@/lib/supabase/server'
import { fileUrl, fileUrls } from '@/lib/b2'
import { PublicMessage, PublicShell } from '@/components/public-shell'
import { RouteMap } from '@/components/maps'
import { DayByDay, PriceBox, VehicleDriverCard, docPoints, photoKeysOf } from '@/components/doc-view'
import { Notice } from '@/components/ui'
import { GuestActions, ViewTracker } from './guest-actions'
import { formatDate, formatDateTime, tourDays, whatsappLink } from '@/lib/format'
import type { QuotationDoc } from '@/lib/types'

export const metadata: Metadata = { title: 'Your Sri Lanka itinerary', robots: { index: false, follow: false } }

export default async function GuestQuotationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const supabase = createAnonClient()
  const { data } = await supabase.rpc('get_public_quotation', { p_token: token })
  const doc = data as QuotationDoc | null

  if (!doc) {
    return (
      <PublicShell company={null}>
        <PublicMessage title="This link is not valid">Please ask us on WhatsApp for a new link.</PublicMessage>
      </PublicShell>
    )
  }

  // An old version always points the guest to the newest one
  if (doc.status === 'superseded' && doc.superseded_token && doc.superseded_token !== token) redirect(`/q/${doc.superseded_token}`)

  const [photos, logoUrl] = await Promise.all([fileUrls(photoKeysOf(doc)), fileUrl(doc.company?.logo_key)])
  const expired = doc.status === 'expired' || (doc.link_expires_at !== null && new Date(doc.link_expires_at) < new Date() && doc.status !== 'accepted')
  const open = (doc.status === 'sent' || doc.status === 'viewed') && !expired
  const contact = doc.company?.whatsapp ? whatsappLink(doc.company.whatsapp, `Hello, about my quotation ${doc.number}`) : null

  return (
    <PublicShell company={doc.company} logoUrl={logoUrl}>
      {open && <ViewTracker token={token} />}
      <div className="space-y-6">
        <section className="space-y-3">
          <p className="text-sm font-medium tracking-wide text-gold uppercase">
            Quotation {doc.number} · version {doc.version}
          </p>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">Your Sri Lanka journey, {doc.guest_name.split(' ')[0]}</h1>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
            {doc.tour_start && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-gold" /> {formatDate(doc.tour_start)} – {formatDate(doc.tour_end)} · {tourDays(doc.tour_start, doc.tour_end)} days
              </span>
            )}
            {doc.passengers && (
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-4 text-gold" /> {doc.passengers} travellers
              </span>
            )}
            <a href={`/api/public/quotations/${token}/pdf`} className="inline-flex items-center gap-1.5 font-medium text-navy underline">
              <Download className="size-4" /> Download PDF
            </a>
          </div>
        </section>

        {doc.status === 'accepted' && (
          <Notice tone="green">
            Accepted by {doc.accepted_name} on {formatDateTime(doc.accepted_at)}. Thank you! We will confirm your booking on WhatsApp.
          </Notice>
        )}
        {doc.status === 'declined' && <Notice tone="gray">You declined this quotation. If you change your mind, just message us.</Notice>}
        {expired && doc.status !== 'declined' && (
          <Notice tone="red">
            This quotation link has expired.{' '}
            {contact && (
              <a href={contact} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                Message us on WhatsApp
              </a>
            )}{' '}
            and we will send you an updated one.
          </Notice>
        )}
        {open && doc.link_expires_at && <p className="text-xs text-gray-600">This offer is valid until {formatDate(doc.link_expires_at)}.</p>}

        {doc.greeting_text && <div className="card p-5 text-[15px] leading-relaxed whitespace-pre-wrap">{doc.greeting_text}</div>}

        <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold">Day by day</h2>
            <DayByDay stops={doc.stops} startDate={doc.tour_start} photos={photos} />
          </div>
          <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
            <RouteMap points={docPoints(doc.stops)} height={380} />
            <VehicleDriverCard doc={doc} photos={photos} />
          </div>
        </div>

        <PriceBox total={doc.total_price} currency={doc.currency} complimentary={doc.complimentary} terms={doc.terms} />

        {open && <GuestActions token={token} guestName={doc.guest_name} />}
      </div>
    </PublicShell>
  )
}
