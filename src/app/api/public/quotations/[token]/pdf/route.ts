import { NextResponse } from 'next/server'
import { createAnonClient } from '@/lib/supabase/server'
import { quotationToPdf, renderTravelPdf } from '@/lib/pdf/document'
import { DEFAULT_SETTINGS } from '@/lib/settings'
import type { QuotationDoc } from '@/lib/types'

export const runtime = 'nodejs'

// GET /api/public/quotations/:token/pdf — guest "Download PDF" on the quotation link page.
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const { data, error } = await createAnonClient().rpc('get_public_quotation', { p_token: token })
  if (error || !data) return NextResponse.json({ error: 'Quotation not found' }, { status: 404 })
  const doc = data as QuotationDoc
  const pdf = await renderTravelPdf(quotationToPdf(doc, DEFAULT_SETTINGS.brands[doc.brand] ?? DEFAULT_SETTINGS.brands.euro_asia!))
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Quotation-${doc.number}-v${doc.version}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  })
}
