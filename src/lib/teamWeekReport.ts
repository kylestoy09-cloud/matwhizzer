// The week at a glance on a team ranking board (Kyle 2026-12-07: "team rankings need to operate the same way but on the
// team level for duals"): each school's duals since the last ranking, graded as the Whiz Rank wrestlers are
// (src/lib/whizWeekReport.ts gradeOf: A–F against schools ahead of / behind it on the board as it opens; a school not on
// the board is behind), triangles for three schools that beat each other in a circle this season, and the board's
// circle (drawn on the page from the team WRR). No weight arrows for teams.
import type { SupabaseClient } from '@supabase/supabase-js'
import { gradeOf } from '@/lib/whizWeekReport'

type Side = 'M' | 'F'
export type TeamDual = { date: string; dual_meet_id: string; opponent_id: number | null; opponent: string; won: boolean | null; score: string; opp_spot: number | null }
export type TeamWeekLine = { grade: string | null; record: { wins: number; losses: number; ties: number }; duals: TeamDual[]; triangles: number[] }

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function teamWeekReport(db: SupabaseClient, g: Side, weekId: number, order: number[]): Promise<Record<number, TeamWeekLine>> {
  const { data: wk } = await db.from('individual_ranking_weeks').select('season_id, week_number, week_date').eq('id', weekId).maybeSingle()
  return wk ? teamWeekReportFor(db, g, wk as { season_id: number; week_number: number; week_date: string }, order) : {}
}
/** the same for a week given by its season, number and date */
export async function teamWeekReportFor(db: SupabaseClient, g: Side, wk: { season_id: number; week_number: number; week_date: string }, order: number[]): Promise<Record<number, TeamWeekLine>> {
  const out: Record<number, TeamWeekLine> = {}
  if (!order.length) return out
  const { data: prev } = await db.from('individual_ranking_weeks').select('week_date').eq('season_id', wk.season_id).eq('gender', g).eq('week_number', wk.week_number - 1).maybeSingle()
  const from = prev?.week_date ? addDays(prev.week_date, 1) : addDays(wk.week_date, -6), to = wk.week_date as string
  const spot = new Map(order.map((id, i) => [id, i + 1]))
  type Meet = { id: string; meet_date: string; team1_school_id: number | null; team2_school_id: number | null; team1_score: number | null; team2_score: number | null }
  const meets: Meet[] = []
  for (let f = 0; ; f += 1000) {
    let q = db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score').eq('season_id', wk.season_id).lte('meet_date', to).not('team1_score', 'is', null)
    if (g === 'M') q = q.eq('gender', 'M')
    const { data } = await q.order('id').range(f, f + 999)
    meets.push(...((data ?? []) as Meet[]))
    if ((data ?? []).length < 1000) break
  }
  const ids = [...new Set(meets.filter(m => m.meet_date >= from).flatMap(m => [m.team1_school_id, m.team2_school_id]).filter((x): x is number => x != null))]
  const names = new Map<number, string>()
  for (let i = 0; i < ids.length; i += 300) { const { data } = await db.from('schools').select('id, display_name').in('id', ids.slice(i, i + 300)); for (const s of data ?? []) names.set(s.id, s.display_name) }
  // triangles: three schools on the board that beat each other in a circle this season
  const beat = new Map<number, Set<number>>()
  for (const m of meets) {
    if (m.team1_school_id == null || m.team2_school_id == null || m.team1_score === m.team2_score) continue
    const [w, l] = (m.team1_score ?? 0) > (m.team2_score ?? 0) ? [m.team1_school_id, m.team2_school_id] : [m.team2_school_id, m.team1_school_id]
    if (spot.has(w) && spot.has(l)) beat.set(w, (beat.get(w) ?? new Set()).add(l))
  }
  const tri: number[][] = []
  for (const a of order) for (const b of beat.get(a) ?? []) for (const c of beat.get(b) ?? []) if (c !== a && beat.get(c)?.has(a)) {
    const key = [a, b, c].sort((x, y) => x - y)
    if (!tri.some(t => t.join() === key.join())) tri.push(key)
  }
  for (const id of order) {
    const me = spot.get(id)!
    const duals: TeamDual[] = meets.filter(m => m.meet_date >= from && (m.team1_school_id === id || m.team2_school_id === id)).sort((a, b) => a.meet_date.localeCompare(b.meet_date)).map(m => {
      const us1 = m.team1_school_id === id, opp = us1 ? m.team2_school_id : m.team1_school_id, mine = (us1 ? m.team1_score : m.team2_score) ?? 0, theirs = (us1 ? m.team2_score : m.team1_score) ?? 0
      return { date: m.meet_date, dual_meet_id: m.id, opponent_id: opp, opponent: opp != null ? names.get(opp) ?? '—' : '—', won: mine === theirs ? null : mine > theirs, score: `${mine}-${theirs}`, opp_spot: opp != null ? spot.get(opp) ?? null : null }
    })
    const decided = duals.filter(d => d.won != null)
    out[id] = {
      grade: gradeOf(decided.map(d => ({ won: !!d.won, ahead: d.opp_spot != null && d.opp_spot < me }))),
      record: { wins: duals.filter(d => d.won === true).length, losses: duals.filter(d => d.won === false).length, ties: duals.filter(d => d.won == null).length },
      duals, triangles: tri.map((t, k) => (t.includes(id) ? k + 1 : 0)).filter(Boolean),
    }
  }
  return out
}
