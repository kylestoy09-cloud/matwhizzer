// Incoming freshmen (Kyle 2026-11-29: "after i confirm the rosters and match freshman with their middle school/off
// season profile, i need to see which freshman rank high according to those profiles"; also the source for the
// freshman article). This season's roster lines graded Fr and linked to hub records in the Roster Import
// ({side}_season_rosters.prospect_links), each scored by their single best result, as the hub leaderboards score:
//   Middle School Hub: 6th–8th grade divisions only (src/lib/hubAgeBands.ts); Off-Season Hub: every division.
// The higher of the two ranks the kid. Also counted: freshman lines still waiting in the review with a hub suggestion.
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { hubTables, placeLabel, hubSeasonLabel, type HubGender, type HubKey } from '@/lib/hub'
import { championRating, placementScore } from '@/lib/offseasonScore'
import { countsAsMiddleSchool } from '@/lib/hubAgeBands'

type Side = 'boys' | 'girls'
export type FreshResult = { pool: 'ms' | 'off'; text: string; score: number; place: number; season: number; tournament: string; division: string | null; weight: string }
export type FreshRow = {
  line_id: string; name: string; school_id: number; school: string; weight: number | null
  confirmed: boolean   // false = the review's suggestion, not confirmed yet (shown only when asked)
  score: number; from: 'ms' | 'off' | null; ms: FreshResult | null; off: FreshResult | null
  titles: number; podiums: number; wins: number; losses: number; club: string | null; class_year: number | null; class_estimated: boolean
  results: FreshResult[]
}
export type FreshData = { season: number; rows: FreshRow[]; waiting: number; confirmed_fr: number }

const inChunks = async <T,>(ids: (number | string)[], q: (c: (number | string)[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 300) { const { data, error } = await q(ids.slice(i, i + 300)); if (error) throw new Error(error.message); out.push(...(data ?? [])) }
  return out
}

export async function incomingFreshmen(db: SupabaseClient, side: Side, opts: { suggested?: boolean } = {}): Promise<FreshData> {
  const R = `${side}_season_rosters`
  const { data: top } = await db.from(R).select('season_id').order('season_id', { ascending: false }).limit(1)
  const season = top?.[0]?.season_id as number | undefined
  if (!season) return { season: 0, rows: [], waiting: 0, confirmed_fr: 0 }
  const lines = (await fetchAllRows<{ id: string; name: string; school_id: number; weight: number | null; grade: string | null; status: string; prospect_links: { id: number; pool: HubGender }[] | null; suggestions: { kind: string; id: string; pool?: HubGender; weak?: boolean }[] | null }>(
    (f, t) => db.from(R).select('id, name, school_id, weight, grade, status, prospect_links, suggestions').eq('season_id', season).eq('grade', 'Fr').order('id').range(f, t))).data
  const waiting = lines.filter(l => l.status === 'review' && (l.suggestions ?? []).some(s => s.kind === 'prospect')).length
  const confirmed = lines.filter(l => l.status === 'confirmed' && (l.prospect_links ?? []).length)
  // a waiting line's hub suggestions (not name-only hints) stand in for links, marked not confirmed
  const suggested = opts.suggested ? lines.filter(l => l.status === 'review').map(l => ({ ...l, prospect_links: (l.suggestions ?? []).filter(s => s.kind === 'prospect' && s.pool && !s.weak).map(s => ({ id: Number(s.id), pool: s.pool! })) })).filter(l => l.prospect_links.length) : []
  const linked = [...confirmed, ...suggested]
  const isConfirmed = new Set(confirmed.map(l => l.id))
  const schools = new Map(((await db.from('schools').select('id, display_name').limit(5000)).data ?? []).map((s: { id: number; display_name: string }) => [s.id, s.display_name]))

  // every linked hub record, by pool
  const byPool = new Map<HubGender, Set<number>>()
  for (const l of linked) for (const k of l.prospect_links ?? []) (byPool.get(k.pool) ?? byPool.set(k.pool, new Set()).get(k.pool)!).add(Number(k.id))
  type P = { results: FreshResult[]; wins: number; losses: number; club: string | null; class_year: number | null; est: boolean }
  const info = new Map<string, P>()   // `${pool}:${id}`
  for (const [pool, idSet] of byPool) {
    const T = hubTables(pool), ids = [...idSet], hubKey: HubKey = pool === 'X' ? 'ms' : 'offseason'
    const pros = await inChunks<{ id: number; club_listed: string | null; class_year: number | null; class_year_estimated?: boolean }>(ids, c => db.from(T.prospects).select((pool === 'X' ? 'id, club_listed, class_year, class_year_estimated' : 'id, club_listed, class_year') as string).in('id', c) as unknown as PromiseLike<{ data: { id: number; club_listed: string | null; class_year: number | null; class_year_estimated?: boolean }[] | null; error: { message: string } | null }>)
    const pl = await inChunks<{ prospect_id: number; event_id: number; division: string | null; weight: string; place: number; place_to: number | null }>(ids, c => db.from(T.placements).select('prospect_id, event_id, division, weight, place, place_to').in('prospect_id', c))
    const won = await inChunks<{ winner_prospect_id: number; win_type: string | null }>(ids, c => db.from(T.bouts).select('winner_prospect_id, win_type').in('winner_prospect_id', c))
    const lost = await inChunks<{ loser_prospect_id: number; win_type: string | null }>(ids, c => db.from(T.bouts).select('loser_prospect_id, win_type').in('loser_prospect_id', c))
    const evs = pl.length ? await inChunks<{ id: number; tournament_id: number; season: number }>([...new Set(pl.map(p => p.event_id))], c => db.from(T.events).select('id, tournament_id, season').in('id', c)) : []
    const ts = evs.length ? await inChunks<{ id: number; name: string; champion_rating: number | null; division_ratings: Record<string, number> | null }>([...new Set(evs.map(e => e.tournament_id))], c => db.from(T.tournaments).select('id, name, champion_rating, division_ratings').in('id', c)) : []
    const ev = new Map(evs.map(e => [e.id, e])), tn = new Map(ts.map(t => [t.id, t]))
    for (const p of pros) info.set(`${pool}:${p.id}`, { results: [], wins: 0, losses: 0, club: p.club_listed, class_year: p.class_year, est: !!p.class_year_estimated })
    for (const p of pl) {
      const e = ev.get(p.event_id), t = e ? tn.get(e.tournament_id) : undefined, x = info.get(`${pool}:${p.prospect_id}`)
      if (!e || !t || !x) continue
      const counts = pool !== 'X' || countsAsMiddleSchool(p.division)
      const score = counts ? placementScore(championRating(t, p.division), p.place) : 0
      x.results.push({ pool: pool === 'X' ? 'ms' : 'off', score, place: p.place, season: e.season, tournament: t.name, division: p.division, weight: p.weight,
        text: `${placeLabel(p.place, p.place_to)} ${t.name}${p.division ? ` · ${p.division}` : ''} · ${p.weight} (${hubSeasonLabel(hubKey, e.season)})` })
    }
    for (const b of won) if (!/^bye/i.test(b.win_type ?? '')) { const x = info.get(`${pool}:${b.winner_prospect_id}`); if (x) x.wins++ }
    for (const b of lost) if (!/^bye/i.test(b.win_type ?? '')) { const x = info.get(`${pool}:${b.loser_prospect_id}`); if (x) x.losses++ }
  }

  const best = (rs: FreshResult[]) => rs.reduce<FreshResult | null>((a, r) => (!a || r.score > a.score || (r.score === a.score && r.place < a.place) ? r : a), null)
  const rows: FreshRow[] = linked.map(l => {
    const ps = (l.prospect_links ?? []).map(k => info.get(`${k.pool}:${Number(k.id)}`)).filter((x): x is P => !!x)
    const results = ps.flatMap(p => p.results).sort((a, b) => b.score - a.score || a.place - b.place)
    const ms = best(results.filter(r => r.pool === 'ms')), off = best(results.filter(r => r.pool === 'off'))
    const top = [ms, off].filter((x): x is FreshResult => !!x).sort((a, b) => b.score - a.score)[0] ?? null
    const msP = ps.find((_, i) => (l.prospect_links ?? [])[i]?.pool === 'X')
    const cy = ps.find(p => p.class_year && !p.est)?.class_year ?? msP?.class_year ?? null
    return {
      line_id: l.id, confirmed: isConfirmed.has(l.id), name: l.name, school_id: l.school_id, school: schools.get(l.school_id) ?? '', weight: l.weight,
      score: top?.score ?? 0, from: top?.pool ?? null, ms, off,
      titles: results.filter(r => r.place === 1 && r.score > 0).length, podiums: results.filter(r => r.place <= 8 && r.score > 0).length,
      wins: ps.reduce((a, p) => a + p.wins, 0), losses: ps.reduce((a, p) => a + p.losses, 0),
      club: ps.find(p => p.club)?.club ?? null, class_year: cy, class_estimated: !ps.some(p => p.class_year && !p.est) && !!cy,
      results,
    }
  }).sort((a, b) => b.score - a.score || b.titles - a.titles || b.podiums - a.podiums || a.name.localeCompare(b.name))
  return { season, rows, waiting, confirmed_fr: confirmed.length }
}
