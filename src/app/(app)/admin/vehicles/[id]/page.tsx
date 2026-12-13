import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { fileUrl } from '@/lib/b2'
import { Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { ImageUpload } from '@/components/upload'
import { saveVehicle } from '@/lib/actions/admin'
import { VEHICLE_STATUSES } from '@/lib/constants'
import type { Vehicle } from '@/lib/types'

export const metadata = { title: 'Vehicle' }

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const worker = await requirePermission('fleet.edit')
  const supabase = await createClient()
  const [{ data: types }, { data: drivers }] = await Promise.all([
    supabase.from('vehicle_types').select('id, name, seat_capacity').order('sort_order'),
    supabase.from('drivers').select('id, full_name, status').neq('status', 'inactive').order('full_name'),
  ])
  type Row = Vehicle & { vehicle_drivers: { driver_id: string; is_primary: boolean }[] }
  let v: Row | null = null
  if (id !== 'new') {
    const { data } = await supabase.from('vehicles').select('*, vehicle_drivers(driver_id, is_primary)').eq('id', id).maybeSingle()
    if (!data) notFound()
    v = data as unknown as Row
  }
  const photoUrl = await fileUrl(v?.photo_key)
  const assigned = new Set(v?.vehicle_drivers.map((d) => d.driver_id) ?? [])
  const primary = v?.vehicle_drivers.find((d) => d.is_primary)?.driver_id ?? ''
  const canApprove = can(worker, 'fleet.approve')

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader back={{ href: '/admin/vehicles', label: 'Vehicles' }} title={v ? `${v.model} · ${v.plate_number}` : 'New vehicle'} />
      <Card className="p-4 sm:p-6">
        <ActionForm action={saveVehicle} submitLabel="Save vehicle">
          {v && <input type="hidden" name="id" value={v.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle type *">
              <Select name="vehicle_type_id" required defaultValue={v?.vehicle_type_id ?? ''}>
                <option value="" disabled>
                  Choose…
                </option>
                {((types ?? []) as { id: string; name: string; seat_capacity: number }[]).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.seat_capacity} seats)
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select name="status" defaultValue={v?.status ?? 'available'}>
                {Object.entries(VEHICLE_STATUSES)
                  .filter(([k]) => canApprove || k !== 'available' || v?.status !== 'pending_review')
                  .map(([k, s]) => (
                    <option key={k} value={k}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Model *">
              <Input name="model" required defaultValue={v?.model ?? ''} placeholder="Toyota Prius" />
            </Field>
            <Field label="Plate number *" hint="Internal only">
              <Input name="plate_number" required defaultValue={v?.plate_number ?? ''} placeholder="CAB-1234" className="uppercase" />
            </Field>
            <Field label="Colour">
              <Input name="colour" defaultValue={v?.colour ?? ''} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Year">
                <Input name="year" type="number" min={1980} max={2100} defaultValue={v?.year ?? ''} />
              </Field>
              <Field label="Seats">
                <Input name="seats" type="number" min={1} max={60} defaultValue={v?.seats ?? ''} />
              </Field>
            </div>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea name="notes" rows={2} defaultValue={v?.notes ?? ''} />
            </Field>
          </div>
          <fieldset>
            <legend className="label">Drivers of this vehicle</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {((drivers ?? []) as { id: string; full_name: string; status: string }[]).map((d) => (
                <label key={d.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" name="driver_ids" value={d.id} defaultChecked={assigned.has(d.id)} className="size-5 accent-navy" />
                  {d.full_name}
                  {d.status === 'pending_review' && <span className="text-xs text-amber-700">(waiting approval)</span>}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Main driver">
            <Select name="primary_driver_id" defaultValue={primary}>
              <option value="">None</option>
              {((drivers ?? []) as { id: string; full_name: string }[]).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name}
                </option>
              ))}
            </Select>
          </Field>
          <ImageUpload name="photo_key" folder="vehicles" defaultKey={v?.photo_key} defaultUrl={photoUrl} label="Vehicle photo" />
        </ActionForm>
      </Card>
    </div>
  )
}
