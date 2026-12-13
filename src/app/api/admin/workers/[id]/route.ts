import { NextResponse } from 'next/server'
import { getWorker, can } from '@/lib/auth'
import { createAdminClient, createClient, hasAdminKey } from '@/lib/supabase/server'

// PATCH /api/admin/workers/:id — reset password, disable / enable, change role or details (Admin only).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const me = await getWorker()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!can(me, 'workers.manage')) return NextResponse.json({ error: 'Only Admin can manage workers' }, { status: 403 })
  if (!hasAdminKey()) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set on the server.' }, { status: 500 })

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const action = String(body.action ?? '')
  const admin = createAdminClient()
  const supabase = await createClient() // user client: RLS, self-edit guard and audit log apply

  const { data: target } = await supabase.from('workers').select('id, username').eq('id', id).maybeSingle()
  if (!target) return NextResponse.json({ error: 'Worker not found' }, { status: 404 })

  if (action === 'reset_password') {
    const password = String(body.password ?? '')
    if (password.length < 8) return NextResponse.json({ error: 'The temporary password needs at least 8 characters.' }, { status: 400 })
    const { error } = await admin.auth.admin.updateUserById(id, { password })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    if (id !== me.id) await supabase.from('workers').update({ must_change_password: true }).eq('id', id)
    await admin.from('login_attempts').delete().eq('username', target.username)
    return NextResponse.json({ ok: true })
  }

  if (action === 'set_active') {
    if (id === me.id) return NextResponse.json({ error: 'You cannot disable your own account.' }, { status: 400 })
    const active = Boolean(body.active)
    const { error } = await supabase.from('workers').update({ is_active: active }).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    // A ban also ends the person's current sessions.
    await admin.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' })
    return NextResponse.json({ ok: true })
  }

  if (action === 'update') {
    const patch: Record<string, unknown> = {
      full_name: String(body.full_name ?? '').trim() || undefined,
      phone: String(body.phone ?? '').trim() || null,
      email: String(body.email ?? '').trim() || null,
    }
    if (body.photo_key !== undefined) patch.photo_key = body.photo_key || null
    if (body.role_id && body.role_id !== undefined) {
      if (id === me.id) return NextResponse.json({ error: 'You cannot change your own role.' }, { status: 400 })
      patch.role_id = body.role_id
    }
    const { error } = await supabase.from('workers').update(patch).eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
