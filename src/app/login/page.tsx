import type { Metadata } from 'next'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Log in' }

// Only shown when the app runs through `npm run demo`.
const DEMO_LOGINS = [
  ['inshaf', 'Inshaf@123', 'Admin'],
  ['nimali', 'demo1234', 'Booking staff'],
  ['ruwan', 'demo1234', 'Operations'],
  ['dilani', 'demo1234', 'Accountant'],
  ['kamal', 'demo1234', 'Driver'],
]

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  return (
    <main className="flex min-h-dvh flex-col bg-navy">
      <div className="h-1 bg-gold" />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <p className="text-xs font-semibold tracking-[0.25em] text-gold uppercase">Euro Asia | Sri Lanka Private Driver</p>
            <h1 className="mt-3 font-display text-3xl font-bold text-white">Travel Operations</h1>
            <p className="mt-2 text-sm text-white/70">Log in with your username and password.</p>
          </div>
          <div className="card p-6">
            <LoginForm next={next ?? ''} />
          </div>
          <p className="mt-6 text-center text-xs text-white/50">Forgot your password? Ask Admin to reset it.</p>
          {process.env.NEXT_PUBLIC_DEMO_MODE === '1' ? (
            <div className="mt-6 rounded-lg border border-gold/40 bg-white/5 p-4 text-xs text-white/80">
              <p className="mb-2 font-semibold text-gold">Demo mode: sample data on this computer</p>
              <table className="w-full">
                <tbody>
                  {DEMO_LOGINS.map(([user, pw, role]) => (
                    <tr key={user}>
                      <td className="py-0.5 font-mono text-white">{user}</td>
                      <td className="py-0.5 font-mono">{pw}</td>
                      <td className="py-0.5 text-right text-white/60">{role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  )
}
