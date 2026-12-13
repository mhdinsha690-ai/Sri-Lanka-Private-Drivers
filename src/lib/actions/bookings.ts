'use server'

import { createClient } from '@/lib/supabase/server'
import { actionWorker } from '@/lib/auth'
import { bool, list, must, optNum, optStr, run, str } from '@/lib/action-utils'
import { addDays } from '@/lib/format'
import type { ActionState } from '@/lib/types'

export async function assignBooking(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker(['bookings.assign', 'bookings.edit'])
    const supabase = await createClient()
    must(
      await supabase.rpc('assign_booking', {
        p_booking_id: str(fd, 'booking_id'),
        p_driver_id: optStr(fd, 'driver_id'),
        p_vehicle_id: optStr(fd, 'vehicle_id'),
      }),
    )
  }, 'Driver and vehicle saved.')
}

export async function saveConfirmation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('confirmation_details.edit')
    const supabase = await createClient()
    const bookingId = str(fd, 'booking_id')
    const values = {
      arrival_date: optStr(fd, 'arrival_date'),
      arrival_time: optStr(fd, 'arrival_time'),
      flight_number: optStr(fd, 'flight_number')?.toUpperCase() ?? null,
      pickup_point: optStr(fd, 'pickup_point'),
      first_hotel: optStr(fd, 'first_hotel'),
      last_drop_point: optStr(fd, 'last_drop_point'),
      departure_date: optStr(fd, 'departure_date'),
      departure_time: optStr(fd, 'departure_time'),
      departure_flight: optStr(fd, 'departure_flight')?.toUpperCase() ?? null,
      passenger_names: list(fd, 'passenger_names'),
      special_requests: optStr(fd, 'special_requests'),
    }
    const existing = must(await supabase.from('confirmation_details').select('id').eq('booking_id', bookingId).maybeSingle())
    if (existing) must(await supabase.from('confirmation_details').update(values).eq('booking_id', bookingId))
    else must(await supabase.from('confirmation_details').insert({ booking_id: bookingId, ...values }))
  }, 'Confirmation details saved.')
}

export async function setBookingStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const status = str(fd, 'status')
    await actionWorker(status === 'cancelled' ? 'bookings.cancel' : 'bookings.edit')
    const supabase = await createClient()
    if (status === 'cancelled' && !optStr(fd, 'reason')) throw new Error('Please give a reason for the cancellation.')
    must(
      await supabase
        .from('bookings')
        .update({ status, cancel_reason: status === 'cancelled' ? optStr(fd, 'reason') : null })
        .eq('id', str(fd, 'booking_id')),
    )
  })
}

export async function markAgreementSent(bookingId: string): Promise<ActionState> {
  return run(async () => {
    await actionWorker('bookings.edit')
    const supabase = await createClient()
    must(await supabase.from('bookings').update({ agreement_sent_at: new Date().toISOString() }).eq('id', bookingId).is('agreement_sent_at', null))
  })
}

async function nextSort(supabase: Awaited<ReturnType<typeof createClient>>, bookingId: string, day: number) {
  const { data } = await supabase
    .from('itinerary_items')
    .select('sort_order')
    .eq('booking_id', bookingId)
    .eq('day_number', day)
    .order('sort_order', { ascending: false })
    .limit(1)
  return ((data?.[0]?.sort_order as number | undefined) ?? 0) + 1
}

export async function addItineraryItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    const bookingId = str(fd, 'booking_id')
    const day = optNum(fd, 'day_number') ?? 1
    const placeId = optStr(fd, 'place_id')
    let title = optStr(fd, 'title')
    let location: string | null = null
    let description = optStr(fd, 'description')
    if (placeId) {
      const p = must(await supabase.from('places').select('name, district, description').eq('id', placeId).single())
      title = title ?? (p.name as string)
      location = p.district as string | null
      description = description ?? (p.description as string | null)
    }
    if (!title) throw new Error('Choose a place or type a title.')
    const b = must(await supabase.from('bookings').select('tour_start').eq('id', bookingId).single())
    must(
      await supabase.from('itinerary_items').insert({
        booking_id: bookingId,
        day_number: day,
        sort_order: await nextSort(supabase, bookingId, day),
        item_date: addDays(b.tour_start as string, day - 1),
        start_time: optStr(fd, 'start_time'),
        place_id: placeId,
        title,
        description,
        location_text: location,
      }),
    )
  })
}

export async function updateItineraryItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    const id = str(fd, 'item_id')
    const day = optNum(fd, 'day_number') ?? 1
    const item = must(await supabase.from('itinerary_items').select('booking_id, day_number').eq('id', id).single())
    const b = must(await supabase.from('bookings').select('tour_start').eq('id', item.booking_id).single())
    const patch: Record<string, unknown> = {
      title: str(fd, 'title'),
      description: optStr(fd, 'description'),
      start_time: optStr(fd, 'start_time'),
      day_number: day,
      item_date: addDays(b.tour_start as string, day - 1),
    }
    if (day !== item.day_number) patch.sort_order = await nextSort(supabase, item.booking_id as string, day)
    must(await supabase.from('itinerary_items').update(patch).eq('id', id))
  })
}

export async function deleteItineraryItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    must(await supabase.from('itinerary_items').delete().eq('id', str(fd, 'item_id')))
  })
}

export async function moveItineraryItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    const id = str(fd, 'item_id')
    const dir = str(fd, 'dir') === 'up' ? -1 : 1
    const item = must(await supabase.from('itinerary_items').select('booking_id, day_number, sort_order').eq('id', id).single())
    const { data: siblings } = await supabase
      .from('itinerary_items')
      .select('id, sort_order')
      .eq('booking_id', item.booking_id)
      .eq('day_number', item.day_number)
      .order('sort_order')
    const arr = (siblings ?? []) as { id: string; sort_order: number }[]
    const i = arr.findIndex((x) => x.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
    for (let k = 0; k < arr.length; k++) {
      if (arr[k]!.sort_order !== k + 1) must(await supabase.from('itinerary_items').update({ sort_order: k + 1 }).eq('id', arr[k]!.id))
    }
  })
}

export async function toggleItemDone(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    must(await supabase.from('itinerary_items').update({ is_done: bool(fd, 'done') }).eq('id', str(fd, 'item_id')))
  })
}

export async function handleChangeRequest(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('itinerary.edit')
    const supabase = await createClient()
    must(await supabase.rpc('handle_change_request', { p_request_id: str(fd, 'request_id'), p_status: str(fd, 'status'), p_note: optStr(fd, 'note') }))
  })
}

export async function saveComplimentary(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('bookings.edit')
    const supabase = await createClient()
    const bookingId = str(fd, 'booking_id')
    const items = list(fd, 'items')
    must(await supabase.from('booking_complimentary').delete().eq('booking_id', bookingId))
    if (items.length) must(await supabase.from('booking_complimentary').insert(items.map((title, i) => ({ booking_id: bookingId, title, sort_order: i + 1 }))))
  }, 'Saved.')
}
