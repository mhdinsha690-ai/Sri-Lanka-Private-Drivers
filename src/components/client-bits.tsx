'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Check } from 'lucide-react'
import { buttonClass } from '@/components/ui'

export function CopyButton({
  text,
  label = 'Copy',
  variant = 'secondary',
  size = 'sm',
  onCopied,
}: {
  text: string
  label?: ReactNode
  variant?: 'primary' | 'gold' | 'secondary' | 'ghost'
  size?: 'sm' | 'md'
  onCopied?: () => void
}) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={buttonClass(variant, size)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
        } catch {
          const ta = document.createElement('textarea')
          ta.value = text
          document.body.appendChild(ta)
          ta.select()
          document.execCommand('copy')
          ta.remove()
        }
        setDone(true)
        onCopied?.()
        setTimeout(() => setDone(false), 1800)
      }}
    >
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
      {done ? 'Copied' : label}
    </button>
  )
}

/** Signs the worker out after a period with no activity. */
export function IdleLogout({ minutes, signOut }: { minutes: number; signOut: () => Promise<void> }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!minutes || minutes <= 0) return
    const reset = () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        void signOut()
      }, minutes * 60_000)
    }
    const events = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click']
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      if (timer.current) clearTimeout(timer.current)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [minutes, signOut])
  return null
}

/** Auto-refreshes the page every N seconds (dashboards). */
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter()
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000)
    return () => clearInterval(id)
  }, [router, seconds])
  return null
}

/** Select that navigates on change (filters). */
export function NavSelect({ options, value, param, baseHref, className }: { options: { value: string; label: string }[]; value: string; param: string; baseHref: string; className?: string }) {
  const router = useRouter()
  return (
    <select
      className={className ?? 'input w-auto'}
      value={value}
      onChange={(e) => {
        const url = new URL(baseHref, window.location.origin)
        if (e.target.value) url.searchParams.set(param, e.target.value)
        else url.searchParams.delete(param)
        router.push(url.pathname + url.search)
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/** Opens a link in a new tab after running a server action (e.g. log "sent" then open WhatsApp). */
export function ActionThenOpen({
  action,
  href,
  children,
  variant = 'gold',
  size = 'md',
}: {
  action: () => Promise<unknown>
  href: string
  children: ReactNode
  variant?: 'primary' | 'gold' | 'secondary'
  size?: 'sm' | 'md'
}) {
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  return (
    <button
      type="button"
      disabled={busy}
      className={buttonClass(variant, size)}
      onClick={async () => {
        // Open first (inside the click) so pop-up blockers allow it.
        const win = window.open(href, '_blank')
        if (win) win.opener = null
        setBusy(true)
        try {
          await action()
          router.refresh()
        } finally {
          setBusy(false)
          if (!win) window.location.href = href
        }
      }}
    >
      {children}
    </button>
  )
}
