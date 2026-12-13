import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Chip, Field, Input, PageHeader, Textarea } from '@/components/ui'
import { DialogForm } from '@/components/forms'
import { createRole } from '@/lib/actions/admin'

export const metadata = { title: 'Roles' }

export default async function RolesPage() {
  await requirePermission('roles.manage')
  const supabase = await createClient()
  const { data } = await supabase.from('roles').select('id, key, name, description, is_system, role_permissions(permission), workers(id)').order('created_at')
  const roles = (data ?? []) as unknown as { id: string; key: string; name: string; description: string | null; is_system: boolean; role_permissions: { permission: string }[]; workers: { id: string }[] }[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Roles"
        subtitle="Add a role and tick what it can do. Admin always has every permission."
        actions={
          <DialogForm trigger="Add role" triggerVariant="gold" title="New role" action={createRole} submitLabel="Create role">
            <Field label="Name">
              <Input name="name" required placeholder="e.g. Sales assistant" />
            </Field>
            <Field label="Key" hint="Lowercase, no spaces, e.g. sales_assistant">
              <Input name="key" required pattern="[a-zA-Z][a-zA-Z0-9_]{1,40}" />
            </Field>
            <Field label="Description">
              <Textarea name="description" rows={2} />
            </Field>
          </DialogForm>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {roles.map((r) => (
          <Link key={r.id} href={`/admin/roles/${r.id}`} className="card block p-4 transition hover:ring-2 hover:ring-gold">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{r.name}</p>
              <div className="flex gap-1.5">
                {r.is_system && <Chip tone="gray">Built-in</Chip>}
                <Chip tone="navy">{r.workers.length} worker{r.workers.length === 1 ? '' : 's'}</Chip>
              </div>
            </div>
            <p className="mt-1 text-sm text-gray-600">{r.description}</p>
            <p className="mt-2 text-xs text-gray-600">{r.key === 'admin' ? 'All permissions' : `${r.role_permissions.length} permissions`}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
