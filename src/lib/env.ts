// Central place for environment variables.

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''

export const WORKER_EMAIL_DOMAIN = process.env.WORKER_EMAIL_DOMAIN || 'workers.euroasia.internal'
export const IDLE_MINUTES = Number(process.env.NEXT_PUBLIC_IDLE_MINUTES || 30)

export function appUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '')
  return (fromEnv || 'http://localhost:3000').replace(/\/$/, '')
}

/** Server only. */
export function serviceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? ''
}

/** username -> hidden auth email. The worker never sees it. */
export function workerEmail(username: string): string {
  return `${normaliseUsername(username)}@${WORKER_EMAIL_DOMAIN}`
}

export function normaliseUsername(username: string): string {
  return username.trim().toLowerCase()
}

export const USERNAME_RE = /^[a-z0-9._]{3,32}$/
