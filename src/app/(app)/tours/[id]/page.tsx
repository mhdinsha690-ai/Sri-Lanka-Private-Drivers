import { notFound, redirect } from 'next/navigation'
import { MessageCircle, Phone, Plane, Hotel, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireWorker } from '@/lib/auth'
import { fileUrls } from '@/lib/b2'
import { loadSettings } from '@/lib/settings'
import { Card, CardHeader, Chip, ExtLinkButton, Field, Input, KeyValue, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm, DialogForm, InlineAction } from '@/components/forms'
import { RouteMap } from '@/components/maps'
import { BookingChip } from '@/components/pipeline'
import { DayByDay, docPoints, photoKeysOf, type AnyStop } from '@/components/doc-view'
import { driverRecordPayment, driverToggleItem, driverUpdateItem } from '@/lib/actions/misc'
import { PAYMENT_METHODS, paymentMethodLabel } from '@/lib/constants'
import { formatDate, formatDateShort, formatDateTime, formatMoney, formatTime, whatsappLink } from '@/lib/format'
import type { BookingDoc, DocItem } from '@/lib/types'

export const metadata = { title: 'Tour' }

export default async function DriverTourPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const worker = await requireWorker()
  if (!worker.driverId) redirect('/dashboard')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('driver_tour', { p_booking_id: id })
  if (error || !data) notFound()
  const doc = data as BookingDoc
  const [photos, settings] = await Promise.all([fileUrls(photoKeysOf(doc)), loadSettings(supabase)])
  const c = doc.confirmation
  const due = Number(doc.amount_due ?? 0)
  const active = doc.status === 'confirmed' || doc.status === 'ongoing'

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/tours', label: 'My tours' }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {doc.guest_name} <BookingChip status={doc.status} />
          </span>
        }
        subtitle={`${doc.tour_number} · ${formatDateShort(doc.tour_start)} – ${formatDate(doc.tour_end)} · ${doc.passengers ?? '?'} pax`}
        actions={
          doc.guest_whatsapp && (
            <>
              <ExtLinkButton href={whatsappLink(doc.guest_whatsapp)} variant="gold">
                <MessageCircle className="size-4" /> WhatsApp guest
              </ExtLinkButton>
              <ExtLinkButton href={`tel:${doc.guest_whatsapp.replace(/[^\d+]/g, '')}`} variant="secondary">
                <Phone className="size-4" /> Call
              </ExtLinkButton>
            </>
          )
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Pickup and drop" />
            <div className="p-4 sm:p-5">
              {c ? (
                <KeyValue
                  items={[
                    [<span key="a" className="inline-flex items-center gap-1"><Plane className="size-3.5" /> Arrival</span>, `${formatDate(c.arrival_date)} ${formatTime(c.arrival_time)} ${c.flight_number ? `· ${c.flight_number}` : ''}`],
                    ['Pickup point', c.pickup_point],
                    [<span key="h" className="inline-flex items-center gap-1"><Hotel className="size-3.5" /> First hotel</span>, c.first_hotel],
                    ['Departure', `${formatDate(c.departure_date)} ${formatTime(c.departure_time)} ${c.departure_flight ? `· ${c.departure_flight}` : ''}`],
                    ['Last drop', c.last_drop_point],
                    ['Passengers', c.passenger_names.join(', ')],
                    ['Special requests', c.special_requests],
                  ]}
                />
              ) : (
                <p className="text-sm text-gray-600">The office has not added arrival details yet.</p>
              )}
            </div>
          </Card>

          <DayByDay
            stops={doc.items}
            startDate={doc.tour_start}
            photos={photos}
            tracking
            renderActions={active ? (s: AnyStop) => <DriverItemActions item={s as DocItem} /> : undefined}
          />
        </div>

        <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
          <RouteMap points={docPoints(doc.items)} height={340} tracking />

          <Card>
            <CardHeader title="Money to collect" action={due > 0 ? <Chip tone="amber">{formatMoney(due, doc.currency)}</Chip> : <Chip tone="green">Nothing due</Chip>} />
            <div className="space-y-4 p-4 sm:p-5">
              {doc.payments && doc.payments.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {doc.payments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span>
                        {formatMoney(p.amount, p.currency)} · {paymentMethodLabel(p.method)}
                        <span className="block text-xs text-gray-600">{formatDateTime(p.received_at)}</span>
                      </span>
                      <Chip tone={p.confirmed ? 'green' : 'amber'}>{p.confirmed ? 'Confirmed' : 'Waiting'}</Chip>
                    </li>
                  ))}
                </ul>
              )}
              {due > 0 && active && (
                <ActionForm action={driverRecordPayment} submitLabel="I collected this" resetOnSuccess>
                  <input type="hidden" name="booking_id" value={id} />
                  <input type="hidden" name="type" value="final_50" />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Amount">
                      <Input name="amount" type="number" min={0} step="0.01" inputMode="decimal" required defaultValue={String(due)} />
                    </Field>
                    <Field label="Currency">
                      <Select name="currency" defaultValue={doc.currency}>
                        {Array.from(new Set([doc.currency, ...settings.currencies])).map((cur) => (
                          <option key={cur}>{cur}</option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Method" className="col-span-2">
                      <Select name="method" defaultValue="cash">
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Note" className="col-span-2">
                      <Input name="note" />
                    </Field>
                  </div>
                </ActionForm>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function DriverItemActions({ item }: { item: DocItem }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <InlineAction
        action={driverToggleItem}
        fields={{ item_id: item.id, done: item.is_done ? 'false' : 'true' }}
        label={item.is_done ? 'Undo' : 'Done ✓'}
        variant={item.is_done ? 'ghost' : 'gold'}
        size="md"
      />
      <DialogForm trigger={<><Pencil className="size-4" /> Edit</>} triggerVariant="ghost" title="Edit stop" action={driverUpdateItem} submitLabel="Save">
        <input type="hidden" name="item_id" value={item.id} />
        <Field label="Title">
          <Input name="title" defaultValue={item.title} />
        </Field>
        <Field label="Time">
          <Input name="start_time" type="time" defaultValue={item.start_time?.slice(0, 5) ?? ''} />
        </Field>
        <Field label="Description">
          <Textarea name="description" rows={3} defaultValue={item.description ?? ''} />
        </Field>
      </DialogForm>
    </div>
  )
}
