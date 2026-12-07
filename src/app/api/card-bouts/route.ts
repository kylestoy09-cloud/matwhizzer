// A scheduled dual's projected bouts (Kyle 2026-12-06: My Schools runs a dual's team-score prediction from the home page):
// GET ?id=<card id> → { away, home, bouts: [{ weight, a, b }] }, the same lineups the match card projects
// (src/lib/matchCardSchedule.ts). The caller asks /api/h2h for each bout and adds them up as the card does. CDN-cached.
import { NextRequest, NextResponse } from 'next/server'
import { scheduledCard } from '@/lib/matchCardSchedule'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? ''
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  if (!UUID.test(id)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  const c = await scheduledCard(g, id)
  if (!c) return NextResponse.json({ error: 'No such card' }, { status: 404 })
  return NextResponse.json({
    away: { id: c.meet.school_a_id, name: c.meet.school_a }, home: { id: c.meet.school_b_id, name: c.meet.school_b },
    bouts: c.matches.map(m => ({ weight: Number(m.weight_class), a: m.wrestler_a_id ? { id: m.wrestler_a_id, name: m.wrestler_a_name } : null, b: m.wrestler_b_id ? { id: m.wrestler_b_id, name: m.wrestler_b_name } : null, newcomerA: !!m.newcomer_a, newcomerB: !!m.newcomer_b })),
  }, { headers: PUBLIC_CDN_HEADERS })
}
