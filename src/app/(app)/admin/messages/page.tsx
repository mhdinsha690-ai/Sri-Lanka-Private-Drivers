import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { Card, Checkbox, Chip, Field, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { DialogForm, InlineAction } from '@/components/forms'
import { deleteMessage, saveMessage } from '@/lib/actions/admin'
import { ALL_STAGES, PLACEHOLDERS, stageLabel } from '@/lib/constants'

export const metadata = { title: 'Message templates' }

type Msg = { id: string; stage: string | null; title: string; body: string; is_active: boolean; sort_order: number }

function MessageFields({ m }: { m?: Msg }) {
  return (
    <>
      {m && <input type="hidden" name="id" value={m.id} />}
      <Field label="Title">
        <Input name="title" required defaultValue={m?.title ?? ''} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stage">
          <Select name="stage" defaultValue={m?.stage ?? ''}>
            <option value="">Any stage</option>
            {ALL_STAGES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Order">
          <Input name="sort_order" type="number" defaultValue={m?.sort_order ?? 0} />
        </Field>
      </div>
      <Field label="Text" hint={`Placeholders: ${PLACEHOLDERS.join(' ')}`}>
        <Textarea name="body" rows={8} required defaultValue={m?.body ?? ''} />
      </Field>
      <Checkbox name="is_active" label="Active" defaultChecked={m?.is_active ?? true} />
    </>
  )
}

export default async function MessagesPage() {
  await requirePermission('messages.manage')
  const supabase = await createClient()
  const { data } = await supabase.from('message_templates').select('id, stage, title, body, is_active, sort_order').order('sort_order').order('title')
  const msgs = (data ?? []) as Msg[]

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: '/admin', label: 'Admin' }}
        title="Message templates"
        subtitle="Greeting and follow-up texts staff copy into WhatsApp."
        actions={
          <DialogForm trigger="Add template" triggerVariant="gold" title="New message template" action={saveMessage} wide>
            <MessageFields />
          </DialogForm>
        }
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {msgs.map((m) => (
          <Card key={m.id} className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{m.title}</p>
                <div className="mt-1 flex gap-1.5">
                  <Chip tone="navy">{m.stage ? stageLabel(m.stage) : 'Any stage'}</Chip>
                  {!m.is_active && <Chip tone="gray">Inactive</Chip>}
                </div>
              </div>
            </div>
            <p className="mt-3 line-clamp-6 flex-1 text-sm whitespace-pre-wrap text-gray-600">{m.body}</p>
            <div className="mt-3 flex gap-2">
              <DialogForm trigger="Edit" triggerSize="sm" title="Edit message template" action={saveMessage} wide>
                <MessageFields m={m} />
              </DialogForm>
              <InlineAction action={deleteMessage} fields={{ id: m.id }} label="Delete" variant="danger" confirm="Delete this template?" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
