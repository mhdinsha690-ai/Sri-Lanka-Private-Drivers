import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Field, Input, Notice, PageHeader, Textarea } from '@/components/ui'
import { ActionForm, InlineAction } from '@/components/forms'
import { deleteRole, saveRole } from '@/lib/actions/admin'

export const metadata = { title: 'Role' }

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await requirePermission('roles.manage')
  const supabase = await createClient()
  const [{ data: role }, { data: perms }, { data: granted }] = await Promise.all([
    supabase.from('roles').select('id, key, name, description, is_system').eq('id', id).maybeSingle(),
    supabase.from('permissions').select('key, group_name, label, sort_order').order('sort_order'),
    supabase.from('role_permissions').select('permission').eq('role_id', id),
  ])
  if (!role) notFound()
  const r = role as { id: string; key: string; name: string; description: string | null; is_system: boolean }
  const all = (perms ?? []) as { key: string; group_name: string; label: string }[]
  const have = new Set(((granted ?? []) as { permission: string }[]).map((g) => g.permission))
  const groups = Array.from(new Set(all.map((p) => p.group_name)))
  const isAdminRole = r.key === 'admin'

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        back={{ href: '/admin/roles', label: 'Roles' }}
        title={r.name}
        subtitle={`Key: ${r.key}`}
        actions={!r.is_system && <InlineAction action={deleteRole} fields={{ role_id: r.id }} label="Delete role" variant="danger" size="md" confirm="Delete this role?" />}
      />
      {isAdminRole && <Notice>Admin always has every permission. The ticks below are kept for reference only.</Notice>}
      <Card className="p-4 sm:p-6">
        <ActionForm action={saveRole} submitLabel="Save role">
          <input type="hidden" name="role_id" value={r.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input name="name" required defaultValue={r.name} />
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea name="description" rows={2} defaultValue={r.description ?? ''} />
            </Field>
          </div>
          <div className="space-y-5">
            {groups.map((g) => (
              <fieldset key={g}>
                <legend className="mb-1 text-sm font-semibold">{g}</legend>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  {all
                    .filter((p) => p.group_name === g)
                    .map((p) => (
                      <label key={p.key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                        <input type="checkbox" name="perm" value={p.key} defaultChecked={isAdminRole || have.has(p.key)} className="size-5 accent-navy" />
                        <span>
                          {p.label}
                          <span className="block text-[11px] text-gray-600">{p.key}</span>
                        </span>
                      </label>
                    ))}
                </div>
              </fieldset>
            ))}
          </div>
        </ActionForm>
      </Card>
    </div>
  )
}
