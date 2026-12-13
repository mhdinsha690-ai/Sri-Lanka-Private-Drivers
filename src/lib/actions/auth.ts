'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient, createClient, hasAdminKey } from '@/lib/supabase/server'
import { normaliseUsername, USERNAME_RE, workerEmail } from '@/lib/env'
import { run, optStr } from '@/lib/action-utils'
import type { ActionState } from '@/lib/types'

const MAX_FAILS = 5
const LOCK_MINUTES = 15

function safeNext(v: FormDataEntryValue | null): string {
  const s = String(v ?? '')
  return s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/login') ? s : '/dashboard'
}

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const username = normaliseUsername(String(fd.get('username') ?? ''))
  const password = String(fd.get('password') ?? '')
  const next = safeNext(fd.get('next'))
  if (!USERNAME_RE.test(username) || !password) return { error: 'Enter your username and password.' }

  const admin = hasAdminKey() ? createAdminClient() : null
  if (admin) {
    const since = new Date(Date.now() - LOCK_MINUTES * 60_000).toISOString()
    const { count } = await admin
      .from('login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('username', username)
      .eq('success', false)
      .gte('created_at', since)
    if ((count ?? 0) >= MAX_FAILS) {
      return { error: `Too many attempts. Wait ${LOCK_MINUTES} minutes or ask Admin to reset your password.` }
    }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email: workerEmail(username), password })
  if (admin) {
    const h = await headers()
    const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
    await admin.from('login_attempts').insert({ username, success: !error, ip })
  }
  if (error || !data.user) return { error: 'Wrong username or password.' }

  const { data: w } = await supabase.from('workers').select('is_active, must_change_password').eq('id', data.user.id).maybeSingle()
  if (!w || !w.is_active) {
    await supabase.auth.signOut()
    return { error: 'This account is disabled. Please contact Admin.' }
  }
  await supabase.rpc('touch_last_login')
  redirect(w.must_change_password ? '/change-password' : next)
}

export async function changePassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const password = String(fd.get('password') ?? '')
  const confirm = String(fd.get('confirm') ?? '')
  if (password.length < 8) return { error: 'Use at least 8 characters.' }
  if (password !== confirm) return { error: 'The two passwords do not match.' }
  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) return { error: error.message }
  await supabase.rpc('mark_password_changed')
  redirect('/dashboard')
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function updateProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const supabase = await createClient()
    const { error } = await supabase.rpc('update_my_profile', {
      p_full_name: optStr(fd, 'full_name'),
      p_phone: optStr(fd, 'phone'),
      p_email: optStr(fd, 'email'),
      p_photo_key: optStr(fd, 'photo_key'),
    })
    if (error) throw error
  }, 'Profile saved.')
}
