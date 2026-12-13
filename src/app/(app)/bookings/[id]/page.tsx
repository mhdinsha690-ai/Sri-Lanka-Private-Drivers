import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowDown, ArrowUp, Download, ExternalLink, FolderOpen, MessageCircle, Pencil, Save } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { appUrl } from '@/lib/env'
import { fileUrls } from '@/lib/b2'
import { Card, CardHeader, Chip, EmptyState, ExtLinkButton, Field, Input, KeyValue, LinkButton, Notice, PageHeader, Select, Tabs, Textarea } from '@/components/ui'
import { ActionForm, DialogForm, InlineAction } from '@/components/forms'
import { ActionThenOpen, CopyButton } from '@/components/client-bits'
import { CaseFileUpload } from '@/components/upload'
import { RouteMap } from '@/components/maps'
import { BookingChip } from '@/components/pipeline'
import { DayByDay, VehicleDriverCard, docPoints, photoKeysOf, type AnyStop } from '@/components/doc-view'
import {
  addItineraryItem,
  assignBooking,
  deleteItineraryItem,
  handleChangeRequest,
  markAgreementSent,
  moveItineraryItem,
  saveComplimentary,
  saveConfirmation,
  setBookingStatus,
  toggleItemDone,
  updateItineraryItem,
} from '@/lib/actions/bookings'
import { recordCaseFile } from '@/lib/actions/cases'
import { confirmPayment, recordPayment } from '@/lib/actions/misc'
import { loadSettings } from '@/lib/settings'
import { PAYMENT_METHODS, PAYMENT_TYPES, paymentMethodLabel, paymentTypeLabel } from '@/lib/constants'
import { formatDate, formatDateShort, formatDateTime, formatMoney, formatTime, timeAgo, tourDays, whatsappLink } from '@/lib/format'
import type { BookingDoc, DocItem } from '@/lib/types'

export const metadata = { title: 'Booking' }

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, { tab = 'overview' }] = await Promise.all([params, searchParams])
  const worker = await requirePermission('bookings.view')
  const supabase = await createClient()

  const [{ data: docData }, { data: row }] = await Promise.all([
    supabase.rpc('get_booking_doc', { p_id: id }),
    supabase.from('bookings').select('id, lead_id, status, driver_id, vehicle_id, total_price, currency, agreement_sent_at, agreement_pdf_key, cancel_reason, tour_start, tour_end').eq('id', id).maybeSingle(),
  ])
  if (!docData || !row) notFound()
  const doc = docData as BookingDoc
  const b = row as {
    id: string
    lead_id: string
    status: string
    driver_id: string | null
    vehicle_id: string | null
    total_price: number | null
    currency: string
    agreement_sent_at: string | null
    agreement_pdf_key: string | null
    cancel_reason: string | null
    tour_start: string
    tour_end: string
  }

  const [driversRes, vehiclesRes, busyRes, paymentsRes, requestsRes, filesRes, placesRes, settings] = await Promise.all([
    supabase.from('drivers').select('id, full_name').eq('status', 'active').order('full_name'),
    supabase.from('vehicles').select('id, model, plate_number, status, vehicle_type:vehicle_types(name)').in('status', ['available', 'on_tour']).order('model'),
    supabase.rpc('busy_resources', { p_start: b.tour_start, p_end: b.tour_end, p_exclude_booking: b.id }),
    can(worker, 'payments.view')
      ? supabase.from('payments').select('id, type, amount, currency, method, received_by, received_at, confirmed_at, note, confirmer:workers!payments_confirmed_by_fkey(full_name)').eq('booking_id', id).order('received_at')
      : Promise.resolve({ data: [] }),
    supabase.from('itinerary_change_requests').select('id, item_id, message, guest_name, status, created_at, handled_at').eq('booking_id', id).order('created_at', { ascending: false }),
    supabase.from('case_files').select('id, kind, file_key, file_name, size_bytes, created_at').or(`booking_id.eq.${id},lead_id.eq.${b.lead_id}`).order('created_at', { ascending: false }),
    tab === 'itinerary' ? supabase.from('places').select('id, name').eq('is_active', true).order('name') : Promise.resolve({ data: [] }),
    loadSettings(supabase),
  ])

  const drivers = (driversRes.data ?? []) as { id: string; full_name: string }[]
  const vehicles = (vehiclesRes.data ?? []) as unknown as { id: string; model: string; plate_number: string; status: string; vehicle_type: { name: string } | null }[]
  const busy = (busyRes.data ?? []) as { driver_id: string | null; vehicle_id: string | null; tour_number: string }[]
  const busyDrivers = new Map<string, string[]>()
  const busyVehicles = new Map<string, string[]>()
  for (const r of busy) {
    if (r.driver_id) busyDrivers.set(r.driver_id, [...(busyDrivers.get(r.driver_id) ?? []), r.tour_number])
    if (r.vehicle_id) busyVehicles.set(r.vehicle_id, [...(busyVehicles.get(r.vehicle_id) ?? []), r.tour_number])
  }
  const payments = (paymentsRes.data ?? []) as unknown as {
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
  }[]
  const requests = (requestsRes.data ?? []) as { id: string; item_id: string | null; message: string; guest_name: string | null; status: string; created_at: string; handled_at: string | null }[]
  const files = (filesRes.data ?? []) as { id: string; kind: string; file_key: string; file_name: string; size_bytes: number | null; created_at: string }[]
  const places = (placesRes.data ?? []) as { id: string; name: string }[]
  const photos = await fileUrls(photoKeysOf(doc))

  const showPrice = can(worker, 'price.view')
  const paid = payments.filter((p) => p.currency === b.currency).reduce((s, p) => s + Number(p.amount), 0)
  const balance = Math.max(0, Number(b.total_price ?? 0) - paid)
  const trackingLink = `${appUrl()}/track/${doc.tracking_token}`
  const brandName = settings.brands[doc.brand]?.name ?? 'Euro Asia'
  const sendText =
    `Dear ${doc.guest_name.split(' ')[0]},\n\nYour Sri Lanka tour ${doc.tour_number} is confirmed. ` +
    `Your driver is ${doc.driver?.full_name ?? 'being assigned'}.\n\nFollow your trip day by day here: ${trackingLink}\n\n` +
    `Your booking agreement (PDF) is attached.\n\n— ${brandName}`
  const openRequests = requests.filter((r) => r.status === 'open')
  const days = tourDays(b.tour_start, b.tour_end)

  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'itinerary', label: 'Itinerary', count: openRequests.length || doc.items.length },
    ...(can(worker, 'payments.view') ? [{ key: 'payments', label: 'Payments', count: payments.length }] : []),
    { key: 'files', label: 'Files', count: files.length },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/bookings', label: 'Bookings' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {doc.tour_number} <BookingChip status={b.status} />
          </span>
        }
        subtitle={`${doc.guest_name} · ${formatDateShort(b.tour_start)} – ${formatDate(b.tour_end)} (${days} days) · ${doc.passengers ?? '?'} pax`}
        actions={
          <>
            <LinkButton href={`/cases/${b.lead_id}`} variant="secondary">
              <FolderOpen className="size-4" /> Case
            </LinkButton>
            <ExtLinkButton href={`/api/bookings/${b.id}/pdf`} variant="secondary">
              <Download className="size-4" /> Agreement PDF
            </ExtLinkButton>
            <ExtLinkButton href={`/track/${doc.tracking_token}`} variant="secondary">
              <ExternalLink className="size-4" /> Tracking page
            </ExtLinkButton>
          </>
        }
      />

      {b.status === 'cancelled' && <Notice tone="red">Cancelled{b.cancel_reason ? `: ${b.cancel_reason}` : ''}</Notice>}
      {openRequests.length > 0 && tab !== 'itinerary' && (
        <Notice>
          The guest asked for {openRequests.length} change{openRequests.length > 1 ? 's' : ''}.{' '}
          <Link href={`/bookings/${b.id}?tab=itinerary`} className="font-semibold underline">
            Review
          </Link>
        </Notice>
      )}

      <Tabs tabs={tabs} active={tab} baseHref={`/bookings/${b.id}`} />

      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Driver and vehicle" />
            <div className="p-4 sm:p-5">
              {can(worker, 'bookings.assign') || can(worker, 'bookings.edit') ? (
                <ActionForm action={assignBooking} submitLabel="Save assignment">
                  <input type="hidden" name="booking_id" value={b.id} />
                  <Field label="Driver">
                    <Select name="driver_id" defaultValue={b.driver_id ?? ''}>
                      <option value="">Not assigned</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.full_name}
                          {busyDrivers.has(d.id) ? ` — busy (${busyDrivers.get(d.id)!.join(', ')})` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Vehicle">
                    <Select name="vehicle_id" defaultValue={b.vehicle_id ?? ''}>
                      <option value="">Not assigned</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.model} · {v.plate_number} ({v.vehicle_type?.name})
                          {busyVehicles.has(v.id) ? ` — busy (${busyVehicles.get(v.id)!.join(', ')})` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {(b.driver_id && busyDrivers.has(b.driver_id)) || (b.vehicle_id && busyVehicles.has(b.vehicle_id)) ? (
                    <Notice tone="red">Clash: the chosen driver or vehicle is booked on another tour during these dates.</Notice>
                  ) : null}
                </ActionForm>
              ) : (
                <KeyValue
                  items={[
                    ['Driver', doc.driver?.full_name ?? 'Not assigned'],
                    ['Vehicle', doc.vehicle ? `${doc.vehicle.model} · ${doc.vehicle.plate_number}` : 'Not assigned'],
                  ]}
                />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Send to guest" subtitle={b.agreement_sent_at ? `Agreement sent ${formatDateTime(b.agreement_sent_at)}` : 'Agreement not sent yet'} />
            <div className="space-y-3 p-4 sm:p-5">
              <p className="text-sm text-gray-600">1. Download the agreement PDF. 2. Send it with the tracking link on WhatsApp (this is recorded on the timeline). 3. Move the case to All done.</p>
              <div className="rounded-lg bg-gray-50 p-3 text-sm break-all ring-1 ring-gray-300">{trackingLink}</div>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={trackingLink} label="Copy tracking link" size="md" />
                <ExtLinkButton href={`/api/bookings/${b.id}/pdf?store=1`} variant="secondary">
                  <Save className="size-4" /> Save PDF to files
                </ExtLinkButton>
                {can(worker, 'bookings.edit') && (
                  <ActionThenOpen action={markAgreementSent.bind(null, b.id)} href={whatsappLink(doc.guest_whatsapp, sendText)}>
                    <MessageCircle className="size-4" /> WhatsApp and mark sent
                  </ActionThenOpen>
                )}
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader title="Confirmation details" subtitle="Arrival, pickup and passenger names. Do not store passport numbers." />
            <div className="p-4 sm:p-5">
              {can(worker, 'confirmation_details.edit') ? (
                <ActionForm action={saveConfirmation} submitLabel="Save details">
                  <input type="hidden" name="booking_id" value={b.id} />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Arrival date">
                      <Input name="arrival_date" type="date" defaultValue={doc.confirmation?.arrival_date ?? b.tour_start} />
                    </Field>
                    <Field label="Arrival time">
                      <Input name="arrival_time" type="time" defaultValue={doc.confirmation?.arrival_time?.slice(0, 5) ?? ''} />
                    </Field>
                    <Field label="Flight number">
                      <Input name="flight_number" defaultValue={doc.confirmation?.flight_number ?? ''} placeholder="UL 504" />
                    </Field>
                    <Field label="Pickup point">
                      <Input name="pickup_point" defaultValue={doc.confirmation?.pickup_point ?? ''} placeholder="Bandaranaike Airport (CMB)" />
                    </Field>
                    <Field label="First hotel">
                      <Input name="first_hotel" defaultValue={doc.confirmation?.first_hotel ?? ''} />
                    </Field>
                    <Field label="Last drop point">
                      <Input name="last_drop_point" defaultValue={doc.confirmation?.last_drop_point ?? ''} />
                    </Field>
                    <Field label="Departure date">
                      <Input name="departure_date" type="date" defaultValue={doc.confirmation?.departure_date ?? b.tour_end} />
                    </Field>
                    <Field label="Departure time">
                      <Input name="departure_time" type="time" defaultValue={doc.confirmation?.departure_time?.slice(0, 5) ?? ''} />
                    </Field>
                    <Field label="Departure flight">
                      <Input name="departure_flight" defaultValue={doc.confirmation?.departure_flight ?? ''} />
                    </Field>
                    <Field label="Passenger names (one per line)" className="sm:col-span-2">
                      <Textarea name="passenger_names" rows={4} defaultValue={(doc.confirmation?.passenger_names ?? []).join('\n')} />
                    </Field>
                    <Field label="Special requests">
                      <Textarea name="special_requests" rows={4} defaultValue={doc.confirmation?.special_requests ?? ''} />
                    </Field>
                  </div>
                </ActionForm>
              ) : doc.confirmation ? (
                <KeyValue
                  items={[
                    ['Arrival', `${formatDate(doc.confirmation.arrival_date)} ${formatTime(doc.confirmation.arrival_time)} ${doc.confirmation.flight_number ?? ''}`],
                    ['Pickup', doc.confirmation.pickup_point],
                    ['First hotel', doc.confirmation.first_hotel],
                    ['Departure', `${formatDate(doc.confirmation.departure_date)} ${formatTime(doc.confirmation.departure_time)} ${doc.confirmation.departure_flight ?? ''}`],
                    ['Passengers', doc.confirmation.passenger_names.join(', ')],
                    ['Special requests', doc.confirmation.special_requests],
                  ]}
                />
              ) : (
                <p className="text-sm text-gray-600">Not filled in yet.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Complimentary" />
            <div className="p-4 sm:p-5">
              {can(worker, 'bookings.edit') ? (
                <ActionForm action={saveComplimentary} submitLabel="Save">
                  <input type="hidden" name="booking_id" value={b.id} />
                  <Textarea name="items" rows={4} defaultValue={doc.complimentary.join('\n')} placeholder="One per line" />
                </ActionForm>
              ) : (
                <ul className="list-inside list-disc text-sm">{doc.complimentary.map((c, i) => <li key={i}>{c}</li>)}</ul>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Booking" />
            <div className="space-y-4 p-4 sm:p-5">
              <KeyValue
                items={[
                  ['Brand', brandName],
                  ['Quotation', doc.quotation_version ? `Version ${doc.quotation_version}` : null],
                  ['Total price', showPrice ? formatMoney(b.total_price, b.currency) : null],
                  ['Balance', showPrice && can(worker, 'payments.view') ? formatMoney(balance, b.currency) : null],
                ]}
              />
              {can(worker, 'bookings.edit') && (
                <DialogForm trigger="Change status" triggerSize="sm" title="Change booking status" action={setBookingStatus} submitLabel="Save">
                  <input type="hidden" name="booking_id" value={b.id} />
                  <Field label="Status">
                    <Select name="status" defaultValue={b.status}>
                      <option value="confirmed">Confirmed</option>
                      <option value="ongoing">Ongoing</option>
                      <option value="completed">Completed</option>
                      {can(worker, 'bookings.cancel') && <option value="cancelled">Cancelled</option>}
                    </Select>
                  </Field>
                  <Field label="Reason (required to cancel)">
                    <Input name="reason" />
                  </Field>
                </DialogForm>
              )}
            </div>
          </Card>

          <div className="lg:col-span-2">
            <VehicleDriverCard doc={doc} photos={photos} showPlate />
          </div>
        </div>
      )}

      {tab === 'itinerary' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
          <div className="space-y-5">
            {requests.length > 0 && (
              <Card>
                <CardHeader title="Guest change requests" action={<Chip tone={openRequests.length ? 'amber' : 'gray'}>{openRequests.length} open</Chip>} />
                <ul className="divide-y divide-gray-300/60">
                  {requests.map((r) => (
                    <li key={r.id} className="space-y-2 px-4 py-3 sm:px-5">
                      <p className="text-sm whitespace-pre-wrap">{r.message}</p>
                      <p className="text-xs text-gray-600">
                        {r.guest_name ?? 'Guest'} · {timeAgo(r.created_at)}
                        {r.item_id && ` · about stop "${doc.items.find((i) => i.id === r.item_id)?.title ?? '?'}"`}
                      </p>
                      {r.status === 'open' && can(worker, 'itinerary.edit') ? (
                        <div className="flex gap-2">
                          <InlineAction action={handleChangeRequest} fields={{ request_id: r.id, status: 'approved' }} label="Approved (changes made)" variant="primary" />
                          <InlineAction action={handleChangeRequest} fields={{ request_id: r.id, status: 'rejected' }} label="Not possible" />
                        </div>
                      ) : (
                        <Chip tone={r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}>{r.status}</Chip>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {doc.items.length === 0 ? (
              <Card>
                <EmptyState title="No itinerary items" />
              </Card>
            ) : (
              <DayByDay
                stops={doc.items}
                startDate={b.tour_start}
                photos={photos}
                tracking
                renderActions={can(worker, 'itinerary.edit') ? (s: AnyStop) => <ItemActions item={s as DocItem} days={days} /> : undefined}
              />
            )}

            {can(worker, 'itinerary.edit') && (
              <Card>
                <CardHeader title="Add a stop" />
                <div className="p-4 sm:p-5">
                  <ActionForm action={addItineraryItem} submitLabel="Add stop" resetOnSuccess>
                    <input type="hidden" name="booking_id" value={b.id} />
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Field label="Day">
                        <Select name="day_number" defaultValue="1">
                          {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
                            <option key={d} value={d}>
                              Day {d}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Place">
                        <Select name="place_id" defaultValue="">
                          <option value="">Custom (type a title)</option>
                          {places.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Time">
                        <Input name="start_time" type="time" />
                      </Field>
                      <Field label="Title (for custom stops)" className="sm:col-span-3">
                        <Input name="title" placeholder="e.g. Check in at Jetwing Lighthouse" />
                      </Field>
                      <Field label="Description" className="sm:col-span-3">
                        <Textarea name="description" rows={2} />
                      </Field>
                    </div>
                  </ActionForm>
                </div>
              </Card>
            )}
          </div>
          <div className="lg:sticky lg:top-4 lg:self-start">
            <RouteMap points={docPoints(doc.items)} height={420} tracking />
          </div>
        </div>
      )}

      {tab === 'payments' && can(worker, 'payments.view') && (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card>
            <div className="grid grid-cols-3 gap-3 border-b border-gray-300/60 p-4 sm:p-5">
              <div>
                <p className="text-xs text-gray-600 uppercase">Total</p>
                <p className="font-semibold">{formatMoney(b.total_price, b.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 uppercase">Received</p>
                <p className="font-semibold">{formatMoney(paid, b.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-600 uppercase">Balance</p>
                <p className={balance > 0 ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>{formatMoney(balance, b.currency)}</p>
              </div>
            </div>
            {payments.length === 0 ? (
              <EmptyState title="No payments recorded yet" />
            ) : (
              <ul className="divide-y divide-gray-300/60">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div>
                      <p className="font-medium">
                        {formatMoney(p.amount, p.currency)} · {paymentTypeLabel(p.type)}
                      </p>
                      <p className="text-xs text-gray-600">
                        {paymentMethodLabel(p.method)} · received by {p.received_by ?? '—'} · {formatDateTime(p.received_at)}
                        {p.note && ` · ${p.note}`}
                      </p>
                    </div>
                    {p.confirmed_at ? (
                      <Chip tone="green">Confirmed{p.confirmer ? ` · ${p.confirmer.full_name}` : ''}</Chip>
                    ) : can(worker, 'payments.confirm') ? (
                      <InlineAction action={confirmPayment} fields={{ payment_id: p.id }} label="Confirm" variant="primary" />
                    ) : (
                      <Chip tone="amber">Waiting</Chip>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {can(worker, 'payments.record') && (
            <Card>
              <CardHeader title="Record payment" />
              <div className="p-4 sm:p-5">
                <ActionForm action={recordPayment} submitLabel="Record payment" resetOnSuccess>
                  <input type="hidden" name="booking_id" value={b.id} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Amount">
                      <Input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required defaultValue={balance > 0 ? String(balance) : ''} />
                    </Field>
                    <Field label="Currency">
                      <Select name="currency" defaultValue={b.currency}>
                        {Array.from(new Set([b.currency, ...settings.currencies])).map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Type">
                      <Select name="type" defaultValue={paid === 0 ? 'first_50' : 'final_50'}>
                        {PAYMENT_TYPES.map((t) => (
                          <option key={t.key} value={t.key}>
                            {t.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Method">
                      <Select name="method" defaultValue="bank_transfer">
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Received by">
                      <Input name="received_by" defaultValue={worker.full_name} />
                    </Field>
                    <Field label="Received on">
                      <Input name="received_at" type="datetime-local" />
                    </Field>
                    <Field label="Note" className="col-span-2">
                      <Input name="note" />
                    </Field>
                  </div>
                </ActionForm>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'files' && (
        <Card>
          <div className="border-b border-gray-300/60 p-4 sm:p-5">
            <CaseFileUpload bookingId={b.id} leadId={b.lead_id} record={recordCaseFile} />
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
                    </p>
                  </div>
                  <a href={`/api/files?key=${encodeURIComponent(f.file_key)}&name=${encodeURIComponent(f.file_name)}`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-navy underline">
                    Open
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  )
}

function ItemActions({ item, days }: { item: DocItem; days: number }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      <InlineAction action={toggleItemDone} fields={{ item_id: item.id, done: item.is_done ? 'false' : 'true' }} label={item.is_done ? 'Undo done' : 'Mark done'} variant={item.is_done ? 'ghost' : 'secondary'} />
      <InlineAction action={moveItineraryItem} fields={{ item_id: item.id, dir: 'up' }} label={<ArrowUp className="size-4" />} variant="ghost" />
      <InlineAction action={moveItineraryItem} fields={{ item_id: item.id, dir: 'down' }} label={<ArrowDown className="size-4" />} variant="ghost" />
      <DialogForm trigger={<Pencil className="size-4" />} triggerVariant="ghost" triggerSize="sm" title="Edit stop" action={updateItineraryItem} submitLabel="Save">
        <input type="hidden" name="item_id" value={item.id} />
        <Field label="Title">
          <Input name="title" required defaultValue={item.title} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day">
            <Select name="day_number" defaultValue={String(item.day_number)}>
              {Array.from({ length: Math.max(days, item.day_number) }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Day {d}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Time">
            <Input name="start_time" type="time" defaultValue={item.start_time?.slice(0, 5) ?? ''} />
          </Field>
        </div>
        <Field label="Description">
          <Textarea name="description" rows={3} defaultValue={item.description ?? ''} />
        </Field>
      </DialogForm>
      <InlineAction action={deleteItineraryItem} fields={{ item_id: item.id }} label="Remove" variant="danger" confirm={`Remove "${item.title}" from the itinerary?`} />
    </div>
  )
}
