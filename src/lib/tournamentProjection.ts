// A tournament's data line before it's wrestled (Kyle 2026-12-03: "update the data column for tournaments so that i can
// properly rank new ones"). The Hub's ranking numbers (tournament_strength_report: district champs, region top 4, state
// qualifiers, NJ wrestlers) count the wrestlers who wrestled in it; before the event that's nobody. So, until it has
// bouts, the line is projected from its teams: each team's confirmed roster this season, with last season's
// postseason (the same measures). Each school's counts are worked out once a season and cached for an hour.
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { seasonRosters } from '@/lib/rolledRoster'

type Db = ReturnType<typeof createSupabaseAdmin>
export type DataLine = { teams: number; wrestlers: number; district_champs: number; region_top4: number; state_qualifiers: number; state_placers: number; projected: boolean; region_qualifiers: number }
type SchoolLine = { w: number; dc: number; r4: number; sq: number; sp: number; rq: number }

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let from = 0; ; from += 1000) { const { data } = await q(from, from + 999); out.push(...(data ?? [])); if (!data || data.length < 1000) break }
  return out
}

async function buildSchoolLines(g: 'M' | 'F', seasonId: number): Promise<Record<number, SchoolLine>> {
  const db: Db = createSupabaseAdmin()
  const side = g === 'F' ? 'girls' : 'boys'
  // the season's rosters; a school without one yet: last season's rolled over with the logged transfers
  void side
  const roster = [...await seasonRosters(g, seasonId, null, db)].flatMap(([school_id, r]) => [...r.wrestlers].map(wrestler_id => ({ wrestler_id, school_id })))
  const types = g === 'F' ? ['girls_regions', 'girls_state'] : ['districts', 'regions', 'boys_state']
  const { data: pts } = await db.from('tournaments').select('id, tournament_type').eq('season_id', seasonId - 1).eq('gender', g).in('tournament_type', types)
  const tt = new Map((pts ?? []).map(t => [t.id as number, String(t.tournament_type)]))
  const entries = tt.size ? await pages<{ id: number; wrestler_id: string; tournament_id: number }>((f, t) => db.from('tournament_entries').select('id, wrestler_id, tournament_id').in('tournament_id', [...tt.keys()]).order('id').range(f, t)) : []
  const entry = new Map(entries.map(e => [e.id, e]))
  const top = tt.size ? await pages<{ winner_entry_id: number | null; loser_entry_id: number | null; round: string; tournament_id: number }>((f, t) => db.from('matches').select('winner_entry_id, loser_entry_id, round, tournament_id').in('tournament_id', [...tt.keys()]).in('round', ['F', '3rd_Place']).eq('validated', true).order('id').range(f, t)) : []
  const dc = new Set<string>(), r4 = new Set<string>(), sq = new Set<string>(), sp = new Set<string>()
  const regionType = g === 'F' ? 'girls_regions' : 'regions', stateType = g === 'F' ? 'girls_state' : 'boys_state'
  const rq = new Set<string>()   // region qualifiers: everyone entered in a region (Kyle 2026-12-14)
  for (const e of entries) { if (tt.get(e.tournament_id) === stateType) sq.add(e.wrestler_id); if (tt.get(e.tournament_id) === regionType && e.wrestler_id) rq.add(e.wrestler_id) }
  for (const m of top) {
    const kind = tt.get(m.tournament_id), w = m.winner_entry_id ? entry.get(m.winner_entry_id)?.wrestler_id : undefined, l = m.loser_entry_id ? entry.get(m.loser_entry_id)?.wrestler_id : undefined
    if (kind === 'districts' && m.round === 'F' && w) dc.add(w)
    if (kind === regionType) { if (w) r4.add(w); if (l) r4.add(l) }
  }
  const { data: placed } = await db.rpc('state_placements', { p_gender: g, p_season: seasonId - 1 })
  for (const p of (placed ?? []) as { wrestler_id: string | null }[]) if (p.wrestler_id) sp.add(p.wrestler_id)
  const out: Record<number, SchoolLine> = {}
  const seen = new Set<string>()
  for (const r of roster) {
    if (seen.has(r.wrestler_id)) continue
    seen.add(r.wrestler_id)
    const s = (out[r.school_id] ??= { w: 0, dc: 0, r4: 0, sq: 0, sp: 0, rq: 0 })
    s.w++; if (dc.has(r.wrestler_id)) s.dc++; if (r4.has(r.wrestler_id)) s.r4++; if (sq.has(r.wrestler_id)) s.sq++; if (sp.has(r.wrestler_id)) s.sp++; if (rq.has(r.wrestler_id)) s.rq++
  }
  return out
}

const schoolLines = (g: 'M' | 'F', seasonId: number) => unstable_cache(() => buildSchoolLines(g, seasonId), ['tournament-projection-school-lines-rq', g, String(seasonId)], { revalidate: 3600 })()

/** each tournament's projected line from its teams (tids of one season) */
// fresh: skip the hour's cache and rebuild from what's on file now (the Hub's Update ratings button)
export async function projectTournaments(g: 'M' | 'F', seasonId: number, tids: string[], db: Db = createSupabaseAdmin(), fresh = false): Promise<Map<string, DataLine>> {
  const out = new Map<string, DataLine>()
  if (!tids.length) return out
  const lines = fresh ? await buildSchoolLines(g, seasonId) : await schoolLines(g, seasonId).catch(() => buildSchoolLines(g, seasonId))
  const parts = await pages<{ in_season_tournament_id: string; school_id: number }>((f, t) => db.from(g === 'F' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants').select('in_season_tournament_id, school_id').in('in_season_tournament_id', tids).order('id').range(f, t))
  for (const tid of tids) {
    const teams = [...new Set(parts.filter(p => p.in_season_tournament_id === tid).map(p => p.school_id))]
    const sum = (k: keyof SchoolLine) => teams.reduce((n, s) => n + (lines[s]?.[k] ?? 0), 0)
    out.set(tid, { teams: teams.length, wrestlers: sum('w'), district_champs: sum('dc'), region_top4: sum('r4'), state_qualifiers: sum('sq'), state_placers: sum('sp'), region_qualifiers: sum('rq'), projected: true })
  }
  return out
}
