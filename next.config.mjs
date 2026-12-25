export default {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ['@prisma/client','ioredis','web-push'],
  async headers() {
    return [{ source: '/:path*', headers: [
       { key:'X-Content-Type-Options', value:'nosniff' },
       { key:'Referrer-Policy', value:'same-origin' },
       { key:'X-Frame-Options', value:'DENY' }
    ] }]
  }
}
