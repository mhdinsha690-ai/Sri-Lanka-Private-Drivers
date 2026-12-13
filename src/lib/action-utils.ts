import 'server-only'
import { revalidatePath } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'
import type { ActionState } from '@/lib/types'

/** Turns Supabase / Postgres errors into short messages staff can read. */
export function friendlyError(e: unknown): string {
  if (!e) return 'Something went wrong.'
  const err = e as { message?: string; code?: string; details?: string }
  const msg = err.message ?? String(e)
  if (err.code === '23505' || /duplicate key/i.test(msg)) {
    if (/plate_number/i.test(msg + (err.details ?? ''))) return 'A vehicle with this plate number already exists.'
    if (/username/i.test(msg + (err.details ?? ''))) return 'This username is already taken.'
    return 'This already exists.'
  }
  if (err.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return /row-level security|permission denied for/i.test(msg) ? 'You do not have permission to do this.' : msg
  }
  if (err.code === '23503') return 'This item is still used elsewhere and cannot be removed.'
  if (err.code === '23514') return 'Please check the values you entered.'
  return msg
}

export function refreshAll() {
  revalidatePath('/', 'layout')
}

/** Runs a server-action body: catches errors (but lets redirects through) and refreshes the UI. */
export async function run(fn: () => Promise<ActionState | void>, okMessage?: string): Promise<ActionState> {
  try {
    const res = await fn()
    refreshAll()
    return res ?? { ok: true, message: okMessage }
  } catch (e) {
    unstable_rethrow(e)
    return { error: friendlyError(e) }
  }
}

/**
 * Throws the Supabase error if present. Typed as non-null because .single() never returns null without an error;
 * callers of .maybeSingle() still check the value.
 */
export function must<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw res.error
  return res.data as NonNullable<T>
}

export function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? '').trim()
}

export function optStr(fd: FormData, key: string): string | null {
  const v = str(fd, key)
  return v === '' ? null : v
}

export function optNum(fd: FormData, key: string): number | null {
  const v = str(fd, key)
  if (v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) throw new Error(`Please enter a number for ${key.replace(/_/g, ' ')}.`)
  return n
}

export function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key)
  return v === 'on' || v === 'true' || v === '1'
}

export function list(fd: FormData, key: string): string[] {
  return str(fd, key)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
}
