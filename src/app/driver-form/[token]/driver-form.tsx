'use client'

import { useActionState } from 'react'
import { SubmitButton } from '@/components/forms'
import { ImageUpload } from '@/components/upload'
import { submitDriverForm } from '@/lib/actions/public'

export function DriverSignupForm({ token, vehicleTypes, languages }: { token: string; vehicleTypes: { id: string; name: string; seat_capacity: number }[]; languages: string[] }) {
  const [state, action] = useActionState(submitDriverForm, {})
  if (state.ok) {
    return (
      <div className="card p-8 text-center">
        <h2 className="font-display text-2xl font-bold">Thank you!</h2>
        <p className="mt-2 text-sm text-gray-600">{state.message}</p>
      </div>
    )
  }
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <section className="card space-y-4 p-5">
        <h2 className="font-display text-xl font-bold">About you</h2>
        <ImageUpload name="photo_key" folder="drivers" inviteToken={token} label="Your photo" round />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="label">Full name *</span>
            <input className="input" name="full_name" required autoComplete="name" />
          </label>
          <label className="block">
            <span className="label">Phone *</span>
            <input className="input" name="phone" type="tel" required autoComplete="tel" />
          </label>
          <label className="block">
            <span className="label">WhatsApp</span>
            <input className="input" name="whatsapp" type="tel" />
          </label>
          <label className="block">
            <span className="label">Email</span>
            <input className="input" name="email" type="email" autoComplete="email" />
          </label>
          <label className="block">
            <span className="label">SLTDA licence number</span>
            <input className="input" name="sltda_license_no" />
          </label>
        </div>
        <fieldset>
          <legend className="label">Languages you speak</legend>
          <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
            {languages.map((l) => (
              <label key={l} className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" name="languages" value={l} defaultChecked={l === 'English'} className="size-5 accent-navy" />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="font-display text-xl font-bold">Your vehicle</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Vehicle type</span>
            <select className="input" name="vehicle_type_id" defaultValue="">
              <option value="">I don't have a vehicle</option>
              {vehicleTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.seat_capacity} seats)
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Model</span>
            <input className="input" name="model" placeholder="Toyota Prius" />
          </label>
          <label className="block">
            <span className="label">Plate number</span>
            <input className="input uppercase" name="plate_number" />
          </label>
          <label className="block">
            <span className="label">Colour</span>
            <input className="input" name="colour" />
          </label>
          <label className="block">
            <span className="label">Year</span>
            <input className="input" name="year" type="number" min={1980} max={2100} />
          </label>
          <label className="block">
            <span className="label">Seats</span>
            <input className="input" name="seats" type="number" min={1} max={60} />
          </label>
        </div>
        <ImageUpload name="vehicle_photo_key" folder="vehicles" inviteToken={token} label="Vehicle photo" />
      </section>

      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <SubmitButton variant="gold" pendingText="Sending…" className="w-full">
        Send my details
      </SubmitButton>
      <p className="text-center text-xs text-gray-600">Your details are reviewed by our team before anything goes live.</p>
    </form>
  )
}
