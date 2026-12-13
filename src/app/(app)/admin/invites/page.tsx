import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { appUrl } from '@/lib/env'
import { Card, CardHeader, Chip, EmptyState, Field, Input, PageHeader } from '@/components/ui'
import { ActionForm, InlineAction } from '@/components/forms'
import { CopyButton } from '@/components/client-bits'
import { createInvite, revokeInvite } from '@/lib/actions/admin'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Driver invite links' }

export default async function InvitesPage() {
  await requirePermission('fleet.edit')
  const supabase = await createClient()
  const { data } = await supabase.from('driver_invites').select('id, token, note, expires_at, used_at, driver_id, created_at, driver:drivers(full_name)').order('created_at', { ascending: false }).limit(100)
  const invites = (data ?? []) as unknown as { id: string; token: string; note: string | null; expires_at: string; used_at: string | null; driver_id: string | null; created_at: string; driver: { full_name: string } | null }[]
  const base = appUrl()
  const now = new Date().toISOString()

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin/drivers', label: 'Drivers' }}
        title="Driver invite links"
        subtitle="Send a one-time link to a new driver. What they submit waits for approval and never goes live by itself."
      />
      <Card>
        <CardHeader title="Create a link" />
        <div className="p-4 sm:p-5">
          <ActionForm action={createInvite} submitLabel="Create link" resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
              <Field label="Note (who is it for?)">
                <Input name="note" placeholder="e.g. Sunil from Kandy" />
              </Field>
              <Field label="Valid for (days)">
                <Input name="days" type="number" min={1} max={30} defaultValue={7} />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Card>
      <Card>
        {invites.length === 0 ? (
          <EmptyState title="No invite links yet" />
        ) : (
          <ul className="divide-y divide-gray-300/60">
            {invites.map((i) => {
              const link = `${base}/driver-form/${i.token}`
              const state = i.used_at ? 'used' : i.expires_at < now ? 'expired' : 'open'
              return (
                <li key={i.id} className="space-y-2 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{i.note ?? 'Driver invite'}</p>
                    <Chip tone={state === 'open' ? 'green' : state === 'used' ? 'navy' : 'gray'}>{state === 'open' ? `Open until ${formatDateTime(i.expires_at)}` : state === 'used' ? `Used ${formatDateTime(i.used_at)}` : 'Expired'}</Chip>
                  </div>
                  {state === 'open' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded bg-gray-50 px-2 py-1.5 text-xs ring-1 ring-gray-300">{link}</code>
                      <CopyButton text={link} label="Copy" />
                      <InlineAction action={revokeInvite} fields={{ id: i.id }} label="Revoke" variant="danger" confirm="Revoke this link?" />
                    </div>
                  )}
                  {i.driver_id && (
                    <Link href={`/admin/drivers/${i.driver_id}`} className="text-sm text-navy underline">
                      Review {i.driver?.full_name ?? 'submitted driver'}
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
