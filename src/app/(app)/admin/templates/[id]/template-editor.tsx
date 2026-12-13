'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { buttonClass } from '@/components/ui'
import { RouteMap } from '@/components/maps'
import { kmPerDay } from '@/lib/geo'
import { saveTemplate } from '@/lib/actions/admin'

type Place = { id: string; name: string; district: string | null; lat: number; lng: number }
type Stop = { key: string; day_number: number; place_id: string; note: string }

let n = 0
const k = () => `t${++n}`

export function TemplateEditor({
  init,
  places,
}: {
  init: { id: string | null; name: string; description: string; is_active: boolean; stops: { day_number: number; place_id: string; note: string | null }[] }
  places: Place[]
}) {
  const [name, setName] = useState(init.name)
  const [description, setDescription] = useState(init.description)
  const [active, setActive] = useState(init.is_active)
  const [stops, setStops] = useState<Stop[]>(init.stops.map((s) => ({ key: k(), day_number: s.day_number, place_id: s.place_id, note: s.note ?? '' })))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, start] = useTransition()
  const router = useRouter()
  const byId = useMemo(() => Object.fromEntries(places.map((p) => [p.id, p])), [places])
  const days = Math.max(1, ...stops.map((s) => s.day_number))
  const sorted = (list: Stop[]) => [...list].map((s, i) => ({ s, i })).sort((a, b) => a.s.day_number - b.s.day_number || a.i - b.i).map((x) => x.s)

  const km = kmPerDay(stops.map((s) => ({ day_number: s.day_number, lat: byId[s.place_id]?.lat ?? null, lng: byId[s.place_id]?.lng ?? null })))

  function move(key: string, dir: -1 | 1) {
    setStops((cur) => {
      const i = cur.findIndex((s) => s.key === key)
      const j = i + dir
      if (j < 0 || j >= cur.length) return cur
      const next = [...cur]
      if (cur[i]!.day_number !== cur[j]!.day_number) {
        next[i] = { ...cur[i]!, day_number: cur[j]!.day_number }
        return sorted(next)
      }
      ;[next[i], next[j]] = [next[j]!, next[i]!]
      return next
    })
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
      <div className="space-y-4">
        <div className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
          <label className="block sm:col-span-2">
            <span className="label">Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cultural Triangle 5 days" />
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Description</span>
            <textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5 accent-navy" checked={active} onChange={(e) => setActive(e.target.checked)} /> Show in the quotation builder
          </label>
        </div>

        {Array.from({ length: days + 1 }, (_, i) => i + 1).map((day) => {
          const list = stops.filter((s) => s.day_number === day)
          if (day === days + 1 && list.length === 0) {
            return (
              <AddStop key={day} label={`Add Day ${day}`} places={places} onAdd={(pid) => setStops((c) => sorted([...c, { key: k(), day_number: day, place_id: pid, note: '' }]))} />
            )
          }
          return (
            <section key={day} className="card">
              <header className="flex justify-between border-b border-gray-300/60 px-4 py-2.5">
                <h3 className="font-semibold">Day {day}</h3>
                <span className="text-xs text-gray-600">≈ {km.find((x) => x.day === day)?.km ?? 0} km</span>
              </header>
              <ul className="divide-y divide-gray-300/60">
                {list.map((s) => (
                  <li key={s.key} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="min-w-0 flex-1 font-medium">{byId[s.place_id]?.name ?? 'Unknown place'}</span>
                    <input className="input max-w-56" placeholder="Note" value={s.note} onChange={(e) => setStops((c) => c.map((x) => (x.key === s.key ? { ...x, note: e.target.value } : x)))} />
                    <button type="button" className="rounded-lg p-2 ring-1 ring-gray-300" aria-label="Up" onClick={() => move(s.key, -1)}>
                      <ArrowUp className="size-4" />
                    </button>
                    <button type="button" className="rounded-lg p-2 ring-1 ring-gray-300" aria-label="Down" onClick={() => move(s.key, 1)}>
                      <ArrowDown className="size-4" />
                    </button>
                    <button type="button" className="rounded-lg p-2 text-red-700 ring-1 ring-red-200" aria-label="Remove" onClick={() => setStops((c) => c.filter((x) => x.key !== s.key))}>
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="border-t border-gray-300/60 p-3">
                <AddStop label="Add place" places={places} onAdd={(pid) => setStops((c) => sorted([...c, { key: k(), day_number: day, place_id: pid, note: '' }]))} />
              </div>
            </section>
          )
        })}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Template saved.</p>}
        <button
          type="button"
          disabled={pending}
          className={buttonClass('primary')}
          onClick={() =>
            start(async () => {
              setError(null)
              setSaved(false)
              const r = await saveTemplate({
                id: init.id,
                name,
                description: description || null,
                is_active: active,
                stops: stops.map((s) => ({ day_number: s.day_number, place_id: s.place_id, note: s.note || null })),
              })
              if (r.error) setError(r.error)
              else {
                setSaved(true)
                if (!init.id && r.id) router.replace(`/admin/templates/${r.id}`)
                else router.refresh()
              }
            })
          }
        >
          {pending ? 'Saving…' : 'Save template'}
        </button>
      </div>
      <div className="lg:sticky lg:top-4 lg:self-start">
        <RouteMap
          height={420}
          points={stops
            .map((s, i) => ({ s, i, p: byId[s.place_id] }))
            .filter((x) => x.p)
            .map((x) => ({ lat: x.p!.lat, lng: x.p!.lng, label: String(x.i + 1), title: x.p!.name, subtitle: `Day ${x.s.day_number}` }))}
        />
      </div>
    </div>
  )
}

function AddStop({ places, onAdd, label }: { places: Place[]; onAdd: (id: string) => void; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <Plus className="size-4 shrink-0 text-gold" />
      <select
        className="input"
        value=""
        onChange={(e) => {
          if (e.target.value) onAdd(e.target.value)
        }}
        aria-label={label}
      >
        <option value="">{label}…</option>
        {places.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.district ? ` · ${p.district}` : ''}
          </option>
        ))}
      </select>
    </div>
  )
}
