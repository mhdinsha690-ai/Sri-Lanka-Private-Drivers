import 'server-only'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient as createPlainClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_URL, serviceRoleKey } from '@/lib/env'

/** Supabase client acting as the signed-in worker (RLS applies). */
export async function createClient() {
  const cookieStore = await cookies()
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Called from a Server Component: cookies are refreshed by the proxy instead.
        }
      },
    },
  })
}

/** Anonymous client for public token pages (guests). Only public functions are callable. */
export function createAnonClient() {
  return createPlainClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Service-role client. SERVER ONLY. Bypasses RLS: use only after checking permissions. */
export function createAdminClient() {
  const key = serviceRoleKey()
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  return createPlainClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function hasAdminKey(): boolean {
  return Boolean(serviceRoleKey())
}
