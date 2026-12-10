import { createClient } from '@supabase/supabase-js'
import { recordDualPredictions } from '../../src/lib/dualPredictions'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const g = (process.argv[2] ?? 'M') as 'M' | 'F', date = process.argv[3] ?? '2026-01-08'
const t0 = Date.now()
const r: any = await recordDualPredictions(db as never, g, { seasonId: 2026, dates: [date], dryRun: true })
console.log('duals', r.rows?.length, 'ms', Date.now() - t0)
const { data: ms } = await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, team1_school_id, team2_school_id, team1_score, team2_score').in('id', r.rows.map((x: any) => x.dual_meet_id))
const { data: bs } = await db.from(g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches').select('dual_meet_id, weight_class, winner_id, wrestler_a_id, school_a_id, school_b_id, is_double_forfeit').in('dual_meet_id', r.rows.map((x: any) => x.dual_meet_id))
let ld = [0, 0, 0], ad = [0, 0, 0], lb = [0, 0, 0], ab = [0, 0, 0], noLineup = 0
for (const x of r.rows) {
  const m = ms!.find(y => y.id === x.dual_meet_id)!
  const hs = m.team1_school_id === x.home_school_id ? m.team1_score : m.team2_score, as = m.team1_school_id === x.home_school_id ? m.team2_score : m.team1_score
  const won = hs > as ? 'home' : as > hs ? 'away' : 'tie'
  const t = (rec: number[], pick: string, w: string | null) => { if (!w || w === 'tie' || !pick) return; if (pick === 'tie' || pick === 'even') rec[2]++; else if (pick === w) rec[0]++; else rec[1]++ }
  const pk = (h: number, a: number) => h > a ? 'home' : a > h ? 'away' : 'tie'
  if (x.lineup) t(ld, pk(x.lineup_home, x.lineup_away), won); else noLineup++
  t(ad, pk(x.actual_pred_home, x.actual_pred_away), won)
  const wonAt = new Map(bs!.filter(b => b.dual_meet_id === m.id).map(b => [Number(b.weight_class), b.is_double_forfeit || !b.winner_id ? null : ((b.winner_id === b.wrestler_a_id ? b.school_a_id : b.school_b_id) === x.home_school_id ? 'home' : 'away')]))
  for (const l of x.lineup ?? []) t(lb, l.winner, wonAt.get(l.weight) ?? null)
  for (const a of x.actual_pred) if (a.kind !== 'forfeit') t(ab, a.winner, wonAt.get(a.weight) ?? null)
}
const f = (r: number[]) => `${r[0]}-${r[1]} (${r[2]} toss-ups) ${(100 * r[0] / Math.max(1, r[0] + r[1])).toFixed(0)}%`
console.log('our lineups — duals', f(ld), '| weights', f(lb), '| no lineup game:', noLineup)
console.log('actual lineups — duals', f(ad), '| bouts', f(ab))
const x = r.rows.find((y: any) => y.lineup)
if (x) { console.log('sample', x.lineup_home, '-', x.lineup_away, 'pred-actual', x.actual_pred_home, '-', x.actual_pred_away); for (const l of x.lineup.slice(0, 4)) console.log(' ', l.weight, l.first, l.home?.name, 'vs', l.away?.name, '→', l.winner, l.kind, l.pts) }
