import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { loadSettings } from '@/lib/settings'
import { appUrl } from '@/lib/env'
import { Card, EmptyState, Notice, PageHeader } from '@/components/ui'
import { StageChip } from '@/components/pipeline'
import { QuotationBuilder, type BDriver, type BPlace, type BTemplate, type BVehicle, type BVehicleType, type BuilderInit, type BStop } from './builder'
import { BRANDS } from '@/lib/constants'
import { formatDateShort } from '@/lib/format'

export const metadata = { title: 'New quotation' }

type QuoteSource = {
  id: string
  lead_id: string
  version: number
  status: string
  brand: string | null
  greeting_text: string | null
  tour_start: string | null
  tour_end: string | null
  passengers: number | null
  vehicle_type_id: string | null
  vehicle_id: string | null
  driver_id: string | null
  total_price: number | null
  currency: string
  complimentary: string[]
  internal_note: string | null
  stops: { day_number: number; sort_order: number; place_id: string | null; custom_title: string | null; note: string | null; start_time: string | null }[]
}

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<{ lead?: string; from?: string; draft?: string }> }) {
  const sp = await searchParams
  const worker = await requirePermission('quotations.create')
  const supabase = await createClient()

  // Source quotation: editing a draft, or copying the last version into a new one
  let source: QuoteSource | null = null
  const sourceId = sp.draft ?? sp.from
  if (sourceId) {
    const { data } = await supabase
      .from('quotations')
      .select('id, lead_id, version, status, brand, greeting_text, tour_start, tour_end, passengers, vehicle_type_id, vehicle_id, driver_id, total_price, currency, complimentary, internal_note, stops:quotation_stops(day_number, sort_order, place_id, custom_title, note, start_time)')
      .eq('id', sourceId)
      .maybeSingle()
    source = data as QuoteSource | null
  }
  const editDraft = !!sp.draft && source?.status === 'draft'
  const leadId = sp.lead ?? source?.lead_id

  if (!leadId) {
    const { data } = await supabase
      .from('leads')
      .select('id, code, stage, trip_summary, customer:customers(full_name)')
      .in('stage', ['new_entry', 'greetings_itinerary', 'quotation', 'inquiry'])
      .order('updated_at', { ascending: false })
      .limit(60)
    const leads = (data ?? []) as unknown as { id: string; code: string; stage: string; trip_summary: string | null; customer: { full_name: string } | null }[]
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="New quotation" subtitle="Which guest is it for?" back={{ href: '/quotations', label: 'Quotations' }} />
        <Card>
          {leads.length === 0 ? (
            <EmptyState title="No open cases">
              <Link href="/cases/new" className="font-medium text-navy underline">
                Create a new entry first
              </Link>
            </EmptyState>
          ) : (
            <ul className="divide-y divide-gray-300/60">
              {leads.map((l) => (
                <li key={l.id}>
                  <Link href={`/quotations/new?lead=${l.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {l.customer?.full_name} <span className="text-xs text-gray-600">{l.code}</span>
                      </p>
                      <p className="truncate text-xs text-gray-600">{l.trip_summary ?? '—'}</p>
                    </div>
                    <StageChip stage={l.stage} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    )
  }

  const [leadRes, placesRes, templatesRes, typesRes, vehiclesRes, driversRes, msgRes, settings, latestRes] = await Promise.all([
    supabase.from('leads').select('id, code, brand, expected_start, expected_end, passengers, stage, customer:customers(full_name, whatsapp)').eq('id', leadId).maybeSingle(),
    supabase.from('places').select('id, name, district, category, lat, lng').eq('is_active', true).order('name'),
    supabase.from('itinerary_templates').select('id, name, days, description, stops:template_stops(day_number, sort_order, place_id, note)').eq('is_active', true).order('name'),
    supabase.from('vehicle_types').select('id, name, seat_capacity').order('sort_order'),
    supabase.from('vehicles').select('id, vehicle_type_id, model, plate_number, seats, status, vehicle_drivers(driver_id, is_primary)').in('status', ['available', 'on_tour']).order('model'),
    supabase.from('drivers').select('id, full_name, languages').eq('status', 'active').order('full_name'),
    supabase.from('message_templates').select('body').eq('is_active', true).ilike('body', '%{quotation_link}%').order('sort_order').limit(1),
    loadSettings(supabase),
    supabase.from('quotations').select('id, version, status').eq('lead_id', leadId).order('version', { ascending: false }).limit(1),
  ])

  const lead = leadRes.data as unknown as {
    id: string
    code: string
    brand: string
    expected_start: string | null
    expected_end: string | null
    passengers: number | null
    stage: string
    customer: { full_name: string; whatsapp: string | null } | null
  } | null
  if (!lead) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="New quotation" back={{ href: '/quotations', label: 'Quotations' }} />
        <Notice tone="red">That case was not found.</Notice>
      </div>
    )
  }

  const guest = lead.customer?.full_name ?? 'Guest'
  const brandName = settings.brands[source?.brand ?? lead.brand]?.name ?? 'Euro Asia'
  const latest = ((latestRes.data ?? []) as { id: string; version: number; status: string }[])[0]

  const stops: BStop[] = source
    ? [...source.stops]
        .sort((a, b) => a.day_number - b.day_number || a.sort_order - b.sort_order)
        .map((s) => ({ place_id: s.place_id, custom_title: s.custom_title, day_number: s.day_number, note: s.note, start_time: s.start_time?.slice(0, 5) ?? null }))
    : []

  const init: BuilderInit = {
    lead: { id: lead.id, code: lead.code, guest_name: guest, whatsapp: lead.customer?.whatsapp ?? null },
    editDraftId: editDraft ? source!.id : null,
    fromVersion: !editDraft && source ? source.version : (latest?.version ?? null),
    brand: source?.brand ?? lead.brand,
    greeting_text:
      source?.greeting_text ??
      `Dear ${guest.split(' ')[0]},\n\nThank you for choosing ${brandName}. Here is your personal Sri Lanka itinerary, planned day by day with your private driver.`,
    tour_start: source?.tour_start ?? lead.expected_start ?? '',
    tour_end: source?.tour_end ?? lead.expected_end ?? '',
    passengers: source?.passengers ?? lead.passengers,
    vehicle_type_id: source?.vehicle_type_id ?? null,
    vehicle_id: source?.vehicle_id ?? null,
    driver_id: source?.driver_id ?? null,
    total_price: source?.total_price ?? null,
    currency: source?.currency ?? settings.default_currency,
    complimentary: source?.complimentary ?? settings.default_complimentary,
    internal_note: source?.internal_note ?? null,
    stops,
  }

  const vehicles: BVehicle[] = ((vehiclesRes.data ?? []) as unknown as (Omit<BVehicle, 'driver_ids' | 'primary_driver_id'> & { vehicle_drivers: { driver_id: string; is_primary: boolean }[] })[]).map(
    ({ vehicle_drivers, ...v }) => ({
      ...v,
      driver_ids: vehicle_drivers.map((d) => d.driver_id),
      primary_driver_id: vehicle_drivers.find((d) => d.is_primary)?.driver_id ?? null,
    }),
  )

  const linkMessage =
    ((msgRes.data ?? []) as { body: string }[])[0]?.body ??
    'Dear {guest_name}, here is your personal Sri Lanka itinerary and quotation: {quotation_link}\n\nYou can accept it or ask us anything from that page. — {brand_name}'

  return (
    <div>
      <PageHeader
        title={editDraft ? `Edit draft v${source!.version}` : init.fromVersion ? 'New quotation version' : 'New quotation'}
        subtitle={
          <span>
            For <strong className="text-navy">{guest}</strong> · {lead.code}
            {lead.expected_start && ` · asked for ${formatDateShort(lead.expected_start)}`}
          </span>
        }
        back={{ href: `/cases/${lead.id}?tab=quotations`, label: 'Back to case' }}
      />
      <QuotationBuilder
        init={init}
        places={(placesRes.data ?? []) as BPlace[]}
        templates={(templatesRes.data ?? []) as BTemplate[]}
        vehicleTypes={(typesRes.data ?? []) as BVehicleType[]}
        vehicles={vehicles}
        drivers={(driversRes.data ?? []) as BDriver[]}
        currencies={settings.currencies}
        brands={BRANDS.map((b) => ({ key: b.key, name: settings.brands[b.key]?.name ?? b.label }))}
        brandNames={Object.fromEntries(BRANDS.map((b) => [b.key, settings.brands[b.key]?.name ?? b.label]))}
        canSend={can(worker, 'quotations.send')}
        appUrl={appUrl()}
        linkMessage={linkMessage}
      />
    </div>
  )
}
