// Formatting helpers (safe on server and client).

const TZ = 'Asia/Colombo'

export function formatDate(d: string | Date | null | undefined, opts?: Intl.DateTimeFormatOptions): string {
  if (!d) return ''
  const date = typeof d === 'string' ? parseDate(d) : d
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: isDateOnly(d) ? 'UTC' : TZ, ...opts })
}

export function formatDateShort(d: string | Date | null | undefined): string {
  return formatDate(d, { year: undefined })
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return ''
  const date = typeof d === 'string' ? new Date(d) : d
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
}

export function formatTime(t: string | null | undefined): string {
  if (!t) return ''
  return t.slice(0, 5)
}

export function formatMoney(amount: number | string | null | undefined, currency = 'USD'): string {
  if (amount === null || amount === undefined || amount === '') return ''
  const n = typeof amount === 'string' ? Number(amount) : amount
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: currency === 'LKR' ? 0 : 2 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

function isDateOnly(d: string | Date): boolean {
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
}

/** Date-only strings ('2026-12-13') are parsed as UTC midnight so they never shift a day. */
export function parseDate(d: string): Date {
  if (isDateOnly(d)) return new Date(`${d}T00:00:00Z`)
  return new Date(d)
}

/** Today's date in Sri Lanka as YYYY-MM-DD. */
export function todayLK(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
}

export function addDays(dateOnly: string, days: number): string {
  const d = parseDate(dateOnly)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000)
}

export function daysSince(ts: string | null | undefined): number {
  if (!ts) return 0
  return Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 86400000))
}

export function timeAgo(ts: string): string {
  const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return formatDate(ts)
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?'
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

/** wa.me link. Phone may contain spaces, + or dashes. */
export function whatsappLink(phone: string | null | undefined, text?: string): string {
  const digits = (phone ?? '').replace(/[^\d]/g, '')
  const q = text ? `?text=${encodeURIComponent(text)}` : ''
  return digits ? `https://wa.me/${digits}${q}` : `https://wa.me/${q}`
}

/** Replace {placeholders} in a message template. */
export function fillTemplate(body: string, values: Record<string, string | null | undefined>): string {
  return body.replace(/\{(\w+)\}/g, (m, k: string) => (values[k] !== undefined && values[k] !== null ? String(values[k]) : m))
}

export function tourDays(start: string | null, end: string | null): number {
  if (!start || !end) return 0
  return Math.max(1, daysBetween(start, end) + 1)
}

export function cleanText(v: FormDataEntryValue | null): string | null {
  if (v === null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

export function cleanNumber(v: FormDataEntryValue | null): number | null {
  const s = cleanText(v)
  if (s === null) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function lines(v: FormDataEntryValue | null): string[] {
  return String(v ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
}
