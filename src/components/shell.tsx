'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, useActionState } from 'react'
import { Bell, LogOut, Menu, User, X } from 'lucide-react'
import { NavIcon } from '@/components/icons'
import { cn } from '@/components/ui'
import type { ActionState } from '@/lib/types'

export type ShellNavItem = { href: string; label: string; icon: string }
export type ShellNotification = { id: string; title: string; body: string | null; link: string | null; is_read: boolean; created_at: string }

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function SideNav({ items }: { items: ShellNavItem[] }) {
  const pathname = usePathname()
  return (
    <nav className="flex flex-col gap-1 px-3">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          className={cn(
            'flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors',
            isActive(pathname, it.href) ? 'bg-navy-light text-white shadow-[inset_3px_0_0_var(--color-gold)]' : 'text-white/70 hover:bg-navy-light/60 hover:text-white',
          )}
        >
          <NavIcon name={it.icon} className={cn('size-5', isActive(pathname, it.href) && 'text-gold')} />
          {it.label}
        </Link>
      ))}
    </nav>
  )
}

export function BottomNav({ items, more }: { items: ShellNavItem[]; more: ShellNavItem[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  const main = items.slice(0, 4)
  const rest = [...items.slice(4), ...more]
  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-gold bg-navy pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${main.length + (rest.length ? 1 : 0)}, minmax(0, 1fr))` }}>
          {main.map((it) => (
            <Link key={it.href} href={it.href} className={cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive(pathname, it.href) ? 'text-gold' : 'text-white/70')}>
              <NavIcon name={it.icon} className="size-5" />
              {it.label}
            </Link>
          ))}
          {rest.length > 0 && (
            <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-white/70">
              <Menu className="size-5" />
              More
            </button>
          )}
        </div>
      </nav>
      {open && (
        <div className="fixed inset-0 z-50 bg-navy/50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold">Menu</p>
              <button type="button" onClick={() => setOpen(false)} className="rounded p-2" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {rest.map((it) => (
                <Link key={it.href} href={it.href} className={cn('flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl text-center text-xs font-medium ring-1 ring-gray-300', isActive(pathname, it.href) ? 'bg-gold-light' : 'bg-gray-50')}>
                  <NavIcon name={it.icon} className="size-5 text-navy" />
                  {it.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export function NotificationBell({
  items,
  unread,
  markRead,
}: {
  items: ShellNotification[]
  unread: number
  markRead: (prev: ActionState, fd: FormData) => Promise<ActionState>
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  const [, markAll, pending] = useActionState(markRead, {})
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="relative flex size-11 items-center justify-center rounded-full text-navy hover:bg-gray-50" aria-label={`Notifications (${unread} unread)`}>
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute top-1.5 right-1.5 flex min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[11px] font-bold text-navy ring-2 ring-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-gray-300">
          <div className="flex items-center justify-between bg-navy px-4 py-2.5 text-white">
            <p className="text-sm font-semibold text-white">Notifications</p>
            {unread > 0 && (
              <form action={markAll}>
                <button className="text-xs text-gold hover:underline" disabled={pending}>
                  Mark all read
                </button>
              </form>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-gray-300/60 overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-gray-600">Nothing new.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <Link href={n.link ?? '/notifications'} className={cn('block px-4 py-3 text-sm hover:bg-gray-50', !n.is_read && 'bg-gold-light/40')}>
                  <p className="font-medium">{n.title}</p>
                  {n.body && <p className="line-clamp-2 text-xs text-gray-600">{n.body}</p>}
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/notifications" className="block border-t border-gray-300/60 px-4 py-2.5 text-center text-sm font-medium text-navy hover:bg-gray-50">
            See all
          </Link>
        </div>
      )}
    </div>
  )
}

export function UserMenu({ name, role, signOut }: { name: string; role: string; signOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-h-11 items-center gap-2 rounded-full py-1 pr-3 pl-1 hover:bg-gray-50">
        <span className="flex size-9 items-center justify-center rounded-full bg-navy text-sm font-semibold text-gold">{name.slice(0, 1).toUpperCase()}</span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-semibold">{name}</span>
          <span className="block text-xs text-gray-600">{role}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-gray-300">
          <Link href="/profile" className="flex min-h-11 items-center gap-2 px-4 text-sm hover:bg-gray-50" onClick={() => setOpen(false)}>
            <User className="size-4" /> My profile
          </Link>
          <form action={signOut}>
            <button className="flex min-h-11 w-full items-center gap-2 px-4 text-sm text-red-700 hover:bg-red-50">
              <LogOut className="size-4" /> Log out
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
