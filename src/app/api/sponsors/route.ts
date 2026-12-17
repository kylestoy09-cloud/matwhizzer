// A page's sponsor banner (Kyle 2026-12-15): the Whizzer sponsors for the page and the sponsors of the schools on it.
//   GET ?page=<key>&g=M|F&schools=1,2,3 → { seconds, slots, school_slots, whizzer: [ad], schools: [{ school_id, ads, thanks }], thanksLook }
//   GET ?look=<school id>&g=M|F → { look, thanksLook }   one school's thank-you bar, for a school previewing a banner
// Read by the banner in the browser (public pages are shared copies, so nothing about it is rendered on the server).
// Shared for 2 minutes at the CDN.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { adFeed, layoutFor, schoolThanks, thanksLook } from '@/lib/sponsors'
import { SPONSOR_PAGES, isSponsorPage } from '@/lib/sponsorPages'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const lookId = Number(q.get('look'))
  if (Number.isInteger(lookId) && lookId > 0) {
    const db = createSupabaseAdmin(), gg = q.get('g') === 'F' ? 'F' : 'M'
    const [th, tl] = await Promise.all([schoolThanks(db, [lookId], gg), thanksLook(db)])
    return NextResponse.json({ look: th.get(lookId) ?? null, thanksLook: tl }, { headers: { 'Cache-Control': 'public, s-maxage=120' } })
  }
  const page = q.get('page')
  if (!isSponsorPage(page)) return NextResponse.json({ error: 'Unknown page' }, { status: 400 })
  const g = q.get('g') === 'F' ? 'F' : 'M'
  const pool = SPONSOR_PAGES.find(p => p.key === page)!.pool
  const ids = pool ? [...new Set((q.get('schools') ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 150) : []
  const db = createSupabaseAdmin()
  // &lay=<Page Layout key>: where the page's two windows sit (src/lib/sponsorPages.ts, two banners)
  const lay = (q.get('lay') ?? '').slice(0, 40)
  const layout = lay ? await layoutFor(db, lay) : null
  // two windows: the school window is its own, so the schools come back whatever the old split said
  const feed0 = await adFeed(db, page, g, ids, !!layout?.live || q.get('place') === '1')
  const feed = { ...feed0, layout }
  return NextResponse.json(feed, { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=60' } })
}
