'use client'

import { useActionState, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { CircleCheck, MessageSquare, X } from 'lucide-react'
import { buttonClass, cn } from '@/components/ui'
import { SubmitButton } from '@/components/forms'
import { guestAccept, guestAsk, guestDecline, markQuotationViewed } from '@/lib/actions/public'
import type { ActionState } from '@/lib/types'

/** Counts a view once per browser session. */
export function ViewTracker({ token }: { token: string }) {
  useEffect(() => {
    const key = `viewed:${token}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      // private mode: count anyway
    }
    void markQuotationViewed(token)
  }, [token])
  return null
}

type Panel = 'accept' | 'ask' | 'decline' | null

export function GuestActions({ token, guestName }: { token: string; guestName: string }) {
  const [panel, setPanel] = useState<Panel>(null)
  return (
    <div className="card space-y-4 p-5">
      <h2 className="font-display text-xl font-bold">What would you like to do?</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" className={buttonClass(panel === 'accept' ? 'primary' : 'gold', 'md', 'w-full')} onClick={() => setPanel('accept')}>
          <CircleCheck className="size-5" /> Accept
        </button>
        <button type="button" className={buttonClass('secondary', 'md', 'w-full')} onClick={() => setPanel('ask')}>
          <MessageSquare className="size-5" /> Ask a question
        </button>
        <button type="button" className={buttonClass('ghost', 'md', 'w-full')} onClick={() => setPanel('decline')}>
          <X className="size-5" /> Not for me
        </button>
      </div>
      {panel === 'accept' && (
        <GuestForm action={guestAccept} submit="Accept this quotation" variant="gold">
          <input type="hidden" name="token" value={token} />
          <label className="block">
            <span className="label">Type your full name to confirm</span>
            <input className="input" name="guest_name" required defaultValue={guestName} autoComplete="name" />
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" required className="mt-1 size-5 accent-navy" />
            <span>I accept the itinerary, the price and the terms shown on this page.</span>
          </label>
        </GuestForm>
      )}
      {panel === 'ask' && (
        <GuestForm action={guestAsk} submit="Send question" reset>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="guest_name" value={guestName} />
          <label className="block">
            <span className="label">Your question or change request</span>
            <textarea className="input min-h-28" name="message" required maxLength={2000} placeholder="e.g. Can we add one more night in Ella?" />
          </label>
        </GuestForm>
      )}
      {panel === 'decline' && (
        <GuestForm action={guestDecline} submit="Send" variant="secondary">
          <input type="hidden" name="token" value={token} />
          <label className="block">
            <span className="label">Could you tell us why? (optional)</span>
            <textarea className="input min-h-20" name="reason" maxLength={1000} />
          </label>
        </GuestForm>
      )}
    </div>
  )
}

function GuestForm({
  action,
  children,
  submit,
  variant = 'primary',
  reset = false,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  children: ReactNode
  submit: string
  variant?: 'primary' | 'gold' | 'secondary'
  reset?: boolean
}) {
  const [state, formAction] = useActionState(action, {})
  const router = useRouter()
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])
  if (state.ok && !reset) return <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{state.message}</p>
  return (
    <form action={formAction} className={cn('space-y-3')} key={state.ok ? 'sent' : 'form'}>
      {children}
      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state.ok && state.message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <SubmitButton variant={variant} pendingText="Sending…">
        {submit}
      </SubmitButton>
    </form>
  )
}
