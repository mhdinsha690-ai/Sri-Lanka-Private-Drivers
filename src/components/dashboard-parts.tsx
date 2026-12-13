import Link from 'next/link'
import { MessageCircle, Clock, Inbox } from 'lucide-react'
import { Card, CardHeader, EmptyState, Chip, cn } from '@/components/ui'
import { InlineAction } from '@/components/forms'
import { StageChip } from '@/components/pipeline'
import { updateReminder } from '@/lib/actions/misc'
import { daysSince, formatDate, formatDateTime, todayLK, whatsappLink } from '@/lib/format'
import { stageLabel, PIPELINE_STAGES } from '@/lib/constants'
import type { ReminderRow } from '@/lib/queries'
import type { LeadWithRefs } from '@/lib/types'

export function QueueCard({ leads, title = 'My queue' }: { leads: LeadWithRefs[]; title?: string }) {
  return (
    <Card>
      <CardHeader title={title} subtitle="Cases moved to you or your role" action={<Chip tone="navy">{leads.length}</Chip>} />
      {leads.length === 0 ? (
        <EmptyState title="Your queue is empty" icon={<Inbox className="size-7" />} />
      ) : (
        <ul className="divide-y divide-gray-300/60">
          {leads.slice(0, 12).map((l) => {
            const days = daysSince(l.stage_changed_at)
            const overdue = l.owner_due_date && l.owner_due_date < todayLK()
            return (
              <li key={l.id}>
                <Link href={`/cases/${l.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {l.customer?.full_name} <span className="text-xs font-normal text-gray-600">{l.code}</span>
                    </p>
                    <p className="truncate text-xs text-gray-600">{l.trip_summary ?? '—'}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StageChip stage={l.stage} />
                    <span className={cn('text-[11px]', overdue ? 'font-semibold text-red-700' : days > 3 ? 'text-amber-700' : 'text-gray-600')}>
                      {l.owner_due_date ? `Due ${formatDate(l.owner_due_date, { year: undefined })}` : `${days} d in stage`}
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

export function RemindersCard({ reminders }: { reminders: ReminderRow[] }) {
  return (
    <Card>
      <CardHeader title="Today's reminders" action={<Chip tone={reminders.length ? 'gold' : 'gray'}>{reminders.length}</Chip>} />
      {reminders.length === 0 ? (
        <EmptyState title="No reminders due" icon={<Clock className="size-7" />} />
      ) : (
        <ul className="divide-y divide-gray-300/60">
          {reminders.map((r) => {
            const link = r.booking_id ? `/bookings/${r.booking_id}` : r.lead_id ? `/cases/${r.lead_id}` : '/dashboard'
            return (
              <li key={r.id} className="space-y-2 px-4 py-3 sm:px-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{r.rule?.name ?? 'Reminder'}</p>
                    <p className="text-sm text-gray-600">{r.message}</p>
                    <p className="mt-0.5 text-xs text-gray-600">
                      {r.booking?.tour_number ?? r.lead?.code} · {r.lead?.customer?.full_name} · due {formatDate(r.due_date)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.whatsapp_to && r.whatsapp_text && (
                    <a href={whatsappLink(r.whatsapp_to, r.whatsapp_text)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-white">
                      <MessageCircle className="size-4" /> Message guest on WhatsApp
                    </a>
                  )}
                  <InlineAction action={updateReminder} fields={{ reminder_id: r.id, status: 'done' }} label="Done" variant="primary" />
                  <InlineAction action={updateReminder} fields={{ reminder_id: r.id, status: 'snoozed', days: '1' }} label="Snooze 1 day" />
                  <Link href={link} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold text-navy ring-1 ring-gray-300 hover:bg-gray-50">
                    Open case
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

export type ActivityRow = { id: number; title: string; created_at: string; actor_type: string; lead_id: string; lead: { code: string } | null; actor: { full_name: string } | null }

export function ActivityCard({ events }: { events: ActivityRow[] }) {
  return (
    <Card>
      <CardHeader title="Recent activity" />
      {events.length === 0 ? (
        <EmptyState title="Nothing yet" />
      ) : (
        <ul className="divide-y divide-gray-300/60">
          {events.map((e) => (
            <li key={e.id}>
              <Link href={`/cases/${e.lead_id}`} className="block px-4 py-2.5 hover:bg-gray-50 sm:px-5">
                <p className="text-sm">
                  <span className="font-medium">{e.lead?.code}</span> {e.title}
                </p>
                <p className="text-xs text-gray-600">
                  {formatDateTime(e.created_at)} · {e.actor_type === 'worker' ? (e.actor?.full_name ?? 'Staff') : e.actor_type === 'guest' ? 'Guest' : 'System'}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function PipelineCounts({ counts }: { counts: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(counts))
  return (
    <Card>
      <CardHeader title="Cases per stage" action={<Link href="/cases" className="text-sm font-medium text-navy underline">Board</Link>} />
      <div className="space-y-2 p-4 sm:p-5">
        {PIPELINE_STAGES.filter((s) => s.key !== 'all_done').map((s, i) => (
          <Link key={s.key} href={`/cases?stage=${s.key}`} className="flex items-center gap-3 text-sm">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-semibold text-gold">{i + 1}</span>
            <span className="w-40 shrink-0 truncate">{stageLabel(s.key)}</span>
            <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-50 ring-1 ring-gray-300/60">
              <span className="block h-full rounded-full bg-gold" style={{ width: `${((counts[s.key] ?? 0) / max) * 100}%` }} />
            </span>
            <span className="w-8 text-right font-semibold">{counts[s.key] ?? 0}</span>
          </Link>
        ))}
      </div>
    </Card>
  )
}
