// The rankings hover (Kyle 2026-12-10): GET ?g=M|F&ref=wrestler:<id> | school:<id> → { name, ranks } — every ranking on
// the newest published week (src/lib/sevenThings.ts allRanks). Public (published rankings only), cached 5 minutes.
import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { allRanks, TAG_REF, type TagKind } from '@/lib/sevenThings'

// date + season (a finished dual): the rankings that stood that day (they don't change, so kept a day)
const load = (g: 'M' | 'F', kind: TagKind, id: string, on?: { date: string; seasonId: number }) =>
  unstable_cache(() => allRanks(createSupabaseAdmin(), g, kind, id, on), ['rank-hover', g, kind, id, on ? `${on.date}|${on.seasonId}` : 'now'], { revalidate: on ? 86400 : 300, tags: ['rank-hover'] })()

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  let g: 'M' | 'F' | null = p.get('g') === 'F' ? 'F' : p.get('g') === 'M' ? 'M' : null
  const ref = p.get('ref') ?? ''
  // the site-wide hover knows only the wrestler: the side is the wrestler's own
  if (!g && /^wrestler:[\w-]+$/i.test(ref)) {
    const { data } = await createSupabaseAdmin().from('wrestlers').select('gender').eq('id', ref.slice(ref.indexOf(':') + 1)).maybeSingle()
    g = data?.gender === 'F' ? 'F' : data?.gender === 'M' ? 'M' : null
  }
  if (!g || !TAG_REF.test(ref)) return NextResponse.json({ error: 'g and ref required' }, { status: 400 })
  const date = p.get('date'), season = Number(p.get('season'))
  const on = date && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isInteger(season) && season > 0 ? { date, seasonId: season } : undefined
  const kind = ref.slice(0, ref.indexOf(':')).toLowerCase() as TagKind, id = ref.slice(ref.indexOf(':') + 1)
  try {
    return NextResponse.json(await load(g, kind, id, on), { headers: PUBLIC_CDN_HEADERS })
  } catch {
    return NextResponse.json({ error: 'Could not read the rankings' }, { status: 500 })
  }
}
