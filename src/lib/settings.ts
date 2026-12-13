import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BrandInfo } from '@/lib/types'

export type AppSettings = {
  brands: Record<string, BrandInfo>
  currencies: string[]
  default_currency: string
  quotation_link_days: number
  tracking_days_after_tour: number
  tour_number: { format: string; start: number }
  stage_owner_roles: Record<string, string>
  default_complimentary: string[]
  app_url: string
  lead_sources: string[]
}

export const DEFAULT_SETTINGS: AppSettings = {
  brands: {
    euro_asia: { name: 'Euro Asia', short: 'EA' },
    sl_private_driver: { name: 'Sri Lanka Private Driver', short: 'SL' },
  },
  currencies: ['USD', 'EUR', 'GBP', 'LKR'],
  default_currency: 'USD',
  quotation_link_days: 14,
  tracking_days_after_tour: 30,
  tour_number: { format: '{prefix}-{yy}-{seq}', start: 1001 },
  stage_owner_roles: {},
  default_complimentary: [],
  app_url: '',
  lead_sources: ['website', 'whatsapp', 'referral', 'other'],
}

export async function loadSettings(supabase: SupabaseClient): Promise<AppSettings> {
  const { data } = await supabase.from('settings').select('key, value')
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const row of (data ?? []) as { key: string; value: unknown }[]) out[row.key] = row.value
  return out as AppSettings
}

export function brandInfo(settings: AppSettings, brand: string | null | undefined): BrandInfo {
  return settings.brands[brand ?? 'euro_asia'] ?? DEFAULT_SETTINGS.brands.euro_asia!
}
