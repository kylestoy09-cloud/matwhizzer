// Parent-scored duals: the monitor and the differences to settle (Kyle 2026-12-14; src/lib/parentDualCheck.ts). Admin only.
//   GET                                  → { duals: [every parent-scored dual + where it stands], differences: [open ones] }
//   POST { id, keep: 'source'|'parent' } → settles one difference (puts that version on the site if it isn't)
//   POST { action: 'recheck', card }     → compares the dual with the result emails already in
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { checkCardAgainstEmails, settleDifference } from '@/lib/parentDualCheck'

export const dynamic = 'force-dynamic'
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })

export async function GET() {
  if (!await getAdminUser()) return bad('Unauthorized', 401)
  const db = createSupabaseAdmin()
  const full = await db.from('live_duals').select('card_id, gender, meet_date, away_school_id, home_school_id, away_score, home_score, status, scorer_email, submitted_by, submitted_at, reviewed_at, dual_meet_id, checked_at, checked_source, check_result').eq('by_parent', true).order('meet_date', { ascending: false }).limit(300)
  if (full.error) return NextResponse.json({ duals: [], differences: [], needsMigration: true })
  const rows = full.data ?? []
  const { data: dis } = await db.from('dual_import_disagreements').select('id, gender, dual_meet_id, meet_date, what, live_value, import_value, card_id, weight, source, posted, created_at, resolved_at, resolution').not('card_id', 'is', null).order('created_at', { ascending: false }).limit(1000)
  const ids = [...new Set(rows.flatMap(d => [d.away_school_id, d.home_school_id]).filter(Boolean))] as number[]
  const { data: sch } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const name = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const openBy = new Map<string, number>(), allBy = new Map<string, number>()
  for (const x of dis ?? []) { allBy.set(x.card_id, (allBy.get(x.card_id) ?? 0) + 1); if (!x.resolved_at) openBy.set(x.card_id, (openBy.get(x.card_id) ?? 0) + 1) }
  const label = new Map(rows.map(d => [d.card_id as string, `${name.get(d.away_school_id) ?? 'Away'} at ${name.get(d.home_school_id) ?? 'Home'}`]))
  return NextResponse.json({
    duals: rows.map(d => {
      const open = openBy.get(d.card_id) ?? 0, all = allBy.get(d.card_id) ?? 0
      const state = d.status === 'live' ? (d.submitted_at ? 'waiting' : 'scoring') : !d.checked_at ? 'unchecked' : open ? 'differs' : all ? 'settled' : 'match'
      return { card: d.card_id, gender: d.gender, date: d.meet_date, away: name.get(d.away_school_id) ?? 'Away', home: name.get(d.home_school_id) ?? 'Home', away_score: d.away_score, home_score: d.home_score,
        by: d.submitted_by ?? d.scorer_email ?? null, state, open, differences: all, checked_at: d.checked_at, checked_source: d.checked_source, dual_meet_id: d.dual_meet_id }
    }),
    differences: (dis ?? []).filter(x => !x.resolved_at).map(x => ({ ...x, dual: label.get(x.card_id) ?? 'Dual' })),
  })
}

export async function POST(req: NextRequest) {
  const user = await getAdminUser()
  if (!user) return bad('Unauthorized', 401)
  const b = await req.json().catch(() => ({})) as { id?: number; keep?: string; action?: string; card?: string }
  const db = createSupabaseAdmin()
  if (b.action === 'recheck') {
    if (!b.card) return bad('card is required')
    return NextResponse.json(await checkCardAgainstEmails(db, b.card))
  }
  if (!Number.isInteger(b.id) || (b.keep !== 'source' && b.keep !== 'parent')) return bad('id and keep are required')
  const out = await settleDifference(db, b.id!, b.keep, user.email ?? null)
  return 'error' in out ? bad(out.error) : NextResponse.json(out)
}
