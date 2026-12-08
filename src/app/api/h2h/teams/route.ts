// The H2H tool's Teams tab (Kyle 2026-12-07): GET ?gender&away&home → the match card for those two teams, projected from
// this season's rosters (src/lib/matchCardSchedule.ts teamCard). Public; CDN-cached.
import { NextRequest, NextResponse } from 'next/server'
import { teamCard } from '@/lib/matchCardSchedule'
import { getWorkingSeason } from '@/lib/season-context'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { easternDate } from '@/lib/challenge'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const g = p.get('gender') === 'F' ? 'F' : 'M'
  const away = Number(p.get('away')), home = Number(p.get('home'))
  if (!Number.isInteger(away) || !Number.isInteger(home) || away <= 0 || home <= 0 || away === home) return NextResponse.json({ error: 'Pick two different teams' }, { status: 400 })
  try {
    const season = await getWorkingSeason(g)
    const card = await teamCard(g, season.id, away, home, easternDate())
    if (!card) return NextResponse.json({ error: 'No such team' }, { status: 404 })
    return NextResponse.json({ card }, { headers: PUBLIC_CDN_HEADERS })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
