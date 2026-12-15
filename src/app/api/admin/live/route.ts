// Live dual scoring, the scorer's side (match card Part 2). Admin only. src/lib/liveDual.ts
//   GET  ?card=<id>                          → the full state (incl. who is scoring)
//   POST { card, gender, action, ... }
//     claim { takeover? }                    start scoring / take over (409 'held' with the holder when someone is on it)
//     heartbeat                              still here
//     lineup { weight, side: 'a'|'b', wrestler_id | null, new_name? }   null = open weight (a forfeit); new_name (even '') = a New Wrestler
//     bout { weight, winner: 'a'|'b'|null, result_type, winner_score?, loser_score?, fall_time_seconds? }
//     start { weight }                       the weight the dual starts at (the order wraps round from it)
//     finalize                               the official dual (dual_meets + bouts, live_scored)
//     stop { how: 'save' | 'reset' }         stop scoring: keep the scores and free the dual, or clear it
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { claim, finalize, heartbeat, liveState, setBout, setLineup, setStart, stopScoring, addLiveDeduction, removeLiveDeduction } from '@/lib/liveDual'
import { cleanDeduction } from '@/lib/deductionTypes'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest) {
  if (!await getAdminUser()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const card = req.nextUrl.searchParams.get('card') ?? ''
  if (!UUID.test(card)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  return NextResponse.json((await liveState(card)) ?? { live: false })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const card = String(b.card ?? ''), g: 'M' | 'F' = b.gender === 'F' ? 'F' : 'M'
  if (!UUID.test(card)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  const db = createSupabaseAdmin(), me = { id: user.id, email: user.email ?? null }
  let out: Record<string, unknown>
  if (b.action === 'claim') out = await claim(card, g, me, b.takeover === true, db)
  else if (b.action === 'heartbeat') out = await heartbeat(card, me.id, db)
  else if (b.action === 'lineup') out = await setLineup(card, me.id, Number(b.weight), b.side === 'b' ? 'b' : 'a', b.wrestler_id ? String(b.wrestler_id) : null, db, typeof b.new_name === 'string' ? b.new_name : null)
  else if (b.action === 'bout') out = await setBout(card, me.id, Number(b.weight), { winner: b.winner === 'a' || b.winner === 'b' ? b.winner : null, result_type: b.result_type, winner_score: b.winner_score ?? null, loser_score: b.loser_score ?? null, fall_time_seconds: b.fall_time_seconds ?? null, actions: b.actions, scoring_mode: b.scoring_mode }, db)
  else if (b.action === 'start') out = await setStart(card, me.id, Number(b.weight), db)
  else if (b.action === 'finalize') out = await finalize(card, me, db)
  // team point deductions (Kyle 2026-12-11): for the team or a wrestler; side a = away, b = home
  else if (b.action === 'deduct') { const d = cleanDeduction(b); out = 'error' in d ? d : await addLiveDeduction(card, me, d, db) }
  else if (b.action === 'undeduct') out = await removeLiveDeduction(card, me.id, Number(b.id), db)
  // stop scoring: save (keep the scores, free the dual) or reset (clear it back to not started)
  else if (b.action === 'stop') out = await stopScoring(card, me.id, b.how === 'reset' ? 'reset' : 'save', db)
  else return NextResponse.json({ error: 'unknown action' }, { status: 400 })
  if (out.error) return NextResponse.json(out, { status: out.error === 'held' ? 409 : 400 })
  if (b.action === 'claim' || b.action === 'finalize' || b.action === 'stop' || b.action === 'deduct' || b.action === 'undeduct') await logAdmin(db, { admin_email: me.email, action: `live_dual_${b.action === 'stop' ? `stop_${b.how === 'reset' ? 'reset' : 'save'}` : b.action}`, entity_type: 'live_duals', entity_id: card, details: out })
  return NextResponse.json({ ...out, state: await liveState(card, db) })
}
