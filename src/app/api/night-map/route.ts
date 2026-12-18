// The night map's arrows (Kyle 2026-12-18): ?gender=M|F&from=YYYY-MM-DD&dir=prev|next → the nearest day that way with
// something on the schedule; ?gender&date= → that day. Public, as the home page's own map is; cached 5 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { dayMap, stepNight } from '@/lib/nightMap'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { easternDate } from '@/lib/challenge'

const DAY = /^\d{4}-\d{2}-\d{2}$/
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, g = sp.get('gender') === 'F' ? 'F' : 'M'
  const from = sp.get('from') ?? '', date = sp.get('date') ?? '', dir = sp.get('dir')
  try {
    const today = easternDate()
    if (DAY.test(from) && (dir === 'prev' || dir === 'next')) { const m = await stepNight(g, from, dir); return NextResponse.json({ map: m ? { ...m, today } : null }, { headers: PUBLIC_CDN_HEADERS }) }
    if (DAY.test(date)) return NextResponse.json({ map: { ...(await dayMap(g, date)), today } }, { headers: PUBLIC_CDN_HEADERS })
    return NextResponse.json({ error: 'Give a date' }, { status: 400 })
  } catch (e) { console.error('[night-map api]', (e as Error).message); return NextResponse.json({ error: 'Could not load that day' }, { status: 500 }) }
}
