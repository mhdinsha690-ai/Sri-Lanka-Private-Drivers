import { KeyRound } from 'lucide-react'
import { requireWorker } from '@/lib/auth'
import { fileUrl } from '@/lib/b2'
import { Card, Field, Input, KeyValue, LinkButton, PageHeader } from '@/components/ui'
import { ActionForm } from '@/components/forms'
import { ImageUpload } from '@/components/upload'
import { updateProfile } from '@/lib/actions/auth'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'My profile' }

export default async function ProfilePage() {
  const worker = await requireWorker()
  const photoUrl = await fileUrl(worker.photo_key)
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader
        title="My profile"
        actions={
          <LinkButton href="/change-password" variant="secondary">
            <KeyRound className="size-4" /> Change password
          </LinkButton>
        }
      />
      <Card className="p-4 sm:p-6">
        <div className="mb-5">
          <KeyValue
            items={[
              ['Username', worker.username],
              ['Role', worker.role.name],
              ['Last login', worker.last_login_at ? formatDateTime(worker.last_login_at) : null],
            ]}
          />
        </div>
        <ActionForm action={updateProfile}>
          <ImageUpload name="photo_key" folder="workers" defaultKey={worker.photo_key} defaultUrl={photoUrl} label="Photo" round />
          <Field label="Full name">
            <Input name="full_name" required defaultValue={worker.full_name} />
          </Field>
          <Field label="Phone">
            <Input name="phone" type="tel" defaultValue={worker.phone ?? ''} />
          </Field>
          <Field label="Email" hint="Optional. Login uses your username, not this email.">
            <Input name="email" type="email" defaultValue={worker.email ?? ''} />
          </Field>
        </ActionForm>
        <p className="mt-4 text-xs text-gray-600">Your username and role can only be changed by an admin.</p>
      </Card>
    </div>
  )
}
