import Link from 'next/link'
import { requireWorker, getUserId, can, canAny, ADMIN_AREA_PERMS } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { NAV_ITEMS } from '@/lib/constants'
import { IDLE_MINUTES } from '@/lib/env'
import { signOut } from '@/lib/actions/auth'
import { markNotificationRead } from '@/lib/actions/misc'
import { SideNav, BottomNav, NotificationBell, UserMenu, type ShellNavItem, type ShellNotification } from '@/components/shell'
import { IdleLogout } from '@/components/client-bits'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const userId = (await getUserId()) ?? ''
  // Worker, permissions and notifications load together in one round trip.
  const [worker, { data: notes }, { count: unread }] = await Promise.all([
    requireWorker(),
    supabase.from('notifications').select('id, title, body, link, is_read, created_at').eq('worker_id', userId).order('created_at', { ascending: false }).limit(8),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('worker_id', userId).eq('is_read', false),
  ])

  const items: ShellNavItem[] = NAV_ITEMS.filter((it) => {
    if (it.driver) return Boolean(worker.driverId)
    if (it.adminArea) return canAny(worker, ADMIN_AREA_PERMS)
    return !it.perm || can(worker, it.perm)
  }).map(({ href, label, icon }) => ({ href, label, icon }))

  return (
    <div className="min-h-dvh lg:flex">
      <IdleLogout minutes={IDLE_MINUTES} signOut={signOut} />
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-navy lg:flex">
        <Link href="/dashboard" className="block px-6 pt-6 pb-5">
          <p className="text-[10px] font-semibold tracking-[0.25em] text-gold uppercase">Euro Asia</p>
          <p className="font-display text-xl font-bold text-white">Travel Ops</p>
          <div className="mt-3 h-0.5 w-10 bg-gold" />
        </Link>
        <SideNav items={items} />
        <div className="mt-auto px-6 py-5 text-xs text-white/40">Sri Lanka Private Driver</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-gray-300/70 bg-white/95 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/dashboard" className="lg:hidden">
              <span className="font-display text-lg font-bold">Euro Asia</span>
            </Link>
            <div className="hidden text-sm text-gray-600 lg:block">{worker.role.name}</div>
            <div className="flex items-center gap-1">
              <NotificationBell items={(notes ?? []) as ShellNotification[]} unread={unread ?? 0} markRead={markNotificationRead} />
              <UserMenu name={worker.full_name} role={worker.role.name} signOut={signOut} />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:pb-10">{children}</main>
      </div>

      <BottomNav items={items} more={[{ href: '/notifications', label: 'Alerts', icon: 'reminders' }]} />
    </div>
  )
}
