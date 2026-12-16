// A girl's own school on a team of several schools (Kyle 2026-12-15: Greater Egg Harbor Regional Girls Wrestling —
// "they are the team for every team related thing. individuals just rep their school"). The team is her school for the
// season everywhere (roster, bouts, duals, standings); girls_wrestler_home_schools says which school she represents:
// a school on file (its page lists her), or just a name and a logo (ACIT has no page here). No row = her school is her
// team, as for everyone else. The team's member schools are school_coops rows; a member's page mirrors the team and
// lists only its own girls. Girls only: the boys have no such team.
import { createSupabaseAdmin } from '@/lib/supabase/service'

export type HomeSchool = { schoolId: number | null; name: string; logo: string | null }
type Season = { at: number; byWrestler: Map<string, HomeSchool>; bySchool: Map<number, Set<string>> }
const cache = new Map<number, Season>()

async function load(season: number): Promise<Season> {
  const hit = cache.get(season)
  if (hit && Date.now() - hit.at < 60_000) return hit
  const out: Season = { at: Date.now(), byWrestler: new Map(), bySchool: new Map() }
  // before the migration the table isn't there: nobody has a home school
  const { data } = await createSupabaseAdmin().from('girls_wrestler_home_schools').select('wrestler_id, school_id, name, logo_url').eq('season_id', season).limit(5000)
  for (const r of data ?? []) {
    const sid = (r.school_id as number | null) ?? null
    out.byWrestler.set(r.wrestler_id as string, { schoolId: sid, name: r.name as string, logo: (r.logo_url as string | null) ?? null })
    if (sid != null) out.bySchool.set(sid, (out.bySchool.get(sid) ?? new Set()).add(r.wrestler_id as string))
  }
  cache.set(season, out)
  return out
}

/** each girl's own school this season (only girls on a team of several schools have one) */
export async function homeSchools(g: 'M' | 'F', season: number): Promise<Map<string, HomeSchool>> {
  return g === 'F' ? (await load(season).catch(() => null))?.byWrestler ?? new Map() : new Map()
}
/** one girl's own school, or null when her school is simply her team */
export async function homeSchoolOf(g: 'M' | 'F', season: number, wrestlerId: string): Promise<HomeSchool | null> {
  return (await homeSchools(g, season)).get(wrestlerId) ?? null
}
/** school → its own girls: the schools that are part of a team this season and keep a page of their own */
export async function homeSchoolGirls(g: 'M' | 'F', season: number): Promise<Map<number, Set<string>>> {
  return g === 'F' ? (await load(season).catch(() => null))?.bySchool ?? new Map() : new Map()
}
export const clearHomeSchools = () => cache.clear()
