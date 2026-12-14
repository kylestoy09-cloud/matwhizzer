// One wrestler a school at a weight: where the second one goes (Kyle 2026-12-14).
//   Teammates who come out at the same weight: the higher WRR keeps it. The other, when his WRR is over 5 ("5 and under,
//   they don't matter": those are simply the B team), is moved:
//     1. one weight toward where he was last season (lighter last season → down, heavier → up; no last season or the
//        same weight → down);
//     2. second-rated on the team there too → one weight the other way;
//     3. still second → two weights the first way;  4. still second → two weights the second way;
//     5. still second → B team: he keeps his own weight, marked b_team, and comes off the boards.
//   The wrestler he passes at the new weight runs the same rule in turn (the best 14 start).
//   A B-team wrestler who is one of the team's top 14 by WRR raises an alert (alert: true).
//   A rating carried from last season with no bout yet counts as rated until January 1; from then on a wrestler with
//   no bout this season holds no weight (requireBout).
// The rating job runs it over the season's rows and saves each one's note in wrestler_hammer_scores.lineup.
export type LineupNote = { natural: string; move?: string; b_team?: boolean; alert?: boolean; team_rank?: number; behind?: string }
export type LineupRow = { wrestler_id: string; school_id: number | null; weight_class: string | null; hammer_score: number; match_count: number }
export const LINEUP_MIN_WRR = 5

export function placeTeams(rows: LineupRow[], lastWeight: Map<string, string>, order: number[], opts: { requireBout: boolean }): Map<string, { weight: string; note: LineupNote }> {
  const out = new Map<string, { weight: string; note: LineupNote }>()
  const ix = (w: string | null | undefined) => (w == null ? -1 : order.indexOf(Number(w)))
  const teams = new Map<number, LineupRow[]>()
  for (const r of rows) if (r.school_id != null && ix(r.weight_class) >= 0 && (!opts.requireBout || r.match_count > 0)) teams.set(r.school_id, [...(teams.get(r.school_id) ?? []), r])
  for (const team of teams.values()) {
    if (team.length < 2) continue
    team.sort((a, b) => b.hammer_score - a.hammer_score || a.wrestler_id.localeCompare(b.wrestler_id))
    const holder = new Map<number, string>()   // weight index → the wrestler who has it
    team.forEach((r, rank) => {
      const nat = ix(r.weight_class)
      if (!holder.has(nat)) { holder.set(nat, r.wrestler_id); return }
      const behind = holder.get(nat)!
      if (r.hammer_score <= LINEUP_MIN_WRR) { out.set(r.wrestler_id, { weight: r.weight_class!, note: { natural: r.weight_class!, b_team: true, team_rank: rank + 1, behind } }); return }
      const li = ix(lastWeight.get(r.wrestler_id)), d = li >= 0 && li > nat ? 1 : -1
      for (const step of [d, -d, 2 * d, -2 * d]) {
        const to = nat + step
        if (to < 0 || to >= order.length || holder.has(to)) continue
        holder.set(to, r.wrestler_id)
        out.set(r.wrestler_id, { weight: String(order[to]), note: { natural: r.weight_class!, move: `${step > 0 ? 'up' : 'down'} ${Math.abs(step)}`, team_rank: rank + 1, behind } })
        return
      }
      out.set(r.wrestler_id, { weight: r.weight_class!, note: { natural: r.weight_class!, b_team: true, alert: rank < 14, team_rank: rank + 1, behind } })
    })
  }
  return out
}
