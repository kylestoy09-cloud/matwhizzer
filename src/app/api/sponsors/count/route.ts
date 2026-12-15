// Times a sponsor banner was shown (Kyle 2026-12-15: "show me how many times a sponsor's banner posted"). The banner
// keeps its own tally and sends it about once a minute and when the page is left.
//   POST { page, shows: { <banner id>: n } } → { ok }
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { countBanner } from '@/lib/sponsors'
import { isSponsorPage } from '@/lib/sponsorPages'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { page?: string; shows?: Record<string, number> }
  if (!isSponsorPage(b.page) || !b.shows || typeof b.shows !== 'object') return NextResponse.json({ ok: true })
  const db = createSupabaseAdmin()
  // at most 20 banners a send, and no more turns than a minute and a half of 3-second slots could hold
  for (const [id, n] of Object.entries(b.shows).slice(0, 20)) {
    const shows = Math.min(30, Math.max(0, Math.round(Number(n) || 0)))
    if (UUID.test(id) && shows) await countBanner(db, id, b.page, shows, 0)
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
