import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { fileUrls } from '@/lib/b2'
import { Avatar, Card, Chip, LinkButton, Notice, PageHeader } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { approve } from '@/lib/actions/admin'
import { DRIVER_STATUSES } from '@/lib/constants'

export const metadata = { title: 'Drivers' }

type Row = {
  id: string
  full_name: string
  phone: string | null
  photo_key: string | null
  sltda_license_no: string | null
  languages: string[]
  status: string
  worker_id: string | null
  vehicle_drivers: { vehicle: { model: string; plate_number: string } | null }[]
}

export default async function DriversPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams
  const worker = await requirePermission(['fleet.edit', 'fleet.view'])
  const supabase = await createClient()
  const { data } = await supabase
    .from('drivers')
    .select('id, full_name, phone, photo_key, sltda_license_no, languages, status, worker_id, vehicle_drivers(vehicle:vehicles(model, plate_number))')
    .order('status', { ascending: false })
    .order('full_name')
  const rows = (data ?? []) as unknown as Row[]
  const photos = await fileUrls(rows.map((r) => r.photo_key))

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Drivers"
        subtitle="Driver profiles. A driver gets a login from Admin → Workers (role Driver)."
        actions={
          can(worker, 'fleet.edit') && (
            <>
              <LinkButton href="/admin/invites" variant="secondary">
                Invite links
              </LinkButton>
              <LinkButton href="/admin/drivers/new" variant="gold">
                <Plus className="size-4" /> Add driver
              </LinkButton>
            </>
          )
        }
      />
      {saved && <Notice tone="green">Driver saved.</Notice>}
      <Card className="overflow-hidden">
        <ul className="divide-y divide-gray-300/60">
          {rows.map((d) => {
            const st = DRIVER_STATUSES[d.status] ?? { label: d.status, tone: 'gray' as const }
            return (
              <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <Link href={`/admin/drivers/${d.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={d.full_name} src={d.photo_key ? photos[d.photo_key] : null} size={44} />
                  <div className="min-w-0">
                    <p className="font-medium">{d.full_name}</p>
                    <p className="truncate text-xs text-gray-600">
                      {[d.phone, d.languages.join(', '), d.sltda_license_no ? `SLTDA ${d.sltda_license_no}` : null].filter(Boolean).join(' · ')}
                    </p>
                    <p className="truncate text-xs text-gray-600">{d.vehicle_drivers.map((v) => v.vehicle?.model).filter(Boolean).join(', ') || 'No vehicle'}</p>
                  </div>
                </Link>
                <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                  {d.worker_id ? <Chip tone="navy">Has login</Chip> : <Chip tone="gray">No login</Chip>}
                  <Chip tone={st.tone}>{st.label}</Chip>
                  {d.status === 'pending_review' && can(worker, 'fleet.approve') && <InlineAction action={approve} fields={{ table: 'drivers', id: d.id }} label="Approve" variant="primary" />}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}
