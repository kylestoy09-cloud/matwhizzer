import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // one address: the Vercel default address sends everything to matwhizzer.com (crawlers were reading
  // both copies of the site, 2026-11-09)
  // Vercel's network keeps each public page 2 minutes per address (season-readiness review 2026-11-30): pages that
  // read the visitor were rebuilt on every visit (only the home page was ever cached). The season rides in the
  // address (src/proxy.ts) and nothing on these pages depends on who is signed in (admin controls are decided in the
  // browser), so one copy serves everyone. Full pages and in-app navigation data are kept apart (the Vary header).
  // Data is also cached 5 minutes (src/lib/supabase/public-cached.ts): a new result shows within ~8 minutes.
  async headers() {
    const cdn = [{ key: 'Vercel-CDN-Cache-Control', value: 's-maxage=120, stale-while-revalidate=60' }]
    return ['/boys/:path*', '/girls/:path*', '/standings', '/conferences/:path*', '/groups/:path*', '/sections/:path*', '/ghost-champions',
      '/postseason/:path*', '/tournaments/:path*', '/meets/:path*', '/jamborees/:path*', '/schools/:path*', '/leaderboards', '/articles/:path*']
      .map(source => ({ source, headers: cdn }))
  },
  async redirects() {
    return [{ source: '/:path*', has: [{ type: 'host', value: 'matwhizzer.vercel.app' }], destination: 'https://matwhizzer.com/:path*', permanent: true }]
  },
  // the Import review tab's practice files (src/app/api/admin/bracket-intake/sample) are read from disk at run time
  outputFileTracingIncludes: {
    '/api/admin/bracket-intake/sample': ['./data/bracket_intake/**'],
    '/api/seven-things/header': ['./public/fonts/StardosStencil-Bold.ttf'],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'vhffduvgcljvhtlyqgcd.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
};

export default nextConfig;
