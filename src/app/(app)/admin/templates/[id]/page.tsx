import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { PageHeader } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { deleteTemplate } from '@/lib/actions/admin'
import { TemplateEditor } from './template-editor'

export const metadata = { title: 'Template' }

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission('templates.manage')
  const supabase = await createClient()
  const { data: places } = await supabase.from('places').select('id, name, district, lat, lng').eq('is_active', true).order('name')

  let init = { id: null as string | null, name: '', description: '', is_active: true, stops: [] as { day_number: number; place_id: string; note: string | null }[] }
  if (id !== 'new') {
    const { data } = await supabase.from('itinerary_templates').select('id, name, description, is_active, stops:template_stops(day_number, sort_order, place_id, note)').eq('id', id).maybeSingle()
    if (!data) notFound()
    const t = data as { id: string; name: string; description: string | null; is_active: boolean; stops: { day_number: number; sort_order: number; place_id: string; note: string | null }[] }
    init = {
      id: t.id,
      name: t.name,
      description: t.description ?? '',
      is_active: t.is_active,
      stops: [...t.stops].sort((a, b) => a.day_number - b.day_number || a.sort_order - b.sort_order),
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin/templates', label: 'Templates' }}
        title={init.id ? init.name : 'New template'}
        actions={init.id && <InlineAction action={deleteTemplate} fields={{ id: init.id }} label="Delete" variant="danger" size="md" confirm="Delete this template? Quotations made from it are not affected." />}
      />
      <TemplateEditor init={init} places={(places ?? []) as { id: string; name: string; district: string | null; lat: number; lng: number }[]} />
    </div>
  )
}
