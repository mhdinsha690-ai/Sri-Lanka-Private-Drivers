import Link from 'next/link'
import { requirePermission, can } from '@/lib/auth'
import { ADMIN_AREA_PERMS } from '@/lib/auth'
import { ADMIN_MODULES } from '@/lib/constants'
import { PageHeader } from '@/components/ui'
import { NavIcon } from '@/components/icons'

export const metadata = { title: 'Admin' }

export default async function AdminPage() {
  const worker = await requirePermission(ADMIN_AREA_PERMS)
  const modules = ADMIN_MODULES.filter((m) => can(worker, m.perm))
  return (
    <div>
      <PageHeader title="Admin" subtitle="Everything that is a list is managed here, not hard-coded." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((m) => (
          <Link key={m.href} href={m.href} className="card flex gap-4 p-4 transition hover:ring-2 hover:ring-gold">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-navy text-gold">
              <NavIcon name={m.icon} className="size-5" />
            </span>
            <span>
              <span className="block font-semibold">{m.label}</span>
              <span className="block text-sm text-gray-600">{m.description}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
