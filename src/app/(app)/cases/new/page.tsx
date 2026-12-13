import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { loadSettings } from '@/lib/settings'
import { Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { createEntry } from '@/lib/actions/cases'
import { BRANDS } from '@/lib/constants'

export const metadata = { title: 'New entry' }

export default async function NewEntryPage() {
  await requirePermission('customers.create')
  const supabase = await createClient()
  const settings = await loadSettings(supabase)

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="New entry" subtitle="A guest wrote to us. Save who they are and what they asked." back={{ href: '/cases', label: 'Cases' }} />
      <Card className="p-4 sm:p-6">
        <ActionForm action={createEntry} submitLabel="Create case" submitVariant="gold">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Guest name *" className="sm:col-span-2">
              <Input name="full_name" required autoFocus placeholder="e.g. Anna Schmidt" />
            </Field>
            <Field label="WhatsApp number" hint="With country code. If this number already exists, the case is linked to that guest.">
              <Input name="whatsapp" type="tel" inputMode="tel" placeholder="+49 151 2345678" />
            </Field>
            <Field label="Email">
              <Input name="email" type="email" />
            </Field>
            <Field label="Country">
              <Input name="country" placeholder="Germany" />
            </Field>
            <Field label="Source">
              <Select name="source" defaultValue="whatsapp">
                {settings.lead_sources.map((s) => (
                  <option key={s} value={s}>
                    {s[0]!.toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Brand">
              <Select name="brand" defaultValue="euro_asia">
                {BRANDS.map((b) => (
                  <option key={b.key} value={b.key}>
                    {settings.brands[b.key]?.name ?? b.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Passengers">
              <Input name="passengers" type="number" min={1} max={60} inputMode="numeric" />
            </Field>
            <Field label="Expected start">
              <Input name="expected_start" type="date" />
            </Field>
            <Field label="Expected end">
              <Input name="expected_end" type="date" />
            </Field>
            <Field label="Trip summary" className="sm:col-span-2" hint="One line, e.g. 10 days, culture and beaches, 2 adults">
              <Input name="trip_summary" />
            </Field>
            <Field label="First message from the guest" className="sm:col-span-2">
              <Textarea name="first_message" rows={4} placeholder="Paste the guest's WhatsApp message here" />
            </Field>
            <Field label="Internal notes about the guest" className="sm:col-span-2">
              <Textarea name="notes" rows={2} />
            </Field>
          </div>
        </ActionForm>
      </Card>
    </div>
  )
}
