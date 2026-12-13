// Labels and options shared by the whole app (mirror the enums in supabase/schema.sql).

export const PIPELINE_STAGES = [
  { key: 'new_entry', label: 'New entry', short: 'New' },
  { key: 'greetings_itinerary', label: 'Greetings / Itinerary', short: 'Greeting' },
  { key: 'quotation', label: 'Quotation', short: 'Quote' },
  { key: 'inquiry', label: 'Inquiry', short: 'Inquiry' },
  { key: 'confirmation', label: 'Confirmation', short: 'Confirm' },
  { key: 'confirmation_details', label: 'Confirmation details', short: 'Details' },
  { key: 'sending_pdf', label: 'Sending PDF', short: 'PDF' },
  { key: 'all_done', label: 'All done', short: 'Done' },
] as const

export type PipelineStage = (typeof PIPELINE_STAGES)[number]['key']
export type LeadStage = PipelineStage | 'lost' | 'cancelled'

export const ALL_STAGES: { key: LeadStage; label: string }[] = [
  ...PIPELINE_STAGES.map((s) => ({ key: s.key as LeadStage, label: s.label })),
  { key: 'lost', label: 'Lost' },
  { key: 'cancelled', label: 'Cancelled' },
]

export function stageLabel(stage: string | null | undefined): string {
  return ALL_STAGES.find((s) => s.key === stage)?.label ?? String(stage ?? '')
}

export function stageIndex(stage: string): number {
  return PIPELINE_STAGES.findIndex((s) => s.key === stage)
}

export const CLOSED_STAGES: LeadStage[] = ['all_done', 'lost', 'cancelled']

export const BRANDS = [
  { key: 'euro_asia', label: 'Euro Asia' },
  { key: 'sl_private_driver', label: 'Sri Lanka Private Driver' },
] as const
export type Brand = (typeof BRANDS)[number]['key']

export function brandLabel(brand: string | null | undefined): string {
  return BRANDS.find((b) => b.key === brand)?.label ?? 'Euro Asia'
}

export const QUOTATION_STATUSES: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'gray' },
  sent: { label: 'Sent', tone: 'navy' },
  viewed: { label: 'Viewed', tone: 'amber' },
  accepted: { label: 'Accepted', tone: 'green' },
  declined: { label: 'Declined', tone: 'red' },
  expired: { label: 'Expired', tone: 'red' },
  superseded: { label: 'Superseded', tone: 'gray' },
}

export const BOOKING_STATUSES: Record<string, { label: string; tone: Tone }> = {
  confirmed: { label: 'Confirmed', tone: 'navy' },
  ongoing: { label: 'Ongoing', tone: 'gold' },
  completed: { label: 'Completed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
}

export const VEHICLE_STATUSES: Record<string, { label: string; tone: Tone }> = {
  pending_review: { label: 'Waiting approval', tone: 'amber' },
  available: { label: 'Available', tone: 'green' },
  on_tour: { label: 'On tour', tone: 'gold' },
  maintenance: { label: 'Maintenance', tone: 'amber' },
  inactive: { label: 'Inactive', tone: 'gray' },
}

export const DRIVER_STATUSES: Record<string, { label: string; tone: Tone }> = {
  pending_review: { label: 'Waiting approval', tone: 'amber' },
  active: { label: 'Active', tone: 'green' },
  inactive: { label: 'Inactive', tone: 'gray' },
}

export const PLACE_CATEGORIES = [
  { key: 'heritage', label: 'Heritage' },
  { key: 'nature', label: 'Nature' },
  { key: 'wildlife', label: 'Wildlife' },
  { key: 'beach', label: 'Beach' },
  { key: 'hill_country', label: 'Hill country' },
  { key: 'city', label: 'City' },
  { key: 'temple', label: 'Temple' },
  { key: 'train', label: 'Train' },
  { key: 'adventure', label: 'Adventure' },
  { key: 'airport', label: 'Airport' },
  { key: 'other', label: 'Other' },
] as const

export function categoryLabel(c: string | null | undefined) {
  return PLACE_CATEGORIES.find((x) => x.key === c)?.label ?? 'Other'
}

export const PAYMENT_TYPES = [
  { key: 'first_50', label: 'First 50%' },
  { key: 'final_50', label: 'Final 50%' },
  { key: 'other', label: 'Other' },
] as const

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Cash' },
  { key: 'bank_transfer', label: 'Bank transfer' },
  { key: 'card', label: 'Card' },
  { key: 'other', label: 'Other' },
] as const

export function paymentTypeLabel(t: string) {
  return PAYMENT_TYPES.find((x) => x.key === t)?.label ?? t
}
export function paymentMethodLabel(t: string) {
  return PAYMENT_METHODS.find((x) => x.key === t)?.label ?? t
}

export const REMINDER_ANCHORS = [
  { key: 'tour_start', label: 'Tour start' },
  { key: 'tour_end', label: 'Tour end' },
  { key: 'quotation_sent', label: 'Quotation sent (no reply)' },
  { key: 'lead_created', label: 'Case created' },
] as const

export const LANGUAGES = ['English', 'German', 'French', 'Italian', 'Spanish', 'Dutch', 'Russian', 'Chinese', 'Japanese', 'Hindi', 'Sinhala', 'Tamil']

export const PLACEHOLDERS = ['{guest_name}', '{quotation_link}', '{tracking_link}', '{tour_number}', '{driver_name}', '{brand_name}']

export type Tone = 'navy' | 'gold' | 'green' | 'amber' | 'red' | 'gray'

// Navigation (filtered by permission in the shell)
export type NavItem = { href: string; label: string; icon: string; perm?: string; driver?: boolean; adminArea?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/cases', label: 'Cases', icon: 'cases', perm: 'cases.view' },
  { href: '/quotations', label: 'Quotations', icon: 'quotations', perm: 'quotations.view' },
  { href: '/bookings', label: 'Bookings', icon: 'bookings', perm: 'bookings.view' },
  { href: '/payments', label: 'Payments', icon: 'payments', perm: 'payments.view' },
  { href: '/tours', label: 'My tours', icon: 'tours', driver: true },
  { href: '/admin', label: 'Admin', icon: 'admin', adminArea: true },
]

export const ADMIN_MODULES: { href: string; label: string; description: string; perm: string; icon: string }[] = [
  { href: '/admin/workers', label: 'Workers', description: 'Add workers, usernames, temporary passwords, disable logins.', perm: 'workers.manage', icon: 'workers' },
  { href: '/admin/roles', label: 'Roles', description: 'Add roles and tick which permissions each role has.', perm: 'roles.manage', icon: 'roles' },
  { href: '/admin/places', label: 'Places', description: 'Places list with map picker. The single source for every stop.', perm: 'places.manage', icon: 'places' },
  { href: '/admin/templates', label: 'Itinerary templates', description: 'Saved routes such as Cultural Triangle 5 days.', perm: 'templates.manage', icon: 'templates' },
  { href: '/admin/vehicles', label: 'Vehicles', description: 'Vehicles with several drivers each, photos and status.', perm: 'fleet.edit', icon: 'vehicles' },
  { href: '/admin/drivers', label: 'Drivers', description: 'Driver profiles, licences, languages, logins and approvals.', perm: 'fleet.edit', icon: 'drivers' },
  { href: '/admin/invites', label: 'Driver invite links', description: 'One-time links drivers use to register themselves.', perm: 'fleet.edit', icon: 'invites' },
  { href: '/admin/messages', label: 'Message templates', description: 'Greeting and follow-up texts with placeholders.', perm: 'messages.manage', icon: 'messages' },
  { href: '/admin/terms', label: 'Terms', description: 'Price includes, excludes and payment terms (versioned).', perm: 'terms.edit', icon: 'terms' },
  { href: '/admin/reminders', label: 'Reminders', description: 'Rules such as 2 days before tour start.', perm: 'reminders.manage', icon: 'reminders' },
  { href: '/admin/reports', label: 'Reports', description: 'Bookings per month, revenue, quotation to booking rate.', perm: 'reports.view', icon: 'reports' },
  { href: '/admin/audit', label: 'Audit log', description: 'Who changed what and when.', perm: 'audit.view', icon: 'audit' },
  { href: '/admin/settings', label: 'Settings', description: 'Brands, currencies, link expiry, stage-to-role mapping.', perm: 'settings.edit', icon: 'settings' },
]
