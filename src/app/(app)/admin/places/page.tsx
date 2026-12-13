import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Chip, LinkButton, Notice, PageHeader, cn } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { RouteMap } from '@/components/maps'
import { togglePlace } from '@/lib/actions/admin'
import { PLACE_CATEGORIES, categoryLabel } from '@/lib/constants'
import type { Place } from '@/lib/types'

export const metadata = { title: 'Places' }

export default async function PlacesPage({ searchParams }: { searchParams: Promise<{ category?: string; saved?: string }> }) {
  const { category, saved } = await searchParams
  await requirePermission('places.manage')
  const supabase = await createClient()
  let q = supabase.from('places').select('id, name, district, category, description, lat, lng, photo_key, typical_duration_min, is_active').order('name')
  if (category) q = q.eq('category', category)
  const { data } = await q
  const places = (data ?? []) as Place[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Places"
        subtitle="Every stop in every quotation comes from this list."
        actions={
          <LinkButton href="/admin/places/new" variant="gold">
            <Plus className="size-4" /> Add place
          </LinkButton>
        }
      />
      {saved && <Notice tone="green">Place saved.</Notice>}
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/places" className={cn('inline-flex min-h-9 items-center rounded-full px-3 text-sm ring-1', !category ? 'bg-navy text-white ring-navy' : 'bg-white ring-gray-300')}>
          All
        </Link>
        {PLACE_CATEGORIES.map((c) => (
          <Link key={c.key} href={`/admin/places?category=${c.key}`} className={cn('inline-flex min-h-9 items-center rounded-full px-3 text-sm ring-1', category === c.key ? 'bg-navy text-white ring-navy' : 'bg-white ring-gray-300')}>
            {c.label}
          </Link>
        ))}
      </div>
      <RouteMap points={places.filter((p) => p.is_active).map((p, i) => ({ lat: p.lat, lng: p.lng, label: String(i + 1), title: p.name, subtitle: p.district ?? '' }))} height={320} showRoute={false} />
      <Card className="overflow-hidden">
        <ul className="divide-y divide-gray-300/60">
          {places.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <Link href={`/admin/places/${p.id}`} className="min-w-0 flex-1">
                <p className={cn('font-medium', !p.is_active && 'text-gray-600 line-through')}>{p.name}</p>
                <p className="text-xs text-gray-600">
                  {[p.district, categoryLabel(p.category), p.typical_duration_min ? `${p.typical_duration_min} min` : null].filter(Boolean).join(' · ')} · {Number(p.lat).toFixed(4)}, {Number(p.lng).toFixed(4)}
                </p>
              </Link>
              <div className="flex items-center gap-2">
                {!p.is_active && <Chip tone="gray">Hidden</Chip>}
                <InlineAction action={togglePlace} fields={{ id: p.id, active: p.is_active ? 'false' : 'true' }} label={p.is_active ? 'Hide' : 'Show'} variant="ghost" />
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
