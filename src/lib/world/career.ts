// A wrestler's world-stage career (Kyle 2026-11-30): his US spots at the senior Worlds / Olympics with the researched
// bouts, for the Team USA banner and the World & Olympic section on his profile, and the NJ list on Insight.
// Tables: boys_world_* (src/lib/world/world.ts). Before the migration (or for girls) nothing shows.
import type { SupabaseClient } from '@supabase/supabase-js'
import { T } from '@/lib/world/world'
import { highSchools } from '@/lib/ncaa/stats'

export type WorldBout = { sort: number; round: string | null; opponent: string; country: string | null; won: boolean; score: string | null; type: string | null; source: string | null }
export type WorldSpot = { entry_id: number; year: number; event: string; location: string | null; weight: string; finish: string | null; place: number | null; bouts: WorldBout[] }
const MATCHED = ['auto', 'confirmed']
const SEL = `id, wrestler_id, weight, finish, place, event:${T.events}(year, event, location)`
type Row = { id: number; wrestler_id: string; weight: string; finish: string | null; place: number | null; event: { year: number; event: string; location: string | null } }

async function withBouts(db: SupabaseClient, rows: Row[]): Promise<Map<number, WorldBout[]>> {
  const out = new Map<number, WorldBout[]>()
  const ids = rows.map(r => r.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from(T.bouts).select('entry_id, sort, round, opponent, opponent_country, won, score, result_type, source').in('entry_id', ids.slice(i, i + 200)).order('sort')
    for (const b of data ?? []) out.set(b.entry_id, [...(out.get(b.entry_id) ?? []), { sort: b.sort, round: b.round, opponent: b.opponent, country: b.opponent_country, won: b.won, score: b.score, type: b.result_type, source: b.source }])
  }
  return out
}
const spot = (r: Row, bouts: Map<number, WorldBout[]>): WorldSpot =>
  ({ entry_id: r.id, year: r.event.year, event: r.event.event, location: r.event.location, weight: r.weight, finish: r.finish, place: r.place, bouts: bouts.get(r.id) ?? [] })

/** His spots, oldest first */
export async function worldCareer(db: SupabaseClient, gender: 'M' | 'F', wrestlerId: string): Promise<WorldSpot[]> {
  if (gender !== 'M') return []
  const { data, error } = await db.from(T.entries).select(SEL).eq('wrestler_id', wrestlerId).in('match_status', MATCHED)
  if (error || !data?.length) return []
  const rows = data as unknown as Row[]
  const bouts = await withBouts(db, rows)
  return rows.map(r => spot(r, bouts)).sort((a, b) => a.year - b.year || a.event.localeCompare(b.event))
}

export type WorldTotals = { olympicGold: number; olympicSilver: number; olympicBronze: number; worldGold: number; worldSilver: number; worldBronze: number; olympics: number[]; worlds: number[]; boycott: number[]; wins: number; losses: number; first: number; last: number }
const isOly = (s: WorldSpot) => s.event === 'Olympics'
export function worldTotals(spots: WorldSpot[]): WorldTotals {
  const t: WorldTotals = { olympicGold: 0, olympicSilver: 0, olympicBronze: 0, worldGold: 0, worldSilver: 0, worldBronze: 0, olympics: [], worlds: [], boycott: [], wins: 0, losses: 0, first: Infinity, last: 0 }
  for (const s of spots) {
    const boy = /boycott/i.test(s.finish ?? '')
    if (boy) t.boycott.push(s.year)
    else if (isOly(s)) t.olympics.push(s.year); else t.worlds.push(s.year)
    const p = s.place
    if (p === 1) isOly(s) ? t.olympicGold++ : t.worldGold++
    if (p === 2) isOly(s) ? t.olympicSilver++ : t.worldSilver++
    if (p === 3) isOly(s) ? t.olympicBronze++ : t.worldBronze++
    for (const b of s.bouts) b.won ? t.wins++ : t.losses++
    t.first = Math.min(t.first, s.year); t.last = Math.max(t.last, s.year)
  }
  return t
}

/** The banner's two lines (Kyle 2026-11-30: "first line is what they won, second line will be what they competed in"):
 *  won = Olympic and World medals (with the years); competed = the Olympic Games and World Championships he made */
export function worldFacts(spots: WorldSpot[]): { won: string[]; competed: string[] } {
  const t = worldTotals(spots)
  const at = (place: number, oly: boolean) => spots.filter(s => s.place === place && (s.event === 'Olympics') === oly).map(s => s.year).sort((a, b) => a - b)
  const medal = (place: number, oly: boolean, what: string) => { const ys = at(place, oly); return ys.length ? `${ys.length > 1 ? `${ys.length}× ` : ''}${what} (${ys.join(', ')})` : null }
  const won = [medal(1, true, 'Olympic Champion'), medal(2, true, 'Olympic Silver'), medal(3, true, 'Olympic Bronze'),
    medal(1, false, 'World Champion'), medal(2, false, 'World Silver'), medal(3, false, 'World Bronze')].filter((x): x is string => !!x)
  const competed = [
    t.olympics.length ? `Olympic Games ${t.olympics.join(', ')}` : null,
    t.boycott.length ? `${t.boycott.join(', ')} Olympic Team (boycott)` : null,
    t.worlds.length ? `World Championships ${t.worlds.join(', ')}` : null,
  ].filter((x): x is string => !!x)
  return { won, competed }
}

export type WorldRosterRow = { wrestler_id: string; name: string; school: { id: number; name: string } | null; hsYear: number | null; spots: WorldSpot[] }

/** Every NJSIAA wrestler with a US spot, with his high school (from his NJSIAA postseason records) */
export async function worldNjRoster(db: SupabaseClient): Promise<WorldRosterRow[]> {
  const { data, error } = await db.from(T.entries).select(SEL).in('match_status', MATCHED).not('wrestler_id', 'is', null)
  if (error || !data?.length) return []
  const rows = data as unknown as Row[]
  const bouts = await withBouts(db, rows)
  const ids = [...new Set(rows.map(r => r.wrestler_id))]
  const [{ data: ws }, { data: hf }] = await Promise.all([
    db.from('wrestlers').select('id, first_name, last_name').in('id', ids),
    db.from('history_finishes').select('wrestler_id, year, school_id, school:schools(id, display_name)').in('wrestler_id', ids).order('year'),
  ])
  const hs = new Map<string, { school: { id: number; name: string } | null; year: number }>()
  for (const f of (hf ?? []) as unknown as { wrestler_id: string; year: number; school: { id: number; display_name: string } | null }[]) {
    const h = hs.get(f.wrestler_id)
    if (!h || f.year > h.year) hs.set(f.wrestler_id, { school: f.school ? { id: f.school.id, name: f.school.display_name } : h?.school ?? null, year: f.year })
  }
  // his high school: the same rule the college pages use (newest NJSIAA postseason entry or history finish)
  const hsOf = await highSchools(db, ids)
  return ids.map(id => {
    const w = (ws ?? []).find(x => x.id === id)
    return { wrestler_id: id, name: w ? `${w.first_name} ${w.last_name}` : '', school: hsOf.get(id) ?? hs.get(id)?.school ?? null, hsYear: hs.get(id)?.year ?? null,
      spots: rows.filter(r => r.wrestler_id === id).map(r => spot(r, bouts)).sort((a, b) => a.year - b.year) }
  }).sort((a, b) => {
    const ta = worldTotals(a.spots), tb = worldTotals(b.spots)
    const score = (t: WorldTotals) => (t.olympicGold + t.worldGold) * 100 + (t.olympicSilver + t.worldSilver) * 10 + (t.olympicBronze + t.worldBronze)
    return score(tb) - score(ta) || b.spots.length - a.spots.length || a.name.localeCompare(b.name)
  })
}
