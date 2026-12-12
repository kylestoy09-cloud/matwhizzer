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
  if (!(await requireScorer(school, program))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = createSupabaseAdmin()
  const season = await getWorkingSeason(program)
  const side = program === 'F' ? 'girls' : 'boys'
  const { data: evs } = await db.from(`${side}_schedule_events`).select('id, kind, title, date_start, meet_time, home_school_id, host_school_id, teams, other_teams')
    .eq('season_id', season.id).eq('status', 'pushed').contains('teams', [school]).in('kind', ['dual', 'tri', 'quad']).order('date_start')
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
  const { data: live } = cards.length ? await db.from('live_duals').select('card_id, status, dual_meet_id').in('card_id', cards.map(c => c.card)) : { data: [] }
  const st = new Map((live ?? []).map(l => [l.card_id as string, l]))
  return NextResponse.json({ cards: cards.map(c => ({ ...c, live: (st.get(c.card)?.status as string | undefined) ?? null, dual_meet_id: st.get(c.card)?.dual_meet_id ?? null })) })
}
