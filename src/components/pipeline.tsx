import {
  ArrowRightLeft,
  BadgeCheck,
  Bell,
  CalendarCheck,
  CircleDollarSign,
  CircleX,
  Eye,
  FileDown,
  FileText,
  Flag,
  Inbox,
  MapPin,
  MessageCircle,
  MessageSquare,
  Route,
  RotateCcw,
  Send,
  StickyNote,
  UserPlus,
  Car,
  Upload,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { PIPELINE_STAGES, stageIndex, stageLabel, QUOTATION_STATUSES, BOOKING_STATUSES } from '@/lib/constants'
import { Chip, cn } from '@/components/ui'
import { formatDateTime } from '@/lib/format'
import type { LeadEvent } from '@/lib/types'

export function StageChip({ stage }: { stage: string }) {
  const tone = stage === 'lost' || stage === 'cancelled' ? 'red' : stage === 'all_done' ? 'green' : stage === 'new_entry' ? 'navy' : 'gold'
  return <Chip tone={tone}>{stageLabel(stage)}</Chip>
}

export function QuotationChip({ status }: { status: string }) {
  const s = QUOTATION_STATUSES[status] ?? { label: status, tone: 'gray' as const }
  return <Chip tone={s.tone}>{s.label}</Chip>
}

export function BookingChip({ status }: { status: string }) {
  const s = BOOKING_STATUSES[status] ?? { label: status, tone: 'gray' as const }
  return <Chip tone={s.tone}>{s.label}</Chip>
}

/** The 8 steps in one row: gold for the current step, navy for completed steps. */
export function StageStepper({ stage, previousStage }: { stage: string; previousStage?: string | null }) {
  const closedSide = stage === 'lost' || stage === 'cancelled'
  const current = closedSide ? stageIndex(previousStage ?? 'new_entry') : stageIndex(stage)
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <ol className="flex min-w-[640px] items-center gap-1">
        {PIPELINE_STAGES.map((s, i) => {
          const done = i < current || stage === 'all_done'
          const active = i === current && !closedSide && stage !== 'all_done'
          return (
            <li key={s.key} className="flex flex-1 items-center gap-1">
              <div
                className={cn(
                  'flex min-h-11 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold ring-1',
                  active && 'bg-gold text-navy ring-gold',
                  done && !active && 'bg-navy text-white ring-navy',
                  !done && !active && 'bg-white text-gray-600 ring-gray-300',
                  closedSide && i === current && 'ring-2 ring-red-400',
                )}
                title={s.label}
              >
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px]',
                    active ? 'bg-navy text-gold' : done ? 'bg-gold text-navy' : 'bg-gray-50 text-gray-600 ring-1 ring-gray-300',
                  )}
                >
                  {done && !active ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span className="leading-tight">{s.label}</span>
              </div>
              {i < PIPELINE_STAGES.length - 1 && <span className={cn('h-0.5 w-2 shrink-0', i < current ? 'bg-gold' : 'bg-gray-300')} />}
            </li>
          )
        })}
      </ol>
      {closedSide && <p className="mt-2 text-sm font-medium text-red-700">{stageLabel(stage)} — the case stays in history and can be reopened.</p>}
    </div>
  )
}

const EVENT_ICONS: Record<string, LucideIcon> = {
  entry_created: UserPlus,
  note: StickyNote,
  greeting_sent: MessageCircle,
  inquiry: MessageSquare,
  quotation_sent: Send,
  quotation_link_sent: Send,
  quotation_viewed: Eye,
  quotation_accepted: BadgeCheck,
  quotation_declined: CircleX,
  quotation_expired: CircleX,
  itinerary_drafted: Route,
  itinerary_changed: Route,
  stop_done: MapPin,
  stage_changed: Flag,
  handoff: ArrowRightLeft,
  booking_confirmed: CalendarCheck,
  booking_status: CalendarCheck,
  driver_assigned: Car,
  driver_changed: Car,
  confirmation_saved: FileText,
  pdf_generated: FileDown,
  pdf_sent: Send,
  file_uploaded: Upload,
  payment_recorded: CircleDollarSign,
  payment_confirmed: CircleDollarSign,
  reminder: Bell,
  lost: CircleX,
  reopened: RotateCcw,
  all_done: BadgeCheck,
  change_request: Inbox,
  change_request_approved: Inbox,
  change_request_rejected: Inbox,
}

/** Customer timeline: newest first. Nothing is deleted; corrections are added as new entries. */
export function Timeline({ events, roleNames }: { events: LeadEvent[]; roleNames: Record<string, string> }) {
  if (!events.length) return <p className="py-6 text-center text-sm text-gray-600">No history yet.</p>
  return (
    <ol className="relative space-y-1">
      {events.map((e, idx) => {
        const Icon = EVENT_ICONS[e.event_type] ?? Flag
        const who =
          e.actor_type === 'guest' ? 'Guest' : e.actor_type === 'system' ? 'System' : (e.actor?.full_name ?? 'Staff')
        const guestOrSystem = e.actor_type !== 'worker'
        return (
          <li key={e.id} className="relative flex gap-3 pb-3">
            {idx < events.length - 1 && <span className="absolute top-9 left-[17px] h-[calc(100%-2rem)] w-px bg-gray-300" />}
            <span
              className={cn(
                'relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-2',
                guestOrSystem ? 'bg-gold-light text-[#7a5f0b] ring-gold/50' : 'bg-navy text-gold ring-navy/20',
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 rounded-lg bg-white px-3 py-2 ring-1 ring-gray-300/60">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-semibold">{e.title}</p>
                <time className="text-xs text-gray-600">{formatDateTime(e.created_at)}</time>
              </div>
              {e.event_type === 'handoff' && (
                <p className="text-xs text-gray-600">
                  {e.from_role_id ? roleNames[e.from_role_id] ?? 'Role' : '—'} → {e.to_role_id ? roleNames[e.to_role_id] ?? 'Role' : '—'}
                </p>
              )}
              {e.body && <p className="mt-1 text-sm whitespace-pre-line text-gray-600">{e.body}</p>}
              <p className="mt-1 text-[11px] text-gray-600">
                {who}
                {e.stage ? ` · ${stageLabel(e.stage)}` : ''}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
