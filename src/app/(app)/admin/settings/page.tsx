import { createClient } from '@/lib/supabase/server'
import { requirePermission } from '@/lib/auth'
import { loadSettings } from '@/lib/settings'
import { fileUrl } from '@/lib/b2'
import { Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { ImageUpload } from '@/components/upload'
import { saveSettings } from '@/lib/actions/admin'
import { getRoles } from '@/lib/queries'
import { BRANDS, PIPELINE_STAGES } from '@/lib/constants'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  await requirePermission('settings.edit')
  const supabase = await createClient()
  const [settings, roles] = await Promise.all([loadSettings(supabase), getRoles(supabase)])
  const logos = await Promise.all(BRANDS.map((b) => fileUrl(settings.brands[b.key]?.logo_key)))

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader back={{ href: '/admin', label: 'Admin' }} title="Settings" />
      <ActionForm action={saveSettings} submitLabel="Save settings" submitVariant="gold">
        {BRANDS.map((b, i) => {
          const info = settings.brands[b.key] ?? { name: b.label, short: '' }
          return (
            <Card key={b.key}>
              <CardHeader title={`Brand: ${b.label}`} subtitle="Shown on quotations, PDFs and the tracking page" />
              <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                <Field label="Name">
                  <Input name={`${b.key}.name`} required defaultValue={info.name} />
                </Field>
                <Field label="Short code" hint="Used in tour numbers, e.g. EA-26-1001">
                  <Input name={`${b.key}.short`} required maxLength={4} defaultValue={info.short} className="uppercase" />
                </Field>
                <Field label="Tagline" className="sm:col-span-2">
                  <Input name={`${b.key}.tagline`} defaultValue={info.tagline ?? ''} />
                </Field>
                <Field label="WhatsApp">
                  <Input name={`${b.key}.whatsapp`} defaultValue={info.whatsapp ?? ''} />
                </Field>
                <Field label="Phone">
                  <Input name={`${b.key}.phone`} defaultValue={info.phone ?? ''} />
                </Field>
                <Field label="Email">
                  <Input name={`${b.key}.email`} type="email" defaultValue={info.email ?? ''} />
                </Field>
                <Field label="Website">
                  <Input name={`${b.key}.website`} defaultValue={info.website ?? ''} />
                </Field>
                <div className="sm:col-span-2">
                  <ImageUpload name={`${b.key}.logo_key`} folder="brands" defaultKey={info.logo_key} defaultUrl={logos[i]} label="Logo" />
                </div>
              </div>
            </Card>
          )
        })}

        <Card>
          <CardHeader title="Quotations and tours" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="Currencies" hint="Comma separated, first is the default list order">
              <Input name="currencies" defaultValue={settings.currencies.join(', ')} />
            </Field>
            <Field label="Default currency">
              <Input name="default_currency" defaultValue={settings.default_currency} maxLength={3} className="uppercase" />
            </Field>
            <Field label="Quotation link valid for (days)">
              <Input name="quotation_link_days" type="number" min={1} max={90} defaultValue={settings.quotation_link_days} />
            </Field>
            <Field label="Tracking link works until (days after tour)">
              <Input name="tracking_days_after_tour" type="number" min={0} max={365} defaultValue={settings.tracking_days_after_tour} />
            </Field>
            <Field label="Tour numbers start at" hint="Only used for a new year with no tours yet">
              <Input name="tour_number_start" type="number" min={1} defaultValue={settings.tour_number.start} />
            </Field>
            <Field label="App address" hint="Used in links sent to guests, e.g. https://ops.euroasia.lk">
              <Input name="app_url" type="url" defaultValue={settings.app_url} />
            </Field>
            <Field label="Default complimentary items (one per line)" className="sm:col-span-2">
              <Textarea name="default_complimentary" rows={4} defaultValue={settings.default_complimentary.join('\n')} />
            </Field>
            <Field label="Lead sources" hint="Comma separated" className="sm:col-span-2">
              <Input name="lead_sources" defaultValue={settings.lead_sources.join(', ')} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Who owns each stage" subtitle="When a case enters a stage it moves to this role automatically" />
          <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            {PIPELINE_STAGES.map((s, i) => (
              <Field key={s.key} label={`${i + 1}. ${s.label}`}>
                <Select name={`stage.${s.key}`} defaultValue={settings.stage_owner_roles[s.key] ?? ''}>
                  <option value="">Keep current owner</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.key}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
        </Card>
      </ActionForm>
    </div>
  )
}
