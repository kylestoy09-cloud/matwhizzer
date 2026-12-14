// The week at a glance on a Whiz Rank board (Kyle 2026-12-07, for week 2 on): what each wrestler did since the last
// ranking, so the board can be reordered quickly. The board opens in last week's order (src/lib/whizRank.ts), and
// "ahead" / "behind" are spots on it as it stands (a wrestler not on the board is behind everyone on it).
//   grade   A  undefeated, with a win over someone ahead
//           B  undefeated, no one ahead faced · or beat someone ahead and lost only to someone ahead
//           B- beat someone ahead, lost to someone behind
//           C+ lost to someone ahead, beat everyone behind faced (no win over anyone ahead)
//           C- lost to everyone ahead faced, faced no one behind
//           D  lost to someone behind, with some wins (none over anyone ahead)
//           F  lost every bout (with a loss to someone behind)
//           C  anything else; no grade without a bout this week
//   arrows  each bout away from the wrestler's own weight: ↑ up / ↓ down, green won / red lost
//   triangle three wrestlers on the board who beat each other in a circle this season (A over B, B over C, C over A);
//           numbered when a board has more than one
//   circle  green: a WRR higher than someone ranked ahead; red: lower than someone ranked behind
import type { SupabaseClient } from '@supabase/supabase-js'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import { njWeight } from '@/lib/njWeight'

type Side = 'M' | 'F'
export type WeekBout = { date: string; opponent_id: string | null; opponent: string; won: boolean; weight: number | null; dir: 'up' | 'down' | null; opp_spot: number | null; state_spot: number | null; oos: boolean }
export type WeekLine = { grade: string | null; record: { wins: number; losses: number }; bouts: WeekBout[]; arrows: { up: { won: number; lost: number }; down: { won: number; lost: number } }; triangles: number[]; circle: 'green' | 'red' | null
  // the WRR at the last ranking (saved with it; not ranked then: going into the week's first bout) and the change since
  wrr_last: number | null; wrr_change: number | null
  // losses this week to someone ranked behind (State order; out-of-state not counted): the row's "open me" flag (Kyle 2026-12-14)
  lost_behind: { opponent: string; state_spot: number | null }[] }

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

export function gradeOf(b: { won: boolean; ahead: boolean }[]): string | null {
  if (!b.length) return null
  const winsAhead = b.filter(x => x.won && x.ahead).length, winsBehind = b.filter(x => x.won && !x.ahead).length
  const lossAhead = b.filter(x => !x.won && x.ahead).length, lossBehind = b.filter(x => !x.won && !x.ahead).length
  const wins = winsAhead + winsBehind, losses = lossAhead + lossBehind
  if (!losses) return winsAhead ? 'A' : 'B'
  if (!wins) return lossBehind ? 'F' : 'C-'
  if (winsAhead && lossBehind) return 'B-'
  if (winsAhead) return 'B'
  if (lossBehind) return 'D'
  return 'C+'   // lost to someone ahead, beat everyone behind
}

/** order: the board's wrestler ids top to bottom; wrr: each one's WRR; weekId/date: the week being ranked */
// ref: the State board's order at the weight (Kyle 2026-12-07) — section / region / district boards judge "ahead / behind"
// by it, so a loss to a strong wrestler from another section is a loss to someone ahead; out-of-state bouts aren't graded
export async function whizWeekReport(db: SupabaseClient, g: Side, week: { season_id: number; week_number: number; week_date: string }, order: { wrestler_id: string; wrr: number }[], ref?: string[]): Promise<Record<string, WeekLine>> {
  const out: Record<string, WeekLine> = {}
  if (!order.length) return out
  const ids = order.map(o => o.wrestler_id), spot = new Map(ids.map((id, i) => [id, i + 1])), stateSpot = new Map((ref ?? ids).map((id, i) => [id, i + 1]))
  const { data: prev } = await db.from('individual_ranking_weeks').select('id, week_date').eq('season_id', week.season_id).eq('gender', g).eq('week_number', week.week_number - 1).maybeSingle()
  const from = prev?.week_date ? addDays(prev.week_date, 1) : addDays(week.week_date, -6), to = week.week_date
  const season = seasonLabel(week.season_id)
  // the season's bouts of everyone on the board (the week's for grades and arrows; all of them for triangles)
  type Log = { wrestler_id: string; match_date: string; match_source: string; source_id: string; opponent_wrestler_id: string | null; is_winner: boolean; pre_match_hammer: number | null }
  const log: Log[] = []
  for (let i = 0; i < ids.length; i += 150) {
    for (let f = 0; ; f += 1000) {
      const { data } = await db.from('wrestler_match_score_log').select('wrestler_id, match_date, match_source, source_id, opponent_wrestler_id, is_winner, pre_match_hammer').eq('season', season).eq('gender', g).lte('match_date', to).in('wrestler_id', ids.slice(i, i + 150)).order('id').range(f, f + 999)
      log.push(...((data ?? []) as Log[]))
      if ((data ?? []).length < 1000) break
    }
  }
  const week_ = log.filter(l => l.match_date >= from && l.match_date <= to)
  // each one's WRR at the last ranking
  const lastWrr = new Map<string, number>()
  if (prev?.id) for (let i = 0; i < ids.length; i += 300) { const { data } = await db.from('individual_rankings').select('wrestler_id, hammer_score_snapshot').eq('week_id', prev.id).in('wrestler_id', ids.slice(i, i + 300)).not('hammer_score_snapshot', 'is', null).limit(5000); for (const r of data ?? []) if (!lastWrr.has(r.wrestler_id)) lastWrr.set(r.wrestler_id, Number(r.hammer_score_snapshot)) }
  // each bout's weight, from its dual or tournament
  const weightOf = new Map<string, number>()
  const dualIds = [...new Set(week_.filter(l => l.match_source === 'dual_meet').map(l => l.source_id))], tourIds = [...new Set(week_.filter(l => l.match_source === 'tournament_bout').map(l => l.source_id))]
  for (let i = 0; i < dualIds.length; i += 300) { const { data } = await db.from(g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches').select('id, weight_class').in('id', dualIds.slice(i, i + 300)); for (const r of data ?? []) weightOf.set(`dual_meet|${r.id}`, Number(r.weight_class)) }
  for (let i = 0; i < tourIds.length; i += 300) { const { data } = await db.from(g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts').select('id, weight_class').in('id', tourIds.slice(i, i + 300)); for (const r of data ?? []) weightOf.set(`tournament_bout|${r.id}`, njWeight(r.weight_class, g) ?? Number.parseInt(String(r.weight_class))) }
  // own weight: the rating's
  const own = new Map<string, number>()
  { const { data } = await db.from('wrestler_hammer_scores').select('wrestler_id, weight_class').eq('season', season).eq('gender', g).in('wrestler_id', ids); for (const r of data ?? []) own.set(r.wrestler_id, Number(r.weight_class)) }
  const ladder: number[] = g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS
  const step = (w: number | null) => (w == null ? -1 : ladder.reduce((best, x, i) => (Math.abs(x - w) < Math.abs(ladder[best] - w) ? i : best), 0))
  // opponents' names
  const oppIds = [...new Set(week_.map(l => l.opponent_wrestler_id).filter(Boolean) as string[])]
  const names = new Map<string, string>()
  const outOfState = new Set<string>()
  for (let i = 0; i < oppIds.length; i += 300) { const { data } = await db.from('wrestlers').select('id, first_name, last_name, is_oos').in('id', oppIds.slice(i, i + 300)); for (const w of data ?? []) { names.set(w.id, `${w.first_name} ${w.last_name}`); if (w.is_oos) outOfState.add(w.id) } }
  // triangles: three on the board who beat each other in a circle this season
  const beat = new Map<string, Set<string>>()
  for (const l of log) if (l.is_winner && l.opponent_wrestler_id && spot.has(l.opponent_wrestler_id)) beat.set(l.wrestler_id, (beat.get(l.wrestler_id) ?? new Set()).add(l.opponent_wrestler_id))
  const tri: string[][] = []
  for (const a of ids) for (const b of beat.get(a) ?? []) for (const c of beat.get(b) ?? []) if (c !== a && beat.get(c)?.has(a)) {
    const key = [a, b, c].sort()
    if (!tri.some(t => t.join() === key.join())) tri.push(key)
  }
  order.forEach((o, i) => {
    const mine = week_.filter(l => l.wrestler_id === o.wrestler_id).sort((a, b) => a.match_date.localeCompare(b.match_date))
    // off the State order: below everyone on it (code review 2026-12-07), not his spot on this board
    const me = stateSpot.get(o.wrestler_id) ?? (ref ? ref.length + 1 : spot.get(o.wrestler_id)!), myStep = step(own.get(o.wrestler_id) ?? null)
    const bouts: WeekBout[] = mine.map(l => {
      const w = weightOf.get(`${l.match_source}|${l.source_id}`) ?? null, s = step(w)
      const opp = l.opponent_wrestler_id
      return { date: l.match_date, opponent_id: opp, opponent: opp ? names.get(opp) ?? 'Unknown' : 'Unknown', won: l.is_winner, weight: w,
        dir: w == null || myStep < 0 || s === myStep ? null : s > myStep ? 'up' : 'down', opp_spot: opp ? spot.get(opp) ?? null : null,
        state_spot: opp ? stateSpot.get(opp) ?? null : null, oos: !!opp && outOfState.has(opp) }
    })
    const arrows = { up: { won: 0, lost: 0 }, down: { won: 0, lost: 0 } }
    for (const b of bouts) if (b.dir) arrows[b.dir][b.won ? 'won' : 'lost']++
    const above = order.slice(0, i), below = order.slice(i + 1)
    const wrrLast = lastWrr.get(o.wrestler_id) ?? (mine[0]?.pre_match_hammer != null ? Number(mine[0].pre_match_hammer) : null)
    out[o.wrestler_id] = {
      lost_behind: bouts.filter(b => !b.oos && !b.won && !(b.state_spot != null && b.state_spot < me)).map(b => ({ opponent: b.opponent, state_spot: b.state_spot })),
      wrr_last: wrrLast, wrr_change: wrrLast == null ? null : Math.round((o.wrr - wrrLast) * 100) / 100,
      grade: gradeOf(bouts.filter(b => !b.oos).map(b => ({ won: b.won, ahead: b.state_spot != null && b.state_spot < me }))),
      record: { wins: bouts.filter(b => b.won).length, losses: bouts.filter(b => !b.won).length }, bouts, arrows,
      triangles: tri.map((t, k) => (t.includes(o.wrestler_id) ? k + 1 : 0)).filter(Boolean),
      circle: above.some(x => o.wrr > x.wrr) ? 'green' : below.some(x => o.wrr < x.wrr) ? 'red' : null,
    }
  })
  return out
}
