import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { fileUrl } from '@/lib/b2'
import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { ImageUpload } from '@/components/upload'
import { saveDriver } from '@/lib/actions/admin'
import { DRIVER_STATUSES, LANGUAGES } from '@/lib/constants'
import type { Driver } from '@/lib/types'

export const metadata = { title: 'Driver' }

export default async function DriverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const worker = await requirePermission('fleet.edit')
  const supabase = await createClient()
  const { data: vehicles } = await supabase.from('vehicles').select('id, model, plate_number').neq('status', 'inactive').order('model')
  type Row = Driver & { vehicle_drivers: { vehicle_id: string }[]; worker: { username: string } | null }
  let d: Row | null = null
  if (id !== 'new') {
    const { data } = await supabase.from('drivers').select('*, vehicle_drivers(vehicle_id), worker:workers(username)').eq('id', id).maybeSingle()
    if (!data) notFound()
    d = data as unknown as Row
  }
  const photoUrl = await fileUrl(d?.photo_key)
  const myVehicles = new Set(d?.vehicle_drivers.map((v) => v.vehicle_id) ?? [])
  const langs = Array.from(new Set([...LANGUAGES, ...(d?.languages ?? [])]))
  const canApprove = can(worker, 'fleet.approve')

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader back={{ href: '/admin/drivers', label: 'Drivers' }} title={d ? d.full_name : 'New driver'} />
      {d && (
        <Notice tone={d.worker ? 'green' : 'gold'}>
          {d.worker ? (
            <>Login: @{d.worker.username}</>
          ) : (
            <>
              This driver has no login yet.{' '}
              {can(worker, 'workers.manage') && (
                <Link href="/admin/workers" className="font-semibold underline">
                  Create one in Workers
                </Link>
              )}{' '}
              with role Driver and link it to this profile.
            </>
          )}
        </Notice>
      )}
      <Card className="p-4 sm:p-6">
        <ActionForm action={saveDriver} submitLabel="Save driver">
          {d && <input type="hidden" name="id" value={d.id} />}
          <ImageUpload name="photo_key" folder="drivers" defaultKey={d?.photo_key} defaultUrl={photoUrl} label="Photo" round />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name *" className="sm:col-span-2">
              <Input name="full_name" required defaultValue={d?.full_name ?? ''} />
            </Field>
            <Field label="Phone">
              <Input name="phone" type="tel" defaultValue={d?.phone ?? ''} />
            </Field>
            <Field label="WhatsApp">
              <Input name="whatsapp" type="tel" defaultValue={d?.whatsapp ?? ''} />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" defaultValue={d?.email ?? ''} />
            </Field>
            <Field label="SLTDA licence number">
              <Input name="sltda_license_no" defaultValue={d?.sltda_license_no ?? ''} />
            </Field>
            <Field label="Status">
              <Select name="status" defaultValue={d?.status ?? 'active'}>
                {Object.entries(DRIVER_STATUSES)
                  .filter(([k]) => canApprove || d?.status !== 'pending_review' || k === 'pending_review' || k === 'inactive')
                  .map(([k, s]) => (
                    <option key={k} value={k}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Notes (internal)" className="sm:col-span-2">
              <Textarea name="notes" rows={2} defaultValue={d?.notes ?? ''} />
            </Field>
          </div>
          <fieldset>
            <legend className="label">Languages</legend>
            <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
              {langs.map((l) => (
                <label key={l} className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" name="languages" value={l} defaultChecked={d?.languages.includes(l) ?? l === 'English'} className="size-5 accent-navy" />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">Vehicles this driver drives</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {((vehicles ?? []) as { id: string; model: string; plate_number: string }[]).map((v) => (
                <label key={v.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" name="vehicle_ids" value={v.id} defaultChecked={myVehicles.has(v.id)} className="size-5 accent-navy" />
                  {v.model} · {v.plate_number}
                </label>
              ))}
            </div>
          </fieldset>
        </ActionForm>
      </Card>
    </div>
  )
}
