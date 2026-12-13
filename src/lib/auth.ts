import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Worker } from '@/lib/types'

/**
 * The signed-in user's id, from the verified session token (cached per request).
 * getClaims() verifies the token locally when the project uses JWT signing keys, so it
 * usually costs no network trip; Row Level Security still checks every query in the database.
 */
export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  return (data?.claims?.sub as string | undefined) ?? null
})

/** The signed-in worker with role and permissions (cached per request, one database round trip). */
export const getWorker = cache(async (): Promise<Worker | null> => {
  const userId = await getUserId()
  if (!userId) return null
  const supabase = await createClient()

  const [{ data: w }, { data: perms }, { data: driverId }] = await Promise.all([
    supabase
      .from('workers')
      .select('id, username, full_name, phone, email, photo_key, is_active, must_change_password, last_login_at, role:roles(id, key, name)')
      .eq('id', userId)
      .maybeSingle(),
    supabase.rpc('my_permissions'),
    supabase.rpc('my_driver_id'),
  ])
  if (!w || !w.is_active) return null

  return {
    ...(w as unknown as Omit<Worker, 'permissions' | 'driverId'>),
    permissions: (perms as string[] | null) ?? [],
    driverId: (driverId as string | null) ?? null,
  }
})

export function can(worker: Worker | null, permission: string): boolean {
  if (!worker) return false
  return worker.role.key === 'admin' || worker.permissions.includes(permission)
}

export function canAny(worker: Worker | null, permissions: string[]): boolean {
  return permissions.some((p) => can(worker, p))
}

export function isAdmin(worker: Worker | null): boolean {
  return worker?.role.key === 'admin'
}

export async function requireWorker(): Promise<Worker> {
  const worker = await getWorker()
  if (!worker) redirect('/login')
  if (worker.must_change_password) redirect('/change-password')
  return worker
}

export async function requirePermission(permission: string | string[]): Promise<Worker> {
  const worker = await requireWorker()
  const list = Array.isArray(permission) ? permission : [permission]
  if (!canAny(worker, list)) redirect('/dashboard?denied=1')
  return worker
}

/** For server actions: returns the worker or throws a friendly error. */
export async function actionWorker(permission?: string | string[]): Promise<Worker> {
  const worker = await getWorker()
  if (!worker) throw new Error('Your session has ended. Please log in again.')
  if (permission) {
    const list = Array.isArray(permission) ? permission : [permission]
    if (!canAny(worker, list)) throw new Error('You do not have permission to do this.')
  }
  return worker
}

/** Admin area is visible if the worker can manage any admin module. */
export const ADMIN_AREA_PERMS = [
  'workers.manage',
  'roles.manage',
  'places.manage',
  'templates.manage',
  'fleet.edit',
  'messages.manage',
  'terms.edit',
  'reminders.manage',
  'reports.view',
  'audit.view',
  'settings.edit',
]
