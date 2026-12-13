import Link from 'next/link'
import { Plus, Search, LayoutGrid, List } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { can, requirePermission } from '@/lib/auth'
import { Card, Chip, EmptyState, LinkButton, PageHeader, cn } from '@/components/ui'
import { AutoRefresh } from '@/components/client-bits'
import { StageChip } from '@/components/pipeline'
import { LEAD_SELECT, OPEN_STAGES } from '@/lib/queries'
import { PIPELINE_STAGES, brandLabel, stageLabel } from '@/lib/constants'
import { daysSince, formatDate, formatDateShort, todayLK } from '@/lib/format'
import type { LeadWithRefs } from '@/lib/types'

export const metadata = { title: 'Cases' }

type SP = { view?: string; scope?: string; stage?: string; q?: string }

function cleanSearch(q: string | undefined): string {
  return (q ?? '').replace(/[,()%*\\:"']/g, ' ').trim().slice(0, 60)
}

export default async function CasesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const worker = await requirePermission('cases.view')
  const supabase = await createClient()
  const view = sp.view === 'list' ? 'list' : 'board'
  const scope = sp.scope === 'mine' || sp.scope === 'closed' ? sp.scope : 'all'
  const q = cleanSearch(sp.q)

  let query = supabase.from('leads').select(LEAD_SELECT)
  if (scope === 'closed') query = query.in('stage', ['all_done', 'lost', 'cancelled']).order('closed_at', { ascending: false, nullsFirst: false })
  else query = query.in('stage', [...OPEN_STAGES, 'all_done']).order('stage_changed_at', { ascending: true })
  if (scope === 'mine') query = query.or(`owner_worker_id.eq.${worker.id},and(owner_role_id.eq.${worker.role.id},owner_worker_id.is.null)`)
  if (sp.stage) query = query.eq('stage', sp.stage)

  if (q) {
    const { data: custs } = await supabase.from('customers').select('id').or(`full_name.ilike.%${q}%,whatsapp.ilike.%${q}%,email.ilike.%${q}%`).limit(100)
    const ids = ((custs ?? []) as { id: string }[]).map((c) => c.id)
    const parts = [`code.ilike.%${q}%`, `trip_summary.ilike.%${q}%`]
    if (ids.length) parts.push(`customer_id.in.(${ids.join(',')})`)
    query = query.or(parts.join(','))
  }

  const { data } = await query.limit(400)
  let leads = (data ?? []) as unknown as LeadWithRefs[]
  // Board shows only the last 30 days of "All done"
  if (scope !== 'closed') {
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString()
    leads = leads.filter((l) => l.stage !== 'all_done' || (l.closed_at ?? l.stage_changed_at) >= cutoff)
  }

  const base = (over: Partial<SP>) => {
    const p = new URLSearchParams()
    const merged = { view, scope, stage: sp.stage, q: sp.q, ...over }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    return `/cases?${p.toString()}`
  }

  return (
    <div>
      <AutoRefresh seconds={90} />
      <PageHeader
        title="Cases"
        subtitle="Every guest journey from the first message to the final PDF"
        actions={
          can(worker, 'customers.create') && (
            <LinkButton href="/cases/new" variant="gold">
              <Plus className="size-4" /> New entry
            </LinkButton>
          )
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'mine', 'closed'] as const).map((s) => (
            <Link
              key={s}
              href={base({ scope: s, stage: undefined })}
              className={cn('inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium ring-1', scope === s ? 'bg-navy text-white ring-navy' : 'bg-white text-navy ring-gray-300 hover:bg-gray-50')}
            >
              {s === 'all' ? 'All open' : s === 'mine' ? 'My queue' : 'Closed'}
            </Link>
          ))}
          <span className="mx-1 hidden h-6 w-px bg-gray-300 sm:block" />
          <Link href={base({ view: 'board' })} aria-label="Board view" className={cn('inline-flex size-10 items-center justify-center rounded-lg ring-1', view === 'board' ? 'bg-gold-light ring-gold' : 'bg-white ring-gray-300')}>
            <LayoutGrid className="size-4" />
          </Link>
          <Link href={base({ view: 'list' })} aria-label="List view" className={cn('inline-flex size-10 items-center justify-center rounded-lg ring-1', view === 'list' ? 'bg-gold-light ring-gold' : 'bg-white ring-gray-300')}>
            <List className="size-4" />
          </Link>
        </div>
        <form className="flex gap-2" action="/cases">
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="scope" value={scope} />
          <div className="relative flex-1 lg:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-600" />
            <input name="q" defaultValue={sp.q} placeholder="Name, WhatsApp, case code…" className="input pl-9" />
          </div>
          <button className="min-h-11 rounded-lg bg-navy px-4 text-sm font-semibold text-white">Search</button>
        </form>
      </div>

      {sp.stage && (
        <p className="mb-3 text-sm">
          Showing stage <strong>{stageLabel(sp.stage)}</strong> ·{' '}
          <Link href={base({ stage: undefined })} className="underline">
            clear
          </Link>
        </p>
      )}

      {leads.length === 0 ? (
        <Card>
          <EmptyState title={q ? 'No cases match your search' : 'No cases here yet'}>
            {can(worker, 'customers.create') && (
              <Link href="/cases/new" className="font-medium text-navy underline">
                Create the first entry
              </Link>
            )}
          </EmptyState>
        </Card>
      ) : view === 'board' && scope !== 'closed' && !sp.stage ? (
        <Board leads={leads} />
      ) : (
        <ListView leads={leads} />
      )}
    </div>
  )
}

function CaseCard({ l }: { l: LeadWithRefs }) {
  const days = daysSince(l.stage_changed_at)
  const overdue = !!l.owner_due_date && l.owner_due_date < todayLK()
  return (
    <Link href={`/cases/${l.id}`} className="block rounded-xl bg-white p-3 shadow-sm ring-1 ring-gray-300/70 transition hover:ring-gold">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold leading-tight">{l.customer?.full_name}</p>
        <span className="text-[11px] text-gray-600">{l.code}</span>
      </div>
      {l.trip_summary && <p className="mt-1 line-clamp-2 text-xs text-gray-600">{l.trip_summary}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {l.expected_start && <Chip tone="gray">{formatDateShort(l.expected_start)}</Chip>}
        {l.passengers && <Chip tone="gray">{l.passengers} pax</Chip>}
        {l.brand === 'sl_private_driver' && <Chip tone="navy">SL</Chip>}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-gray-600">
        <span className="truncate">{l.owner_worker?.full_name ?? l.owner_role?.name ?? '—'}</span>
        <span className={cn(overdue ? 'font-semibold text-red-700' : days > 3 ? 'text-amber-700' : '')}>{overdue ? `Due ${formatDateShort(l.owner_due_date)}` : `${days} d`}</span>
      </div>
    </Link>
  )
}

function Board({ leads }: { leads: LeadWithRefs[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      <div className="flex min-w-max gap-3">
        {PIPELINE_STAGES.map((s, i) => {
          const items = leads.filter((l) => l.stage === s.key)
          return (
            <section key={s.key} className="flex w-64 shrink-0 flex-col rounded-2xl bg-gray-50 ring-1 ring-gray-300/60">
              <header className="flex items-center justify-between gap-2 border-b border-gray-300/60 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex size-6 items-center justify-center rounded-full bg-navy text-[11px] font-semibold text-gold">{i + 1}</span>
                  <h2 className="text-sm font-semibold">{s.label}</h2>
                </div>
                <span className="text-xs font-semibold text-gray-600">{items.length}</span>
              </header>
              <div className="flex max-h-[70dvh] flex-col gap-2 overflow-y-auto p-2">
                {items.length === 0 ? <p className="px-1 py-4 text-center text-xs text-gray-600">Empty</p> : items.map((l) => <CaseCard key={l.id} l={l} />)}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function ListView({ leads }: { leads: LeadWithRefs[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="hidden overflow-x-auto md:block">
        <table className="table">
          <thead>
            <tr>
              <th>Case</th>
              <th>Guest</th>
              <th>Stage</th>
              <th>With</th>
              <th>Trip</th>
              <th>Dates</th>
              <th>In stage</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id}>
                <td>
                  <Link href={`/cases/${l.id}`} className="font-semibold underline-offset-2 hover:underline">
                    {l.code}
                  </Link>
                  <div className="text-[11px] text-gray-600">{brandLabel(l.brand)}</div>
                </td>
                <td>
                  <div className="font-medium">{l.customer?.full_name}</div>
                  <div className="text-xs text-gray-600">{l.customer?.country}</div>
                </td>
                <td>
                  <StageChip stage={l.stage} />
                  {l.lost_reason && <div className="mt-1 max-w-48 truncate text-xs text-gray-600">{l.lost_reason}</div>}
                </td>
                <td className="text-sm">{l.owner_worker?.full_name ?? l.owner_role?.name ?? '—'}</td>
                <td className="max-w-64 truncate text-sm">{l.trip_summary ?? '—'}</td>
                <td className="text-sm whitespace-nowrap">{l.expected_start ? `${formatDateShort(l.expected_start)} – ${formatDate(l.expected_end)}` : '—'}</td>
                <td className="text-sm">{daysSince(l.stage_changed_at)} d</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-gray-300/60 md:hidden">
        {leads.map((l) => (
          <li key={l.id}>
            <Link href={`/cases/${l.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{l.customer?.full_name}</p>
                <p className="truncate text-xs text-gray-600">
                  {l.code} · {l.owner_worker?.full_name ?? l.owner_role?.name ?? '—'}
                </p>
              </div>
              <StageChip stage={l.stage} />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
