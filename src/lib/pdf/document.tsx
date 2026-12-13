import 'server-only'
import path from 'node:path'
import { Document, Font, Page, Path, Circle, Polyline, Svg, Text, View, StyleSheet, G, renderToBuffer } from '@react-pdf/renderer'
import { sriLankaPath, projector, kmPerDay } from '@/lib/geo'
import { formatDate, formatMoney, formatTime, addDays } from '@/lib/format'
import type { BrandInfo, BookingDoc, QuotationDoc } from '@/lib/types'

// ---------------------------------------------------------------------------
// Fonts: Playfair Display for the title, Inter for everything else (files in /public/fonts).
let fontsReady = false
function registerFonts() {
  if (fontsReady) return
  const dir = path.join(process.cwd(), 'public', 'fonts')
  Font.register({
    family: 'Inter',
    fonts: [
      { src: path.join(dir, 'inter-latin-400-normal.woff'), fontWeight: 400 },
      { src: path.join(dir, 'inter-latin-600-normal.woff'), fontWeight: 600 },
      { src: path.join(dir, 'inter-latin-700-normal.woff'), fontWeight: 700 },
    ],
  })
  Font.register({ family: 'Playfair', fonts: [{ src: path.join(dir, 'playfair-display-latin-700-normal.woff'), fontWeight: 700 }] })
  Font.registerHyphenationCallback((word) => [word])
  fontsReady = true
}

const NAVY = '#0B1F3A'
const NAVY_LIGHT = '#16345C'
const GOLD = '#C9A227'
const GOLD_LIGHT = '#F6EEC9'
const GRAY50 = '#F4F5F7'
const GRAY300 = '#D1D5DB'
const GRAY600 = '#4B5563'
const LAND = '#E5E7EB'

const s = StyleSheet.create({
  page: { fontFamily: 'Inter', fontSize: 9.5, color: NAVY, paddingTop: 70, paddingBottom: 54, paddingHorizontal: 36, lineHeight: 1.4 },
  band: { position: 'absolute', top: 0, left: 0, right: 0, height: 46, backgroundColor: NAVY, borderBottomWidth: 3, borderBottomColor: GOLD, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 36 },
  bandBrand: { color: '#FFFFFF', fontSize: 10, fontWeight: 700, letterSpacing: 1 },
  bandRight: { color: '#FFFFFF', fontSize: 8.5, opacity: 0.85 },
  footer: { position: 'absolute', bottom: 20, left: 36, right: 36, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: GRAY600, borderTopWidth: 0.5, borderTopColor: GRAY300, paddingTop: 6 },
  kicker: { fontSize: 9, color: GRAY600, marginBottom: 2 },
  title: { fontFamily: 'Playfair', fontWeight: 700, fontSize: 24, color: NAVY, lineHeight: 1.25 },
  titleBox: { minHeight: 34, marginBottom: 4 },
  sub: { fontSize: 10, color: GRAY600 },
  goldRule: { height: 2, backgroundColor: GOLD, marginVertical: 10, width: 60 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, marginBottom: 4 },
  cell: { width: '33.33%', marginBottom: 8, paddingRight: 8 },
  cellLabel: { fontSize: 7, color: GRAY600, textTransform: 'uppercase', letterSpacing: 0.6 },
  cellValue: { fontSize: 10, fontWeight: 600 },
  h2: { fontSize: 12.5, fontWeight: 700, color: NAVY, marginTop: 14, marginBottom: 6 },
  greeting: { backgroundColor: GOLD_LIGHT, borderLeftWidth: 3, borderLeftColor: GOLD, padding: 10, fontSize: 9.5, marginTop: 4 },
  mapRow: { flexDirection: 'row', marginTop: 4 },
  legend: { flex: 1, paddingLeft: 14 },
  legendRow: { flexDirection: 'row', marginBottom: 3 },
  legendNum: { width: 15, height: 15, borderRadius: 7.5, backgroundColor: GOLD, marginRight: 6, alignItems: 'center', justifyContent: 'center' },
  legendNumText: { color: NAVY, fontSize: 7, fontWeight: 700, lineHeight: 1 },
  legendText: { flex: 1, fontSize: 8.5 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: NAVY, color: '#FFFFFF', paddingVertical: 4, paddingHorizontal: 8, marginTop: 8, borderRadius: 3 },
  dayHeadText: { color: '#FFFFFF', fontWeight: 700, fontSize: 9.5 },
  dayHeadDate: { color: GOLD_LIGHT, fontSize: 8.5 },
  stop: { flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: GRAY300 },
  stopNum: { width: 18, fontWeight: 700, color: GOLD },
  stopTitle: { fontWeight: 700, fontSize: 9.5 },
  stopMeta: { fontSize: 7.5, color: GRAY600 },
  stopDesc: { fontSize: 8.5, color: GRAY600, marginTop: 1 },
  priceBox: { marginTop: 14, borderWidth: 1, borderColor: GOLD, borderRadius: 4 },
  priceHead: { backgroundColor: NAVY, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12 },
  priceLabel: { color: '#FFFFFF', fontSize: 10, fontWeight: 600 },
  priceValue: { color: GOLD, fontSize: 18, fontWeight: 700 },
  cols: { flexDirection: 'row', padding: 10 },
  col: { flex: 1, paddingRight: 10 },
  colHead: { fontSize: 8, fontWeight: 700, color: NAVY, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 },
  li: { flexDirection: 'row', marginBottom: 3, alignItems: 'flex-start' },
  liText: { flex: 1, fontSize: 8.5 },
  terms: { backgroundColor: GRAY50, padding: 10, marginTop: 10, borderRadius: 4 },
  table: { borderWidth: 0.5, borderColor: GRAY300, borderRadius: 3 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: GRAY300 },
  th: { width: '32%', backgroundColor: GRAY50, padding: 5, fontSize: 8, color: GRAY600 },
  td: { flex: 1, padding: 5, fontSize: 9 },
  sigRow: { flexDirection: 'row', marginTop: 28 },
  sig: { flex: 1, marginRight: 24, borderTopWidth: 0.75, borderTopColor: NAVY, paddingTop: 4, fontSize: 8, color: GRAY600 },
  small: { fontSize: 7.5, color: GRAY600 },
})

// ---------------------------------------------------------------------------
// Vector icons
function Tick() {
  return (
    <Svg width={9} height={9} viewBox="0 0 12 12" style={{ marginRight: 5, marginTop: 1.5 }}>
      <Circle cx={6} cy={6} r={6} fill="#059669" />
      <Path d="M3.2 6.2 L5.2 8.1 L8.9 4.1" stroke="#FFFFFF" strokeWidth={1.6} fill="none" />
    </Svg>
  )
}
function Cross() {
  return (
    <Svg width={9} height={9} viewBox="0 0 12 12" style={{ marginRight: 5, marginTop: 1.5 }}>
      <Circle cx={6} cy={6} r={6} fill="#DC2626" />
      <Path d="M4 4 L8 8 M8 4 L4 8" stroke="#FFFFFF" strokeWidth={1.6} />
    </Svg>
  )
}
function Star() {
  return (
    <Svg width={9} height={9} viewBox="0 0 12 12" style={{ marginRight: 5, marginTop: 1.5 }}>
      <Circle cx={6} cy={6} r={6} fill={GOLD} />
      <Path d="M6 2.6 L6.9 4.9 L9.3 5 L7.4 6.5 L8.1 8.9 L6 7.5 L3.9 8.9 L4.6 6.5 L2.7 5 L5.1 4.9 Z" fill={NAVY} />
    </Svg>
  )
}
function Dot() {
  return (
    <Svg width={9} height={9} viewBox="0 0 12 12" style={{ marginRight: 5, marginTop: 1.5 }}>
      <Circle cx={6} cy={6} r={3} fill={NAVY} />
    </Svg>
  )
}

// ---------------------------------------------------------------------------
// Sri Lanka map: gray land, navy outline, gold numbered circles, dashed navy route.
type MapStop = { n: number; lat: number; lng: number }

function SriLankaMap({ stops, width }: { stops: MapStop[]; width: number }) {
  const { d, height } = sriLankaPath(width)
  const { project } = projector(width)
  const pts = stops.map((p) => ({ ...p, ...project(p.lat, p.lng) }))
  // Same place visited more than once: draw one circle with the first number.
  const drawn = new Map<string, (typeof pts)[number]>()
  for (const p of pts) {
    const k = `${p.x.toFixed(0)},${p.y.toFixed(0)}`
    if (!drawn.has(k)) drawn.set(k, p)
  }
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Path d={d} fill={LAND} stroke={NAVY} strokeWidth={1} />
      {pts.length > 1 && (
        <Polyline points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} fill="none" stroke={NAVY} strokeWidth={1.2} strokeDasharray="4,3" />
      )}
      {Array.from(drawn.values()).map((p) => (
        <G key={`${p.n}-${p.x}`}>
          <Circle cx={p.x} cy={p.y} r={7.5} fill={GOLD} stroke="#FFFFFF" strokeWidth={1.2} />
          <Text x={p.x} y={p.y + 2.6} fill={NAVY} textAnchor="middle" style={{ fontSize: p.n > 9 ? 6.2 : 7.2, fontWeight: 700 }}>
            {String(p.n)}
          </Text>
        </G>
      ))}
    </Svg>
  )
}

// ---------------------------------------------------------------------------
export type PdfInput = {
  kind: 'quotation' | 'agreement'
  brand: BrandInfo
  number: string
  version: number | null
  tourNumber: string | null
  guestName: string
  guestCountry: string | null
  tourStart: string | null
  tourEnd: string | null
  passengers: number | null
  vehicle: string | null
  driver: string | null
  driverLanguages: string[]
  driverLicence: string | null
  greeting: string | null
  totalPrice: number | null
  currency: string
  validUntil: string | null
  issuedAt: string
  stops: {
    day: number
    title: string
    district: string | null
    description: string | null
    note: string | null
    time: string | null
    lat: number | null
    lng: number | null
  }[]
  includes: string[]
  excludes: string[]
  paymentTerms: string[]
  complimentary: string[]
  termsVersion: number | null
  confirmation: BookingDoc['confirmation']
  acceptedName: string | null
}

function List({ items, icon }: { items: string[]; icon: 'tick' | 'cross' | 'star' | 'dot' }) {
  if (!items.length) return <Text style={s.small}>—</Text>
  return (
    <View>
      {items.map((t, i) => (
        <View key={i} style={s.li} wrap={false}>
          {icon === 'tick' ? <Tick /> : icon === 'cross' ? <Cross /> : icon === 'star' ? <Star /> : <Dot />}
          <Text style={s.liText}>{t}</Text>
        </View>
      ))}
    </View>
  )
}

function TravelDocument({ input }: { input: PdfInput }) {
  const isAgreement = input.kind === 'agreement'
  const located = input.stops
    .map((st, i) => ({ ...st, n: i + 1 }))
    .filter((st): st is typeof st & { lat: number; lng: number } => st.lat !== null && st.lng !== null)
  const km = kmPerDay(input.stops.map((st) => ({ day_number: st.day, lat: st.lat, lng: st.lng })))
  const days = Array.from(new Set(input.stops.map((st) => st.day))).sort((a, b) => a - b)
  const docLabel = isAgreement ? 'Tour agreement' : 'Quotation'
  const ref = isAgreement ? input.tourNumber ?? input.number : `${input.number}${input.version ? ` · v${input.version}` : ''}`
  const contact = [input.brand.phone, input.brand.email, input.brand.website].filter(Boolean).join('  ·  ')

  return (
    <Document title={`${docLabel} ${ref} — ${input.guestName}`} author={input.brand.name} creator={input.brand.name}>
      <Page size="A4" style={s.page}>
        <View style={s.band} fixed>
          <Text style={s.bandBrand}>{input.brand.name.toUpperCase()}</Text>
          <Text style={s.bandRight}>
            {docLabel} {ref}
          </Text>
        </View>

        <Text style={s.kicker}>{input.brand.tagline ?? 'Private tours of Sri Lanka'}</Text>
        <View style={s.titleBox}>
          <Text style={s.title}>
            {docLabel} for {input.guestName}
          </Text>
        </View>
        <Text style={s.sub}>
          {isAgreement ? `Tour number ${input.tourNumber}` : `Quotation ${input.number}${input.version ? `, version ${input.version}` : ''}`}
          {'  ·  '}Issued {formatDate(input.issuedAt)}
          {!isAgreement && input.validUntil ? `  ·  Valid until ${formatDate(input.validUntil)}` : ''}
        </Text>
        <View style={s.goldRule} />

        <View style={s.grid}>
          {(
            [
              ['Guest', input.guestName + (input.guestCountry ? ` (${input.guestCountry})` : '')],
              ['Dates', input.tourStart && input.tourEnd ? `${formatDate(input.tourStart)} – ${formatDate(input.tourEnd)}` : '—'],
              ['Passengers', input.passengers ? String(input.passengers) : '—'],
              ['Vehicle', input.vehicle ?? '—'],
              ['Driver', input.driver ? input.driver + (input.driverLanguages.length ? ` · ${input.driverLanguages.join(', ')}` : '') : 'To be confirmed'],
              ['Total price', input.totalPrice !== null ? formatMoney(input.totalPrice, input.currency) : '—'],
            ] as [string, string][]
          ).map(([k, v]) => (
            <View key={k} style={s.cell}>
              <Text style={s.cellLabel}>{k}</Text>
              <Text style={s.cellValue}>{v}</Text>
            </View>
          ))}
        </View>

        {input.greeting && !isAgreement ? <Text style={s.greeting}>{input.greeting}</Text> : null}

        {isAgreement && input.confirmation ? (
          <View wrap={false}>
            <Text style={s.h2}>Confirmation details</Text>
            <View style={s.table}>
              {(
                [
                  ['Arrival', [input.confirmation.arrival_date && formatDate(input.confirmation.arrival_date), formatTime(input.confirmation.arrival_time), input.confirmation.flight_number && `flight ${input.confirmation.flight_number}`].filter(Boolean).join(' · ')],
                  ['Pickup point', input.confirmation.pickup_point],
                  ['First hotel', input.confirmation.first_hotel],
                  ['Departure', [input.confirmation.departure_date && formatDate(input.confirmation.departure_date), formatTime(input.confirmation.departure_time), input.confirmation.departure_flight && `flight ${input.confirmation.departure_flight}`].filter(Boolean).join(' · ')],
                  ['Last drop point', input.confirmation.last_drop_point],
                  ['Passengers', input.confirmation.passenger_names?.join(', ')],
                  ['Special requests', input.confirmation.special_requests],
                  ['Driver licence (SLTDA)', input.driverLicence],
                ] as [string, string | null | undefined][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <View key={k} style={s.tr}>
                    <Text style={s.th}>{k}</Text>
                    <Text style={s.td}>{v}</Text>
                  </View>
                ))}
            </View>
          </View>
        ) : null}

        <View wrap={false}>
          <Text style={s.h2}>Your route</Text>
          <View style={s.mapRow}>
            <SriLankaMap stops={located.map((st) => ({ n: st.n, lat: st.lat, lng: st.lng }))} width={190} />
            <View style={s.legend}>
              {input.stops.slice(0, 26).map((st, i) => (
                <View key={i} style={s.legendRow}>
                  <View style={s.legendNum}>
                    <Text style={s.legendNumText}>{i + 1}</Text>
                  </View>
                  <Text style={s.legendText}>
                    {st.title}
                    <Text style={s.small}>  Day {st.day}</Text>
                  </Text>
                </View>
              ))}
              {input.stops.length > 26 ? <Text style={s.small}>+ {input.stops.length - 26} more stops in the itinerary</Text> : null}
              <Text style={[s.small, { marginTop: 6 }]}>Driving per day (estimate): {km.map((k) => `Day ${k.day} ~${k.km} km`).join(' · ')}</Text>
            </View>
          </View>
        </View>

        {days.map((day, dayIndex) => {
          const dayStops = input.stops.map((st, i) => ({ ...st, n: i + 1 })).filter((st) => st.day === day)
          return (
            <View key={day} wrap={false}>
              {dayIndex === 0 ? <Text style={s.h2}>Day by day</Text> : null}
              <View style={s.dayHead}>
                <Text style={s.dayHeadText}>Day {day}</Text>
                <Text style={s.dayHeadDate}>{input.tourStart ? formatDate(addDays(input.tourStart, day - 1), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''}</Text>
              </View>
              {dayStops.map((st) => (
                <View key={st.n} style={s.stop}>
                  <Text style={s.stopNum}>{st.n}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.stopTitle}>
                      {st.time ? `${formatTime(st.time)}  ` : ''}
                      {st.title}
                    </Text>
                    {st.district ? <Text style={s.stopMeta}>{st.district}</Text> : null}
                    {st.note ? <Text style={s.stopDesc}>{st.note}</Text> : st.description ? <Text style={s.stopDesc}>{st.description}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )
        })}

        <View style={s.priceBox} wrap={false}>
          <View style={s.priceHead}>
            <Text style={s.priceLabel}>Total price{input.passengers ? ` for ${input.passengers} passenger${input.passengers > 1 ? 's' : ''}` : ''}</Text>
            <Text style={s.priceValue}>{input.totalPrice !== null ? formatMoney(input.totalPrice, input.currency) : '—'}</Text>
          </View>
          <View style={s.cols}>
            <View style={s.col}>
              <Text style={s.colHead}>Price includes</Text>
              <List items={input.includes} icon="tick" />
            </View>
            <View style={s.col}>
              <Text style={s.colHead}>Price excludes</Text>
              <List items={input.excludes} icon="cross" />
            </View>
          </View>
          {input.complimentary.length ? (
            <View style={{ paddingHorizontal: 10, paddingBottom: 10 }}>
              <Text style={s.colHead}>Complimentary</Text>
              <List items={input.complimentary} icon="star" />
            </View>
          ) : null}
        </View>

        <View style={s.terms} wrap={false}>
          <Text style={s.colHead}>Payment terms</Text>
          <List items={input.paymentTerms} icon="dot" />
          {input.termsVersion ? <Text style={[s.small, { marginTop: 4 }]}>Terms version {input.termsVersion}</Text> : null}
        </View>

        {isAgreement ? (
          <View wrap={false}>
            <Text style={[s.small, { marginTop: 14 }]}>
              {input.acceptedName ? `Quotation accepted online by ${input.acceptedName}. ` : ''}
              By travelling with {input.brand.name} the guest agrees to the price and terms above.
            </Text>
            <View style={s.sigRow}>
              <Text style={s.sig}>For {input.brand.name}</Text>
              <Text style={s.sig}>Guest: {input.guestName}</Text>
            </View>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>{contact || input.brand.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export async function renderTravelPdf(input: PdfInput): Promise<Buffer> {
  registerFonts()
  return renderToBuffer(<TravelDocument input={input} />)
}

// ---------------------------------------------------------------------------
// Mapping helpers from the database JSON

function vehicleLine(v: { type_name: string | null; model: string | null; seats?: number | null; colour?: string | null } | null): string | null {
  if (!v) return null
  return [v.model, v.type_name && v.model ? `(${v.type_name})` : v.type_name, v.seats ? `${v.seats} seats` : null].filter(Boolean).join(' ')
}

export function quotationToPdf(q: QuotationDoc, fallbackBrand: BrandInfo): PdfInput {
  return {
    kind: 'quotation',
    brand: q.company ?? fallbackBrand,
    number: q.number,
    version: q.version,
    tourNumber: null,
    guestName: q.guest_name,
    guestCountry: q.guest_country,
    tourStart: q.tour_start,
    tourEnd: q.tour_end,
    passengers: q.passengers,
    vehicle: vehicleLine(q.vehicle),
    driver: q.driver?.full_name ?? null,
    driverLanguages: q.driver?.languages ?? [],
    driverLicence: q.driver?.sltda_license_no ?? null,
    greeting: q.greeting_text,
    totalPrice: q.total_price,
    currency: q.currency,
    validUntil: q.link_expires_at,
    issuedAt: q.sent_at ?? q.created_at,
    stops: q.stops.map((st) => ({
      day: st.day_number,
      title: st.title,
      district: st.district,
      description: st.description,
      note: st.note,
      time: st.start_time,
      lat: st.lat !== null ? Number(st.lat) : null,
      lng: st.lng !== null ? Number(st.lng) : null,
    })),
    includes: q.terms?.price_includes ?? [],
    excludes: q.terms?.price_excludes ?? [],
    paymentTerms: q.terms?.payment_terms ?? [],
    complimentary: q.complimentary ?? [],
    termsVersion: q.terms?.version ?? null,
    confirmation: null,
    acceptedName: q.accepted_name,
  }
}

export function bookingToPdf(b: BookingDoc, fallbackBrand: BrandInfo, acceptedName: string | null): PdfInput {
  return {
    kind: 'agreement',
    brand: b.company ?? fallbackBrand,
    number: b.code ? b.code.replace('L-', 'Q-') : b.tour_number,
    version: b.quotation_version,
    tourNumber: b.tour_number,
    guestName: b.guest_name,
    guestCountry: b.guest_country,
    tourStart: b.tour_start,
    tourEnd: b.tour_end,
    passengers: b.passengers,
    vehicle: vehicleLine(b.vehicle),
    driver: b.driver?.full_name ?? null,
    driverLanguages: b.driver?.languages ?? [],
    driverLicence: b.driver?.sltda_license_no ?? null,
    greeting: null,
    totalPrice: b.total_price,
    currency: b.currency,
    validUntil: null,
    issuedAt: new Date().toISOString(),
    stops: b.items.map((it) => ({
      day: it.day_number,
      title: it.title,
      district: it.location_text,
      description: it.description,
      note: null,
      time: it.start_time,
      lat: it.lat !== null ? Number(it.lat) : null,
      lng: it.lng !== null ? Number(it.lng) : null,
    })),
    includes: b.terms?.price_includes ?? [],
    excludes: b.terms?.price_excludes ?? [],
    paymentTerms: b.terms?.payment_terms ?? [],
    complimentary: b.complimentary ?? [],
    termsVersion: b.terms?.version ?? null,
    confirmation: b.confirmation,
    acceptedName,
  }
}
