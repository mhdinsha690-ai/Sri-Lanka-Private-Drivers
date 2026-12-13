import { NextResponse } from 'next/server'
import { getWorker, can } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { isB2Configured, putObject } from '@/lib/b2'
import { bookingToPdf, renderTravelPdf } from '@/lib/pdf/document'
import { DEFAULT_SETTINGS } from '@/lib/settings'
import type { BookingDoc } from '@/lib/types'

export const runtime = 'nodejs'

// GET /api/bookings/:id/pdf[?store=1] — agreement PDF. With store=1 it is saved to B2 and linked to the case.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const worker = await getWorker()
  if (!worker) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!can(worker, 'bookings.view')) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_booking_doc', { p_id: id })
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'Booking not found' }, { status: 404 })
  const doc = data as BookingDoc

  const { data: b } = await supabase.from('bookings').select('quotation_id').eq('id', id).single()
  let acceptedName: string | null = null
  if (b?.quotation_id) {
    const { data: q } = await supabase.from('quotations').select('accepted_name').eq('id', b.quotation_id).maybeSingle()
    acceptedName = (q?.accepted_name as string | null) ?? null
  }

  const pdf = await renderTravelPdf(bookingToPdf(doc, DEFAULT_SETTINGS.brands[doc.brand] ?? DEFAULT_SETTINGS.brands.euro_asia!, acceptedName))
  const fileName = `Agreement-${doc.tour_number}-${doc.guest_name.replace(/[^a-z0-9]+/gi, '-')}.pdf`

  const store = new URL(req.url).searchParams.get('store') === '1'
  if (store && isB2Configured() && can(worker, 'bookings.edit')) {
    const key = `cases/agreements/${doc.tour_number}-${Date.now()}.pdf`
    await putObject(key, pdf, 'application/pdf')
    await supabase.from('bookings').update({ agreement_pdf_key: key }).eq('id', id)
    await supabase.from('case_files').insert({ lead_id: doc.lead_id, booking_id: id, kind: 'agreement_pdf', file_key: key, file_name: fileName, content_type: 'application/pdf', size_bytes: pdf.length })
  }

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
