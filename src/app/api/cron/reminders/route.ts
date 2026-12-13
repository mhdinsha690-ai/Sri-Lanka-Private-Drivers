import { NextResponse } from 'next/server'
import { createAdminClient, hasAdminKey } from '@/lib/supabase/server'
import { appUrl } from '@/lib/env'
import { todayLK } from '@/lib/format'

export const dynamic = 'force-dynamic'

// GET /api/cron/reminders — daily job (Vercel Cron, 06:00 Sri Lanka time). Safe to run twice.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!hasAdminKey()) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set' }, { status: 500 })

  const admin = createAdminClient()
  const runDate = todayLK()
  const maintenance = await admin.rpc('daily_maintenance', { p_run_date: runDate })
  if (maintenance.error) return NextResponse.json({ error: maintenance.error.message }, { status: 500 })
  const reminders = await admin.rpc('generate_reminders', { p_run_date: runDate, p_base_url: appUrl() })
  if (reminders.error) return NextResponse.json({ error: reminders.error.message }, { status: 500 })

  return NextResponse.json({ ok: true, runDate, maintenance: maintenance.data, remindersCreated: reminders.data })
}
