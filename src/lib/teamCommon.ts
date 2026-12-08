// Team common opponents (Kyle 2026-12-07, the H2H tool's Teams tab: "under that matchcard, list common opponents and
// results"): the schools both teams wrestled in duals, each team's results against them, and the two teams' own meetings.
// A season at a time (this season, then last season's for context). Boys dual_meets / girls dual_meets_girls.
import type { SupabaseClient } from '@supabase/supabase-js'

export type DualResult = { date: string; for: number | null; against: number | null; result: 'W' | 'L' | 'T' | null }
export type CommonRow = { opponentId: number; opponent: string; a: DualResult[]; b: DualResult[] }
export type TeamCommon = { seasonId: number; label: string; meetings: (DualResult & { home: boolean })[]; rows: CommonRow[] }

const label = (id: number) => `${id - 1}-${String(id).slice(2)}`

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function teamCommonOpponents(db: SupabaseClient<any>, g: 'M' | 'F', seasonId: number, a: number, b: number): Promise<TeamCommon> {
  const T = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const { data, error } = await db.from(T).select('meet_date, team1_school_id, team2_school_id, team1_score, team2_score')
    .eq('season_id', seasonId).or(`team1_school_id.in.(${a},${b}),team2_school_id.in.(${a},${b})`).order('meet_date').limit(500)
  if (error) throw new Error(`${T}: ${error.message}`)
  const res = (me: number, m: { meet_date: string; team1_school_id: number; team2_school_id: number; team1_score: number | null; team2_score: number | null }): DualResult => {
    const mine = m.team1_school_id === me ? m.team1_score : m.team2_score, theirs = m.team1_school_id === me ? m.team2_score : m.team1_score
    return { date: m.meet_date, for: mine, against: theirs, result: mine == null || theirs == null ? null : mine > theirs ? 'W' : mine < theirs ? 'L' : 'T' }
  }
  const vs = new Map<number, { a: DualResult[]; b: DualResult[] }>()
  const meetings: TeamCommon['meetings'] = []
  for (const m of data ?? []) {
    const ids = [m.team1_school_id, m.team2_school_id]
    if (ids.includes(a) && ids.includes(b)) { meetings.push({ ...res(a, m), home: m.team2_school_id === a }); continue }
    for (const [me, k] of [[a, 'a'], [b, 'b']] as const) {
      if (!ids.includes(me)) continue
      const opp = ids[0] === me ? ids[1] : ids[0]
      if (!opp) continue
      const v = vs.get(opp) ?? vs.set(opp, { a: [], b: [] }).get(opp)!
      v[k].push(res(me, m))
    }
  }
  const common = [...vs].filter(([, v]) => v.a.length && v.b.length)
  const { data: sch } = common.length ? await db.from('schools').select('id, display_name').in('id', common.map(([id]) => id)) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  const rows = common.map(([id, v]) => ({ opponentId: id, opponent: nm.get(id) ?? 'TBD', a: v.a, b: v.b })).sort((x, y) => x.opponent.localeCompare(y.opponent))
  return { seasonId, label: label(seasonId), meetings, rows }
}
