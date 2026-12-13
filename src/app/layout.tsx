import type { Metadata, Viewport } from 'next'
import { Inter, Playfair_Display } from 'next/font/google'
import 'leaflet/dist/leaflet.css'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', weight: ['600', '700'], display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Euro Asia | Travel Operations', template: '%s · Euro Asia' },
  description: 'Euro Asia | Sri Lanka Private Driver — customer pipeline, quotations, bookings and tours.',
  applicationName: 'Euro Asia Ops',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Euro Asia', statusBarStyle: 'black-translucent' },
}

export const viewport: Viewport = {
  themeColor: '#0B1F3A',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      {/* suppressHydrationWarning: browser extensions (e.g. Grammarly) add attributes to <body> */}
      <body className="min-h-dvh font-sans" suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}
