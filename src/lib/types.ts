// Hand-written row types for the tables used by the app.

export type ActionState = { ok?: boolean; error?: string; message?: string; data?: Record<string, unknown> }

export type Role = { id: string; key: string; name: string; description?: string | null; is_system?: boolean }

export type Worker = {
  id: string
  username: string
  full_name: string
  phone: string | null
  email: string | null
  photo_key: string | null
  is_active: boolean
  must_change_password: boolean
  last_login_at?: string | null
  role: Role
  permissions: string[]
  driverId: string | null
}

export type Customer = {
  id: string
  full_name: string
  whatsapp: string | null
  email: string | null
  country: string | null
  photo_key: string | null
  source: string
  notes: string | null
  created_at: string
}

export type Lead = {
  id: string
  code: string
  customer_id: string
  stage: string
  stage_changed_at: string
  previous_stage: string | null
  owner_role_id: string | null
  owner_worker_id: string | null
  owner_due_date: string | null
  brand: string
  trip_summary: string | null
  first_message: string | null
  expected_start: string | null
  expected_end: string | null
  passengers: number | null
  lost_reason: string | null
  booking_id: string | null
  closed_at: string | null
  created_at: string
  updated_at: string
}

export type LeadWithRefs = Lead & {
  customer: Pick<Customer, 'id' | 'full_name' | 'whatsapp' | 'country' | 'photo_key' | 'email' | 'source' | 'notes'> | null
  owner_role: Pick<Role, 'id' | 'key' | 'name'> | null
  owner_worker: { id: string; full_name: string } | null
}

export type LeadEvent = {
  id: number
  lead_id: string
  event_type: string
  stage: string | null
  title: string
  body: string | null
  actor_type: 'worker' | 'guest' | 'system'
  actor_worker_id: string | null
  from_role_id: string | null
  to_role_id: string | null
  data: Record<string, unknown>
  created_at: string
  actor?: { full_name: string } | null
}

export type Place = {
  id: string
  name: string
  district: string | null
  category: string
  description: string | null
  lat: number
  lng: number
  photo_key: string | null
  typical_duration_min: number | null
  is_active: boolean
}

export type Quotation = {
  id: string
  lead_id: string
  version: number
  status: string
  public_token: string
  link_expires_at: string | null
  brand: string | null
  greeting_text: string | null
  tour_start: string | null
  tour_end: string | null
  passengers: number | null
  vehicle_type_id: string | null
  vehicle_id: string | null
  driver_id: string | null
  total_price: number | null
  currency: string
  complimentary: string[]
  terms_id: string | null
  pdf_key: string | null
  internal_note: string | null
  sent_at: string | null
  first_viewed_at: string | null
  last_viewed_at: string | null
  view_count: number
  accepted_at: string | null
  accepted_name: string | null
  declined_at: string | null
  decline_reason: string | null
  superseded_by: string | null
  created_at: string
}

export type Booking = {
  id: string
  tour_number: string
  lead_id: string
  quotation_id: string | null
  customer_id: string
  brand: string
  status: string
  tour_start: string
  tour_end: string
  passengers: number | null
  vehicle_type_id: string | null
  vehicle_model: string | null
  vehicle_id: string | null
  driver_id: string | null
  total_price: number | null
  currency: string
  terms_id: string | null
  agreement_pdf_key: string | null
  agreement_sent_at: string | null
  tracking_token: string
  cancel_reason: string | null
  created_at: string
}

export type Payment = {
  id: string
  booking_id: string
  type: string
  amount: number
  currency: string
  method: string
  received_by: string | null
  received_at: string
  recorded_by: string | null
  confirmed_by: string | null
  confirmed_at: string | null
  note: string | null
  created_at: string
}

export type Driver = {
  id: string
  worker_id: string | null
  full_name: string
  phone: string | null
  whatsapp: string | null
  email: string | null
  photo_key: string | null
  sltda_license_no: string | null
  languages: string[]
  status: string
  notes: string | null
}

export type Vehicle = {
  id: string
  vehicle_type_id: string
  model: string
  plate_number: string
  colour: string | null
  year: number | null
  seats: number | null
  photo_key: string | null
  status: string
  notes: string | null
}

export type VehicleType = { id: string; name: string; seat_capacity: number; animation_key: string; image_key: string | null; sort_order: number }

export type Terms = {
  id: string
  version: number
  price_includes: string[]
  price_excludes: string[]
  payment_terms: string[]
  is_current: boolean
  created_at: string
}

export type BrandInfo = {
  name: string
  short: string
  tagline?: string
  whatsapp?: string
  phone?: string
  email?: string
  website?: string
  logo_key?: string | null
}

// JSON returned by _quotation_json / _booking_json (see schema.sql)
export type DocStop = {
  day_number: number
  sort_order: number
  place_id: string | null
  title: string
  description: string | null
  district: string | null
  category: string | null
  lat: number | null
  lng: number | null
  photo_key: string | null
  note: string | null
  start_time: string | null
}

export type QuotationDoc = {
  id?: string
  lead_id?: string
  code?: string
  number: string
  version: number
  status: string
  brand: string
  guest_name: string
  guest_country: string | null
  greeting_text: string | null
  tour_start: string | null
  tour_end: string | null
  passengers: number | null
  total_price: number | null
  currency: string
  complimentary: string[]
  link_expires_at: string | null
  sent_at: string | null
  accepted_at: string | null
  accepted_name: string | null
  created_at: string
  public_token: string
  superseded_token: string | null
  vehicle: {
    type_name: string | null
    seat_capacity: number | null
    animation_key: string | null
    type_image_key: string | null
    model: string | null
    colour: string | null
    seats: number | null
    year: number | null
    photo_key: string | null
  } | null
  driver: { full_name: string; photo_key: string | null; sltda_license_no: string | null; languages: string[] } | null
  terms: { version: number; price_includes: string[]; price_excludes: string[]; payment_terms: string[] } | null
  stops: DocStop[]
  company: BrandInfo | null
}

export type DocItem = {
  id: string
  day_number: number
  sort_order: number
  item_date: string | null
  start_time: string | null
  place_id: string | null
  title: string
  description: string | null
  location_text: string | null
  lat: number | null
  lng: number | null
  photo_key: string | null
  category: string | null
  is_done: boolean
  done_at: string | null
}

export type BookingDoc = {
  id?: string
  lead_id?: string
  tour_number: string
  status: string
  brand: string
  code?: string
  quotation_version: number | null
  guest_name: string
  guest_whatsapp?: string | null
  guest_country: string | null
  tour_start: string
  tour_end: string
  passengers: number | null
  total_price: number | null
  currency: string
  greeting_text: string | null
  tracking_token?: string
  created_at: string
  vehicle: {
    type_name: string | null
    animation_key: string | null
    type_image_key: string | null
    model: string | null
    colour: string | null
    plate_number: string | null
    seats: number | null
    photo_key: string | null
  } | null
  driver: {
    full_name: string
    photo_key: string | null
    phone: string | null
    whatsapp: string | null
    sltda_license_no: string | null
    languages: string[]
  } | null
  confirmation: {
    arrival_date: string | null
    arrival_time: string | null
    flight_number: string | null
    pickup_point: string | null
    first_hotel: string | null
    last_drop_point: string | null
    departure_date: string | null
    departure_time: string | null
    departure_flight: string | null
    passenger_names: string[]
    special_requests: string | null
  } | null
  terms: { version: number; price_includes: string[]; price_excludes: string[]; payment_terms: string[] } | null
  complimentary: string[]
  items: DocItem[]
  company: BrandInfo | null
  // tracking only
  expired?: boolean
  open_requests?: number
  // driver only
  amount_due?: number
  payments?: { id: string; amount: number; currency: string; method: string; type: string; received_at: string; confirmed: boolean }[]
}

export type MapPoint = {
  lat: number
  lng: number
  label: string
  title: string
  subtitle?: string
  done?: boolean
}
