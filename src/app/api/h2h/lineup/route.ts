// H2H Teams by season (Kyle 2026-12-10, mock first): GET ?gender&school → { live, seasons } (this season, then every
// season the school has a postseason lineup on file); GET ?gender&school&season → { lineup } — a past season's postseason
// lineup (src/lib/historicLineup.ts), or this season's projected one (src/lib/matchCardSchedule.ts). Public; cached.
import { NextRequest, NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { getWorkingSeason } from '@/lib/season-context'
import { allStarPool, historicLineup, lineupSeasons, type SeasonLineup } from '@/lib/historicLineup'
import { projectLineups } from '@/lib/matchCardSchedule'

const WEIGHTS = { M: [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285], F: [100, 107, 114, 120, 126, 132, 138, 145, 152, 165, 185, 235] }

const past = (g: 'M' | 'F', school: number, season: number) =>
  unstable_cache(() => historicLineup(createSupabaseAdmin(), g, school, season), ['h2h-lineup-v2', g, String(school), String(season)], { revalidate: 86400, tags: ['h2h-lineup'] })()
const seasons = (g: 'M' | 'F', school: number) =>
  unstable_cache(() => lineupSeasons(createSupabaseAdmin(), g, school), ['h2h-lineup-seasons', g, String(school)], { revalidate: 3600, tags: ['h2h-lineup'] })()

const stars = (g: 'M' | 'F', school: number) =>
  unstable_cache(() => allStarPool(createSupabaseAdmin(), g, school, WEIGHTS[g]), ['h2h-allstar-v3', g, String(school)], { revalidate: 86400, tags: ['h2h-lineup'] })()

// ?allstar=1: the school's All Star pool, everyone it ever entered at each weight, best finish first (Kyle 2026-12-10)
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : 'M'
  const school = Number(p.get('school'))
  if (!Number.isInteger(school) || school <= 0) return NextResponse.json({ error: 'school required' }, { status: 400 })
  try {
    const live = (await getWorkingSeason(g)).id
    if (p.get('allstar') === '1') return NextResponse.json({ pool: await stars(g, school) }, { headers: PUBLIC_CDN_HEADERS })
    if (!p.get('season')) {
      const list = await seasons(g, school)
      return NextResponse.json({ live, seasons: [live, ...list.filter(s => s !== live)] }, { headers: PUBLIC_CDN_HEADERS })
    }
    const season = Number(p.get('season'))
    if (!Number.isInteger(season)) return NextResponse.json({ error: 'bad season' }, { status: 400 })
    let lineup: SeasonLineup | null
    if (season === live) {
      const m = (await projectLineups(createSupabaseAdmin(), g, live, [school])).get(school)
      lineup = { season, ladder: WEIGHTS[g], slots: WEIGHTS[g].map(w => { const x = m?.get(w); return { weight: w, id: x?.id ?? null, name: x?.name ?? '', record: null, finish: null } }), source: 'postseason' }
    } else lineup = await past(g, school, season)
    if (!lineup) return NextResponse.json({ error: 'No lineup on file for that season' }, { status: 404 })
    return NextResponse.json({ lineup, projected: season === live }, { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
