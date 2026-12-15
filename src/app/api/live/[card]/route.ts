// A match card's live score, for everyone (match card Part 2, Kyle 2026-12-02): the card polls this every few seconds
// while a dual is being scored. GET → LiveState or { live: false }. Shared for 3 seconds at the CDN.
import { NextRequest, NextResponse } from 'next/server'
import { liveState } from '@/lib/liveDual'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(_req: NextRequest, { params }: { params: Promise<{ card: string }> }) {
  const { card } = await params
  if (!UUID.test(card)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  const raw = await liveState(card)
  // a dual a parent added (not on the schedule) isn't live until Mat Whizzer approves it (Kyle 2026-12-11)
  const s = raw?.hidden ? null : raw
  // the scorer's email stays private: viewers only see that someone is scoring
  // (and who added a deduction)
  const out = s ? { live: true, ...s, scorer: { holding: s.scorer.holding }, by_parent: undefined, hidden: undefined, submitted_at: undefined,
    // a parent's submitted result, waiting for Mat Whizzer (Kyle 2026-12-11): "Final score being checked", not live
    checking: !!s.submitted_at,
    // a New Wrestler's typed name is never public (unresolved = TBD)
    bouts: s.bouts.map(b => ({ ...b, away_new_name: undefined, home_new_name: undefined, away_name: b.away_new ? 'TBD' : b.away_name, home_name: b.home_new ? 'TBD' : b.home_name })), deductions: s.deductions.map(({ id, side, points, label, weight }) => ({ id, side, points, label, weight })) } : { live: false }
  // a 3-second shared copy: every fan polling every 5 s costs the database one read per 3 s per dual
  return NextResponse.json(out, { headers: { 'Cache-Control': 'public, s-maxage=3, stale-while-revalidate=2' } })
}
