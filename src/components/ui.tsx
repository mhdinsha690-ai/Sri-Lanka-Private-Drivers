import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import type { Tone } from '@/lib/constants'
import { initials } from '@/lib/format'

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

type Variant = 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra?: string) {
  return cn(
    'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed select-none whitespace-nowrap',
    size === 'md' ? 'min-h-11 px-4 text-[15px]' : 'min-h-9 px-3 text-sm',
    variant === 'primary' && 'bg-navy text-white hover:bg-navy-light',
    variant === 'gold' && 'bg-gold text-navy hover:brightness-105',
    variant === 'secondary' && 'border border-gray-300 bg-white text-navy hover:bg-gray-50',
    variant === 'ghost' && 'text-navy hover:bg-gray-50',
    variant === 'danger' && 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
    extra,
  )
}

export function Button({ variant = 'primary', size = 'md', className, ...props }: ComponentProps<'button'> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />
}

export function LinkButton({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />
}

export function ExtLinkButton({ variant = 'primary', size = 'md', className, ...props }: ComponentProps<'a'> & { variant?: Variant; size?: Size }) {
  return <a className={buttonClass(variant, size, className)} target="_blank" rel="noopener noreferrer" {...props} />
}

export function Card({ className, children, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('card', className)} {...props}>
      {children}
    </div>
  )
}

export function CardHeader({ title, action, subtitle }: { title: ReactNode; action?: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-gray-300/60 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-gray-600">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

const toneClass: Record<Tone, string> = {
  navy: 'bg-navy/8 text-navy ring-navy/15',
  gold: 'bg-gold-light text-[#7a5f0b] ring-gold/40',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  gray: 'bg-gray-50 text-gray-600 ring-gray-300',
}

export function Chip({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', toneClass[tone], className)}>
      {children}
    </span>
  )
}

export function Field({ label, hint, children, className }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  )
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('input', className)} {...props} />
}

export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <select className={cn('input pr-8', className)} {...props}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn('input min-h-24', className)} {...props} />
}

export function Checkbox({ label, className, ...props }: ComponentProps<'input'> & { label: ReactNode }) {
  return (
    <label className={cn('flex min-h-11 cursor-pointer items-center gap-3 text-sm', className)}>
      <input type="checkbox" className="size-5 rounded border-gray-300 accent-navy" {...props} />
      <span>{label}</span>
    </label>
  )
}

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-1 inline-block text-sm text-gray-600 hover:text-navy">
            ← {back.label}
          </Link>
        )}
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-gold">{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <div className="text-sm text-gray-600">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: 'gold' | 'navy' | 'red' }) {
  const inner = (
    <div
      className={cn(
        'card h-full p-4 transition-shadow',
        href && 'hover:shadow-lg',
        tone === 'gold' && 'border-l-4 border-gold',
        tone === 'red' && 'border-l-4 border-red-400',
        tone === 'navy' && 'border-l-4 border-navy',
      )}
    >
      <p className="text-xs font-medium tracking-wide text-gray-600 uppercase">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-gray-600">{hint}</p>}
    </div>
  )
  return href ? (
    <Link href={href} className="block">
      {inner}
    </Link>
  ) : (
    inner
  )
}

export function Avatar({ name, src, size = 40, className }: { name: string | null | undefined; src?: string | null; size?: number; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={name ?? ''} width={size} height={size} className={cn('shrink-0 rounded-full object-cover ring-2 ring-gold/50', className)} style={{ width: size, height: size }} />
  ) : (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-navy font-semibold text-gold ring-2 ring-gold/40', className)}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  )
}

export function Notice({ tone = 'gold', children, className }: { tone?: 'gold' | 'red' | 'green' | 'gray'; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-lg border-l-4 px-4 py-3 text-sm',
        tone === 'gold' && 'border-gold bg-gold-light text-navy',
        tone === 'red' && 'border-red-400 bg-red-50 text-red-800',
        tone === 'green' && 'border-emerald-400 bg-emerald-50 text-emerald-800',
        tone === 'gray' && 'border-gray-300 bg-gray-50 text-gray-600',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function Tabs({ tabs, active, baseHref }: { tabs: { key: string; label: string; count?: number }[]; active: string; baseHref: string }) {
  return (
    <nav className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-gray-300 px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={`${baseHref}${baseHref.includes('?') ? '&' : '?'}tab=${t.key}`}
          scroll={false}
          className={cn(
            '-mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-sm font-medium whitespace-nowrap',
            active === t.key ? 'border-gold text-navy' : 'border-transparent text-gray-600 hover:text-navy',
          )}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-gray-50 px-1.5 text-xs text-gray-600 ring-1 ring-gray-300">{t.count}</span>}
        </Link>
      ))}
    </nav>
  )
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v], i) => (
          <div key={i}>
            <dt className="text-xs font-medium tracking-wide text-gray-600 uppercase">{k}</dt>
            <dd className="mt-0.5 text-sm">{v}</dd>
          </div>
        ))}
    </dl>
  )
}
