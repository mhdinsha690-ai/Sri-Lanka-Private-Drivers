// Map helpers: distances and the Sri Lanka outline used by the PDF map.
import sriLanka from '@/lib/geo/sri-lanka.json'

type Ring = [number, number][]

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Estimated road distance: straight line x 1.3 (shown as an estimate). */
export function estimatedRoadKm(points: { lat: number; lng: number }[]): number {
  let km = 0
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1]!, points[i]!)
  return Math.round(km * 1.3)
}

type StopLike = { day_number: number; lat: number | null; lng: number | null }

/** Estimated km per day, counting the drive from the previous day's last stop. */
export function kmPerDay(stops: StopLike[]): { day: number; km: number }[] {
  const located = stops.filter((s): s is StopLike & { lat: number; lng: number } => s.lat !== null && s.lng !== null)
  const days = Array.from(new Set(stops.map((s) => s.day_number))).sort((a, b) => a - b)
  let prev: { lat: number; lng: number } | null = null
  return days.map((day) => {
    const pts = located.filter((s) => s.day_number === day).map((s) => ({ lat: Number(s.lat), lng: Number(s.lng) }))
    const chain = prev ? [prev, ...pts] : pts
    if (pts.length) prev = pts[pts.length - 1]!
    return { day, km: estimatedRoadKm(chain) }
  })
}

// --- PDF projection --------------------------------------------------------
// Simple equirectangular projection with cos(latitude) correction, good for an island this size.
export const LK_BOUNDS = { minLng: 79.45, maxLng: 82.0, minLat: 5.85, maxLat: 9.9 }
const COS = Math.cos((7.85 * Math.PI) / 180)

export function projector(width: number) {
  const spanX = (LK_BOUNDS.maxLng - LK_BOUNDS.minLng) * COS
  const spanY = LK_BOUNDS.maxLat - LK_BOUNDS.minLat
  const scale = width / spanX
  const height = spanY * scale
  return {
    width,
    height,
    project: (lat: number, lng: number) => ({
      x: (lng - LK_BOUNDS.minLng) * COS * scale,
      y: (LK_BOUNDS.maxLat - lat) * scale,
    }),
  }
}

/** SVG path data for the Sri Lanka outline (Natural Earth, public domain). */
export function sriLankaPath(width: number): { d: string; height: number } {
  const { project, height } = projector(width)
  const geom = (sriLanka as { geometry: { type: string; coordinates: unknown } }).geometry
  const polygons: Ring[][] = geom.type === 'MultiPolygon' ? (geom.coordinates as Ring[][]) : [geom.coordinates as Ring[]]
  const parts: string[] = []
  for (const poly of polygons) {
    const ring = poly[0]
    if (!ring || ring.length < 3) continue
    parts.push(
      ring
        .map(([lng, lat], i) => {
          const p = project(lat, lng)
          return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`
        })
        .join(' ') + ' Z',
    )
  }
  return { d: parts.join(' '), height }
}
