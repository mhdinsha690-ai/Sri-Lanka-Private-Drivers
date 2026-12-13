'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { actionWorker, can } from '@/lib/auth'
import { friendlyError, must, optNum, optStr, run, str } from '@/lib/action-utils'
import type { ActionState } from '@/lib/types'

export async function createEntry(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let leadId = ''
  try {
    await actionWorker('customers.create')
    const supabase = await createClient()
    const fullName = str(fd, 'full_name')
    if (!fullName) return { error: 'The guest name is required.' }
    const whatsapp = optStr(fd, 'whatsapp')

    let customerId: string | null = null
    if (whatsapp) {
      const { data: existing } = await supabase.from('customers').select('id').eq('whatsapp', whatsapp).limit(1).maybeSingle()
      customerId = existing?.id ?? null
    }
    if (!customerId) {
      const c = must(
        await supabase
          .from('customers')
          .insert({
            full_name: fullName,
            whatsapp,
            email: optStr(fd, 'email'),
            country: optStr(fd, 'country'),
            source: optStr(fd, 'source') ?? 'whatsapp',
            notes: optStr(fd, 'notes'),
          })
          .select('id')
          .single(),
      )
      customerId = c.id as string
    }

    const start = optStr(fd, 'expected_start')
    const end = optStr(fd, 'expected_end')
    if (start && end && end < start) return { error: 'The end date is before the start date.' }

    const lead = must(
      await supabase
        .from('leads')
        .insert({
          customer_id: customerId,
          brand: optStr(fd, 'brand') ?? 'euro_asia',
          trip_summary: optStr(fd, 'trip_summary'),
          first_message: optStr(fd, 'first_message'),
          expected_start: start,
          expected_end: end,
          passengers: optNum(fd, 'passengers'),
        })
        .select('id')
        .single(),
    )
    leadId = lead.id as string
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/cases/${leadId}`)
}

export async function updateCase(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('customers.edit')
    const supabase = await createClient()
    const leadId = str(fd, 'lead_id')
    const customerId = str(fd, 'customer_id')
    must(
      await supabase
        .from('customers')
        .update({
          full_name: str(fd, 'full_name'),
          whatsapp: optStr(fd, 'whatsapp'),
          email: optStr(fd, 'email'),
          country: optStr(fd, 'country'),
          source: optStr(fd, 'source') ?? 'whatsapp',
          notes: optStr(fd, 'notes'),
          photo_key: optStr(fd, 'photo_key'),
        })
        .eq('id', customerId),
    )
    must(
      await supabase
        .from('leads')
        .update({
          brand: optStr(fd, 'brand') ?? 'euro_asia',
          trip_summary: optStr(fd, 'trip_summary'),
          expected_start: optStr(fd, 'expected_start'),
          expected_end: optStr(fd, 'expected_end'),
          passengers: optNum(fd, 'passengers'),
        })
        .eq('id', leadId),
    )
  }, 'Saved.')
}

export async function addNote(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('cases.view')
    const supabase = await createClient()
    const body = str(fd, 'body')
    if (!body) throw new Error('Write a note first.')
    must(
      await supabase.from('lead_events').insert({
        lead_id: str(fd, 'lead_id'),
        event_type: 'note',
        title: 'Note added',
        body,
        actor_type: 'worker',
        actor_worker_id: w.id,
      }),
    )
  })
}

export async function logInquiry(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('cases.view')
    const supabase = await createClient()
    const leadId = str(fd, 'lead_id')
    const body = str(fd, 'body')
    if (!body) throw new Error('Write what the guest asked.')
    must(
      await supabase.from('lead_events').insert({
        lead_id: leadId,
        event_type: 'inquiry',
        title: 'Inquiry received from guest (logged by staff)',
        body,
        actor_type: 'worker',
        actor_worker_id: w.id,
      }),
    )
    const { data: lead } = await supabase.from('leads').select('stage').eq('id', leadId).single()
    if (lead?.stage === 'quotation' && can(w, 'leads.move_stage')) {
      must(await supabase.rpc('move_lead_stage', { p_lead_id: leadId, p_stage: 'inquiry', p_note: null, p_reason: null }))
    }
  })
}

/** Called after "Copy greeting": logs the greeting and moves a new entry to Greetings / Itinerary. */
export async function logMessageSent(leadId: string, kind: 'greeting_sent' | 'message_sent' | 'quotation_link_sent', title: string, text: string): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('cases.view')
    const supabase = await createClient()
    must(
      await supabase.from('lead_events').insert({
        lead_id: leadId,
        event_type: kind,
        title,
        body: text.slice(0, 2000),
        actor_type: 'worker',
        actor_worker_id: w.id,
      }),
    )
    if (kind === 'greeting_sent' && can(w, 'leads.move_stage')) {
      const { data: lead } = await supabase.from('leads').select('stage').eq('id', leadId).single()
      if (lead?.stage === 'new_entry') {
        must(await supabase.rpc('move_lead_stage', { p_lead_id: leadId, p_stage: 'greetings_itinerary', p_note: null, p_reason: null }))
      }
    }
  })
}

export async function moveStage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('leads.move_stage')
    const supabase = await createClient()
    must(
      await supabase.rpc('move_lead_stage', {
        p_lead_id: str(fd, 'lead_id'),
        p_stage: str(fd, 'stage'),
        p_note: optStr(fd, 'note'),
        p_reason: optStr(fd, 'reason'),
      }),
    )
  })
}

export async function handoff(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('leads.handoff')
    const supabase = await createClient()
    const target = str(fd, 'target')
    if (!target) throw new Error('Choose who should get the case.')
    const [roleId, workerId] = target.split(':')
    must(
      await supabase.rpc('handoff_lead', {
        p_lead_id: str(fd, 'lead_id'),
        p_to_role_id: roleId,
        p_to_worker_id: workerId || null,
        p_note: optStr(fd, 'note'),
        p_due_date: optStr(fd, 'due_date'),
      }),
    )
  })
}

export async function recordCaseFile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('cases.view')
    const supabase = await createClient()
    must(
      await supabase.from('case_files').insert({
        lead_id: optStr(fd, 'lead_id'),
        booking_id: optStr(fd, 'booking_id'),
        kind: optStr(fd, 'kind') ?? 'document',
        file_key: str(fd, 'file_key'),
        file_name: str(fd, 'file_name').slice(0, 200),
        content_type: optStr(fd, 'content_type'),
        size_bytes: optNum(fd, 'size'),
      }),
    )
  })
}
