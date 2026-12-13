import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Download, ExternalLink, FilePlus2, MessageCircle, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { appUrl } from '@/lib/env'
import { fileUrls } from '@/lib/b2'
import { Card, CardHeader, ExtLinkButton, Field, Input, KeyValue, LinkButton, Notice, PageHeader } from '@/components/ui'
import { ActionForm, InlineAction } from '@/components/forms'
import { ActionThenOpen, CopyButton } from '@/components/client-bits'
import { RouteMap } from '@/components/maps'
import { QuotationChip } from '@/components/pipeline'
import { DayByDay, PriceBox, VehicleDriverCard, docPoints, photoKeysOf } from '@/components/doc-view'
import { confirmBooking, expireQuotation, extendQuotation, logQuotationShared, sendDraft } from '@/lib/actions/quotations'
import { fillTemplate, formatDate, formatDateTime, tourDays, whatsappLink } from '@/lib/format'
import type { QuotationDoc } from '@/lib/types'

export const metadata = { title: 'Quotation' }

export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const worker = await requirePermission('quotations.view')
  const supabase = await createClient()

  const [{ data: docData }, { data: row }] = await Promise.all([
    supabase.rpc('get_quotation_doc', { p_id: id }),
    supabase
      .from('quotations')
      .select('id, lead_id, status, version, internal_note, first_viewed_at, last_viewed_at, view_count, declined_at, decline_reason, link_expires_at, superseded_by, lead:leads(booking_id, customer:customers(whatsapp))')
      .eq('id', id)
      .maybeSingle(),
  ])
  if (!docData || !row) notFound()
  const doc = docData as QuotationDoc
  const q = row as unknown as {
    id: string
    lead_id: string
    status: string
    version: number
    internal_note: string | null
    first_viewed_at: string | null
    last_viewed_at: string | null
    view_count: number
    declined_at: string | null
    decline_reason: string | null
    link_expires_at: string | null
    superseded_by: string | null
    lead: { booking_id: string | null; customer: { whatsapp: string | null } | null } | null
  }

  const photos = await fileUrls(photoKeysOf(doc))
  const link = `${appUrl()}/q/${doc.public_token}`
  const live = q.status === 'sent' || q.status === 'viewed'
  const { data: msg } = await supabase.from('message_templates').select('body').eq('is_active', true).ilike('body', '%{quotation_link}%').order('sort_order').limit(1)
  const shareText = fillTemplate(
    ((msg ?? []) as { body: string }[])[0]?.body ?? 'Dear {guest_name}, here is your Sri Lanka itinerary and quotation: {quotation_link}',
    { guest_name: doc.guest_name.split(' ')[0], quotation_link: link, brand_name: doc.company?.name ?? '' },
  )

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: `/cases/${q.lead_id}?tab=quotations`, label: `Case ${doc.code ?? ''}` }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {doc.guest_name} · v{doc.version} <QuotationChip status={q.status} />
          </span>
        }
        subtitle={`${doc.number} · ${doc.tour_start ? `${formatDate(doc.tour_start)} – ${formatDate(doc.tour_end)} (${tourDays(doc.tour_start, doc.tour_end)} days)` : 'no dates'} · ${doc.passengers ?? '?'} pax`}
        actions={
          <>
            <ExtLinkButton href={`/api/quotations/${q.id}/pdf`} variant="secondary">
              <Download className="size-4" /> PDF
            </ExtLinkButton>
            {q.status !== 'draft' && (
              <ExtLinkButton href={`/q/${doc.public_token}`} variant="secondary">
                <ExternalLink className="size-4" /> Guest view
              </ExtLinkButton>
            )}
            {q.status === 'draft' && can(worker, 'quotations.create') && (
              <LinkButton href={`/quotations/new?draft=${q.id}`} variant="secondary">
                <Pencil className="size-4" /> Edit draft
              </LinkButton>
            )}
            {q.status !== 'draft' && can(worker, 'quotations.create') && !q.lead?.booking_id && (
              <LinkButton href={`/quotations/new?lead=${q.lead_id}&from=${q.id}`} variant="secondary">
                <FilePlus2 className="size-4" /> New version
              </LinkButton>
            )}
          </>
        }
      />

      {q.status === 'superseded' && <Notice tone="gray">This version was replaced by a newer one. Its link now points the guest to the latest version.</Notice>}
      {q.status === 'declined' && (
        <Notice tone="red">
          Declined on {formatDateTime(q.declined_at)}
          {q.decline_reason ? `: “${q.decline_reason}”` : ''}
        </Notice>
      )}
      {q.status === 'accepted' && (
        <Notice tone="green">
          Accepted by {doc.accepted_name} on {formatDateTime(doc.accepted_at)}.
        </Notice>
      )}

      {/* Sharing and link controls */}
      <Card>
        <CardHeader title="Link" subtitle={live ? `Expires ${formatDate(q.link_expires_at)}` : q.status === 'draft' ? 'Not created yet' : undefined} />
        <div className="space-y-3 p-4 sm:p-5">
          {q.status === 'draft' ? (
            can(worker, 'quotations.send') ? (
              <InlineAction action={sendDraft} fields={{ quotation_id: q.id }} label="Create link and mark as sent" variant="gold" size="md" />
            ) : (
              <p className="text-sm text-gray-600">Someone with send rights needs to create the link.</p>
            )
          ) : (
            <>
              <div className="rounded-lg bg-gray-50 p-3 text-sm break-all ring-1 ring-gray-300">{link}</div>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={link} label="Copy link" size="md" />
                {live && (
                  <ActionThenOpen action={logQuotationShared.bind(null, q.id)} href={whatsappLink(q.lead?.customer?.whatsapp, shareText)}>
                    <MessageCircle className="size-4" /> Send on WhatsApp
                  </ActionThenOpen>
                )}
                {can(worker, 'quotations.send') && live && <InlineAction action={expireQuotation} fields={{ quotation_id: q.id }} label="Expire link" variant="danger" size="md" confirm="Expire this link now?" />}
                {can(worker, 'quotations.send') && q.status === 'expired' && <InlineAction action={extendQuotation} fields={{ quotation_id: q.id }} label="Re-open link" size="md" />}
                {can(worker, 'quotations.send') && live && <InlineAction action={extendQuotation} fields={{ quotation_id: q.id }} label="Extend expiry" size="md" />}
              </div>
              <KeyValue
                items={[
                  ['Sent', formatDateTime(doc.sent_at)],
                  ['First opened', q.first_viewed_at ? formatDateTime(q.first_viewed_at) : 'Not yet'],
                  ['Last opened', q.last_viewed_at ? formatDateTime(q.last_viewed_at) : null],
                  ['Times opened', q.view_count],
                ]}
              />
            </>
          )}
          {q.status === 'accepted' && !q.lead?.booking_id && can(worker, 'bookings.edit') && (
            <ActionForm action={confirmBooking} submitLabel="Confirm booking" submitVariant="gold">
              <input type="hidden" name="quotation_id" value={q.id} />
              <Field label="Note (optional)">
                <Input name="note" />
              </Field>
            </ActionForm>
          )}
          {q.lead?.booking_id && (
            <Link href={`/bookings/${q.lead.booking_id}`} className="inline-block text-sm font-medium text-navy underline">
              Open the booking
            </Link>
          )}
        </div>
      </Card>

      {q.internal_note && <Notice tone="gray">Internal note: {q.internal_note}</Notice>}

      <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
        <div className="space-y-5">
          {doc.greeting_text && <Card className="p-5 text-sm whitespace-pre-wrap">{doc.greeting_text}</Card>}
          <DayByDay stops={doc.stops} startDate={doc.tour_start} photos={photos} />
        </div>
        <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
          <RouteMap points={docPoints(doc.stops)} height={360} />
          <VehicleDriverCard doc={doc} photos={photos} />
          <PriceBox total={doc.total_price} currency={doc.currency} complimentary={doc.complimentary} terms={doc.terms} />
        </div>
      </div>
    </div>
  )
}
