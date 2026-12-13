import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Chip, LinkButton, PageHeader } from '@/components/ui'

export const metadata = { title: 'Itinerary templates' }

export default async function TemplatesPage() {
  await requirePermission('templates.manage')
  const supabase = await createClient()
  const { data } = await supabase.from('itinerary_templates').select('id, name, days, description, is_active, template_stops(id)').order('name')
  const templates = (data ?? []) as unknown as { id: string; name: string; days: number; description: string | null; is_active: boolean; template_stops: { id: string }[] }[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Itinerary templates"
        subtitle="Staff start quotations from these and then adjust."
        actions={
          <LinkButton href="/admin/templates/new" variant="gold">
            <Plus className="size-4" /> New template
          </LinkButton>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {templates.map((t) => (
          <Link key={t.id} href={`/admin/templates/${t.id}`} className="card block p-4 transition hover:ring-2 hover:ring-gold">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{t.name}</p>
              {!t.is_active && <Chip tone="gray">Hidden</Chip>}
            </div>
            <p className="mt-1 text-sm text-gray-600">{t.description}</p>
            <p className="mt-2 text-xs text-gray-600">
              {t.days} days · {t.template_stops.length} stops
            </p>
          </Link>
        ))}
      </div>
    </div>
  )
}
