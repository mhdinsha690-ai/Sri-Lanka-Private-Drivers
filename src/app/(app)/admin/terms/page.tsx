import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, CardHeader, Chip, Field, Notice, PageHeader, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { saveTerms } from '@/lib/actions/admin'
import { formatDateTime } from '@/lib/format'
import type { Terms } from '@/lib/types'

export const metadata = { title: 'Terms' }

export default async function TermsPage() {
  await requirePermission('terms.edit')
  const supabase = await createClient()
  const { data } = await supabase.from('agreement_terms').select('*').order('version', { ascending: false })
  const all = (data ?? []) as Terms[]
  const current = all.find((t) => t.is_current)

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader back={{ href: '/admin', label: 'Admin' }} title="Terms" subtitle="Shown on every quotation and agreement. Saving creates a new version; old bookings keep theirs." />
      <Notice>Current version: {current ? `v${current.version} (${formatDateTime(current.created_at)})` : 'none'}</Notice>
      <Card className="p-4 sm:p-6">
        <ActionForm action={saveTerms} submitLabel="Save as new version">
          <Field label="Price includes (one per line)">
            <Textarea name="price_includes" rows={7} defaultValue={current?.price_includes.join('\n')} />
          </Field>
          <Field label="Price does not include (one per line)">
            <Textarea name="price_excludes" rows={6} defaultValue={current?.price_excludes.join('\n')} />
          </Field>
          <Field label="Payment terms (one per line)">
            <Textarea name="payment_terms" rows={5} defaultValue={current?.payment_terms.join('\n')} />
          </Field>
        </ActionForm>
      </Card>
      {all.length > 1 && (
        <Card>
          <CardHeader title="Older versions" />
          <ul className="divide-y divide-gray-300/60">
            {all
              .filter((t) => !t.is_current)
              .map((t) => (
                <li key={t.id} className="flex items-center justify-between px-4 py-3 text-sm sm:px-5">
                  <span>Version {t.version}</span>
                  <Chip tone="gray">{formatDateTime(t.created_at)}</Chip>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
