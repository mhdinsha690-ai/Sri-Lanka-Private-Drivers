import Link from 'next/link'
import { Bell } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireWorker } from '@/lib/auth'
import { Card, EmptyState, PageHeader, cn } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { markNotificationRead } from '@/lib/actions/misc'
import { formatDateTime } from '@/lib/format'

export const metadata = { title: 'Notifications' }

export default async function NotificationsPage() {
  const worker = await requireWorker()
  const supabase = await createClient()
  const { data } = await supabase.from('notifications').select('id, title, body, link, is_read, created_at').eq('worker_id', worker.id).order('created_at', { ascending: false }).limit(200)
  const items = (data ?? []) as { id: string; title: string; body: string | null; link: string | null; is_read: boolean; created_at: string }[]
  const unread = items.filter((n) => !n.is_read).length

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Notifications" actions={unread > 0 && <InlineAction action={markNotificationRead} fields={{}} label="Mark all as read" size="md" />} />
      <Card>
        {items.length === 0 ? (
          <EmptyState title="No notifications" icon={<Bell className="size-7" />} />
        ) : (
          <ul className="divide-y divide-gray-300/60">
            {items.map((n) => {
              const inner = (
                <>
                  <p className={cn('text-sm', !n.is_read && 'font-semibold')}>{n.title}</p>
                  {n.body && <p className="text-sm text-gray-600">{n.body}</p>}
                  <p className="text-xs text-gray-600">{formatDateTime(n.created_at)}</p>
                </>
              )
              return (
                <li key={n.id} className={cn('flex items-start justify-between gap-3 px-4 py-3 sm:px-5', !n.is_read && 'bg-gold-light/40')}>
                  {n.link ? (
                    <Link href={n.link} className="min-w-0 flex-1">
                      {inner}
                    </Link>
                  ) : (
                    <div className="min-w-0 flex-1">{inner}</div>
                  )}
                  {!n.is_read && <InlineAction action={markNotificationRead} fields={{ id: n.id }} label="Read" variant="ghost" />}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
