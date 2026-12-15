// A click on a sponsor banner (Kyle 2026-12-15): counted, then on to the sponsor's link.
//   GET ?id=<banner>&p=<page> → 302 to the banner's link
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { countBanner } from '@/lib/sponsors'
import { isSponsorPage } from '@/lib/sponsorPages'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? '', p = req.nextUrl.searchParams.get('p')
  const home = new URL('/', req.url)
  if (!UUID.test(id)) return NextResponse.redirect(home)
  const db = createSupabaseAdmin()
  const { data } = await db.from('sponsor_banners').select('link_url').eq('id', id).maybeSingle()
  if (!data?.link_url || !/^https?:\/\//i.test(data.link_url)) return NextResponse.redirect(home)
  await countBanner(db, id, isSponsorPage(p) ? p : 'other', 0, 1)
  return NextResponse.redirect(data.link_url, { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'origin' } })
}
