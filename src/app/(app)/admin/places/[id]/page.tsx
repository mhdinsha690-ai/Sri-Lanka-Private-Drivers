import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { fileUrl } from '@/lib/b2'
import { Card, Checkbox, Field, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { MapPicker } from '@/components/maps'
import { ImageUpload } from '@/components/upload'
import { savePlace } from '@/lib/actions/admin'
import { PLACE_CATEGORIES } from '@/lib/constants'
import type { Place } from '@/lib/types'

export const metadata = { title: 'Place' }

export default async function PlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission('places.manage')
  let place: Place | null = null
  if (id !== 'new') {
    const supabase = await createClient()
    const { data } = await supabase.from('places').select('*').eq('id', id).maybeSingle()
    if (!data) notFound()
    place = data as Place
  }
  const photoUrl = await fileUrl(place?.photo_key)

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader back={{ href: '/admin/places', label: 'Places' }} title={place ? place.name : 'New place'} />
      <Card className="p-4 sm:p-6">
        <ActionForm action={savePlace} submitLabel="Save place">
          {place && <input type="hidden" name="id" value={place.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name *" className="sm:col-span-2">
              <Input name="name" required defaultValue={place?.name ?? ''} />
            </Field>
            <Field label="District">
              <Input name="district" defaultValue={place?.district ?? ''} placeholder="e.g. Matale" />
            </Field>
            <Field label="Category">
              <Select name="category" defaultValue={place?.category ?? 'heritage'}>
                {PLACE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Typical visit (minutes)">
              <Input name="typical_duration_min" type="number" min={0} defaultValue={place?.typical_duration_min ?? ''} />
            </Field>
            <Checkbox name="is_active" label="Show in the builder" defaultChecked={place?.is_active ?? true} />
            <Field label="Short description (shown to guests)" className="sm:col-span-2">
              <Textarea name="description" rows={3} defaultValue={place?.description ?? ''} />
            </Field>
          </div>
          <div>
            <p className="label">Location — tap the map to set the pin, drag to adjust</p>
            <MapPicker defaultLat={place?.lat ?? null} defaultLng={place?.lng ?? null} />
          </div>
          <ImageUpload name="photo_key" folder="places" defaultKey={place?.photo_key} defaultUrl={photoUrl} label="Photo" />
        </ActionForm>
      </Card>
    </div>
  )
}
