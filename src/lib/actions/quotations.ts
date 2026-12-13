'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { actionWorker, can } from '@/lib/auth'
import { friendlyError, must, optStr, run, str } from '@/lib/action-utils'
import type { ActionState } from '@/lib/types'

export type BuilderStop = {
  place_id: string | null
  custom_title: string | null
  day_number: number
  note: string | null
  start_time: string | null
}

export type BuilderPayload = {
  lead_id: string
  edit_draft_id?: string | null
  send: boolean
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
  stops: BuilderStop[]
  template_name?: string | null
}

export type SaveResult = { ok?: boolean; error?: string; id?: string; token?: string; version?: number; status?: string }

export async function saveQuotation(p: BuilderPayload): Promise<SaveResult> {
  try {
    const w = await actionWorker('quotations.create')
    if (p.send && !can(w, 'quotations.send')) return { error: 'You can save drafts but not send quotations.' }
    if (!p.tour_start || !p.tour_end) return { error: 'Choose the tour dates.' }
    if (p.tour_end < p.tour_start) return { error: 'The end date is before the start date.' }
    if (!p.stops.length) return { error: 'Add at least one stop.' }
    if (p.send && (p.total_price === null || Number.isNaN(p.total_price))) return { error: 'Enter the total price.' }

    const supabase = await createClient()
    const fields = {
      brand: p.brand,
      greeting_text: p.greeting_text || null,
      tour_start: p.tour_start,
      tour_end: p.tour_end,
      passengers: p.passengers,
      vehicle_type_id: p.vehicle_type_id,
      vehicle_id: p.vehicle_id,
      driver_id: p.driver_id,
      total_price: p.total_price,
      currency: p.currency,
      complimentary: p.complimentary.map((s) => s.trim()).filter(Boolean),
      internal_note: p.internal_note,
    }

    let id: string
    if (p.edit_draft_id) {
      const updated = must(await supabase.from('quotations').update(fields).eq('id', p.edit_draft_id).eq('status', 'draft').select('id').maybeSingle())
      if (!updated) return { error: 'This draft was already sent. Reload and revise it instead.' }
      id = updated.id as string
      must(await supabase.from('quotation_stops').delete().eq('quotation_id', id))
    } else {
      const created = must(await supabase.from('quotations').insert({ lead_id: p.lead_id, status: 'draft', ...fields }).select('id, version').single())
      id = created.id as string
    }

    // sort_order within each day follows the builder order
    const counters: Record<number, number> = {}
    const rows = p.stops.map((s) => {
      counters[s.day_number] = (counters[s.day_number] ?? 0) + 1
      return {
        quotation_id: id,
        day_number: s.day_number,
        sort_order: counters[s.day_number],
        place_id: s.place_id,
        custom_title: s.place_id ? null : s.custom_title,
        note: s.note,
        start_time: s.start_time || null,
      }
    })
    must(await supabase.from('quotation_stops').insert(rows))

    if (!p.edit_draft_id) {
      const days = new Set(p.stops.map((s) => s.day_number)).size
      must(
        await supabase.from('lead_events').insert({
          lead_id: p.lead_id,
          event_type: 'itinerary_drafted',
          title: `Draft itinerary: ${p.stops.length} stops over ${days} day${days === 1 ? '' : 's'}${p.template_name ? `, from template ${p.template_name}` : ''}`,
          actor_type: 'worker',
          actor_worker_id: w.id,
          data: { quotation_id: id },
        }),
      )
    }

    if (p.send) must(await supabase.rpc('send_quotation', { p_quotation_id: id }))

    const q = must(await supabase.from('quotations').select('id, public_token, version, status').eq('id', id).single())
    return { ok: true, id, token: q.public_token as string, version: q.version as number, status: q.status as string }
  } catch (e) {
    return { error: friendlyError(e) }
  }
}

/** Busy drivers and vehicles between two dates (for the clash warning). */
export async function checkAvailability(start: string, end: string, excludeBookingId?: string | null) {
  await actionWorker()
  const supabase = await createClient()
  const { data } = await supabase.rpc('busy_resources', { p_start: start, p_end: end, p_exclude_booking: excludeBookingId ?? null })
  const drivers: Record<string, string[]> = {}
  const vehicles: Record<string, string[]> = {}
  for (const r of (data ?? []) as { driver_id: string | null; vehicle_id: string | null; tour_number: string }[]) {
    if (r.driver_id) drivers[r.driver_id] = [...(drivers[r.driver_id] ?? []), r.tour_number]
    if (r.vehicle_id) vehicles[r.vehicle_id] = [...(vehicles[r.vehicle_id] ?? []), r.tour_number]
  }
  return { drivers, vehicles }
}

export async function sendDraft(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('quotations.send')
    const supabase = await createClient()
    must(await supabase.rpc('send_quotation', { p_quotation_id: str(fd, 'quotation_id') }))
  }, 'Link created.')
}

export async function expireQuotation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('quotations.send')
    const supabase = await createClient()
    must(await supabase.rpc('expire_quotation', { p_quotation_id: str(fd, 'quotation_id') }))
  }, 'Link expired.')
}

/** Extend a sent link by N days (also re-opens an expired one). */
export async function extendQuotation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('quotations.send')
    const supabase = await createClient()
    must(await supabase.rpc('send_quotation', { p_quotation_id: str(fd, 'quotation_id') }))
  }, 'Link extended.')
}

export async function logQuotationShared(quotationId: string): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('quotations.view')
    const supabase = await createClient()
    const q = must(await supabase.from('quotations').select('lead_id, version').eq('id', quotationId).single())
    must(
      await supabase.from('lead_events').insert({
        lead_id: q.lead_id,
        event_type: 'quotation_link_sent',
        title: `Quotation v${q.version} link shared on WhatsApp`,
        actor_type: 'worker',
        actor_worker_id: w.id,
        data: { quotation_id: quotationId },
      }),
    )
  })
}

export async function confirmBooking(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let bookingId = ''
  try {
    await actionWorker('bookings.edit')
    const supabase = await createClient()
    const b = must(await supabase.rpc('confirm_booking', { p_quotation_id: str(fd, 'quotation_id'), p_note: optStr(fd, 'note') }))
    bookingId = (b as { id: string }).id
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/bookings/${bookingId}`)
}
