// How many duals the season holds (Kyle 2026-12-04: "we should know this number"). From the pushed schedule:
//   dual             1
//   tri / quad       its pairings when set (a 4-team quad: 6), else every team meets every other (3 teams: 3, 4: 6)
//   dual tournament  Kyle's rule: an 8-team one wrestles 6 duals → ¾ of its teams (rounded, at least 1)
// The total moves through the season as scheduled duals don't happen and unscheduled ones do: a day already wrestled
// counts its real duals (dual_meets) instead of the schedule's guess.
import { createSupabaseAdmin } from '@/lib/supabase/service'

type Db = ReturnType<typeof createSupabaseAdmin>
export const DUAL_TOURNAMENT_RATE = 6 / 8
const roundRobin = (n: number) => (n * (n - 1)) / 2

export function expectedForEvent(kind: string, teams: number, pairings: number): number {
  if (kind === 'dual') return 1
  if (kind === 'tri' || kind === 'quad') return pairings || roundRobin(teams)
  if (kind === 'dual_tournament') return teams >= 2 ? Math.max(1, Math.round(teams * DUAL_TOURNAMENT_RATE)) : 0
  return 0
}

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) { const { data } = await q(from, from + 999); out.push(...(data ?? [])); if (!data || data.length < 1000) break }
  return out
}

/** { total, done, today, upcoming } duals for a side's season; `today` = Eastern date */
export async function seasonDualCounts(db: Db, g: 'M' | 'F', seasonId: number, today: string) {
  const side = g === 'F' ? 'girls' : 'boys'
  const evs = await pages<{ id: string; kind: string; teams: number[] | null; date_start: string }>((f, t) =>
    db.from(`${side}_schedule_events`).select('id, kind, teams, date_start').eq('season_id', seasonId).eq('status', 'pushed')
      .in('kind', ['dual', 'tri', 'quad', 'dual_tournament']).order('id').range(f, t))
  const pairs = new Map<string, number>()
  const multi = evs.filter(e => e.kind === 'tri' || e.kind === 'quad').map(e => e.id)
  for (let i = 0; i < multi.length; i += 200) {
    const mu = await pages<{ event_id: string }>((f, t) => db.from(`${side}_schedule_matchups`).select('event_id').in('event_id', multi.slice(i, i + 200)).order('id').range(f, t))
    for (const m of mu) pairs.set(m.event_id, (pairs.get(m.event_id) ?? 0) + 1)
  }
  let todayN = 0, upcoming = 0, pastExpected = 0
  for (const e of evs) {
    const n = expectedForEvent(e.kind, (e.teams ?? []).length, pairs.get(e.id) ?? 0)
    if (e.date_start === today) todayN += n
    else if (e.date_start > today) upcoming += n
    else pastExpected += n
  }
  const T = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const { count: done } = await db.from(T).select('*', { count: 'exact', head: true }).eq('season_id', seasonId).lt('meet_date', today)
  const { count: doneToday } = await db.from(T).select('*', { count: 'exact', head: true }).eq('season_id', seasonId).eq('meet_date', today)
  // a past day counts what was wrestled; before any results are in, nothing past is counted as wrestled
  return { total: (done ?? 0) + Math.max(todayN, doneToday ?? 0) + upcoming, done: done ?? 0, today: todayN, todayDone: doneToday ?? 0, upcoming, pastExpected }
}
