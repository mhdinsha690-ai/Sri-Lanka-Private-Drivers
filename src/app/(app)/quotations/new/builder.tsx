'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, MapPin, MessageCircle, Plus, Search, Trash2, TriangleAlert } from 'lucide-react'
import { buttonClass, cn } from '@/components/ui'
import { RouteMap } from '@/components/maps'
import { CopyButton } from '@/components/client-bits'
import { addDays, fillTemplate, formatDate, formatMoney, tourDays, whatsappLink } from '@/lib/format'
import { kmPerDay } from '@/lib/geo'
import { categoryLabel } from '@/lib/constants'
import { checkAvailability, logQuotationShared, saveQuotation, type BuilderPayload, type SaveResult } from '@/lib/actions/quotations'
import type { MapPoint } from '@/lib/types'

export type BPlace = { id: string; name: string; district: string | null; category: string; lat: number; lng: number }
export type BTemplate = { id: string; name: string; days: number; description: string | null; stops: { day_number: number; sort_order: number; place_id: string; note: string | null }[] }
export type BVehicleType = { id: string; name: string; seat_capacity: number }
export type BVehicle = { id: string; vehicle_type_id: string; model: string; plate_number: string; seats: number | null; status: string; driver_ids: string[]; primary_driver_id: string | null }
export type BDriver = { id: string; full_name: string; languages: string[] }
export type BStop = { place_id: string | null; custom_title: string | null; day_number: number; note: string | null; start_time: string | null }

export type BuilderInit = {
  lead: { id: string; code: string; guest_name: string; whatsapp: string | null }
  editDraftId: string | null
  fromVersion: number | null
  brand: string
  greeting_text: string
  tour_start: string
  tour_end: string
  passengers: number | null
  vehicle_type_id: string | null
  vehicle_id: string | null
  driver_id: string | null
  total_price: number | null
  currency: string
  complimentary: string[]
  internal_note: string | null
  stops: BStop[]
}

type Stop = BStop & { key: string }

const STEPS = ['Trip', 'Places', 'Vehicle & driver', 'Price', 'Review']

let seq = 0
const newKey = () => `s${++seq}`

export function QuotationBuilder({
  init,
  places,
  templates,
  vehicleTypes,
  vehicles,
  drivers,
  currencies,
  brands,
  canSend,
  appUrl,
  linkMessage,
  brandNames,
}: {
  init: BuilderInit
  places: BPlace[]
  templates: BTemplate[]
  vehicleTypes: BVehicleType[]
  vehicles: BVehicle[]
  drivers: BDriver[]
  currencies: string[]
  brands: { key: string; name: string }[]
  canSend: boolean
  appUrl: string
  linkMessage: string
  brandNames: Record<string, string>
}) {
  const [step, setStep] = useState(0)
  const [brand, setBrand] = useState(init.brand)
  const [greeting, setGreeting] = useState(init.greeting_text)
  const [start, setStart] = useState(init.tour_start)
  const [end, setEnd] = useState(init.tour_end)
  const [pax, setPax] = useState<string>(init.passengers?.toString() ?? '')
  const [stops, setStops] = useState<Stop[]>(() => init.stops.map((s) => ({ ...s, key: newKey() })))
  const [vehicleTypeId, setVehicleTypeId] = useState(init.vehicle_type_id ?? '')
  const [vehicleId, setVehicleId] = useState(init.vehicle_id ?? '')
  const [driverId, setDriverId] = useState(init.driver_id ?? '')
  const [price, setPrice] = useState<string>(init.total_price?.toString() ?? '')
  const [currency, setCurrency] = useState(init.currency)
  const [compl, setCompl] = useState(init.complimentary.join('\n'))
  const [note, setNote] = useState(init.internal_note ?? '')
  const [templateName, setTemplateName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SaveResult | null>(null)
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<{ drivers: Record<string, string[]>; vehicles: Record<string, string[]> }>({ drivers: {}, vehicles: {} })

  const placeById = useMemo(() => Object.fromEntries(places.map((p) => [p.id, p])), [places])
  const days = Math.max(tourDays(start || null, end || null), ...stops.map((s) => s.day_number), 1)
  const passengers = pax ? Number(pax) : null

  // Availability (clash warning) whenever the dates change
  useEffect(() => {
    if (!start || !end || end < start) return
    let cancelled = false
    checkAvailability(start, end)
      .then((r) => !cancelled && setBusy(r))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [start, end])

  const points: MapPoint[] = useMemo(() => {
    const out: MapPoint[] = []
    stops.forEach((s, i) => {
      const p = s.place_id ? placeById[s.place_id] : null
      if (p) out.push({ lat: p.lat, lng: p.lng, label: String(i + 1), title: p.name, subtitle: `Day ${s.day_number}` })
    })
    return out
  }, [stops, placeById])

  const km = useMemo(
    () =>
      kmPerDay(
        stops.map((s) => {
          const p = s.place_id ? placeById[s.place_id] : null
          return { day_number: s.day_number, lat: p?.lat ?? null, lng: p?.lng ?? null }
        }),
      ),
    [stops, placeById],
  )

  // ---- stop operations (stops are kept sorted by day; order inside a day = array order) ----
  function sortByDay(list: Stop[]) {
    return [...list].map((s, i) => ({ s, i })).sort((a, b) => a.s.day_number - b.s.day_number || a.i - b.i).map((x) => x.s)
  }
  function addStop(day: number, placeId: string | null, title?: string) {
    setStops((cur) => sortByDay([...cur, { key: newKey(), place_id: placeId, custom_title: placeId ? null : (title ?? ''), day_number: day, note: null, start_time: null }]))
  }
  function updateStop(key: string, patch: Partial<Stop>) {
    setStops((cur) => sortByDay(cur.map((s) => (s.key === key ? { ...s, ...patch } : s))))
  }
  function removeStop(key: string) {
    setStops((cur) => cur.filter((s) => s.key !== key))
  }
  function moveStop(key: string, dir: -1 | 1) {
    setStops((cur) => {
      const i = cur.findIndex((s) => s.key === key)
      const j = i + dir
      if (i < 0 || j < 0 || j >= cur.length) return cur
      const a = cur[i]!
      const b = cur[j]!
      const next = [...cur]
      if (a.day_number !== b.day_number) {
        // moving across a day boundary changes the day instead of swapping
        next[i] = { ...a, day_number: b.day_number }
        return sortByDay(next)
      }
      next[i] = b
      next[j] = a
      return next
    })
  }
  function applyTemplate(t: BTemplate) {
    if (stops.length && !window.confirm(`Replace the current ${stops.length} stops with "${t.name}"?`)) return
    const ordered = [...t.stops].sort((a, b) => a.day_number - b.day_number || a.sort_order - b.sort_order)
    setStops(ordered.map((s) => ({ key: newKey(), place_id: s.place_id, custom_title: null, day_number: s.day_number, note: s.note, start_time: null })))
    setTemplateName(t.name)
    if (start && (!end || tourDays(start, end) < t.days)) setEnd(addDays(start, t.days - 1))
  }

  // ---- vehicles ----
  const typeVehicles = vehicles.filter((v) => !vehicleTypeId || v.vehicle_type_id === vehicleTypeId)
  const selectedVehicle = vehicles.find((v) => v.id === vehicleId)
  const selectedType = vehicleTypes.find((t) => t.id === vehicleTypeId)
  const driverOrder = useMemo(() => {
    const ids = selectedVehicle?.driver_ids ?? []
    return [...drivers].sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)) || a.full_name.localeCompare(b.full_name))
  }, [drivers, selectedVehicle])

  function validate(s: number): string | null {
    if (s === 0) {
      if (!start || !end) return 'Choose the start and end dates.'
      if (end < start) return 'The end date is before the start date.'
    }
    if (s === 1 && !stops.length) return 'Add at least one stop.'
    if (s === 1 && stops.some((x) => !x.place_id && !x.custom_title?.trim())) return 'Give every custom stop a title.'
    if (s === 3 && price && !(Number(price) >= 0)) return 'Enter a valid price.'
    return null
  }

  function go(to: number) {
    if (to > step) {
      for (let s = step; s < to; s++) {
        const err = validate(s)
        if (err) {
          setError(err)
          setStep(s)
          return
        }
      }
    }
    setError(null)
    setStep(to)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function save(send: boolean) {
    for (let s = 0; s < 4; s++) {
      const err = validate(s)
      if (err) {
        setError(err)
        setStep(s)
        return
      }
    }
    if (send && !price) {
      setError('Enter the total price before creating the link.')
      setStep(3)
      return
    }
    const payload: BuilderPayload = {
      lead_id: init.lead.id,
      edit_draft_id: result?.status === 'draft' ? result.id : init.editDraftId,
      send,
      brand,
      greeting_text: greeting,
      tour_start: start,
      tour_end: end,
      passengers,
      vehicle_type_id: vehicleTypeId || null,
      vehicle_id: vehicleId || null,
      driver_id: driverId || null,
      total_price: price ? Number(price) : null,
      currency,
      complimentary: compl.split('\n'),
      internal_note: note || null,
      stops: stops.map(({ key: _k, ...s }) => ({ ...s, custom_title: s.custom_title?.trim() || null, note: s.note?.trim() || null })),
      template_name: templateName,
    }
    setError(null)
    startTransition(async () => {
      const r = await saveQuotation(payload)
      if (r.error) setError(r.error)
      else setResult(r)
    })
  }

  const link = result?.token ? `${appUrl}/q/${result.token}` : ''
  const shareText = link ? fillTemplate(linkMessage, { guest_name: init.lead.guest_name.split(' ')[0], quotation_link: link, brand_name: brandNames[brand] ?? '' }) : ''

  if (result?.ok && result.status !== 'draft') {
    return (
      <div className="card mx-auto max-w-xl space-y-4 p-6 text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-gold-light text-navy ring-2 ring-gold">
          <Check className="size-7" />
        </div>
        <h2 className="font-display text-2xl font-bold">Version {result.version} is ready</h2>
        <p className="text-sm text-gray-600">Send the link to {init.lead.guest_name}. The case moved to Quotation.</p>
        <div className="rounded-lg bg-gray-50 p-3 text-sm break-all ring-1 ring-gray-300">{link}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <CopyButton text={link} label="Copy link" size="md" />
          <button
            type="button"
            className={buttonClass('gold')}
            onClick={() => {
              const win = window.open(whatsappLink(init.lead.whatsapp, shareText), '_blank')
              if (win) win.opener = null
              void logQuotationShared(result.id!)
            }}
          >
            <MessageCircle className="size-4" /> Send on WhatsApp
          </button>
          <Link href={`/quotations/${result.id}`} className={buttonClass('secondary')}>
            Open quotation
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Step indicator */}
      <ol className="flex gap-1 overflow-x-auto">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <button
              type="button"
              onClick={() => go(i)}
              className={cn(
                'flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold ring-1 whitespace-nowrap',
                i === step ? 'bg-gold text-navy ring-gold' : i < step ? 'bg-navy text-white ring-navy' : 'bg-white text-gray-600 ring-gray-300',
              )}
            >
              <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-[11px]', i === step ? 'bg-navy text-gold' : i < step ? 'bg-gold text-navy' : 'bg-gray-50 ring-1 ring-gray-300')}>
                {i < step ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="hidden sm:inline">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {result?.ok && result.status === 'draft' && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Draft saved. You can keep editing.</p>}

      {step === 0 && (
        <div className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
          <label className="block">
            <span className="label">Brand</span>
            <select className="input" value={brand} onChange={(e) => setBrand(e.target.value)}>
              {brands.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Passengers</span>
            <input className="input" type="number" min={1} inputMode="numeric" value={pax} onChange={(e) => setPax(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Tour start *</span>
            <input
              className="input"
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value)
                if (end && e.target.value > end) setEnd(e.target.value)
              }}
            />
          </label>
          <label className="block">
            <span className="label">Tour end *</span>
            <input className="input" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          {start && end && end >= start && <p className="text-sm text-gray-600 sm:col-span-2">{tourDays(start, end)} days</p>}
          <label className="block sm:col-span-2">
            <span className="label">Greeting shown on the quotation</span>
            <textarea className="input min-h-28" value={greeting} onChange={(e) => setGreeting(e.target.value)} />
          </label>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
          <div className="space-y-4">
            {templates.length > 0 && (
              <div className="card p-4">
                <p className="label">Start from a template</p>
                <div className="flex flex-wrap gap-2">
                  {templates.map((t) => (
                    <button key={t.id} type="button" className={buttonClass('secondary', 'sm')} onClick={() => applyTemplate(t)} title={t.description ?? ''}>
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {Array.from({ length: days }, (_, d) => d + 1).map((day) => {
              const dayStops = stops.filter((s) => s.day_number === day)
              const dayKm = km.find((k) => k.day === day)?.km ?? 0
              const date = start ? addDays(start, day - 1) : null
              return (
                <section key={day} className="card">
                  <header className="flex items-center justify-between gap-2 border-b border-gray-300/60 px-4 py-2.5">
                    <h3 className="font-semibold">
                      Day {day} {date && <span className="text-sm font-normal text-gray-600">· {formatDate(date, { weekday: 'short' })}</span>}
                    </h3>
                    {dayKm > 0 && <span className="text-xs text-gray-600">≈ {dayKm} km</span>}
                  </header>
                  <ul className="divide-y divide-gray-300/60">
                    {dayStops.map((s) => {
                      const p = s.place_id ? placeById[s.place_id] : null
                      const index = stops.findIndex((x) => x.key === s.key)
                      return (
                        <li key={s.key} className="space-y-2 px-4 py-3">
                          <div className="flex items-start gap-3">
                            <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-bold text-navy">{index + 1}</span>
                            <div className="min-w-0 flex-1">
                              {p ? (
                                <p className="font-medium">
                                  {p.name} <span className="text-xs font-normal text-gray-600">{[p.district, categoryLabel(p.category)].filter(Boolean).join(' · ')}</span>
                                </p>
                              ) : (
                                <input className="input" placeholder="Custom stop, e.g. Hotel check-in" value={s.custom_title ?? ''} onChange={(e) => updateStop(s.key, { custom_title: e.target.value })} />
                              )}
                            </div>
                            <div className="flex shrink-0 gap-1">
                              <button type="button" aria-label="Move up" className="rounded-lg p-2 ring-1 ring-gray-300 hover:bg-gray-50" onClick={() => moveStop(s.key, -1)}>
                                <ArrowUp className="size-4" />
                              </button>
                              <button type="button" aria-label="Move down" className="rounded-lg p-2 ring-1 ring-gray-300 hover:bg-gray-50" onClick={() => moveStop(s.key, 1)}>
                                <ArrowDown className="size-4" />
                              </button>
                              <button type="button" aria-label="Remove" className="rounded-lg p-2 text-red-700 ring-1 ring-red-200 hover:bg-red-50" onClick={() => removeStop(s.key)}>
                                <Trash2 className="size-4" />
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-[90px_110px_1fr] gap-2 pl-10">
                            <select className="input" value={s.day_number} onChange={(e) => updateStop(s.key, { day_number: Number(e.target.value) })} aria-label="Day">
                              {Array.from({ length: Math.max(days, s.day_number) + 1 }, (_, i) => i + 1).map((d) => (
                                <option key={d} value={d}>
                                  Day {d}
                                </option>
                              ))}
                            </select>
                            <input className="input" type="time" value={s.start_time ?? ''} onChange={(e) => updateStop(s.key, { start_time: e.target.value || null })} aria-label="Time" />
                            <input className="input" placeholder="Note for the guest" value={s.note ?? ''} onChange={(e) => updateStop(s.key, { note: e.target.value })} />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  <PlaceAdder places={places} onAdd={(placeId) => addStop(day, placeId)} onCustom={() => addStop(day, null, '')} />
                </section>
              )
            })}
            <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setEnd(addDays(start || end, days))} disabled={!start}>
              <Plus className="size-4" /> Add a day
            </button>
          </div>
          <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
            <RouteMap points={points} height={420} />
            <p className="text-xs text-gray-600">
              {stops.length} stops · about {km.reduce((s, k) => s + k.km, 0)} km in total (straight line × 1.3, an estimate)
            </p>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
          <label className="block sm:col-span-2">
            <span className="label">Vehicle type</span>
            <select
              className="input"
              value={vehicleTypeId}
              onChange={(e) => {
                setVehicleTypeId(e.target.value)
                setVehicleId('')
              }}
            >
              <option value="">Choose later</option>
              {vehicleTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · up to {t.seat_capacity} seats
                </option>
              ))}
            </select>
            {selectedType && passengers && passengers > selectedType.seat_capacity && (
              <span className="mt-1 flex items-center gap-1 text-sm text-amber-700">
                <TriangleAlert className="size-4" /> {passengers} passengers do not fit in a {selectedType.name}.
              </span>
            )}
          </label>
          <label className="block">
            <span className="label">Vehicle (optional)</span>
            <select
              className="input"
              value={vehicleId}
              onChange={(e) => {
                setVehicleId(e.target.value)
                const v = vehicles.find((x) => x.id === e.target.value)
                if (v) {
                  setVehicleTypeId(v.vehicle_type_id)
                  if (!driverId && v.primary_driver_id) setDriverId(v.primary_driver_id)
                }
              }}
            >
              <option value="">Not yet</option>
              {typeVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.model} · {v.plate_number}
                  {busy.vehicles[v.id] ? ` — busy (${busy.vehicles[v.id]!.join(', ')})` : ''}
                  {v.status !== 'available' ? ` — ${v.status.replace('_', ' ')}` : ''}
                </option>
              ))}
            </select>
            {vehicleId && busy.vehicles[vehicleId] && <Clash text={`This vehicle is booked on ${busy.vehicles[vehicleId]!.join(', ')} for these dates.`} />}
          </label>
          <label className="block">
            <span className="label">Driver (optional)</span>
            <select className="input" value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">Not yet</option>
              {driverOrder.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                  {selectedVehicle?.driver_ids.includes(d.id) ? ' ★' : ''}
                  {d.languages.length ? ` · ${d.languages.join(', ')}` : ''}
                  {busy.drivers[d.id] ? ` — busy (${busy.drivers[d.id]!.join(', ')})` : ''}
                </option>
              ))}
            </select>
            {driverId && busy.drivers[driverId] && <Clash text={`This driver is on ${busy.drivers[driverId]!.join(', ')} during these dates.`} />}
            {selectedVehicle && <span className="hint block">★ = drives this vehicle</span>}
          </label>
          <p className="text-sm text-gray-600 sm:col-span-2">The guest sees the vehicle type, model, photo and driver. The plate number stays internal.</p>
        </div>
      )}

      {step === 3 && (
        <div className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
          <label className="block">
            <span className="label">Total price {canSend && '*'}</span>
            <input className="input text-lg font-semibold" type="number" min={0} step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Currency</span>
            <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {Array.from(new Set([...currencies, currency])).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Complimentary items (one per line)</span>
            <textarea className="input min-h-28" value={compl} onChange={(e) => setCompl(e.target.value)} />
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Internal note (staff only)</span>
            <textarea className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="text-sm text-gray-600 sm:col-span-2">Price includes, excludes and payment terms come from the current terms set by the admin.</p>
        </div>
      )}

      {step === 4 && (
        <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
          <div className="card space-y-4 p-4 sm:p-6">
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <Info k="Guest" v={`${init.lead.guest_name} (${init.lead.code})`} />
              <Info k="Brand" v={brandNames[brand] ?? brand} />
              <Info k="Dates" v={start && end ? `${formatDate(start)} – ${formatDate(end)} (${tourDays(start, end)} days)` : '—'} />
              <Info k="Passengers" v={pax || '—'} />
              <Info k="Vehicle" v={[selectedType?.name, selectedVehicle?.model].filter(Boolean).join(' · ') || 'Not chosen'} />
              <Info k="Driver" v={drivers.find((d) => d.id === driverId)?.full_name ?? 'Not chosen'} />
              <Info k="Total" v={price ? formatMoney(Number(price), currency) : 'Not set'} />
              <Info k="Version" v={init.editDraftId ? 'Editing draft' : init.fromVersion ? `New version (replaces v${init.fromVersion} link when sent)` : 'Version 1'} />
            </div>
            <div>
              <p className="label">Itinerary</p>
              <ol className="space-y-1 text-sm">
                {stops.map((s, i) => (
                  <li key={s.key}>
                    <span className="font-semibold">Day {s.day_number}</span> · {i + 1}. {s.place_id ? placeById[s.place_id]?.name : s.custom_title}
                    {s.start_time && ` at ${s.start_time.slice(0, 5)}`}
                  </li>
                ))}
              </ol>
            </div>
            {compl.trim() && (
              <div>
                <p className="label">Complimentary</p>
                <ul className="list-inside list-disc text-sm">
                  {compl
                    .split('\n')
                    .filter((x) => x.trim())
                    .map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                </ul>
              </div>
            )}
          </div>
          <div className="space-y-3">
            <RouteMap points={points} height={320} />
            <div className="card space-y-2 p-4">
              <button type="button" disabled={pending} className={buttonClass('secondary', 'md', 'w-full')} onClick={() => save(false)}>
                {pending ? 'Saving…' : 'Save as draft'}
              </button>
              {canSend && (
                <button type="button" disabled={pending} className={buttonClass('gold', 'md', 'w-full')} onClick={() => save(true)}>
                  {pending ? 'Saving…' : 'Save and create link'}
                </button>
              )}
              {!canSend && <p className="text-xs text-gray-600">Your role can save drafts. Someone with send rights creates the link.</p>}
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between gap-2">
        <button type="button" className={buttonClass('secondary')} disabled={step === 0} onClick={() => go(step - 1)}>
          <ChevronLeft className="size-4" /> Back
        </button>
        {step < STEPS.length - 1 && (
          <button type="button" className={buttonClass('primary')} onClick={() => go(step + 1)}>
            Next: {STEPS[step + 1]} <ChevronRight className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-gray-600 uppercase">{k}</p>
      <p>{v}</p>
    </div>
  )
}

function Clash({ text }: { text: string }) {
  return (
    <span className="mt-1 flex items-center gap-1 text-sm text-amber-700">
      <TriangleAlert className="size-4 shrink-0" /> {text}
    </span>
  )
}

function PlaceAdder({ places, onAdd, onCustom }: { places: BPlace[]; onAdd: (id: string) => void; onCustom: () => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const needle = q.trim().toLowerCase()
  const matches = needle
    ? places.filter((p) => p.name.toLowerCase().includes(needle) || (p.district ?? '').toLowerCase().includes(needle) || p.category.includes(needle)).slice(0, 8)
    : places.slice(0, 8)
  return (
    <div className="border-t border-gray-300/60 p-3">
      {open ? (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-600" />
            <input autoFocus className="input pl-9" placeholder="Search places or districts" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <ul className="max-h-64 overflow-y-auto rounded-lg ring-1 ring-gray-300">
            {matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm hover:bg-gold-light"
                  onClick={() => {
                    onAdd(p.id)
                    setQ('')
                  }}
                >
                  <MapPin className="size-4 text-gold" />
                  <span className="font-medium">{p.name}</span>
                  <span className="text-xs text-gray-600">{[p.district, categoryLabel(p.category)].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="px-3 py-3 text-sm text-gray-600">No place found. Ask an admin to add it, or use a custom stop.</li>}
          </ul>
          <div className="flex gap-2">
            <button type="button" className={buttonClass('ghost', 'sm')} onClick={onCustom}>
              + Custom stop
            </button>
            <button type="button" className={buttonClass('ghost', 'sm')} onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={buttonClass('ghost', 'sm')} onClick={() => setOpen(true)}>
          <Plus className="size-4" /> Add place
        </button>
      )}
    </div>
  )
}
