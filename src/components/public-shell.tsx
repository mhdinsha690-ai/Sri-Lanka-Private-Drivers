import type { ReactNode } from 'react'
import { Mail, MessageCircle, Phone, Globe } from 'lucide-react'
import { whatsappLink } from '@/lib/format'
import type { BrandInfo } from '@/lib/types'

/** Frame for guest-facing pages: navy header with gold line, brand contact footer. */
export function PublicShell({ company, logoUrl, children }: { company: BrandInfo | null; logoUrl?: string | null; children: ReactNode }) {
  const name = company?.name ?? 'Euro Asia'
  return (
    <div className="min-h-dvh bg-gray-50">
      <header className="gold-line bg-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={name} className="h-10 w-auto" />
          ) : (
            <span className="flex size-10 items-center justify-center rounded-full bg-gold font-display text-lg font-bold text-navy">{company?.short ?? 'EA'}</span>
          )}
          <div>
            <p className="font-display text-xl leading-tight font-bold text-white">{name}</p>
            {company?.tagline && <p className="text-xs text-gold-light">{company.tagline}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      <footer className="border-t border-gray-300 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2 px-4 py-5 text-sm text-gray-600">
          <span className="font-semibold text-navy">{name}</span>
          {company?.whatsapp && (
            <a href={whatsappLink(company.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-navy">
              <MessageCircle className="size-4" /> {company.whatsapp}
            </a>
          )}
          {company?.phone && (
            <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 hover:text-navy">
              <Phone className="size-4" /> {company.phone}
            </a>
          )}
          {company?.email && (
            <a href={`mailto:${company.email}`} className="inline-flex items-center gap-1 hover:text-navy">
              <Mail className="size-4" /> {company.email}
            </a>
          )}
          {company?.website && (
            <a href={company.website.startsWith('http') ? company.website : `https://${company.website}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-navy">
              <Globe className="size-4" /> {company.website.replace(/^https?:\/\//, '')}
            </a>
          )}
        </div>
      </footer>
    </div>
  )
}

export function PublicMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card mx-auto max-w-lg p-8 text-center">
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      {children && <div className="mt-3 text-sm text-gray-600">{children}</div>}
    </div>
  )
}
