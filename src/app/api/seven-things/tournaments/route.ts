// A 7 Things edition's Tournament Report (Kyle 2026-12-16), loaded when a reader opens that tab.
// GET ?g=M|F&date=<the edition's match day> → { data, settings }. Only for a match day whose edition is out and has the
// report in it; anything else is a 404. Public and CDN-cached like the other public reads.
import { NextResponse } from 'next/server'
import { dayTournaments, liveEditions } from '@/lib/sevenThingsPublic'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export async function GET(req: Request) {
  const u = new URL(req.url)
  const g = u.searchParams.get('g') === 'F' ? 'F' : 'M'
  const date = u.searchParams.get('date') ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'date required' }, { status: 400 })
  try {
    const out = (await liveEditions(g)).some(e => e.covers === date)
    const rep = out ? await dayTournaments(g, date) : null
    if (!rep) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(rep, { headers: PUBLIC_CDN_HEADERS })
  } catch { return NextResponse.json({ error: 'Not available' }, { status: 500 }) }
}
