import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getWorker } from '@/lib/auth'
import { changePassword, signOut } from '@/lib/actions/auth'
import { ActionForm } from '@/components/forms'

export const metadata: Metadata = { title: 'Set your password' }

export default async function ChangePasswordPage() {
  const worker = await getWorker()
  if (!worker) redirect('/login')
  return (
    <main className="flex min-h-dvh flex-col bg-navy">
      <div className="h-1 bg-gold" />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 text-center">
            <h1 className="font-display text-3xl font-bold text-white">Welcome, {worker.full_name.split(' ')[0]}</h1>
            <p className="mt-2 text-sm text-white/70">
              {worker.must_change_password ? 'Please choose your own password before you continue.' : 'Choose a new password.'}
            </p>
          </div>
          <div className="card p-6">
            <ActionForm action={changePassword} submitLabel="Save password">
              <label className="block">
                <span className="label">New password</span>
                <input className="input" type="password" name="password" minLength={8} autoComplete="new-password" required />
                <span className="hint block">At least 8 characters.</span>
              </label>
              <label className="block">
                <span className="label">Repeat new password</span>
                <input className="input" type="password" name="confirm" minLength={8} autoComplete="new-password" required />
              </label>
            </ActionForm>
          </div>
          <form action={signOut} className="mt-4 text-center">
            <button className="text-sm text-white/60 underline hover:text-white">Log out</button>
          </form>
        </div>
      </div>
    </main>
  )
}
