'use server'

// Guest actions on public pages. Guests have no table access: these only call the public database functions.
import { createAnonClient } from '@/lib/supabase/server'
import { friendlyError, optNum, optStr, str } from '@/lib/action-utils'
import type { ActionState } from '@/lib/types'

type RpcResult = { ok?: boolean; error?: string; already?: boolean }

async function call(fn: string, args: Record<string, unknown>, okMessage: string): Promise<ActionState> {
  try {
    const supabase = createAnonClient()
    const { data, error } = await supabase.rpc(fn, args)
    if (error) throw error
    const r = (data ?? {}) as RpcResult
    if (r.ok === false) return { error: r.error ?? 'Something went wrong.' }
    return { ok: true, message: okMessage }
  } catch (e) {
    return { error: friendlyError(e) }
  }
}

export async function markQuotationViewed(token: string): Promise<void> {
  try {
    await createAnonClient().rpc('quotation_mark_viewed', { p_token: token })
  } catch {
    // never block the guest page
  }
}

export async function guestAccept(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return call('quotation_accept', { p_token: str(fd, 'token'), p_guest_name: str(fd, 'guest_name') }, 'Thank you! Your quotation is accepted. We will confirm your booking on WhatsApp shortly.')
}

export async function guestAsk(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return call(
    'quotation_ask',
    { p_token: str(fd, 'token'), p_message: str(fd, 'message'), p_guest_name: optStr(fd, 'guest_name') },
    'Thank you! We received your message and will reply soon.',
  )
}

export async function guestDecline(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return call('quotation_decline', { p_token: str(fd, 'token'), p_reason: optStr(fd, 'reason') }, 'Thank you for letting us know.')
}

export async function guestRequestChange(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return call(
    'tracking_request_change',
    { p_token: str(fd, 'token'), p_message: str(fd, 'message'), p_item_id: optStr(fd, 'item_id'), p_guest_name: optStr(fd, 'guest_name') },
    'Thank you! Your request was sent to our team.',
  )
}

export async function submitDriverForm(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const payload = {
    full_name: str(fd, 'full_name'),
    phone: str(fd, 'phone'),
    whatsapp: optStr(fd, 'whatsapp'),
    email: optStr(fd, 'email'),
    sltda_license_no: optStr(fd, 'sltda_license_no'),
    languages: fd.getAll('languages').map(String).filter(Boolean),
    photo_key: optStr(fd, 'photo_key'),
    vehicle_type_id: optStr(fd, 'vehicle_type_id'),
    model: optStr(fd, 'model'),
    plate_number: optStr(fd, 'plate_number'),
    colour: optStr(fd, 'colour'),
    year: optNum(fd, 'year'),
    seats: optNum(fd, 'seats'),
    vehicle_photo_key: optStr(fd, 'vehicle_photo_key'),
  }
  return call('submit_driver_form', { p_token: str(fd, 'token'), p_payload: payload }, 'Thank you! Your details were sent. We will contact you after review.')
}
