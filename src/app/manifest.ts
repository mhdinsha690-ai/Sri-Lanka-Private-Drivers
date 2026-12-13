import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Euro Asia | Travel Operations',
    short_name: 'Euro Asia',
    description: 'Customer pipeline, quotations, bookings and tours.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#F4F5F7',
    theme_color: '#0B1F3A',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
    ],
  }
}
