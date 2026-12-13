'use client'

import { useActionState, useEffect, useRef } from 'react'
import { SubmitButton } from '@/components/forms'
import { guestRequestChange } from '@/lib/actions/public'

export function ChangeRequestForm({ token, items }: { token: string; items: { id: string; label: string }[] }) {
  const [state, action] = useActionState(guestRequestChange, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.ok) ref.current?.reset()
  }, [state])
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="label">Which stop? (optional)</span>
        <select className="input" name="item_id" defaultValue="">
          <option value="">The whole tour</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">What would you like to change?</span>
        <textarea className="input min-h-24" name="message" required maxLength={2000} />
      </label>
      <label className="block">
        <span className="label">Your name</span>
        <input className="input" name="guest_name" autoComplete="name" />
      </label>
      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>}
      <SubmitButton pendingText="Sending…">Send request</SubmitButton>
    </form>
  )
}
