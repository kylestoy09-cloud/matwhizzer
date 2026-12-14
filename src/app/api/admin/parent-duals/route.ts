// Parent duals to verify (Kyle 2026-12-11: "we will verify all parent input duals"). Admin only.
//   GET  → { duals: [{ card, gender, date, away, home, away_score, home_score, submitted_by, submitted_at, added, bouts }] }
//   POST { card, action: 'approve' | 'reject' } → approve finalizes it as the official dual (a parent-added dual goes on
//        the schedule); reject clears it
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { liveState, approveParentDual, rejectParentDual } from '@/lib/liveDual'
import { logAdmin } from '@/lib/adminLog'
import { checkCardAgainstEmails } from '@/lib/parentDualCheck'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const RES: Record<string, string> = { FALL: 'Fall', TF: 'TF', MD: 'MD', DEC: 'Dec', FORFEIT: 'For.', INJ: 'Inj.', DQ: 'DQ', DFF: 'Dbl For.' }

export async function GET() {
  if (!await getAdminUser()) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const { data, error } = await db.from('live_duals').select('card_id, gender, meet_date, away_school_id, home_school_id, submitted_by, submitted_at').eq('by_parent', true).eq('status', 'live').not('submitted_at', 'is', null).order('submitted_at')
  if (error) return NextResponse.json({ duals: [], needsMigration: true })
  const ids = [...new Set((data ?? []).flatMap(d => [d.away_school_id, d.home_school_id]).filter(Boolean))] as number[]
  const { data: sch } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const name = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const duals = []
  for (const d of data ?? []) {
    const s = await liveState(d.card_id as string, db)
    if (!s) continue
    const { data: ev } = await db.from(d.gender === 'F' ? 'girls_schedule_events' : 'boys_schedule_events').select('status').eq('id', d.card_id).maybeSingle()
    duals.push({
      card: d.card_id, gender: d.gender, date: d.meet_date, away: name.get(d.away_school_id) ?? 'Away', home: name.get(d.home_school_id) ?? 'Home',
      away_score: s.away_score, home_score: s.home_score, submitted_by: d.submitted_by, submitted_at: d.submitted_at,
      added: !!ev && ev.status !== 'pushed',
      bouts: s.bouts.map(b => ({ weight: b.weight, away: b.away_name, home: b.home_name, winner: b.winner, result: b.result_type ? RES[b.result_type] ?? b.result_type : null, score: b.winner_score != null ? `${b.winner_score}-${b.loser_score ?? ''}` : null, fall: b.fall_time_seconds })),
      deductions: s.deductions.map(x => ({ side: x.side, points: x.points, label: x.label })),
    })
  }
  return NextResponse.json({ duals })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { card?: string; action?: string }
  if (!b.card) return bad('card is required')
  const db = createSupabaseAdmin()
  const me = { id: user.id, email: user.email ?? null }
  const out = b.action === 'approve' ? await approveParentDual(b.card, me, db) : b.action === 'reject' ? await rejectParentDual(b.card, me, db) : { error: 'Unknown action' }
  if ('error' in out && out.error) return bad(out.error)
  await logAdmin(db, { admin_email: me.email, action: `parent_dual_${b.action}`, entity_type: 'live_duals', entity_id: b.card, details: out })
  // approved: if its official result is already in the inbox, it is checked against it now (src/lib/parentDualCheck.ts)
  if (b.action === 'approve') await checkCardAgainstEmails(db, b.card).catch(() => null)
  return NextResponse.json(out)
}
