'use server'

import { createAdminClient, createClient, hasAdminKey } from '@/lib/supabase/server'
import { actionWorker } from '@/lib/auth'
import { must, optNum, optStr, run, str } from '@/lib/action-utils'
import { appUrl } from '@/lib/env'
import { todayLK } from '@/lib/format'
import type { ActionState } from '@/lib/types'

// ---------- Payments ----------

export async function recordPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('payments.record')
    const supabase = await createClient()
    const amount = optNum(fd, 'amount')
    if (!amount || amount <= 0) throw new Error('Enter the amount received.')
    const receivedAt = optStr(fd, 'received_at')
    must(
      await supabase.from('payments').insert({
        booking_id: str(fd, 'booking_id'),
        type: str(fd, 'type') || 'other',
        amount,
        currency: (str(fd, 'currency') || 'USD').toUpperCase(),
        method: str(fd, 'method') || 'cash',
        received_by: optStr(fd, 'received_by') ?? w.full_name,
        received_at: receivedAt ? new Date(receivedAt).toISOString() : new Date().toISOString(),
        note: optStr(fd, 'note'),
      }),
    )
  }, 'Payment recorded.')
}

export async function confirmPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('payments.confirm')
    const supabase = await createClient()
    must(await supabase.rpc('confirm_payment', { p_payment_id: str(fd, 'payment_id') }))
  })
}

// ---------- Driver ----------

export async function driverToggleItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker()
    const supabase = await createClient()
    must(await supabase.rpc('driver_set_item_done', { p_item_id: str(fd, 'item_id'), p_done: str(fd, 'done') === 'true' }))
  })
}

export async function driverUpdateItem(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker()
    const supabase = await createClient()
    must(
      await supabase.rpc('driver_update_item', {
        p_item_id: str(fd, 'item_id'),
        p_title: optStr(fd, 'title'),
        p_start_time: optStr(fd, 'start_time'),
        p_description: optStr(fd, 'description'),
      }),
    )
  })
}

export async function driverRecordPayment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker()
    const supabase = await createClient()
    const amount = optNum(fd, 'amount')
    if (!amount || amount <= 0) throw new Error('Enter the amount collected.')
    must(
      await supabase.rpc('driver_record_payment', {
        p_booking_id: str(fd, 'booking_id'),
        p_amount: amount,
        p_currency: str(fd, 'currency') || 'USD',
        p_method: str(fd, 'method') || 'cash',
        p_type: str(fd, 'type') || 'final_50',
        p_note: optStr(fd, 'note'),
      }),
    )
  }, 'Payment recorded. The accountant will confirm it.')
}

// ---------- Reminders & notifications ----------

export async function updateReminder(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker()
    const supabase = await createClient()
    must(await supabase.rpc('update_reminder', { p_reminder_id: str(fd, 'reminder_id'), p_status: str(fd, 'status'), p_snooze_days: optNum(fd, 'days') ?? 1 }))
  })
}

export async function runRemindersNow(_prev: ActionState): Promise<ActionState> {
  return run(async () => {
    await actionWorker('reminders.manage')
    if (!hasAdminKey()) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set on the server.')
    const admin = createAdminClient()
    const maint = must(await admin.rpc('daily_maintenance', { p_run_date: todayLK() }))
    const created = must(await admin.rpc('generate_reminders', { p_run_date: todayLK(), p_base_url: appUrl() }))
    const m = maint as Record<string, number>
    return {
      ok: true,
      message: `Done. ${created} reminder(s) created, ${m.quotations_expired ?? 0} link(s) expired, ${m.tours_started ?? 0} tour(s) started, ${m.tours_completed ?? 0} completed.`,
    }
  })
}

export async function markNotificationRead(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker()
    const supabase = await createClient()
    const id = optStr(fd, 'id')
    const q = supabase.from('notifications').update({ is_read: true }).eq('worker_id', w.id)
    must(id ? await q.eq('id', id) : await q.eq('is_read', false))
  })
}
