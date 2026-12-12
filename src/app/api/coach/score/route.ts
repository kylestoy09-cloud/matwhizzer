// Coach area → Score: the program's matches this season, one match card each (a dual, or each of the school's pairings
// at a tri / quad), with where its scoring stands (not started / live / final).
//   GET ?school&program → { cards: [{ card, date, time, label, live: null | 'live' | 'final', dual_meet_id }] }
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { type Program } from '@/lib/auth/coachAccess'
import { requireScorer } from '@/lib/auth/parentScorer'
import { getWorkingSeason } from '@/lib/season-context'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const school = Number(p.get('school')), program = p.get('program') as Program
  const scorer = await requireScorer(school, program)
  if (!scorer) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  const side = program === 'F' ? 'girls' : 'boys'
  const { data: evs } = await db.from(`${side}_schedule_events`).select('id, kind, title, date_start, meet_time, home_school_id, host_school_id, teams, other_teams')
    .eq('season_id', season.id).eq('status', 'pushed').contains('teams', [school]).in('kind', ['dual', 'tri', 'quad']).order('date_start')
  // a parent also sees the duals they added that aren't on the schedule yet (Kyle 2026-12-11)
  const { data: added } = scorer.parent
    ? await db.from(`${side}_schedule_events`).select('id, kind, title, date_start, meet_time, home_school_id, host_school_id, teams, other_teams').eq('season_id', season.id).eq('status', 'review').eq('parent_user_id', scorer.userId).contains('teams', [school])
    : { data: [] }
  const addedIds = new Set((added ?? []).map(e => e.id as string))
  if (added?.length) evs?.push(...added)
  const multi = (evs ?? []).filter(e => e.kind !== 'dual').map(e => e.id)
  const { data: pairs } = multi.length ? await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b, status').in('event_id', multi).or(`school_a.eq.${school},school_b.eq.${school}`).neq('status', 'didnt_happen') : { data: [] }
  const ids = new Set<number>()
  for (const e of evs ?? []) for (const t of e.teams as number[]) ids.add(t)
  const { data: sch } = ids.size ? await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', [...ids]) : { data: [] }
  const name = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
  const cards: { card: string; date: string; time: string | null; label: string; where: string }[] = []
  for (const e of evs ?? []) {
    if (e.kind === 'dual') {
      const opp = (e.teams as number[]).find(t => t !== school)
      if (opp == null) continue   // an out-of-state opponent: no card to score yet
      cards.push({ card: e.id, date: e.date_start, time: e.meet_time, label: name.get(opp) ?? 'TBD', where: e.home_school_id === school ? 'home' : e.home_school_id != null ? 'away' : 'neutral' })
    } else {
      for (const m of (pairs ?? []).filter(x => x.event_id === e.id)) {
        const opp = m.school_a === school ? m.school_b : m.school_a
        cards.push({ card: m.id, date: e.date_start, time: e.meet_time, label: `${name.get(opp) ?? 'TBD'} (${e.title ?? (e.kind === 'tri' ? 'Tri' : 'Quad')})`, where: e.host_school_id === school ? 'home' : e.host_school_id != null ? 'away' : 'neutral' })
      }
    }
  }
  const { data: live } = cards.length ? await db.from('live_duals').select('*').in('card_id', cards.map(c => c.card)) : { data: [] }
  const st = new Map((live ?? []).map(l => [l.card_id as string, l]))
  // 'submitted': a parent's result waiting for Mat Whizzer; added: a dual a parent added (not on the schedule yet)
  cards.sort((a, b) => a.date.localeCompare(b.date))
  return NextResponse.json({ cards: cards.map(c => { const l = st.get(c.card); return { ...c, live: l?.status === 'live' && l?.submitted_at ? 'submitted' : (l?.status as string | undefined) ?? null, dual_meet_id: l?.dual_meet_id ?? null, added: addedIds.has(c.card) } }), parent: scorer.parent })
}

// A parent adds a dual that isn't on the schedule, to score it (Kyle 2026-12-11: "if no dual is set up, they still can
// score it, but it won't be live and whizzer has to approve it before it goes live").
//   POST { school, program, opponent, date, where: 'home' | 'away' | 'neutral' } → { card, scheduled }
//   A dual already on the schedule that day between the two: that one (scored live, as usual). Otherwise a schedule event
//   in 'review' with parent_user_id: not public; Mat Whizzer's approval of the result puts it on the schedule.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { school?: number; program?: Program; opponent?: number; date?: string; where?: string }
  const school = Number(b.school), program = b.program === 'F' ? 'F' : b.program === 'M' ? 'M' : null
  const scorer = await requireScorer(school, program)
  if (!scorer || !program) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!scorer.parent) return NextResponse.json({ error: 'Coaches add duals on the Schedule page' }, { status: 400 })
  const opp = Number(b.opponent), date = String(b.date ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'Pick the date' }, { status: 400 })
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  const side = program === 'F' ? 'girls' : 'boys', evT = `${side}_schedule_events`
  const { data: sch } = await db.from(`${side}_schools`).select('school_id, display_name').in('school_id', [school, opp])
  const nameOf = new Map((sch ?? []).map(s => [s.school_id as number, s.display_name as string]))
  if (!Number.isInteger(opp) || opp === school || !nameOf.has(opp)) return NextResponse.json({ error: 'Pick the other team' }, { status: 400 })
  const lo = Math.min(school, opp), hi = Math.max(school, opp)
  const { data: real } = await db.from(evT).select('id').eq('season_id', season.id).eq('key', `dual|${date}|${lo}|${hi}`).eq('status', 'pushed').maybeSingle()
  if (real) return NextResponse.json({ card: real.id, scheduled: true })
  const key = `parent|${date}|${lo}|${hi}|${scorer.userId}`
  const { data: mine } = await db.from(evT).select('id, status').eq('season_id', season.id).eq('key', key).maybeSingle()
  if (mine && mine.status !== 'hidden') return NextResponse.json({ card: mine.id, scheduled: false })
  const where = b.where === 'away' ? 'away' : b.where === 'neutral' ? 'neutral' : 'home'
  const home = where === 'home' ? school : where === 'away' ? opp : null
  const me = nameOf.get(school) ?? 'Us', them = nameOf.get(opp)!
  const now = new Date().toISOString()
  const row = {
    season_id: season.id, key, kind: 'dual', date_start: date, teams: [school, opp], other_teams: [], out_of_state: false,
    home_school_id: home, host_school_id: home, away_school_id: home === school ? opp : home === opp ? school : null,
    name: home === school ? `${them} @ ${me}` : home === opp ? `${me} @ ${them}` : `${me} vs. ${them}`,
    status: 'review', reason: `Added by a parent scorer (${scorer.email ?? 'parent'}): waiting for Mat Whizzer`,
    parent_user_id: scorer.userId, parent_email: scorer.email, updated_at: now,
  }
  const { data: made, error } = mine
    ? await db.from(evT).update(row).eq('id', mine.id).select('id').single()
    : await db.from(evT).insert(row).select('id').single()
  if (error || !made) return NextResponse.json({ error: /parent_user_id/.test(error?.message ?? '') ? 'This turns on shortly' : error?.message ?? 'Couldn’t add it' }, { status: 500 })
  return NextResponse.json({ card: made.id, scheduled: false })
}
