import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LeadWithRefs, Role, Worker } from '@/lib/types'
import { todayLK } from '@/lib/format'

export const LEAD_SELECT =
  'id, code, customer_id, stage, stage_changed_at, previous_stage, brand, trip_summary, first_message, expected_start, expected_end, passengers, owner_role_id, owner_worker_id, owner_due_date, lost_reason, booking_id, closed_at, created_at, updated_at, ' +
  'customer:customers(id, full_name, whatsapp, country, photo_key, email, source, notes), owner_role:roles(id, key, name), owner_worker:workers!leads_owner_worker_id_fkey(id, full_name)'

export const OPEN_STAGES = ['new_entry', 'greetings_itinerary', 'quotation', 'inquiry', 'confirmation', 'confirmation_details', 'sending_pdf']

/** Cases moved to me, or to my role without a specific person. */
export async function getMyQueue(supabase: SupabaseClient, worker: Worker): Promise<LeadWithRefs[]> {
  const { data } = await supabase
    .from('leads')
    .select(LEAD_SELECT)
    .in('stage', OPEN_STAGES)
    .or(`owner_worker_id.eq.${worker.id},and(owner_role_id.eq.${worker.role.id},owner_worker_id.is.null)`)
    .order('owner_due_date', { ascending: true, nullsFirst: false })
    .order('stage_changed_at', { ascending: true })
    .limit(50)
  return (data ?? []) as unknown as LeadWithRefs[]
}

export type ReminderRow = {
  id: string
  due_date: string
  message: string
  status: string
  whatsapp_to: string | null
  whatsapp_text: string | null
  lead_id: string | null
  booking_id: string | null
  rule: { name: string } | null
  lead: { code: string; customer: { full_name: string } | null } | null
  booking: { tour_number: string } | null
}

/** Reminders for me or my role that are due today or earlier. */
export async function getMyReminders(supabase: SupabaseClient, worker: Worker, all = false): Promise<ReminderRow[]> {
  let q = supabase
    .from('reminders')
    .select('id, due_date, message, status, whatsapp_to, whatsapp_text, lead_id, booking_id, rule:reminder_rules(name), lead:leads(code, customer:customers(full_name)), booking:bookings(tour_number)')
    .eq('status', 'pending')
    .lte('due_date', todayLK())
    .order('due_date')
    .limit(30)
  if (!all || worker.role.key !== 'admin') q = q.or(`target_worker_id.eq.${worker.id},target_role_id.eq.${worker.role.id}`)
  const { data } = await q
  return (data ?? []) as unknown as ReminderRow[]
}

export async function getRoles(supabase: SupabaseClient): Promise<Role[]> {
  const { data } = await supabase.from('roles').select('id, key, name, description, is_system').order('created_at')
  return (data ?? []) as Role[]
}

export async function getActiveWorkers(supabase: SupabaseClient): Promise<{ id: string; full_name: string; role_id: string }[]> {
  const { data } = await supabase.from('workers').select('id, full_name, role_id').eq('is_active', true).order('full_name')
  return (data ?? []) as { id: string; full_name: string; role_id: string }[]
}

export type BookingWithPayments = {
  id: string
  tour_number: string
  status: string
  tour_start: string
  tour_end: string
  total_price: number | null
  currency: string
  driver_id: string | null
  vehicle_id: string | null
  lead_id: string
  customer: { full_name: string; whatsapp: string | null } | null
  payments: { amount: number; currency: string; confirmed_by: string | null }[]
}

export function paidOf(b: BookingWithPayments, confirmedOnly = false): number {
  return b.payments.filter((p) => p.currency === b.currency && (!confirmedOnly || p.confirmed_by)).reduce((s, p) => s + Number(p.amount), 0)
}

export function balanceOf(b: BookingWithPayments): number {
  return Math.max(0, Number(b.total_price ?? 0) - paidOf(b))
}

export const BOOKING_PAY_SELECT =
  'id, tour_number, status, tour_start, tour_end, total_price, currency, driver_id, vehicle_id, lead_id, customer:customers(full_name, whatsapp), payments(amount, currency, confirmed_by)'
