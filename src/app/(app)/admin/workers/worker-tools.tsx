'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { UserPlus } from 'lucide-react'
import { buttonClass, cn } from '@/components/ui'

type Role = { id: string; name: string }

function tempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint32Array(10)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

async function call(url: string, method: string, body: unknown): Promise<string | null> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (res.ok) return null
  const j = (await res.json().catch(() => ({}))) as { error?: string }
  return j.error ?? `Request failed (${res.status})`
}

function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl bg-white p-0 text-navy shadow-2xl">
      <div className="gold-line flex items-center justify-between bg-navy px-5 py-3 text-white">
        <h3 className="font-semibold text-white">{title}</h3>
        <button type="button" className="p-1 text-white/80 hover:text-white" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="max-h-[75dvh] overflow-y-auto p-5">{children}</div>
    </dialog>
  )
}

/** Admin creates a worker: username + temporary password. The worker must change it on first login. */
export function CreateWorker({ roles, drivers }: { roles: Role[]; drivers: { id: string; full_name: string }[] }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ username: string; password: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState('')
  const router = useRouter()
  const driverRole = roles.find((r) => r.name.toLowerCase() === 'driver')
  const [roleId, setRoleId] = useState('')

  return (
    <>
      <button
        type="button"
        className={buttonClass('gold')}
        onClick={() => {
          setError(null)
          setDone(null)
          setPw(tempPassword())
          setOpen(true)
        }}
      >
        <UserPlus className="size-4" /> Add worker
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add worker">
        {done ? (
          <div className="space-y-3">
            <p className="text-sm">Give these to the worker. They must choose their own password when they first log in.</p>
            <div className="rounded-lg bg-gold-light p-4 font-mono text-sm ring-1 ring-gold">
              Username: <strong>{done.username}</strong>
              <br />
              Temporary password: <strong>{done.password}</strong>
            </div>
            <p className="text-xs text-gray-600">This password is shown only once.</p>
            <button type="button" className={buttonClass('primary')} onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault()
              const fd = new FormData(e.currentTarget)
              const body = Object.fromEntries(fd.entries())
              setBusy(true)
              setError(null)
              const err = await call('/api/admin/workers', 'POST', body)
              setBusy(false)
              if (err) setError(err)
              else {
                setDone({ username: String(body.username).trim().toLowerCase(), password: String(body.password) })
                router.refresh()
              }
            }}
          >
            <label className="block">
              <span className="label">Full name *</span>
              <input className="input" name="full_name" required />
            </label>
            <label className="block">
              <span className="label">Username *</span>
              <input className="input" name="username" required pattern="[a-zA-Z0-9._]{3,32}" autoCapitalize="none" autoComplete="off" placeholder="e.g. nimal" />
              <span className="hint block">3–32 characters: letters, numbers, dot or underscore. Used to log in.</span>
            </label>
            <label className="block">
              <span className="label">Temporary password *</span>
              <input className="input font-mono" name="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Role *</span>
              <select className="input" name="role_id" required value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                <option value="" disabled>
                  Choose…
                </option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {driverRole && roleId === driverRole.id && drivers.length > 0 && (
              <label className="block">
                <span className="label">Link to driver profile</span>
                <select className="input" name="driver_id" defaultValue="">
                  <option value="">None</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                    </option>
                  ))}
                </select>
                <span className="hint block">The driver then sees their tours in the app.</span>
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label">Phone</span>
                <input className="input" name="phone" type="tel" />
              </label>
              <label className="block">
                <span className="label">Email</span>
                <input className="input" name="email" type="email" />
              </label>
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass('secondary')} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={buttonClass('primary')}>
                {busy ? 'Creating…' : 'Create login'}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  )
}

export function WorkerActions({
  worker,
  roles,
  isSelf,
}: {
  worker: { id: string; full_name: string; username: string; is_active: boolean; role_id: string; phone: string | null; email: string | null }
  roles: Role[]
  isSelf: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState<null | 'edit' | 'reset'>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [newPw, setNewPw] = useState<string | null>(null)

  async function patch(body: Record<string, unknown>, after?: () => void) {
    setBusy(true)
    setError(null)
    const err = await call(`/api/admin/workers/${worker.id}`, 'PATCH', body)
    setBusy(false)
    if (err) {
      setError(err)
      if (!open) window.alert(err)
      return
    }
    after?.()
    router.refresh()
  }

  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setOpen('edit')}>
        Edit
      </button>
      <button
        type="button"
        className={buttonClass('secondary', 'sm')}
        onClick={() => {
          setNewPw(tempPassword())
          setError(null)
          setOpen('reset')
        }}
      >
        Reset password
      </button>
      {!isSelf && (
        <button
          type="button"
          disabled={busy}
          className={buttonClass(worker.is_active ? 'danger' : 'primary', 'sm')}
          onClick={() => {
            if (worker.is_active && !window.confirm(`Disable ${worker.full_name}? They will be logged out and cannot log in. Their history stays.`)) return
            void patch({ action: 'set_active', active: !worker.is_active })
          }}
        >
          {worker.is_active ? 'Disable' : 'Enable'}
        </button>
      )}

      <Dialog open={open === 'edit'} onClose={() => setOpen(null)} title={`Edit ${worker.full_name}`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = Object.fromEntries(new FormData(e.currentTarget).entries())
            void patch({ action: 'update', ...fd }, () => setOpen(null))
          }}
        >
          <label className="block">
            <span className="label">Full name</span>
            <input className="input" name="full_name" defaultValue={worker.full_name} required />
          </label>
          <label className="block">
            <span className="label">Role</span>
            <select className={cn('input')} name="role_id" defaultValue={worker.role_id} disabled={isSelf}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {isSelf && <span className="hint block">You cannot change your own role.</span>}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Phone</span>
              <input className="input" name="phone" defaultValue={worker.phone ?? ''} />
            </label>
            <label className="block">
              <span className="label">Email</span>
              <input className="input" name="email" type="email" defaultValue={worker.email ?? ''} />
            </label>
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={busy} className={buttonClass('primary')}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog open={open === 'reset'} onClose={() => setOpen(null)} title={`Reset password · ${worker.username}`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void patch({ action: 'reset_password', password: newPw }, () => {
              window.alert(`Temporary password for ${worker.username}: ${newPw}\n\nThey must change it when they log in.`)
              setOpen(null)
            })
          }}
        >
          <label className="block">
            <span className="label">New temporary password</span>
            <input className="input font-mono" minLength={8} required value={newPw ?? ''} onChange={(e) => setNewPw(e.target.value)} />
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className={buttonClass('primary')}>
              {busy ? 'Saving…' : 'Set temporary password'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
