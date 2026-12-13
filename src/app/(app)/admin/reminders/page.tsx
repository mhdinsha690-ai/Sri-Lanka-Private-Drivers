import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Checkbox, Chip, Field, Input, Notice, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm, DialogForm, InlineAction } from '@/components/forms'
import { deleteReminderRule, saveReminderRule } from '@/lib/actions/admin'
import { runRemindersNow } from '@/lib/actions/misc'
import { getRoles } from '@/lib/queries'
import { PLACEHOLDERS, REMINDER_ANCHORS } from '@/lib/constants'
import type { Role } from '@/lib/types'

export const metadata = { title: 'Reminders' }

type Rule = {
  id: string
  name: string
  anchor: string
  days_offset: number
  target_role_ids: string[]
  include_driver: boolean
  target_case_owner: boolean
  message: string
  guest_message: string | null
  is_active: boolean
}

function RuleFields({ r, roles }: { r?: Rule; roles: Role[] }) {
  return (
    <>
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="Name">
        <Input name="name" required defaultValue={r?.name ?? ''} placeholder="e.g. Tour starts in 2 days" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Counted from">
          <Select name="anchor" defaultValue={r?.anchor ?? 'tour_start'}>
            {REMINDER_ANCHORS.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Days" hint="-2 = 2 days before, 3 = 3 days after">
          <Input name="days_offset" type="number" required defaultValue={r?.days_offset ?? -2} />
        </Field>
      </div>
      <fieldset>
        <legend className="label">Who gets it</legend>
        <div className="grid grid-cols-2 gap-x-3">
          {roles.map((role) => (
            <label key={role.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" name="target_role_ids" value={role.id} defaultChecked={r?.target_role_ids.includes(role.id)} className="size-5 accent-navy" />
              {role.name}
            </label>
          ))}
        </div>
        <Checkbox name="include_driver" label="The assigned driver" defaultChecked={r?.include_driver ?? false} />
        <Checkbox name="target_case_owner" label="Whoever owns the case" defaultChecked={r?.target_case_owner ?? false} />
      </fieldset>
      <Field label="Message for staff" hint={`Placeholders: ${PLACEHOLDERS.join(' ')}`}>
        <Textarea name="message" rows={3} required defaultValue={r?.message ?? ''} />
      </Field>
      <Field label="Ready-made WhatsApp text for the guest (optional)">
        <Textarea name="guest_message" rows={4} defaultValue={r?.guest_message ?? ''} />
      </Field>
      <Checkbox name="is_active" label="Active" defaultChecked={r?.is_active ?? true} />
    </>
  )
}

export default async function RemindersAdminPage() {
  await requirePermission('reminders.manage')
  const supabase = await createClient()
  const [{ data }, roles] = await Promise.all([supabase.from('reminder_rules').select('*').order('sort_order').order('name'), getRoles(supabase)])
  const rules = (data ?? []) as Rule[]
  const roleName = Object.fromEntries(roles.map((r) => [r.id, r.name]))
  const anchorLabel = Object.fromEntries(REMINDER_ANCHORS.map((a) => [a.key, a.label]))

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Reminders"
        subtitle="A daily job (Vercel Cron, 06:00 Sri Lanka time) creates reminders from these rules. Each reminder is created once."
        actions={
          <DialogForm trigger="Add rule" triggerVariant="gold" title="New reminder rule" action={saveReminderRule} wide>
            <RuleFields roles={roles} />
          </DialogForm>
        }
      />
      <Card className="p-4 sm:p-5">
        <ActionForm action={runRemindersNow} submitLabel="Run the daily job now" submitVariant="secondary">
          <p className="text-sm text-gray-600">Runs the same job as the cron: expires old links, starts and completes tours, creates due reminders. Safe to run twice.</p>
        </ActionForm>
      </Card>
      {rules.length === 0 && <Notice tone="gray">No rules yet.</Notice>}
      <div className="grid gap-3 lg:grid-cols-2">
        {rules.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{r.name}</p>
              <Chip tone={r.is_active ? 'green' : 'gray'}>{r.is_active ? 'Active' : 'Off'}</Chip>
            </div>
            <p className="mt-1 text-sm text-gray-600">
              {r.days_offset === 0 ? 'On the day of' : r.days_offset < 0 ? `${-r.days_offset} day(s) before` : `${r.days_offset} day(s) after`} {anchorLabel[r.anchor]?.toLowerCase() ?? r.anchor}
            </p>
            <p className="mt-1 text-xs text-gray-600">
              To: {[...r.target_role_ids.map((id) => roleName[id] ?? '?'), r.include_driver ? 'driver' : null, r.target_case_owner ? 'case owner' : null].filter(Boolean).join(', ') || 'nobody'}
            </p>
            <p className="mt-2 text-sm">{r.message}</p>
            <div className="mt-3 flex gap-2">
              <DialogForm trigger="Edit" triggerSize="sm" title="Edit reminder rule" action={saveReminderRule} wide>
                <RuleFields r={r} roles={roles} />
              </DialogForm>
              <InlineAction action={deleteReminderRule} fields={{ id: r.id }} label="Delete" variant="danger" confirm="Delete this rule?" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
