// The live Home Page Banners, site-wide (Kyle 2026-12-09; universal 2026-12-10): GET → switched on and inside their days
// (Eastern), in rotation order. Read in the browser so the home page stays cached; the page picks one per visit and
// keeps to its audience (signed-out / signed-in). Cached 5 minutes; a save in the tool clears it.
import { NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { liveOn, type HomeBanner, type LiveBanner } from '@/lib/homeBanners'

const easternDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const load = unstable_cache(async (): Promise<HomeBanner[]> => {
  const { data } = await createSupabaseAdmin().from('home_banners').select('*').eq('active', true).order('sort_order').order('created_at')
  return (data ?? []) as HomeBanner[]
}, ['home-banners-all'], { revalidate: 300, tags: ['home-banners'] })

export async function GET() {
  const day = easternDay()
  const rows: LiveBanner[] = (await load().catch(() => [])).filter(b => liveOn(b, day))
    .map(({ id, lead, body, link_text, link_href, bg_color, border_color, text_color, audience }) => ({ id, lead, body, link_text, link_href, bg_color, border_color, text_color, audience }))
  return NextResponse.json({ rows }, { headers: PUBLIC_CDN_HEADERS })
}
