import { NextResponse } from 'next/server'
import { getWorker, can } from '@/lib/auth'
import { createAdminClient, createClient, hasAdminKey } from '@/lib/supabase/server'
import { normaliseUsername, USERNAME_RE, workerEmail } from '@/lib/env'

// POST /api/admin/workers — create a worker login (Admin only, server only, service-role key).
export async function POST(req: Request) {
  const me = await getWorker()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!can(me, 'workers.manage')) return NextResponse.json({ error: 'Only Admin can add workers' }, { status: 403 })
  if (!hasAdminKey()) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set on the server.' }, { status: 500 })

  const body = (await req.json().catch(() => ({}))) as Record<string, string | undefined>
  const username = normaliseUsername(body.username ?? '')
  const password = body.password ?? ''
  const fullName = (body.full_name ?? '').trim()
  const roleId = body.role_id ?? ''
  if (!USERNAME_RE.test(username)) return NextResponse.json({ error: 'Username: 3-32 characters, lowercase letters, numbers, dot or underscore.' }, { status: 400 })
  if (password.length < 8) return NextResponse.json({ error: 'The temporary password needs at least 8 characters.' }, { status: 400 })
  if (!fullName) return NextResponse.json({ error: 'Full name is required.' }, { status: 400 })

  const supabase = await createClient()
  const { data: role } = await supabase.from('roles').select('id, key').eq('id', roleId).maybeSingle()
  if (!role) return NextResponse.json({ error: 'Choose a role.' }, { status: 400 })

  const admin = createAdminClient()
  const { data: taken } = await admin.from('workers').select('id').eq('username', username).maybeSingle()
  if (taken) return NextResponse.json({ error: 'This username is already taken.' }, { status: 409 })

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email: workerEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username, full_name: fullName },
  })
  if (authError || !created.user) {
    return NextResponse.json({ error: authError?.message ?? 'Could not create the login.' }, { status: 400 })
  }

  const { error: insertError } = await admin.from('workers').insert({
    id: created.user.id,
    username,
    full_name: fullName,
    phone: body.phone?.trim() || null,
    email: body.email?.trim() || null,
    photo_key: body.photo_key || null,
    role_id: role.id,
    must_change_password: true,
    created_by: me.id,
  })
  if (insertError) {
    await admin.auth.admin.deleteUser(created.user.id)
    return NextResponse.json({ error: insertError.message }, { status: 400 })
  }

  if (body.driver_id) {
    await admin.from('drivers').update({ worker_id: created.user.id }).eq('id', body.driver_id)
  }
  return NextResponse.json({ ok: true, id: created.user.id })
}
