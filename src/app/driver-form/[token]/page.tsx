import type { Metadata } from 'next'
import { createAnonClient } from '@/lib/supabase/server'
import { PublicMessage, PublicShell } from '@/components/public-shell'
import { DriverSignupForm } from './driver-form'
import { LANGUAGES } from '@/lib/constants'
import { formatDate } from '@/lib/format'

export const metadata: Metadata = { title: 'Driver registration', robots: { index: false, follow: false } }

type Invite = { valid: boolean; reason?: string; note?: string | null; expires_at?: string; vehicle_types?: { id: string; name: string; seat_capacity: number }[] }

export default async function DriverFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const { data } = await createAnonClient().rpc('get_driver_invite', { p_token: token })
  const invite = (data ?? { valid: false, reason: 'not_found' }) as Invite

  if (!invite.valid) {
    const msg = invite.reason === 'used' ? 'This link was already used.' : invite.reason === 'expired' ? 'This link has expired.' : 'This link is not valid.'
    return (
      <PublicShell company={null}>
        <PublicMessage title={msg}>Please ask the office for a new invite link.</PublicMessage>
      </PublicShell>
    )
  }

  return (
    <PublicShell company={null}>
      <div className="mx-auto max-w-2xl space-y-5">
        <div>
          <h1 className="font-display text-3xl font-bold">Join our drivers</h1>
          <p className="mt-1 text-sm text-gray-600">Fill in your details once. This link works until {formatDate(invite.expires_at)} and can be used one time.</p>
        </div>
        <DriverSignupForm token={token} vehicleTypes={invite.vehicle_types ?? []} languages={LANGUAGES} />
      </div>
    </PublicShell>
  )
}
