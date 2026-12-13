import { NextResponse } from 'next/server'
import { getWorker } from '@/lib/auth'
import { isB2Configured, signDownload } from '@/lib/b2'

// GET /api/files?key=cases/2026/12/x.pdf[&name=file.pdf] — staff only; redirects to a short-lived signed URL.
export async function GET(req: Request) {
  const worker = await getWorker()
  if (!worker) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!isB2Configured()) return NextResponse.json({ error: 'File storage is not configured' }, { status: 503 })
  const url = new URL(req.url)
  const key = url.searchParams.get('key') ?? ''
  if (!key || key.includes('..') || key.startsWith('/')) return NextResponse.json({ error: 'Invalid key' }, { status: 400 })
  const signed = await signDownload(key, 300, url.searchParams.get('name') ?? undefined)
  return NextResponse.redirect(signed)
}
