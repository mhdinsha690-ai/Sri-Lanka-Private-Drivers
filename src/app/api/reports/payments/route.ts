import { NextResponse } from 'next/server'
import { getWorker, can } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

function csv(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// GET /api/reports/payments?from=YYYY-MM-DD&to=YYYY-MM-DD — CSV export for the accountant.
export async function GET(req: Request) {
  const worker = await getWorker()
  if (!worker) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!can(worker, 'payments.view')) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const url = new URL(req.url)
  const supabase = await createClient()
  let q = supabase
    .from('payments')
    .select('received_at, type, amount, currency, method, received_by, note, confirmed_at, booking:bookings(tour_number, tour_start, tour_end, customer:customers(full_name)), confirmer:workers!payments_confirmed_by_fkey(full_name)')
    .order('received_at', { ascending: false })
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  if (from) q = q.gte('received_at', from)
  if (to) q = q.lte('received_at', `${to}T23:59:59`)
  const { data, error } = await q
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  const header = ['Received at', 'Tour number', 'Guest', 'Tour start', 'Tour end', 'Type', 'Amount', 'Currency', 'Method', 'Received by', 'Confirmed', 'Confirmed by', 'Note']
  type Row = {
    received_at: string
    type: string
    amount: number
    currency: string
    method: string
    received_by: string | null
    note: string | null
    confirmed_at: string | null
    booking: { tour_number: string; tour_start: string; tour_end: string; customer: { full_name: string } | null } | null
    confirmer: { full_name: string } | null
  }
  const rows = ((data ?? []) as unknown as Row[]).map((p) =>
    [
      p.received_at,
      p.booking?.tour_number,
      p.booking?.customer?.full_name,
      p.booking?.tour_start,
      p.booking?.tour_end,
      p.type,
      p.amount,
      p.currency,
      p.method,
      p.received_by,
      p.confirmed_at ? 'yes' : 'no',
      p.confirmer?.full_name,
      p.note,
    ]
      .map(csv)
      .join(','),
  )
  const body = [header.join(','), ...rows].join('\n')
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="payments-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  })
}
