'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { actionWorker } from '@/lib/auth'
import { bool, friendlyError, list, must, optNum, optStr, run, str } from '@/lib/action-utils'
import type { ActionState } from '@/lib/types'

// ---------- Roles ----------

export async function createRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = ''
  try {
    await actionWorker('roles.manage')
    const supabase = await createClient()
    const key = str(fd, 'key').toLowerCase().replace(/[^a-z0-9_]/g, '_')
    if (!/^[a-z][a-z0-9_]{1,40}$/.test(key)) return { error: 'Key must start with a letter and use only a-z, 0-9 and _.' }
    const r = must(await supabase.from('roles').insert({ key, name: str(fd, 'name'), description: optStr(fd, 'description') }).select('id').single())
    id = r.id as string
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/admin/roles/${id}`)
}

export async function saveRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('roles.manage')
    const supabase = await createClient()
    const roleId = str(fd, 'role_id')
    must(await supabase.from('roles').update({ name: str(fd, 'name'), description: optStr(fd, 'description') }).eq('id', roleId))
    const wanted = new Set(fd.getAll('perm').map(String))
    const current = must(await supabase.from('role_permissions').select('permission').eq('role_id', roleId)) as { permission: string }[]
    const have = new Set(current.map((r) => r.permission))
    const toAdd = [...wanted].filter((p) => !have.has(p))
    const toRemove = [...have].filter((p) => !wanted.has(p))
    if (toAdd.length) must(await supabase.from('role_permissions').insert(toAdd.map((permission) => ({ role_id: roleId, permission }))))
    if (toRemove.length) must(await supabase.from('role_permissions').delete().eq('role_id', roleId).in('permission', toRemove))
  }, 'Role saved.')
}

export async function deleteRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await actionWorker('roles.manage')
    const supabase = await createClient()
    const roleId = str(fd, 'role_id')
    const { count } = await supabase.from('workers').select('id', { count: 'exact', head: true }).eq('role_id', roleId)
    if ((count ?? 0) > 0) return { error: 'Move the workers in this role to another role first.' }
    must(await supabase.from('roles').delete().eq('id', roleId).eq('is_system', false))
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect('/admin/roles')
}

// ---------- Places ----------

export async function savePlace(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = ''
  try {
    await actionWorker('places.manage')
    const supabase = await createClient()
    const lat = optNum(fd, 'lat')
    const lng = optNum(fd, 'lng')
    if (lat === null || lng === null) return { error: 'Tap the map to set the position.' }
    const values = {
      name: str(fd, 'name'),
      district: optStr(fd, 'district'),
      category: str(fd, 'category') || 'other',
      description: optStr(fd, 'description'),
      lat,
      lng,
      photo_key: optStr(fd, 'photo_key'),
      typical_duration_min: optNum(fd, 'typical_duration_min'),
      is_active: bool(fd, 'is_active'),
    }
    if (!values.name) return { error: 'Name is required.' }
    const existing = optStr(fd, 'id')
    if (existing) {
      must(await supabase.from('places').update(values).eq('id', existing))
      id = existing
    } else {
      const p = must(await supabase.from('places').insert(values).select('id').single())
      id = p.id as string
    }
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/admin/places?saved=${id}`)
}

export async function togglePlace(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('places.manage')
    const supabase = await createClient()
    must(await supabase.from('places').update({ is_active: str(fd, 'active') === 'true' }).eq('id', str(fd, 'id')))
  })
}

// ---------- Itinerary templates ----------

export type TemplatePayload = {
  id?: string | null
  name: string
  description: string | null
  is_active: boolean
  stops: { day_number: number; place_id: string; note: string | null }[]
}

export async function saveTemplate(p: TemplatePayload): Promise<{ ok?: boolean; error?: string; id?: string }> {
  try {
    await actionWorker('templates.manage')
    const supabase = await createClient()
    if (!p.name.trim()) return { error: 'Name is required.' }
    if (!p.stops.length) return { error: 'Add at least one stop.' }
    const days = Math.max(...p.stops.map((s) => s.day_number))
    let id = p.id ?? null
    if (id) {
      must(await supabase.from('itinerary_templates').update({ name: p.name, description: p.description, is_active: p.is_active, days }).eq('id', id))
      must(await supabase.from('template_stops').delete().eq('template_id', id))
    } else {
      const t = must(await supabase.from('itinerary_templates').insert({ name: p.name, description: p.description, is_active: p.is_active, days }).select('id').single())
      id = t.id as string
    }
    const counters: Record<number, number> = {}
    must(
      await supabase.from('template_stops').insert(
        p.stops.map((s) => {
          counters[s.day_number] = (counters[s.day_number] ?? 0) + 1
          return { template_id: id, day_number: s.day_number, sort_order: counters[s.day_number], place_id: s.place_id, note: s.note }
        }),
      ),
    )
    return { ok: true, id: id! }
  } catch (e) {
    return { error: friendlyError(e) }
  }
}

export async function deleteTemplate(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await actionWorker('templates.manage')
    const supabase = await createClient()
    must(await supabase.from('itinerary_templates').delete().eq('id', str(fd, 'id')))
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect('/admin/templates')
}

// ---------- Vehicles ----------

export async function saveVehicle(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = ''
  try {
    const w = await actionWorker('fleet.edit')
    const supabase = await createClient()
    const status = str(fd, 'status') || 'available'
    const existing = optStr(fd, 'id')
    if (existing) {
      const before = must(await supabase.from('vehicles').select('status').eq('id', existing).single())
      if (before.status === 'pending_review' && status !== 'pending_review' && !w.permissions.includes('fleet.approve') && w.role.key !== 'admin') {
        return { error: 'You are not allowed to approve vehicles.' }
      }
    }
    const values = {
      vehicle_type_id: str(fd, 'vehicle_type_id'),
      model: str(fd, 'model'),
      plate_number: str(fd, 'plate_number').toUpperCase(),
      colour: optStr(fd, 'colour'),
      year: optNum(fd, 'year'),
      seats: optNum(fd, 'seats'),
      photo_key: optStr(fd, 'photo_key'),
      status,
      notes: optStr(fd, 'notes'),
    }
    if (!values.model || !values.plate_number || !values.vehicle_type_id) return { error: 'Type, model and plate number are required.' }
    if (existing) {
      must(await supabase.from('vehicles').update(values).eq('id', existing))
      id = existing
    } else {
      const v = must(await supabase.from('vehicles').insert(values).select('id').single())
      id = v.id as string
    }

    // drivers attached to this vehicle
    const driverIds = fd.getAll('driver_ids').map(String).filter(Boolean)
    const primary = optStr(fd, 'primary_driver_id')
    must(await supabase.from('vehicle_drivers').delete().eq('vehicle_id', id))
    if (driverIds.length) {
      must(
        await supabase
          .from('vehicle_drivers')
          .insert(driverIds.map((driver_id) => ({ vehicle_id: id, driver_id, is_primary: driver_id === (primary && driverIds.includes(primary) ? primary : driverIds[0]) }))),
      )
    }
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/admin/vehicles?saved=${id}`)
}

// ---------- Drivers ----------

export async function saveDriver(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let id = ''
  try {
    const w = await actionWorker('fleet.edit')
    const supabase = await createClient()
    const status = str(fd, 'status') || 'active'
    const existing = optStr(fd, 'id')
    if (existing) {
      const before = must(await supabase.from('drivers').select('status').eq('id', existing).single())
      if (before.status === 'pending_review' && status !== 'pending_review' && !w.permissions.includes('fleet.approve') && w.role.key !== 'admin') {
        return { error: 'You are not allowed to approve drivers.' }
      }
    }
    const values = {
      full_name: str(fd, 'full_name'),
      phone: optStr(fd, 'phone'),
      whatsapp: optStr(fd, 'whatsapp'),
      email: optStr(fd, 'email'),
      photo_key: optStr(fd, 'photo_key'),
      sltda_license_no: optStr(fd, 'sltda_license_no'),
      languages: fd.getAll('languages').map(String).filter(Boolean),
      status,
      notes: optStr(fd, 'notes'),
    }
    if (!values.full_name) return { error: 'Name is required.' }
    if (existing) {
      must(await supabase.from('drivers').update(values).eq('id', existing))
      id = existing
    } else {
      const d = must(await supabase.from('drivers').insert(values).select('id').single())
      id = d.id as string
    }
    const vehicleIds = fd.getAll('vehicle_ids').map(String).filter(Boolean)
    const current = must(await supabase.from('vehicle_drivers').select('vehicle_id, is_primary').eq('driver_id', id)) as { vehicle_id: string; is_primary: boolean }[]
    const toRemove = current.filter((c) => !vehicleIds.includes(c.vehicle_id)).map((c) => c.vehicle_id)
    const toAdd = vehicleIds.filter((v) => !current.some((c) => c.vehicle_id === v))
    if (toRemove.length) must(await supabase.from('vehicle_drivers').delete().eq('driver_id', id).in('vehicle_id', toRemove))
    for (const vehicle_id of toAdd) {
      const { count } = await supabase.from('vehicle_drivers').select('driver_id', { count: 'exact', head: true }).eq('vehicle_id', vehicle_id).eq('is_primary', true)
      must(await supabase.from('vehicle_drivers').insert({ vehicle_id, driver_id: id, is_primary: (count ?? 0) === 0 }))
    }
  } catch (e) {
    return { error: friendlyError(e) }
  }
  redirect(`/admin/drivers?saved=${id}`)
}

export async function approve(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('fleet.approve')
    const supabase = await createClient()
    const table = str(fd, 'table') === 'vehicles' ? 'vehicles' : 'drivers'
    must(await supabase.from(table).update({ status: table === 'vehicles' ? 'available' : 'active' }).eq('id', str(fd, 'id')))
  }, 'Approved.')
}

// ---------- Driver invites ----------

export async function createInvite(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('fleet.edit')
    const supabase = await createClient()
    const days = optNum(fd, 'days') ?? 7
    must(await supabase.from('driver_invites').insert({ note: optStr(fd, 'note'), expires_at: new Date(Date.now() + days * 86400000).toISOString() }))
  }, 'Invite link created.')
}

export async function revokeInvite(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('fleet.edit')
    const supabase = await createClient()
    must(await supabase.from('driver_invites').update({ expires_at: new Date().toISOString() }).eq('id', str(fd, 'id')).is('used_at', null))
  })
}

// ---------- Terms (versioned) ----------

export async function saveTerms(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('terms.edit')
    const supabase = await createClient()
    const { data: last } = await supabase.from('agreement_terms').select('version').order('version', { ascending: false }).limit(1)
    const version = ((last?.[0]?.version as number | undefined) ?? 0) + 1
    must(await supabase.from('agreement_terms').update({ is_current: false }).eq('is_current', true))
    must(
      await supabase.from('agreement_terms').insert({
        version,
        is_current: true,
        price_includes: list(fd, 'price_includes'),
        price_excludes: list(fd, 'price_excludes'),
        payment_terms: list(fd, 'payment_terms'),
      }),
    )
  }, 'New terms version saved. Existing bookings keep their version.')
}

// ---------- Message templates ----------

export async function saveMessage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('messages.manage')
    const supabase = await createClient()
    const values = {
      title: str(fd, 'title'),
      body: str(fd, 'body'),
      stage: optStr(fd, 'stage'),
      is_active: bool(fd, 'is_active'),
      sort_order: optNum(fd, 'sort_order') ?? 0,
    }
    if (!values.title || !values.body) throw new Error('Title and text are required.')
    const id = optStr(fd, 'id')
    if (id) must(await supabase.from('message_templates').update(values).eq('id', id))
    else must(await supabase.from('message_templates').insert(values))
  }, 'Template saved.')
}

export async function deleteMessage(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('messages.manage')
    const supabase = await createClient()
    must(await supabase.from('message_templates').delete().eq('id', str(fd, 'id')))
  })
}

// ---------- Reminder rules ----------

export async function saveReminderRule(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('reminders.manage')
    const supabase = await createClient()
    const values = {
      name: str(fd, 'name'),
      anchor: str(fd, 'anchor'),
      days_offset: optNum(fd, 'days_offset') ?? 0,
      target_role_ids: fd.getAll('target_role_ids').map(String).filter(Boolean),
      include_driver: bool(fd, 'include_driver'),
      target_case_owner: bool(fd, 'target_case_owner'),
      message: str(fd, 'message'),
      guest_message: optStr(fd, 'guest_message'),
      is_active: bool(fd, 'is_active'),
    }
    if (!values.name || !values.message) throw new Error('Name and message are required.')
    if (!values.target_role_ids.length && !values.include_driver && !values.target_case_owner) throw new Error('Choose who is reminded.')
    const id = optStr(fd, 'id')
    if (id) must(await supabase.from('reminder_rules').update(values).eq('id', id))
    else must(await supabase.from('reminder_rules').insert(values))
  }, 'Rule saved.')
}

export async function deleteReminderRule(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    await actionWorker('reminders.manage')
    const supabase = await createClient()
    must(await supabase.from('reminder_rules').delete().eq('id', str(fd, 'id')))
  })
}

// ---------- Settings ----------

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const w = await actionWorker('settings.edit')
    const supabase = await createClient()
    const brands: Record<string, Record<string, string | null>> = {}
    for (const b of ['euro_asia', 'sl_private_driver']) {
      brands[b] = {
        name: str(fd, `${b}.name`),
        short: str(fd, `${b}.short`).toUpperCase(),
        tagline: optStr(fd, `${b}.tagline`),
        whatsapp: optStr(fd, `${b}.whatsapp`),
        phone: optStr(fd, `${b}.phone`),
        email: optStr(fd, `${b}.email`),
        website: optStr(fd, `${b}.website`),
        logo_key: optStr(fd, `${b}.logo_key`),
      }
      if (!brands[b]!.name || !brands[b]!.short) throw new Error('Each brand needs a name and a short code.')
    }
    const stageMap: Record<string, string> = {}
    for (const [k, v] of fd.entries()) if (k.startsWith('stage.') && String(v)) stageMap[k.slice(6)] = String(v)

    const rows: { key: string; value: unknown }[] = [
      { key: 'brands', value: brands },
      { key: 'currencies', value: str(fd, 'currencies').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) },
      { key: 'default_currency', value: str(fd, 'default_currency').toUpperCase() || 'USD' },
      { key: 'quotation_link_days', value: optNum(fd, 'quotation_link_days') ?? 14 },
      { key: 'tracking_days_after_tour', value: optNum(fd, 'tracking_days_after_tour') ?? 30 },
      { key: 'tour_number', value: { format: '{prefix}-{yy}-{seq}', start: optNum(fd, 'tour_number_start') ?? 1001 } },
      { key: 'stage_owner_roles', value: stageMap },
      { key: 'default_complimentary', value: list(fd, 'default_complimentary') },
      { key: 'lead_sources', value: str(fd, 'lead_sources').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) },
      { key: 'app_url', value: str(fd, 'app_url').replace(/\/$/, '') },
    ]
    must(await supabase.from('settings').upsert(rows.map((r) => ({ ...r, updated_by: w.id }))))
  }, 'Settings saved.')
}
