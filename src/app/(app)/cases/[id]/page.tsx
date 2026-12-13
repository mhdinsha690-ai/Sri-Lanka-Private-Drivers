import Link from 'next/link'
import { notFound } from 'next/navigation'
import { MessageCircle, StickyNote, MessageSquare, FileText, Flag, ArrowRightLeft, Undo2, CalendarCheck, Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { loadSettings, brandInfo } from '@/lib/settings'
import { appUrl } from '@/lib/env'
import { fileUrl } from '@/lib/b2'
import { Avatar, Card, CardHeader, Chip, EmptyState, ExtLinkButton, Field, Input, KeyValue, LinkButton, Notice, PageHeader, Select, Tabs, Textarea } from '@/components/ui'
import { ActionForm, DialogForm, InlineAction } from '@/components/forms'
import { BookingChip, QuotationChip, StageChip, StageStepper, Timeline } from '@/components/pipeline'
import { CaseFileUpload, ImageUpload } from '@/components/upload'
import { AutoRefresh } from '@/components/client-bits'
import { MessageComposer } from './message-composer'
import { LEAD_SELECT, getActiveWorkers, getRoles } from '@/lib/queries'
import { addNote, handoff, logInquiry, moveStage, recordCaseFile, updateCase } from '@/lib/actions/cases'
import { confirmBooking } from '@/lib/actions/quotations'
import { confirmPayment } from '@/lib/actions/misc'
import { ALL_STAGES, BRANDS, brandLabel, paymentMethodLabel, paymentTypeLabel } from '@/lib/constants'
import { addDays, daysSince, formatDate, formatDateShort, formatDateTime, formatMoney, timeAgo, todayLK, whatsappLink } from '@/lib/format'
import type { LeadEvent, LeadWithRefs } from '@/lib/types'

export const metadata = { title: 'Case' }

export default async function CasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, { tab = 'timeline' }] = await Promise.all([params, searchParams])
  const worker = await requirePermission('cases.view')
  const supabase = await createClient()

  const { data: leadRow } = await supabase.from('leads').select(LEAD_SELECT).eq('id', id).maybeSingle()
  if (!leadRow) notFound()
  const lead = leadRow as unknown as LeadWithRefs

  const [eventsRes, roles, workers, templatesRes, quotesRes, bookingRes, settings] = await Promise.all([
    supabase.from('lead_events').select('*, actor:workers(full_name)').eq('lead_id', id).order('created_at', { ascending: false }).limit(300),
    getRoles(supabase),
    getActiveWorkers(supabase),
    supabase.from('message_templates').select('id, title, body, stage').eq('is_active', true).order('sort_order'),
    supabase
      .from('quotations')
      .select('id, version, status, public_token, sent_at, link_expires_at, total_price, currency, view_count, last_viewed_at, accepted_at, accepted_name, created_at')
      .eq('lead_id', id)
      .order('version', { ascending: false }),
    lead.booking_id
      ? supabase
          .from('bookings')
          .select('id, tour_number, status, tour_start, tour_end, total_price, currency, tracking_token, agreement_sent_at, driver:drivers(full_name), vehicle:vehicles(model, plate_number)')
          .eq('id', lead.booking_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    loadSettings(supabase),
  ])

  const events = (eventsRes.data ?? []) as LeadEvent[]
  const templates = (templatesRes.data ?? []) as { id: string; title: string; body: string; stage: string | null }[]
  const quotes = (quotesRes.data ?? []) as QuoteRow[]
  const booking = bookingRes.data as BookingRow | null
  const roleNames = Object.fromEntries(roles.map((r) => [r.id, r.name]))

  const [paymentsRes, filesRes, photoUrl] = await Promise.all([
    booking
      ? supabase.from('payments').select('id, type, amount, currency, method, received_by, received_at, confirmed_at, note, confirmer:workers!payments_confirmed_by_fkey(full_name)').eq('booking_id', booking.id).order('received_at')
      : Promise.resolve({ data: [] }),
    supabase
      .from('case_files')
      .select('id, kind, file_key, file_name, content_type, size_bytes, created_at')
      .or(booking ? `lead_id.eq.${id},booking_id.eq.${booking.id}` : `lead_id.eq.${id}`)
      .order('created_at', { ascending: false }),
    fileUrl(lead.customer?.photo_key),
  ])
  const payments = (paymentsRes.data ?? []) as unknown as PaymentRow[]
  const files = (filesRes.data ?? []) as FileRow[]

  const brand = brandInfo(settings, lead.brand)
  const base = appUrl()
  const latestSent = quotes.find((q) => q.status !== 'draft' && q.status !== 'superseded')
  const acceptedQuote = quotes.find((q) => q.status === 'accepted')
  const values: Record<string, string | null> = {
    guest_name: lead.customer?.full_name?.split(' ')[0] ?? null,
    brand_name: brand.name,
    quotation_link: latestSent ? `${base}/q/${latestSent.public_token}` : null,
    tracking_link: booking ? `${base}/track/${booking.tracking_token}` : null,
    tour_number: booking?.tour_number ?? null,
    driver_name: booking?.driver?.full_name ?? null,
  }

  const isMine = lead.owner_worker_id === worker.id || (!lead.owner_worker_id && lead.owner_role_id === worker.role.id)
  const lastHandoffToMe = events.find((e) => e.event_type === 'handoff' && e.to_role_id === lead.owner_role_id && e.from_role_id)
  const closed = ['all_done', 'lost', 'cancelled'].includes(lead.stage)
  const paid = payments.filter((p) => p.currency === booking?.currency).reduce((s, p) => s + Number(p.amount), 0)

  const tabs = [
    { key: 'timeline', label: 'Timeline', count: events.length },
    { key: 'message', label: 'Message' },
    { key: 'quotations', label: 'Quotations', count: quotes.length },
    { key: 'booking', label: 'Booking' },
    ...(can(worker, 'payments.view') ? [{ key: 'payments', label: 'Payments', count: payments.length }] : []),
    { key: 'files', label: 'Files', count: files.length },
    { key: 'details', label: 'Guest details' },
  ]

  return (
    <div className="space-y-5">
      <AutoRefresh seconds={60} />
      <PageHeader
        back={{ href: '/cases', label: 'Cases' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Avatar name={lead.customer?.full_name} src={photoUrl} size={44} />
            {lead.customer?.full_name}
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-navy">{lead.code}</span>· {brandLabel(lead.brand)}
            {lead.customer?.country && <>· {lead.customer.country}</>}· with <strong className="text-navy">{lead.owner_worker?.full_name ?? lead.owner_role?.name ?? '—'}</strong>
            {lead.owner_due_date && (
              <Chip tone={lead.owner_due_date < todayLK() ? 'red' : 'gold'}>Due {formatDate(lead.owner_due_date)}</Chip>
            )}
            <StageChip stage={lead.stage} />
            <span className="text-xs">({daysSince(lead.stage_changed_at)} d in stage)</span>
          </span>
        }
        actions={
          lead.customer?.whatsapp && (
            <ExtLinkButton href={whatsappLink(lead.customer.whatsapp)} variant="gold">
              <MessageCircle className="size-4" /> WhatsApp
            </ExtLinkButton>
          )
        }
      />

      <StageStepper stage={lead.stage} previousStage={lead.previous_stage} />

      {lead.stage === 'lost' && lead.lost_reason && <Notice tone="red">Lost reason: {lead.lost_reason}</Notice>}

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2">
        <DialogForm trigger={<><StickyNote className="size-4" /> Add note</>} title="Add note" action={addNote} submitLabel="Add to timeline">
          <input type="hidden" name="lead_id" value={lead.id} />
          <Textarea name="body" rows={4} required placeholder="What happened? Notes are never deleted." />
        </DialogForm>

        <DialogForm trigger={<><MessageSquare className="size-4" /> Log inquiry</>} title="Log guest inquiry" action={logInquiry} submitLabel="Log inquiry" description="Use this when the guest asks something on WhatsApp about the quotation. A case in Quotation moves to Inquiry.">
          <input type="hidden" name="lead_id" value={lead.id} />
          <Textarea name="body" rows={4} required placeholder="Paste or summarise the guest's question" />
        </DialogForm>

        {can(worker, 'quotations.create') && !closed && (
          <LinkButton href={`/quotations/new?lead=${lead.id}${latestSent ? `&from=${latestSent.id}` : ''}`} variant="secondary">
            <FileText className="size-4" /> {latestSent ? 'Revise quotation' : 'Create quotation'}
          </LinkButton>
        )}

        {can(worker, 'leads.move_stage') && (
          <DialogForm trigger={<><Flag className="size-4" /> Move stage</>} title="Move to another stage" action={moveStage} submitLabel="Move">
            <input type="hidden" name="lead_id" value={lead.id} />
            <Field label="New stage">
              <Select name="stage" defaultValue={lead.stage} required>
                {ALL_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reason" hint="Required when marking a case as Lost or Cancelled.">
              <Input name="reason" placeholder="e.g. Booked with another company" />
            </Field>
            <Field label="Note (optional)">
              <Textarea name="note" rows={2} />
            </Field>
          </DialogForm>
        )}

        {can(worker, 'leads.handoff') && (
          <DialogForm trigger={<><ArrowRightLeft className="size-4" /> Move to role</>} title="Move to role or person" action={handoff} submitLabel="Move case">
            <input type="hidden" name="lead_id" value={lead.id} />
            <Field label="Send to">
              <Select name="target" required defaultValue="">
                <option value="" disabled>
                  Choose…
                </option>
                {roles.map((r) => (
                  <optgroup key={r.id} label={r.name}>
                    <option value={r.id}>Anyone in {r.name}</option>
                    {workers
                      .filter((w) => w.role_id === r.id)
                      .map((w) => (
                        <option key={w.id} value={`${r.id}:${w.id}`}>
                          {w.full_name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Due date (optional)">
              <Input name="due_date" type="date" min={todayLK()} defaultValue={addDays(todayLK(), 1)} />
            </Field>
            <Field label="Note for them">
              <Textarea name="note" rows={3} placeholder="What should they do?" />
            </Field>
          </DialogForm>
        )}

        {can(worker, 'leads.handoff') && isMine && lastHandoffToMe && (
          <DialogForm
            trigger={<><Undo2 className="size-4" /> Done, send back</>}
            triggerVariant="primary"
            title="Done, send back"
            action={handoff}
            submitLabel="Send back"
            description={`Sends the case back to ${lastHandoffToMe.actor?.full_name ?? roleNames[lastHandoffToMe.from_role_id!] ?? 'the sender'}.`}
          >
            <input type="hidden" name="lead_id" value={lead.id} />
            <input type="hidden" name="target" value={`${lastHandoffToMe.from_role_id}${lastHandoffToMe.actor_worker_id ? `:${lastHandoffToMe.actor_worker_id}` : ''}`} />
            <Field label="What did you do?">
              <Textarea name="note" rows={3} required />
            </Field>
          </DialogForm>
        )}
      </div>

      <div>
        <Tabs tabs={tabs} active={tab} baseHref={`/cases/${lead.id}`} />

        {tab === 'timeline' && (
          <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
            <Card className="p-4 sm:p-5">
              <Timeline events={events} roleNames={roleNames} />
            </Card>
            <div className="space-y-5">
              <Card>
                <CardHeader title="Trip" />
                <div className="p-4 sm:p-5">
                  <KeyValue
                    items={[
                      ['Summary', lead.trip_summary],
                      ['Dates', lead.expected_start ? `${formatDateShort(lead.expected_start)} – ${formatDate(lead.expected_end)}` : null],
                      ['Passengers', lead.passengers],
                      ['Source', lead.customer?.source],
                      ['WhatsApp', lead.customer?.whatsapp],
                      ['Email', lead.customer?.email],
                    ]}
                  />
                  {lead.first_message && (
                    <div className="mt-4 rounded-lg bg-gray-50 p-3 text-sm whitespace-pre-wrap ring-1 ring-gray-300/60">
                      <p className="mb-1 text-xs font-semibold text-gray-600 uppercase">First message</p>
                      {lead.first_message}
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>
        )}

        {tab === 'message' && (
          <Card className="max-w-2xl p-4 sm:p-5">
            <MessageComposer leadId={lead.id} leadStage={lead.stage} templates={templates} values={values} whatsapp={lead.customer?.whatsapp ?? null} />
          </Card>
        )}

        {tab === 'quotations' && (
          <Card>
            {quotes.length === 0 ? (
              <EmptyState title="No quotation yet">
                {can(worker, 'quotations.create') && (
                  <Link href={`/quotations/new?lead=${lead.id}`} className="font-medium text-navy underline">
                    Create quotation
                  </Link>
                )}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {quotes.map((q) => (
                  <li key={q.id}>
                    <Link href={`/quotations/${q.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                      <div>
                        <p className="font-medium">
                          Version {q.version} <QuotationChip status={q.status} />
                        </p>
                        <p className="text-xs text-gray-600">
                          {q.sent_at ? `Sent ${formatDateTime(q.sent_at)}` : `Draft ${timeAgo(q.created_at)}`}
                          {q.view_count > 0 && ` · viewed ${q.view_count}×`}
                          {q.accepted_at && ` · accepted by ${q.accepted_name} on ${formatDate(q.accepted_at)}`}
                        </p>
                      </div>
                      <span className="font-semibold">{formatMoney(q.total_price, q.currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {tab === 'booking' && (
          <Card className="p-4 sm:p-5">
            {booking ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-display text-xl font-bold">
                    {booking.tour_number} <BookingChip status={booking.status} />
                  </p>
                  <LinkButton href={`/bookings/${booking.id}`} variant="primary">
                    Open booking
                  </LinkButton>
                </div>
                <KeyValue
                  items={[
                    ['Tour', `${formatDateShort(booking.tour_start)} – ${formatDate(booking.tour_end)}`],
                    ['Driver', booking.driver?.full_name ?? 'Not assigned'],
                    ['Vehicle', booking.vehicle ? `${booking.vehicle.model} · ${booking.vehicle.plate_number}` : 'Not assigned'],
                    ['Total', can(worker, 'payments.view') || can(worker, 'bookings.edit') ? formatMoney(booking.total_price, booking.currency) : null],
                    ['Agreement PDF sent', booking.agreement_sent_at ? formatDateTime(booking.agreement_sent_at) : 'Not yet'],
                  ]}
                />
              </div>
            ) : acceptedQuote ? (
              <div className="space-y-3">
                <Notice tone="green">
                  Version {acceptedQuote.version} was accepted by {acceptedQuote.accepted_name} on {formatDate(acceptedQuote.accepted_at)}.
                </Notice>
                {can(worker, 'bookings.edit') ? (
                  <ActionForm action={confirmBooking} submitLabel="Confirm booking" submitVariant="gold">
                    <input type="hidden" name="quotation_id" value={acceptedQuote.id} />
                    <Field label="Note (optional)">
                      <Input name="note" />
                    </Field>
                  </ActionForm>
                ) : (
                  <p className="text-sm text-gray-600">Someone with booking rights needs to confirm it.</p>
                )}
              </div>
            ) : (
              <EmptyState title="No booking yet" icon={<CalendarCheck className="size-7" />}>
                The booking is created when the guest accepts a quotation and staff confirm it.
              </EmptyState>
            )}
          </Card>
        )}

        {tab === 'payments' && (
          <Card>
            {!booking ? (
              <EmptyState title="Payments start after the booking is confirmed" />
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3 border-b border-gray-300/60 p-4 sm:p-5">
                  <div>
                    <p className="text-xs text-gray-600 uppercase">Total</p>
                    <p className="font-semibold">{formatMoney(booking.total_price, booking.currency)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 uppercase">Received</p>
                    <p className="font-semibold">{formatMoney(paid, booking.currency)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-600 uppercase">Balance</p>
                    <p className="font-semibold text-amber-700">{formatMoney(Math.max(0, Number(booking.total_price ?? 0) - paid), booking.currency)}</p>
                  </div>
                </div>
                {payments.length === 0 ? (
                  <EmptyState title="No payments recorded" />
                ) : (
                  <ul className="divide-y divide-gray-300/60">
                    {payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                        <div>
                          <p className="font-medium">
                            {formatMoney(p.amount, p.currency)} · {paymentTypeLabel(p.type)}
                          </p>
                          <p className="text-xs text-gray-600">
                            {paymentMethodLabel(p.method)} · {p.received_by ?? '—'} · {formatDate(p.received_at)}
                          </p>
                        </div>
                        {p.confirmed_at ? (
                          <Chip tone="green">Confirmed{p.confirmer ? ` by ${p.confirmer.full_name}` : ''}</Chip>
                        ) : can(worker, 'payments.confirm') ? (
                          <InlineAction action={confirmPayment} fields={{ payment_id: p.id }} label="Confirm" variant="primary" />
                        ) : (
                          <Chip tone="amber">Waiting confirmation</Chip>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="border-t border-gray-300/60 p-4 sm:p-5">
                  <Link href={`/bookings/${booking.id}?tab=payments`} className="text-sm font-medium text-navy underline">
                    Record a payment on the booking
                  </Link>
                </div>
              </>
            )}
          </Card>
        )}

        {tab === 'files' && (
          <Card>
            <div className="border-b border-gray-300/60 p-4 sm:p-5">
              <CaseFileUpload leadId={lead.id} record={recordCaseFile} />
            </div>
            {files.length === 0 ? (
              <EmptyState title="No files yet" />
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{f.file_name}</p>
                      <p className="text-xs text-gray-600">
                        {f.kind.replace('_', ' ')} · {formatDateTime(f.created_at)}
                        {f.size_bytes ? ` · ${Math.ceil(f.size_bytes / 1024)} KB` : ''}
                      </p>
                    </div>
                    <a href={`/api/files?key=${encodeURIComponent(f.file_key)}&name=${encodeURIComponent(f.file_name)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-navy underline">
                      <Download className="size-4" /> Open
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {tab === 'details' && (
          <Card className="max-w-2xl p-4 sm:p-6">
            {can(worker, 'customers.edit') ? (
              <ActionForm action={updateCase}>
                <input type="hidden" name="lead_id" value={lead.id} />
                <input type="hidden" name="customer_id" value={lead.customer_id} />
                <ImageUpload name="photo_key" folder="customers" defaultKey={lead.customer?.photo_key} defaultUrl={photoUrl} label="Guest photo" round />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Guest name" className="sm:col-span-2">
                    <Input name="full_name" required defaultValue={lead.customer?.full_name} />
                  </Field>
                  <Field label="WhatsApp">
                    <Input name="whatsapp" type="tel" defaultValue={lead.customer?.whatsapp ?? ''} />
                  </Field>
                  <Field label="Email">
                    <Input name="email" type="email" defaultValue={lead.customer?.email ?? ''} />
                  </Field>
                  <Field label="Country">
                    <Input name="country" defaultValue={lead.customer?.country ?? ''} />
                  </Field>
                  <Field label="Source">
                    <Select name="source" defaultValue={lead.customer?.source ?? 'whatsapp'}>
                      {Array.from(new Set([...settings.lead_sources, lead.customer?.source ?? 'whatsapp'])).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Brand">
                    <Select name="brand" defaultValue={lead.brand}>
                      {BRANDS.map((b) => (
                        <option key={b.key} value={b.key}>
                          {settings.brands[b.key]?.name ?? b.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Passengers">
                    <Input name="passengers" type="number" min={1} defaultValue={lead.passengers ?? ''} />
                  </Field>
                  <Field label="Expected start">
                    <Input name="expected_start" type="date" defaultValue={lead.expected_start ?? ''} />
                  </Field>
                  <Field label="Expected end">
                    <Input name="expected_end" type="date" defaultValue={lead.expected_end ?? ''} />
                  </Field>
                  <Field label="Trip summary" className="sm:col-span-2">
                    <Input name="trip_summary" defaultValue={lead.trip_summary ?? ''} />
                  </Field>
                  <Field label="Notes" className="sm:col-span-2">
                    <Textarea name="notes" rows={3} defaultValue={lead.customer?.notes ?? ''} />
                  </Field>
                </div>
              </ActionForm>
            ) : (
              <KeyValue
                items={[
                  ['Name', lead.customer?.full_name],
                  ['WhatsApp', lead.customer?.whatsapp],
                  ['Email', lead.customer?.email],
                  ['Country', lead.customer?.country],
                  ['Notes', lead.customer?.notes],
                ]}
              />
            )}
          </Card>
        )}
      </div>
    </div>
  )
}

type QuoteRow = {
  id: string
  version: number
  status: string
  public_token: string
  sent_at: string | null
  link_expires_at: string | null
  total_price: number | null
  currency: string
  view_count: number
  last_viewed_at: string | null
  accepted_at: string | null
  accepted_name: string | null
  created_at: string
}

type BookingRow = {
  id: string
  tour_number: string
  status: string
  tour_start: string
  tour_end: string
  total_price: number | null
  currency: string
  tracking_token: string
  agreement_sent_at: string | null
  driver: { full_name: string } | null
  vehicle: { model: string; plate_number: string } | null
}

type PaymentRow = {
  id: string
  type: string
  amount: number
  currency: string
  method: string
  received_by: string | null
  received_at: string
  confirmed_at: string | null
  note: string | null
  confirmer: { full_name: string } | null
}

type FileRow = { id: string; kind: string; file_key: string; file_name: string; content_type: string | null; size_bytes: number | null; created_at: string }
