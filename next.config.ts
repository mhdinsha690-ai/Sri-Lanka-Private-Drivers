import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // react-pdf runs only on the server (route handlers) and must not be bundled.
  serverExternalPackages: ['@react-pdf/renderer'],
  // PDF fonts are read from disk at runtime; make sure Vercel ships them with the PDF routes.
  outputFileTracingIncludes: {
    '/api/**/*': ['./public/fonts/**/*'],
  },
  experimental: {
    serverActions: { bodySizeLimit: '2mb' },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // Private guest links should never be indexed.
        source: '/(q|track|driver-form)/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ]
  },
}

export default nextConfig
