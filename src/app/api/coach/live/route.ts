// Coach area → Score (Kyle 2026-12-11: "give them their schedule, and they can select a match and that opens up the match
// card and the scoring app we've developed"). The same live scoring as /api/admin/live (src/lib/liveDual.ts), for a
// coach on a card their own school wrestles in. One scorer at a time: a coach can't take a dual over from someone still
// scoring it (seen in the last 2 minutes); an admin previewing can. Finalize saves the official result.
//   GET ?school&program&card → the live state
//   POST { school, program, card, action, ... } → claim | heartbeat | lineup | bout | start | finalize | stop {how: save|reset} (as the admin route)
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { type Program } from '@/lib/auth/coachAccess'
import { requireScorer } from '@/lib/auth/parentScorer'
import { claim, finalize, submitForReview, heartbeat, liveState, setBout, setLineup, setStart, stopScoring, addLiveDeduction, removeLiveDeduction } from '@/lib/liveDual'
import { cleanDeduction } from '@/lib/deductionTypes'
import { cardSchools } from '@/lib/coachSchedule'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

async function gate(school: number, program: Program | null, card: string) {
  // a coach, or a parent the program switched on to score (src/lib/auth/parentScorer.ts; requireCoach first)
  const c = await requireScorer(school, program)
  if (!c || !program) return null
  const teams = await cardSchools(program, card)
  return teams?.includes(school) ? c : null
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program, card = p.get('card') ?? ''
  if (!(await gate(school, program, card))) return bad('Unauthorized', 401)
  return NextResponse.json((await liveState(card)) ?? { live: false })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const school = Number(b.school), program = (b.program ?? null) as Program | null, card = String(b.card ?? '')
  const c = await gate(school, program, card)
  if (!c || !program) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin(), me = { id: c.userId, email: c.email }
  let out: Record<string, unknown>
  if (b.action === 'claim') out = await claim(card, program, me, c.isAdmin && b.takeover === true, db)
  else if (b.action === 'heartbeat') out = await heartbeat(card, me.id, db)
  else if (b.action === 'lineup') out = await setLineup(card, me.id, Number(b.weight), b.side === 'b' ? 'b' : 'a', b.wrestler_id ? String(b.wrestler_id) : null, db, typeof b.new_name === 'string' ? b.new_name : null)
  else if (b.action === 'bout') out = await setBout(card, me.id, Number(b.weight), { winner: b.winner === 'a' || b.winner === 'b' ? b.winner : null, result_type: b.result_type, winner_score: b.winner_score ?? null, loser_score: b.loser_score ?? null, fall_time_seconds: b.fall_time_seconds ?? null, actions: b.actions, scoring_mode: b.scoring_mode }, db)
  else if (b.action === 'start') out = await setStart(card, me.id, Number(b.weight), db)
  // a parent's result waits for Mat Whizzer (Kyle 2026-12-11: "we will verify all parent input duals"); a coach's is final
  else if (b.action === 'finalize') out = c.parent ? await submitForReview(card, me, db) : await finalize(card, me, db)
  // team point deductions (Kyle 2026-12-11): for the team or a wrestler; side a = away, b = home
  else if (b.action === 'deduct') { const d = cleanDeduction(b); out = 'error' in d ? d : await addLiveDeduction(card, me, d, db) }
  else if (b.action === 'undeduct') out = await removeLiveDeduction(card, me.id, Number(b.id), db)
  // stop scoring: save (keep the scores, free the dual) or reset (clear it back to not started)
  else if (b.action === 'stop') out = await stopScoring(card, me.id, b.how === 'reset' ? 'reset' : 'save', db)
  else return bad('unknown action')
  if (out.error) return NextResponse.json(out, { status: out.error === 'held' ? 409 : 400 })
  // a parent scoring: marked; a dual that isn't on the schedule (one a parent added) isn't live for the public
  if (c.parent && b.action === 'claim') {
    const { data: ev } = await db.from(program === 'F' ? 'girls_schedule_events' : 'boys_schedule_events').select('status').eq('id', card).maybeSingle()
    await db.from('live_duals').update({ by_parent: true, hidden: !!ev && ev.status !== 'pushed' }).eq('card_id', card)
  }
  if (b.action === 'claim' || b.action === 'finalize' || b.action === 'stop' || b.action === 'deduct' || b.action === 'undeduct') await logAdmin(db, { admin_email: me.email, action: `coach_live_dual_${b.action === 'stop' ? `stop_${b.how === 'reset' ? 'reset' : 'save'}` : b.action}`, entity_type: 'live_duals', entity_id: card, details: { ...out, school, program } })
  return NextResponse.json({ ...out, state: await liveState(card, db) })
}
