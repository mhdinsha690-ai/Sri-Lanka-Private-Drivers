'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Map as LeafletMap, LayerGroup, Marker } from 'leaflet'
import type { MapPoint } from '@/lib/types'
import { cn } from '@/components/ui'

const SL_CENTER: [number, number] = [7.85, 80.7]
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/**
 * Interactive Sri Lanka map: numbered gold markers and a navy route line between stops in order.
 * In tracking mode, completed stops are gold and upcoming stops are gray.
 */
export function RouteMap({
  points,
  height = 320,
  className,
  tracking = false,
  showRoute = true,
}: {
  points: MapPoint[]
  height?: number
  className?: string
  tracking?: boolean
  showRoute?: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LayerGroup | null>(null)
  const key = useMemo(() => JSON.stringify(points), [points])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const L = (await import('leaflet')).default
      if (cancelled || !el.current) return
      if (!mapRef.current) {
        const map = L.map(el.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true }).setView(SL_CENTER, 7)
        L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 18 }).addTo(map)
        layerRef.current = L.layerGroup().addTo(map)
        mapRef.current = map
      }
      const map = mapRef.current
      const layer = layerRef.current!
      layer.clearLayers()

      const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
      // Group stops at the same place so numbers do not hide each other.
      const groups = new Map<string, MapPoint[]>()
      for (const p of valid) {
        const k = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`
        groups.set(k, [...(groups.get(k) ?? []), p])
      }
      for (const group of groups.values()) {
        const first = group[0]!
        const label = group.map((p) => p.label).join('·')
        const done = tracking ? group.every((p) => p.done) : true
        const width = Math.max(30, label.length * 9 + 14)
        const icon = L.divIcon({
          className: '',
          html: `<div class="ea-marker ${tracking ? (done ? 'is-done' : 'is-upcoming') : ''}" style="width:${width}px">${esc(label)}</div>`,
          iconSize: [width, 30],
          iconAnchor: [width / 2, 15],
          popupAnchor: [0, -14],
        })
        const html = group
          .map((p) => `<div style="margin:2px 0"><strong>${esc(p.label)}. ${esc(p.title)}</strong>${p.subtitle ? `<br><span style="color:#4B5563">${esc(p.subtitle)}</span>` : ''}</div>`)
          .join('')
        L.marker([first.lat, first.lng], { icon, title: group.map((p) => p.title).join(', ') }).bindPopup(html).addTo(layer)
      }
      if (showRoute && valid.length > 1) {
        L.polyline(
          valid.map((p) => [p.lat, p.lng] as [number, number]),
          { color: '#0B1F3A', weight: 3, opacity: 0.85 },
        ).addTo(layer)
      }
      if (valid.length > 1) {
        map.fitBounds(L.latLngBounds(valid.map((p) => [p.lat, p.lng] as [number, number])), { padding: [36, 36], maxZoom: 11 })
      } else if (valid.length === 1) {
        map.setView([valid[0]!.lat, valid[0]!.lng], 10)
      } else {
        map.setView(SL_CENTER, 7)
      }
      setTimeout(() => map.invalidateSize(), 50)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tracking, showRoute])

  useEffect(
    () => () => {
      mapRef.current?.remove()
      mapRef.current = null
    },
    [],
  )

  return <div ref={el} className={cn('w-full overflow-hidden rounded-xl bg-gray-50 ring-1 ring-gray-300', className)} style={{ height }} />
}

/** Admin map picker: tap the map to set latitude and longitude; drag the pin to adjust. */
export function MapPicker({
  defaultLat,
  defaultLng,
  nameLat = 'lat',
  nameLng = 'lng',
  height = 340,
}: {
  defaultLat?: number | null
  defaultLng?: number | null
  nameLat?: string
  nameLng?: string
  height?: number
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const [lat, setLat] = useState<string>(defaultLat != null ? String(defaultLat) : '')
  const [lng, setLng] = useState<string>(defaultLng != null ? String(defaultLng) : '')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const L = (await import('leaflet')).default
      if (cancelled || !el.current || mapRef.current) return
      const start: [number, number] = defaultLat != null && defaultLng != null ? [defaultLat, defaultLng] : SL_CENTER
      const map = L.map(el.current).setView(start, defaultLat != null ? 11 : 7)
      L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 18 }).addTo(map)
      const icon = L.divIcon({ className: '', html: '<div class="ea-pin"></div>', iconSize: [22, 22], iconAnchor: [11, 22] })
      const place = (la: number, ln: number) => {
        setLat(la.toFixed(6))
        setLng(ln.toFixed(6))
        if (!markerRef.current) {
          markerRef.current = L.marker([la, ln], { icon, draggable: true }).addTo(map)
          markerRef.current.on('dragend', () => {
            const p = markerRef.current!.getLatLng()
            setLat(p.lat.toFixed(6))
            setLng(p.lng.toFixed(6))
          })
        } else {
          markerRef.current.setLatLng([la, ln])
        }
      }
      if (defaultLat != null && defaultLng != null) place(defaultLat, defaultLng)
      map.on('click', (e) => place(e.latlng.lat, e.latlng.lng))
      mapRef.current = map
      setTimeout(() => map.invalidateSize(), 50)
    })()
    return () => {
      cancelled = true
    }
  }, [defaultLat, defaultLng])

  useEffect(
    () => () => {
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    },
    [],
  )

  // Typing coordinates moves the pin too.
  useEffect(() => {
    const la = Number(lat)
    const ln = Number(lng)
    if (markerRef.current && Number.isFinite(la) && Number.isFinite(ln) && lat !== '' && lng !== '') {
      const cur = markerRef.current.getLatLng()
      if (Math.abs(cur.lat - la) > 1e-6 || Math.abs(cur.lng - ln) > 1e-6) markerRef.current.setLatLng([la, ln])
    }
  }, [lat, lng])

  return (
    <div className="space-y-2">
      <div ref={el} className="w-full overflow-hidden rounded-xl ring-1 ring-gray-300" style={{ height }} />
      <p className="text-xs text-gray-600">Tap the map to set the position. Drag the pin to adjust.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Latitude</span>
          <input className="input" name={nameLat} value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" required />
        </label>
        <label className="block">
          <span className="label">Longitude</span>
          <input className="input" name={nameLng} value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" required />
        </label>
      </div>
    </div>
  )
}
