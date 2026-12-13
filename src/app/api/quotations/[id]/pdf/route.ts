import { NextResponse } from 'next/server'
import { getWorker, can } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { isB2Configured, putObject } from '@/lib/b2'
import { quotationToPdf, renderTravelPdf } from '@/lib/pdf/document'
import { DEFAULT_SETTINGS } from '@/lib/settings'
import type { QuotationDoc } from '@/lib/types'

export const runtime = 'nodejs'

// GET /api/quotations/:id/pdf[?store=1] — staff quotation PDF. With store=1 it is saved to B2 and linked to the case.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const worker = await getWorker()
  if (!worker) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!can(worker, 'quotations.view')) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_quotation_doc', { p_id: id })
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'Quotation not found' }, { status: 404 })
  const doc = data as QuotationDoc

  const pdf = await renderTravelPdf(quotationToPdf(doc, DEFAULT_SETTINGS.brands[doc.brand] ?? DEFAULT_SETTINGS.brands.euro_asia!))
  const fileName = `${doc.number}-v${doc.version}-${doc.guest_name.replace(/[^a-z0-9]+/gi, '-')}.pdf`

  const store = new URL(req.url).searchParams.get('store') === '1'
  if (store && isB2Configured() && can(worker, 'quotations.create')) {
    const key = `cases/quotations/${doc.number}-v${doc.version}-${Date.now()}.pdf`
    await putObject(key, pdf, 'application/pdf')
    await supabase.from('quotations').update({ pdf_key: key }).eq('id', id)
    await supabase.from('case_files').insert({ lead_id: doc.lead_id, kind: 'quotation_pdf', file_key: key, file_name: fileName, content_type: 'application/pdf', size_bytes: pdf.length })
  }

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
