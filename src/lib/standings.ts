import { supabase } from '@/lib/supabase/public-cached'
import { getSchoolSeasonNames } from '@/lib/schoolSeasonNames'

type SchoolRow = {
  id?: number
  display_name: string
  mascot: string | null
  primary_color: string | null
  logo_url: string | null
  header_background: string | null
}

export type StandingsRow = SchoolRow & {
  district_points: number
  region_points: number
  state_points: number
  total_points: number
}

export type PPStandingsRow = SchoolRow & {
  rank: number
  wins: number
  losses: number
  ties: number
  pct: number
  power_points: number
  from_prior?: boolean   // no Power Points yet this season: 0-0, in last season's order (Kyle 2026-12-04)
}

// Official records count a tie as half a win.
function winPct(w: number, l: number, t: number): number {
  const total = w + l + t
  return total > 0 ? (w + t / 2) / total : 0
}

// A Power Points tie goes to the team that went further in the team playoffs (Kyle 2026-11-16: "make the tie
// breaker, who actually won in the playoffs"): more playoff wins first, then the playoff meeting between them
export type Playoffs = { wins: Map<number, number>; beat: Set<string> }
export async function playoffResults(dbGender: 'M' | 'F', season: number): Promise<Playoffs> {
  const { data } = await supabase.from(dbGender === 'F' ? 'dual_meets_girls' : 'dual_meets')
    .select('team1_school_id, team2_school_id, team1_score, team2_score').eq('season_id', season).eq('is_playoff', true)
  const wins = new Map<number, number>(), beat = new Set<string>()
  for (const m of (data ?? []) as { team1_school_id: number; team2_school_id: number; team1_score: number | null; team2_score: number | null }[]) {
    if (m.team1_score == null || m.team2_score == null || m.team1_score === m.team2_score) continue
    const [w, l] = m.team1_score > m.team2_score ? [m.team1_school_id, m.team2_school_id] : [m.team2_school_id, m.team1_school_id]
    wins.set(w, (wins.get(w) ?? 0) + 1)
    beat.add(`${w}>${l}`)
  }
  return { wins, beat }
}
/** between two schools tied on points: the one further in the playoffs first (negative = a first) */
export function playoffTiebreak(po: Playoffs, a: number | undefined, b: number | undefined): number {
  return (po.wins.get(b ?? 0) ?? 0) - (po.wins.get(a ?? 0) ?? 0)
    || (po.beat.has(`${b}>${a}`) ? 1 : po.beat.has(`${a}>${b}`) ? -1 : 0)
}
function byPoints(po: Playoffs) {
  return (a: PPStandingsRow, b: PPStandingsRow) => b.power_points - a.power_points || playoffTiebreak(po, a.id, b.id)
}

async function seasonHasPoints(dbGender: 'M' | 'F', season: number): Promise<boolean> {
  const { count } = await supabase.from('power_points').select('school_id', { count: 'exact', head: true }).eq('season_id', season).eq('gender', dbGender)
  return (count ?? 0) > 0
}

/** every school at 0-0 in last season's Power Points order: points, then the playoff tie-break; no row last season = last, by name */
async function priorOrder(schools: SchoolRow[], dbGender: 'M' | 'F', season: number, schoolIds: number[]): Promise<PPStandingsRow[]> {
  const prior = season - 1
  const [{ data }, po] = await Promise.all([
    supabase.from('power_points').select('school_id, power_points, frozen_power_points').in('school_id', schoolIds).eq('season_id', prior).eq('gender', dbGender),
    playoffResults(dbGender, prior),
  ])
  const last = new Map((data ?? []).map(r => [r.school_id as number, Number(r.frozen_power_points ?? r.power_points)]))
  const rows: PPStandingsRow[] = schools.filter(s => s.id != null && s.id > 0)
    .map(s => ({ ...s, rank: 0, wins: 0, losses: 0, ties: 0, pct: 0, power_points: 0, from_prior: true }))
  rows.sort((a, b) => {
    const pa = last.get(a.id!), pb = last.get(b.id!)
    if (pa == null || pb == null) return pa == null && pb == null ? a.display_name.localeCompare(b.display_name) : pa == null ? 1 : -1
    return pb - pa || playoffTiebreak(po, a.id, b.id)
  })
  rows.forEach((r, i) => { r.rank = i + 1 })
  return rows
}

export async function buildPowerPointStandings(
  schools: SchoolRow[],
  gender: string,
  season: number,
): Promise<PPStandingsRow[]> {
  if (schools.length === 0) return []

  const schoolIds = schools.map(s => s.id).filter((id): id is number => id != null && id > 0)
  if (schoolIds.length === 0) return []

  const dbGender = gender === 'girls' ? 'F' : 'M'
  const po = await playoffResults(dbGender, season)
  const { data } = await supabase
    .from('power_points')
    .select('school_id, power_points, frozen_power_points, overall_wins, overall_losses, overall_ties')
    .in('school_id', schoolIds)
    .eq('season_id', season)
    .eq('gender', dbGender)
    .order('power_points', { ascending: false })

  const ppMap = new Map<number, { wins: number; losses: number; ties: number; pp: number }>()
  for (const r of data ?? []) {
    ppMap.set(r.school_id, {
      wins: r.overall_wins,
      losses: r.overall_losses,
      ties: r.overall_ties ?? 0,
      pp: Number(r.frozen_power_points ?? r.power_points),
    })
  }

  // Nothing released yet this season (Kyle 2026-12-04: "put everyone at 0-0 and just go based on the order of how they
  // finished instead of no data"): every school at 0-0, in last season's Power Points order (schools without one last)
  if (!ppMap.size && !(await seasonHasPoints(dbGender, season))) return priorOrder(schools, dbGender, season, schoolIds)

  const rows: PPStandingsRow[] = schools
    .filter(s => s.id != null && ppMap.has(s.id!))
    .map(s => {
      const entry = ppMap.get(s.id!)!
      return {
        ...s,
        rank: 0,
        wins: entry.wins,
        losses: entry.losses,
        ties: entry.ties,
        pct: winPct(entry.wins, entry.losses, entry.ties),
        power_points: entry.pp,
      }
    })

  rows.sort(byPoints(po))
  rows.forEach((r, i) => { r.rank = i + 1 })
  return rows
}

// Girls Power Points come in three official lists: North and South (schools
// competing for team titles) and Non-classified (display only, no playoffs).
// Records and points are the official released figures (power_points).
export type GirlsPPGroups = { north: PPStandingsRow[]; south: PPStandingsRow[]; non_classified: PPStandingsRow[] }

export async function buildGirlsPowerPointGroups(season: number): Promise<GirlsPPGroups> {
  // Nothing released yet this season: last season's lists, everyone 0-0 in last season's order (Kyle 2026-12-04)
  if (!(await seasonHasPoints('F', season))) {
    const prior = await girlsGroups(season - 1, season)
    for (const rows of Object.values(prior) as PPStandingsRow[][]) for (const r of rows) Object.assign(r, { wins: 0, losses: 0, ties: 0, pct: 0, power_points: 0, from_prior: true })
    return prior
  }
  return girlsGroups(season, season)
}

/** the girls lists as released in `season`, with the schools named as in `nameSeason` */
async function girlsGroups(season: number, nameSeason: number): Promise<GirlsPPGroups> {
  // Schools inactive that season (their girls wrestle for a co-op, listed under the co-op's
  // name) keep their official 0-0 rows in power_points but aren't shown.
  const [{ data }, { data: inactive }, names, po] = await Promise.all([supabase
    .from('power_points')
    .select('school_id, power_points, frozen_power_points, overall_wins, overall_losses, overall_ties, pp_group, schools!inner(id, display_name, mascot, primary_color, logo_url, header_background)')
    .eq('season_id', season)
    .eq('gender', 'F')
    .not('pp_group', 'is', null)
    .order('power_points', { ascending: false })
    .order('school_id'),
    supabase.from('inactive_school_seasons').select('school_id').eq('season_id', season).eq('gender', 'F'),
    getSchoolSeasonNames(supabase as never, nameSeason, 'F'),
    playoffResults('F', season),
  ])
  const out = new Set((inactive ?? []).map(r => r.school_id as number))

  const groups: GirlsPPGroups = { north: [], south: [], non_classified: [] }
  for (const r of data ?? []) {
    if (out.has(r.school_id)) continue
    const school = r.schools as unknown as SchoolRow
    const s = names.has(r.school_id) ? { ...school, display_name: names.get(r.school_id)! } : school
    const g = r.pp_group as keyof GirlsPPGroups
    if (!groups[g]) continue
    const ties = r.overall_ties ?? 0
    groups[g].push({
      ...s,
      rank: 0,
      wins: r.overall_wins,
      losses: r.overall_losses,
      ties,
      pct: winPct(r.overall_wins, r.overall_losses, ties),
      power_points: Number(r.frozen_power_points ?? r.power_points),
    })
  }
  for (const rows of Object.values(groups)) {
    rows.sort(byPoints(po))
    rows.forEach((r, i) => { r.rank = i + 1 })
  }
  return groups
}

export async function buildStandings(
  schools: SchoolRow[],
  gender: string,
  season: number,
): Promise<StandingsRow[]> {
  if (schools.length === 0) return []

  // Prefer school_id join, fall back to school_name
  const schoolIds = schools.map(s => s.id).filter((id): id is number => id != null && id > 0)
  const useIds = schoolIds.length === schools.length

  let scoresData: { school_id?: number; school_name?: string; tournament_type: string; total_points: number }[] | null

  if (useIds) {
    const { data } = await supabase
      .from('precomputed_team_scores')
      .select('school_id, tournament_type, total_points')
      .in('school_id', schoolIds)
      .eq('season_id', season)
    scoresData = data
  } else {
    const schoolNames = schools.map(s => s.display_name)
    const { data } = await supabase
      .from('precomputed_team_scores')
      .select('school_name, tournament_type, total_points')
      .in('school_name', schoolNames)
      .eq('season_id', season)
    scoresData = data
  }

  const districtKey = gender === 'girls' ? 'girls_districts' : 'boys_districts'
  const regionKey = gender === 'girls' ? 'girls_regions' : 'regions'
  const stateKey = gender === 'girls' ? 'girls_state' : 'boys_state'
  const relevantTypes = [districtKey, regionKey, stateKey]

  // Build score map keyed by id or name
  const scoreMap = new Map<string | number, { district: number; region: number; state: number }>()
  for (const r of (scoresData ?? []) as { school_id?: number; school_name?: string; tournament_type: string; total_points: number }[]) {
    if (!relevantTypes.includes(r.tournament_type)) continue
    const key = useIds ? r.school_id! : r.school_name!
    const entry = scoreMap.get(key) ?? { district: 0, region: 0, state: 0 }
    if (r.tournament_type === districtKey) entry.district += r.total_points
    else if (r.tournament_type === regionKey) entry.region += r.total_points
    else if (r.tournament_type === stateKey) entry.state += r.total_points
    scoreMap.set(key, entry)
  }

  const standings: StandingsRow[] = schools.map(s => {
    const key = useIds ? s.id! : s.display_name
    const scores = scoreMap.get(key)
    return {
      ...s,
      district_points: scores?.district ?? 0,
      region_points: scores?.region ?? 0,
      state_points: scores?.state ?? 0,
      total_points: (scores?.district ?? 0) + (scores?.region ?? 0) + (scores?.state ?? 0),
    }
  })

  standings.sort((a, b) => b.total_points - a.total_points)
  return standings
}
