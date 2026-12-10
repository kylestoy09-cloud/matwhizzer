// Highest-rated duals of the day (Kyle 2026-12-08: "two ranked teams would be a highly rated match"): each dual's two
// teams' team WRR added together, from the published Whiz Rank team lists the Snap Shot already reads (State, section and
// group lists — a team on none of them counts 0), with each team's State rank. Every dual of the day, best first; the
// Snap Shot shows the top 10 and Kyle's own order ("My Top Duals") ranks the same list by hand.
import type { DualRatingRow } from './types'

type Meet = { id: string; team1_score: number | null; team2_score: number | null; team1?: { id: number; display_name: string } | null; team2?: { id: number; display_name: string } | null }
type Ranked = { scope: string; scope_id: string | null; results: { rank: number; school_id: number; score: number | null }[] }

export function rateDuals(meets: Meet[], rankings: Map<string, Ranked>): DualRatingRow[] {
  const wrr = new Map<number, number>()
  for (const r of rankings.values()) for (const x of r.results ?? []) if (x.score != null && !wrr.has(x.school_id)) wrr.set(x.school_id, Number(x.score))
  const stateRank = new Map((rankings.get('state:')?.results ?? []).map(x => [x.school_id, x.rank]))
  const rows: DualRatingRow[] = []
  for (const m of meets) {
    if (!m.team1 || !m.team2) continue
    const h = m.team1, a = m.team2, hs = m.team1_score, as = m.team2_score
    const hw = wrr.get(h.id) ?? null, aw = wrr.get(a.id) ?? null
    const result = hs == null || as == null ? null
      : hs === as ? `${h.display_name} ${hs}–${as} ${a.display_name} (tie)`
      : hs > as ? `${h.display_name} ${hs}–${as}` : `${a.display_name} ${as}–${hs}`
    rows.push({
      dual_meet_id: String(m.id),
      home_id: h.id, home_name: h.display_name, home_rank: stateRank.get(h.id) ?? null, home_wrr: hw,
      away_id: a.id, away_name: a.display_name, away_rank: stateRank.get(a.id) ?? null, away_wrr: aw,
      combined: Math.round(((hw ?? 0) + (aw ?? 0)) * 100) / 100, result,
    })
  }
  return rows.sort((x, y) => y.combined - x.combined)
}
