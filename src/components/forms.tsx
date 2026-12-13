'use client'

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { buttonClass, cn } from '@/components/ui'
import type { ActionState } from '@/lib/types'

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>

export function SubmitButton({
  children,
  variant = 'primary',
  size = 'md',
  className,
  pendingText,
  confirm,
  name,
  value,
}: {
  children: ReactNode
  variant?: 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  className?: string
  pendingText?: string
  confirm?: string
  name?: string
  value?: string
}) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={buttonClass(variant, size, className)}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
    >
      {pending ? (
        <>
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {pendingText ?? 'Saving…'}
        </>
      ) : (
        children
      )}
    </button>
  )
}

function Message({ state }: { state: ActionState }) {
  if (state.error) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
  if (state.ok && state.message) return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.message}</p>
  return null
}

/** A form bound to a server action that returns ActionState; shows errors and success inline. */
export function ActionForm({
  action,
  children,
  className,
  submitLabel,
  submitVariant = 'primary',
  resetOnSuccess = false,
  hideSubmit = false,
}: {
  action: Action
  children: ReactNode
  className?: string
  submitLabel?: string
  submitVariant?: 'primary' | 'gold' | 'secondary' | 'danger'
  resetOnSuccess?: boolean
  hideSubmit?: boolean
}) {
  const [state, formAction] = useActionState(action, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset()
  }, [state, resetOnSuccess])
  return (
    <form ref={ref} action={formAction} className={cn('space-y-4', className)}>
      {children}
      <Message state={state} />
      {!hideSubmit && <SubmitButton variant={submitVariant}>{submitLabel ?? 'Save'}</SubmitButton>}
    </form>
  )
}

/** A button that opens a dialog containing a server-action form. Closes on success. */
export function DialogForm({
  trigger,
  triggerVariant = 'secondary',
  triggerSize = 'md',
  triggerClassName,
  title,
  description,
  action,
  children,
  submitLabel = 'Save',
  submitVariant = 'primary',
  wide = false,
}: {
  trigger: ReactNode
  triggerVariant?: 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger'
  triggerSize?: 'sm' | 'md'
  triggerClassName?: string
  title: string
  description?: ReactNode
  action: Action
  children: ReactNode
  submitLabel?: string
  submitVariant?: 'primary' | 'gold' | 'secondary' | 'danger'
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [state, formAction] = useActionState(action, {})
  const [openCount, setOpenCount] = useState(0)

  useEffect(() => {
    if (state.ok) {
      ref.current?.close()
      formRef.current?.reset()
    }
  }, [state])

  return (
    <>
      <button
        type="button"
        className={buttonClass(triggerVariant, triggerSize, triggerClassName)}
        onClick={() => {
          setOpenCount((n) => n + 1)
          ref.current?.showModal()
        }}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        className={cn(
          'm-auto w-[calc(100%-1.5rem)] rounded-2xl bg-white p-0 text-navy shadow-2xl',
          wide ? 'max-w-2xl' : 'max-w-lg',
        )}
        onClick={(e) => {
          if (e.target === ref.current) ref.current?.close()
        }}
      >
        <div className="gold-line flex items-center justify-between bg-navy px-5 py-3 text-white">
          <h3 className="font-semibold text-white">{title}</h3>
          <button type="button" className="rounded p-1 text-white/80 hover:text-white" onClick={() => ref.current?.close()} aria-label="Close">
            ✕
          </button>
        </div>
        <form key={openCount} ref={formRef} action={formAction} className="max-h-[75dvh] space-y-4 overflow-y-auto p-5">
          {description && <div className="text-sm text-gray-600">{description}</div>}
          {children}
          {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={buttonClass('secondary')} onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <SubmitButton variant={submitVariant}>{submitLabel}</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  )
}

/** Small one-click form (e.g. "Mark done") that shows errors in an alert. */
export function InlineAction({
  action,
  fields,
  label,
  variant = 'secondary',
  size = 'sm',
  confirm,
  className,
}: {
  action: Action
  fields: Record<string, string>
  label: ReactNode
  variant?: 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  confirm?: string
  className?: string
}) {
  const [state, formAction] = useActionState(action, {})
  useEffect(() => {
    if (state.error) window.alert(state.error)
  }, [state])
  return (
    <form action={formAction} className={cn('inline', className)}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} size={size} confirm={confirm} pendingText="…">
        {label}
      </SubmitButton>
    </form>
  )
}
