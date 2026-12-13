import { NextResponse } from 'next/server'
import { getWorker } from '@/lib/auth'
import { createAnonClient } from '@/lib/supabase/server'
import { ALLOWED_TYPES, isB2Configured, makeKey, signUpload, UPLOAD_FOLDERS } from '@/lib/b2'

const MAX_BYTES = 15 * 1024 * 1024

// POST /api/uploads/sign — signed Backblaze B2 upload URL. Worker session, or a valid driver invite token.
export async function POST(req: Request) {
  if (!isB2Configured()) {
    return NextResponse.json({ error: 'File storage (Backblaze B2) is not set up yet. Ask Admin to add the B2 settings.' }, { status: 503 })
  }
  const body = (await req.json().catch(() => ({}))) as { fileName?: string; contentType?: string; size?: number; folder?: string; inviteToken?: string }
  const folder = String(body.folder ?? '')
  const contentType = String(body.contentType ?? '')
  const fileName = String(body.fileName ?? 'file')

  if (!(UPLOAD_FOLDERS as readonly string[]).includes(folder)) return NextResponse.json({ error: 'Invalid folder' }, { status: 400 })
  if (!ALLOWED_TYPES.includes(contentType)) return NextResponse.json({ error: 'Only JPG, PNG, WEBP, GIF images and PDF files are allowed.' }, { status: 400 })
  if (typeof body.size === 'number' && body.size > MAX_BYTES) return NextResponse.json({ error: 'File is too large (max 15 MB).' }, { status: 400 })

  const worker = await getWorker()
  if (!worker) {
    // Public driver form: only driver/vehicle photos, only with a valid one-time invite.
    if (!body.inviteToken || !['drivers', 'vehicles'].includes(folder)) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
    }
    const { data: valid } = await createAnonClient().rpc('driver_invite_is_valid', { p_token: body.inviteToken })
    if (!valid) return NextResponse.json({ error: 'This link is no longer valid.' }, { status: 401 })
    if (!contentType.startsWith('image/')) return NextResponse.json({ error: 'Only images are allowed.' }, { status: 400 })
  }

  const key = makeKey(folder, fileName)
  const url = await signUpload(key, contentType)
  return NextResponse.json({ url, key })
}
