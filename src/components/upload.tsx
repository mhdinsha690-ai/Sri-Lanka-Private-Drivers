'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, ImageIcon, FileText } from 'lucide-react'
import { buttonClass } from '@/components/ui'
import type { ActionState } from '@/lib/types'

async function uploadToB2(file: File, folder: string, inviteToken?: string): Promise<string> {
  const res = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, contentType: file.type || 'application/octet-stream', size: file.size, folder, inviteToken }),
  })
  const json = (await res.json().catch(() => ({}))) as { url?: string; key?: string; error?: string }
  if (!res.ok || !json.url || !json.key) throw new Error(json.error || 'Could not prepare the upload')
  const put = await fetch(json.url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } })
  if (!put.ok) throw new Error('Upload failed. Check the B2 bucket CORS settings.')
  return json.key
}

/** Image picker that uploads straight to Backblaze B2 and puts the object key in a hidden input. */
export function ImageUpload({
  name,
  folder,
  defaultKey,
  defaultUrl,
  inviteToken,
  label = 'Photo',
  round = false,
}: {
  name: string
  folder: string
  defaultKey?: string | null
  defaultUrl?: string | null
  inviteToken?: string
  label?: string
  round?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [key, setKey] = useState(defaultKey ?? '')
  const [preview, setPreview] = useState<string | null>(defaultUrl ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-4">
        <div className={`flex size-20 shrink-0 items-center justify-center overflow-hidden bg-gray-50 ring-1 ring-gray-300 ${round ? 'rounded-full' : 'rounded-xl'}`}>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <ImageIcon className="size-7 text-gray-300" />
          )}
        </div>
        <div className="space-y-1">
          <button type="button" className={buttonClass('secondary', 'sm')} disabled={busy} onClick={() => input.current?.click()}>
            <Upload className="size-4" />
            {busy ? 'Uploading…' : preview ? 'Change' : 'Upload'}
          </button>
          {key && !busy && (
            <button
              type="button"
              className="block text-xs text-gray-600 underline"
              onClick={() => {
                setKey('')
                setPreview(null)
              }}
            >
              Remove
            </button>
          )}
          {error && <p className="max-w-56 text-xs text-red-700">{error}</p>}
        </div>
      </div>
      <input type="hidden" name={name} value={key} />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (file.size > 8 * 1024 * 1024) {
            setError('Please choose an image under 8 MB.')
            return
          }
          setBusy(true)
          setError(null)
          try {
            const k = await uploadToB2(file, folder, inviteToken)
            setKey(k)
            setPreview(URL.createObjectURL(file))
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Upload failed')
          } finally {
            setBusy(false)
          }
        }}
      />
    </div>
  )
}

/** Upload a document to a case (Files tab). Calls a server action to record it. */
export function CaseFileUpload({
  leadId,
  bookingId,
  record,
}: {
  leadId?: string
  bookingId?: string
  record: (prev: ActionState, fd: FormData) => Promise<ActionState>
}) {
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={buttonClass('secondary', 'sm')} disabled={busy} onClick={() => input.current?.click()}>
        <FileText className="size-4" />
        {busy ? 'Uploading…' : 'Upload file'}
      </button>
      {error && <span className="text-xs text-red-700">{error}</span>}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          if (file.size > 15 * 1024 * 1024) {
            setError('Please choose a file under 15 MB.')
            return
          }
          setBusy(true)
          setError(null)
          try {
            const key = await uploadToB2(file, 'cases')
            const fd = new FormData()
            if (leadId) fd.set('lead_id', leadId)
            if (bookingId) fd.set('booking_id', bookingId)
            fd.set('file_key', key)
            fd.set('file_name', file.name)
            fd.set('content_type', file.type)
            fd.set('size', String(file.size))
            fd.set('kind', file.type.startsWith('image/') ? 'photo' : 'document')
            const res = await record({}, fd)
            if (res.error) throw new Error(res.error)
            router.refresh()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Upload failed')
          } finally {
            setBusy(false)
          }
        }}
      />
    </div>
  )
}
