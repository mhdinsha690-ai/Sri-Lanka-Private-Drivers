import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { Card, Chip, LinkButton, Notice, PageHeader } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { approve } from '@/lib/actions/admin'
import { VEHICLE_STATUSES } from '@/lib/constants'

export const metadata = { title: 'Vehicles' }

type Row = {
  id: string
  model: string
  plate_number: string
  colour: string | null
  seats: number | null
  status: string
  vehicle_type: { name: string } | null
  vehicle_drivers: { is_primary: boolean; driver: { full_name: string } | null }[]
}

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams
  const worker = await requirePermission(['fleet.edit', 'fleet.view'])
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('id, model, plate_number, colour, seats, status, vehicle_type:vehicle_types(name), vehicle_drivers(is_primary, driver:drivers(full_name))')
    .order('status')
    .order('model')
  const rows = (data ?? []) as unknown as Row[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Vehicles"
        subtitle="One vehicle can have several drivers. The plate number never shows to guests."
        actions={
          can(worker, 'fleet.edit') && (
            <LinkButton href="/admin/vehicles/new" variant="gold">
              <Plus className="size-4" /> Add vehicle
            </LinkButton>
          )
        }
      />
      {saved && <Notice tone="green">Vehicle saved.</Notice>}
      <Card className="overflow-hidden">
        <ul className="divide-y divide-gray-300/60">
          {rows.map((v) => {
            const st = VEHICLE_STATUSES[v.status] ?? { label: v.status, tone: 'gray' as const }
            return (
              <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <Link href={`/admin/vehicles/${v.id}`} className="min-w-0 flex-1">
                  <p className="font-medium">
                    {v.model} <span className="text-sm font-normal text-gray-600">· {v.plate_number}</span>
                  </p>
                  <p className="truncate text-xs text-gray-600">
                    {[v.vehicle_type?.name, v.colour, v.seats ? `${v.seats} seats` : null].filter(Boolean).join(' · ')} ·{' '}
                    {v.vehicle_drivers.length
                      ? v.vehicle_drivers.map((d) => `${d.driver?.full_name}${d.is_primary ? ' ★' : ''}`).join(', ')
                      : 'No drivers'}
                  </p>
                </Link>
                <div className="flex items-center gap-2">
                  <Chip tone={st.tone}>{st.label}</Chip>
                  {v.status === 'pending_review' && can(worker, 'fleet.approve') && <InlineAction action={approve} fields={{ table: 'vehicles', id: v.id }} label="Approve" variant="primary" />}
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}
