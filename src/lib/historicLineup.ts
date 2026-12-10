// H2H Teams across seasons (Kyle 2026-12-10: "instead of just searching two schools, search the schools and the season.
// we should have line ups back to 2013 at least … colls 2017 vs colls 2026"). A school's lineup in a past season is its
// postseason lineup — the wrestlers it entered at the first postseason level, one per weight (boys districts since
// 2012-13; girls districts, else regions) — with each wrestler's postseason record that year (the entries carry no
// season record: checked 2026-12-10, every row 0-0) and how far he went (his best finish, else the furthest level). Duals only reach back to 2025-26, so the entries are
// the one lineup on file for every season. Seasons not yet public in the history work are left out. Read only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { medalLevelOf, type MedalLevel } from '@/lib/medals'
import { withGrade } from '@/lib/personName'
import { getHistorySeasons } from '@/lib/seasons-server'

export type LineupSlot = { weight: number; id: string | null; name: string; record: string | null; finish: string | null }
export type SeasonLineup = { season: number; ladder: number[]; slots: LineupSlot[]; source: 'postseason' }

type Entry = { id: string; wrestler_id: string | null; school_id: number | null; wins: number | null; losses: number | null; record_snapshot: string | null; weight: { weight: number } | null; tournament: { season_id: number; tournament_type: string; gender: string } | null }
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
const LEVEL_RANK: Record<MedalLevel, number> = { district: 0, region: 1, state: 2 }
const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`

async function hiddenSeasons(g: 'M' | 'F') {
  return new Set((await getHistorySeasons(g)).filter(h => !h.public).map(h => h.id))
}

/** the seasons a school has a postseason lineup on file, newest first */
export async function lineupSeasons(db: SupabaseClient, g: 'M' | 'F', schoolId: number): Promise<number[]> {
  const hidden = await hiddenSeasons(g)
  const { data, error } = await db.from('tournament_entries').select('tournament:tournaments!inner(season_id, tournament_type, gender)')
    .eq('school_id', schoolId).eq('tournaments.gender', g).limit(5000)
  if (error) throw new Error(`entries: ${error.message}`)
  const s = new Set<number>()
  for (const r of (data ?? []) as unknown as { tournament: Entry['tournament'] }[]) { const t = one(r.tournament); if (t && medalLevelOf(t.tournament_type) && !hidden.has(t.season_id)) s.add(t.season_id) }
  return [...s].sort((a, b) => b - a)
}

/** the weights a season was wrestled at (every postseason entry of that gender and season) */
export async function seasonLadder(db: SupabaseClient, g: 'M' | 'F', season: number): Promise<number[]> {
  const { data } = await db.from('weight_classes').select('id, weight').eq('gender', g)
  const ids = (data ?? []).map(w => w.id as number)
  const { data: used } = await db.from('tournament_entries').select('weight_class_id, tournament:tournaments!inner(season_id, gender)').eq('tournaments.season_id', season).eq('tournaments.gender', g).in('weight_class_id', ids).limit(20000)
  const byId = new Map((data ?? []).map(w => [w.id as number, w.weight as number]))
  return [...new Set((used ?? []).map(u => byId.get(u.weight_class_id as number)).filter((w): w is number => w != null))].sort((a, b) => a - b)
}

/** where each entry finished (the place bout on its side of the bracket), and each entry's W-L */
async function places(db: SupabaseClient, entryIds: string[]): Promise<{ place: Map<string, number>; wl: Map<string, [number, number]> }> {
  const out = new Map<string, number>(), wl = new Map<string, [number, number]>()
  if (!entryIds.length) return { place: out, wl }
  const sel = 'round, bracket_side, winner_entry_id, loser_entry_id'
  type M = { round: string | null; bracket_side: string | null; winner_entry_id: string | null; loser_entry_id: string | null }
  const rows: M[] = []
  for (let i = 0; i < entryIds.length; i += 150) {
    const c = entryIds.slice(i, i + 150)
    const [{ data: w }, { data: l }] = await Promise.all([
      db.from('matches').select(sel).in('winner_entry_id', c),
      db.from('matches').select(sel).in('loser_entry_id', c),
    ])
    rows.push(...((w ?? []) as M[]), ...((l ?? []) as M[]))
  }
  const base: Record<string, number> = { F: 1, '3rd_Place': 3, '5th_Place': 5, '7th_Place': 7 }
  const seen = new Set<string>()
  for (const m of rows) {
    if (!m.winner_entry_id || !m.loser_entry_id) continue   // a bye
    const k = `${m.winner_entry_id}|${m.loser_entry_id}|${m.round}`
    if (seen.has(k)) continue
    seen.add(k)
    const w = wl.get(m.winner_entry_id) ?? [0, 0], l = wl.get(m.loser_entry_id) ?? [0, 0]
    wl.set(m.winner_entry_id, [w[0] + 1, w[1]]); wl.set(m.loser_entry_id, [l[0], l[1] + 1])
    if (!m.round || !(m.round in base)) continue
    if (m.round === 'F' && m.bracket_side && m.bracket_side !== 'championship') continue
    if (m.round !== 'F' && m.bracket_side && m.bracket_side !== 'consolation') continue
    out.set(m.winner_entry_id, base[m.round]); out.set(m.loser_entry_id, base[m.round] + 1)
  }
  return { place: out, wl }
}

/** a school's lineup in a past season: its first-level postseason entries, one per weight */
export async function historicLineup(db: SupabaseClient, g: 'M' | 'F', schoolId: number, season: number): Promise<SeasonLineup | null> {
  if ((await hiddenSeasons(g)).has(season)) return null
  const sel = 'id, wrestler_id, school_id, wins, losses, record_snapshot, weight:weight_classes(weight), tournament:tournaments!inner(season_id, tournament_type, gender)'
  const { data, error } = await db.from('tournament_entries').select(sel).eq('school_id', schoolId).eq('tournaments.season_id', season).eq('tournaments.gender', g)
  if (error) throw new Error(`entries: ${error.message}`)
  const mine = ((data ?? []) as unknown as Entry[]).map(e => ({ ...e, tournament: one(e.tournament), weight: one(e.weight) })).filter(e => e.tournament && medalLevelOf(e.tournament.tournament_type))
  if (!mine.length) return null
  // the first level the school entered (districts, else regions): its whole lineup
  const first = Math.min(...mine.map(e => LEVEL_RANK[medalLevelOf(e.tournament!.tournament_type)!]))
  const lineup = mine.filter(e => LEVEL_RANK[medalLevelOf(e.tournament!.tournament_type)!] === first && e.weight?.weight)
  const ids = [...new Set(lineup.map(e => e.wrestler_id).filter((x): x is string => !!x))]
  // every postseason entry of those wrestlers that season (any school: a co-op entry), for how far each went
  const [{ data: ws }, { data: all }] = await Promise.all([
    ids.length ? db.from('wrestlers').select('id, first_name, last_name, suffix, graduation_year').in('id', ids) : Promise.resolve({ data: [] }),
    ids.length ? db.from('tournament_entries').select('id, wrestler_id, tournament:tournaments!inner(season_id, tournament_type, gender)').in('wrestler_id', ids).eq('tournaments.season_id', season).eq('tournaments.gender', g) : Promise.resolve({ data: [] }),
  ])
  const allEntries = ((all ?? []) as unknown as { id: string; wrestler_id: string; tournament: Entry['tournament'] }[]).map(e => ({ ...e, tournament: one(e.tournament) })).filter(e => e.tournament && medalLevelOf(e.tournament.tournament_type))
  const { place: placeOf, wl } = await places(db, allEntries.map(e => e.id))
  const finishOf = (wid: string) => {
    const es = allEntries.filter(e => e.wrestler_id === wid).sort((a, b) => LEVEL_RANK[medalLevelOf(b.tournament!.tournament_type)!] - LEVEL_RANK[medalLevelOf(a.tournament!.tournament_type)!])
    const top = es[0]
    if (!top) return null
    const lv = medalLevelOf(top.tournament!.tournament_type)!, p = placeOf.get(top.id)
    const name = lv === 'state' ? 'State' : lv === 'region' ? 'Region' : 'District'
    return p ? `${name} ${ord(p)}` : lv === 'district' ? null : `${name} qualifier`
  }
  const names = new Map((ws ?? []).map(w => [w.id as string, withGrade([w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), w.graduation_year as number | null, season)]))
  const ladder = await seasonLadder(db, g, season)
  const byWeight = new Map(lineup.map(e => [e.weight!.weight, e]))
  const slots: LineupSlot[] = ladder.map(w => {
    const e = byWeight.get(w)
    if (!e || !e.wrestler_id) return { weight: w, id: null, name: '', record: null, finish: null }
    // the postseason record: every postseason bout that season, all levels
    const t = allEntries.filter(x => x.wrestler_id === e.wrestler_id).reduce((a, x) => { const r = wl.get(x.id); return r ? [a[0] + r[0], a[1] + r[1]] : a }, [0, 0])
    const record = t[0] + t[1] ? `${t[0]}-${t[1]}` : null
    return { weight: w, id: e.wrestler_id, name: names.get(e.wrestler_id) ?? '', record: record ?? null, finish: finishOf(e.wrestler_id) }
  })
  return { season, ladder, slots, source: 'postseason' }
}

// ─── All Star (Kyle 2026-12-10, mock first: "gives each weight a year option and then the user can select anyone we have
// for that school at that weight all time … put whoever finished the highest and set that as the starting all star line
// up") ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type StarPick = LineupSlot & { season: number; finishRank: number }
// byWeight[i]: everyone at ladder[i], best first (State placers and Region champs before the brackets included); starting[i]:
// the default pick's index there (-1 none); standouts: every State placer and Region champion — no longer offered at other
// weights (Kyle 2026-12-10: "limit the all star selections to wrestlers at that weight only")
export type AllStarPool = { ladder: number[]; byWeight: StarPick[][]; starting: number[]; standouts: StarPick[] }

/** how high a finish ranks: a State title over everything, then State places, Region places, qualifiers, District places */
export function finishRank(f: string | null): number {
  if (!f) return 0
  const m = f.match(/^(State|Region|District) (\d+)/), q = f.match(/^(State|Region) qualifier/)
  const base = { State: 300, Region: 200, District: 100 } as const
  if (m) return base[m[1] as keyof typeof base] - Number(m[2])
  if (q) return base[q[1] as keyof typeof base] - 50
  return 0
}

/** every postseason lineup a school has on file, weight by weight on today's ladder (an older ladder of the same length
 *  pairs by place on it — 145/152/160 → 144/150/157; otherwise the nearest weight) */
export async function allStarPool(db: SupabaseClient, g: 'M' | 'F', schoolId: number, ladder: number[]): Promise<AllStarPool> {
  const seasons = await lineupSeasons(db, g, schoolId)
  const lines = (await Promise.all(seasons.map(s => historicLineup(db, g, schoolId, s)))).filter((l): l is SeasonLineup => !!l)
  const byWeight: StarPick[][] = ladder.map(() => [])
  const nearest = (w: number) => ladder.reduce((b, x, k) => (Math.abs(x - w) < Math.abs(ladder[b] - w) ? k : b), 0)
  // before the brackets (2012-13): the history finishes tied to the school — State places and Region titles
  const hidden = await hiddenSeasons(g)
  const { data: hist } = await db.from('history_finishes').select('id, year, level, weight, place, tie, wrestler_id').eq('school_id', schoolId).eq('gender', g)
  const hw = ((hist ?? []) as { id: number; year: number; level: string; weight: string | null; place: number | null; tie: unknown; wrestler_id: string | null }[])
    .filter(h => h.wrestler_id && h.place && (h.level === 'state' || (h.level === 'region' && h.place === 1)) && !hidden.has(h.year))
  const { data: hn } = hw.length ? await db.from('wrestlers').select('id, first_name, last_name, suffix, graduation_year').in('id', [...new Set(hw.map(h => h.wrestler_id!))]) : { data: [] }
  const hName = new Map((hn ?? []).map(w => [w.id as string, w]))
  const bracketSeasons = new Set(lines.map(l => l.season))
  for (const h of hw) {
    if (bracketSeasons.has(h.year)) continue   // the brackets have that season
    const w = hName.get(h.wrestler_id!)
    if (!w) continue
    const wt = /hwt|unl|hvy/i.test(h.weight ?? '') ? ladder[ladder.length - 1] : parseInt(h.weight ?? '', 10)
    if (!(wt > 0)) continue
    const finish = `${h.level === 'state' ? 'State' : 'Region'} ${ord(h.place!)}`
    byWeight[nearest(wt)].push({ weight: wt, id: h.wrestler_id, name: withGrade([w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), w.graduation_year as number | null, h.year), record: null, finish, season: h.year, finishRank: finishRank(finish) })
  }
  for (const l of lines) {
    l.slots.forEach((x, i) => {
      if (!x.id) return
      const at = l.ladder.length === ladder.length ? i : nearest(x.weight)
      byWeight[at].push({ ...x, season: l.season, finishRank: finishRank(x.finish) })
    })
  }
  for (const list of byWeight) list.sort((a, b) => b.finishRank - a.finishRank || b.season - a.season)
  // the starting lineup: best finishes first, each wrestler once (Andrew Clark placed at four weights; he starts at his best)
  const starting = ladder.map(() => -1), used = new Set<string>()
  const all = byWeight.flatMap((l, w) => l.map((x, k) => ({ w, k, x }))).sort((a, b) => b.x.finishRank - a.x.finishRank || b.x.season - a.x.season)
  for (const { w, k, x } of all) if (starting[w] < 0 && !used.has(x.id!)) { starting[w] = k; used.add(x.id!) }
  // standouts: State placers and Region champions, each wrestler once at his best finish
  const best = new Map<string, StarPick>()
  for (const x of byWeight.flat()) if (x.id && /^State \d|^Region 1st/.test(x.finish ?? '') && (!best.has(x.id) || best.get(x.id)!.finishRank < x.finishRank)) best.set(x.id, x)
  const standouts = [...best.values()].sort((a, b) => b.finishRank - a.finishRank || b.season - a.season)
  return { ladder, byWeight, starting, standouts }
}
