import 'server-only'
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

// Backblaze B2 through its S3-compatible API. Files are private; the app shows them with short-lived signed URLs.

const cfg = {
  endpoint: process.env.B2_ENDPOINT ?? '',
  region: process.env.B2_REGION ?? '',
  bucket: process.env.B2_BUCKET ?? '',
  keyId: process.env.B2_KEY_ID ?? '',
  appKey: process.env.B2_APPLICATION_KEY ?? '',
}

export function isB2Configured(): boolean {
  return Boolean(cfg.endpoint && cfg.region && cfg.bucket && cfg.keyId && cfg.appKey)
}

let client: S3Client | null = null
function s3(): S3Client {
  if (!isB2Configured()) throw new Error('Backblaze B2 is not configured')
  if (!client) {
    client = new S3Client({
      endpoint: cfg.endpoint.startsWith('http') ? cfg.endpoint : `https://${cfg.endpoint}`,
      region: cfg.region,
      credentials: { accessKeyId: cfg.keyId, secretAccessKey: cfg.appKey },
      // B2 does not accept the newer default checksum headers on presigned uploads.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  }
  return client
}

export const UPLOAD_FOLDERS = ['places', 'vehicles', 'drivers', 'workers', 'customers', 'cases', 'brands', 'vehicle-types'] as const
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number]

export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']

export function makeKey(folder: string, fileName: string): string {
  const ext = (fileName.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin'
  const id = crypto.randomUUID()
  const now = new Date()
  return `${folder}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}.${ext}`
}

export async function signUpload(key: string, contentType: string, expiresIn = 600): Promise<string> {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: cfg.bucket, Key: key, ContentType: contentType }), { expiresIn })
}

export async function signDownload(key: string, expiresIn = 3600, downloadName?: string): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      ResponseContentDisposition: downloadName ? `attachment; filename="${downloadName.replace(/"/g, '')}"` : undefined,
    }),
    { expiresIn },
  )
}

/** Signed URL or null (when B2 is not configured or there is no key). Never throws. */
export async function fileUrl(key: string | null | undefined, expiresIn = 3600): Promise<string | null> {
  if (!key || !isB2Configured()) return null
  try {
    return await signDownload(key, expiresIn)
  } catch {
    return null
  }
}

/** Sign many keys at once. Returns a map key -> url. */
export async function fileUrls(keys: (string | null | undefined)[], expiresIn = 3600): Promise<Record<string, string>> {
  const unique = Array.from(new Set(keys.filter((k): k is string => Boolean(k))))
  const out: Record<string, string> = {}
  if (!isB2Configured()) return out
  await Promise.all(
    unique.map(async (k) => {
      const u = await fileUrl(k, expiresIn)
      if (u) out[k] = u
    }),
  )
  return out
}

export async function putObject(key: string, body: Uint8Array | Buffer, contentType: string): Promise<void> {
  await s3().send(new PutObjectCommand({ Bucket: cfg.bucket, Key: key, Body: body, ContentType: contentType }))
}
