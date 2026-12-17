// A conference's division standings for a season (the Conferences page and the school profile's Conference box).
// Kyle 2026-12-04: before a season has any standings, "put everyone at 0-0 and just go based on the order of how they
// finished instead of no data". The members are the season's (the side's conference table, else last season's
// standings, else the schools' conference), each in its division from last season, in last season's finishing order.
// Kyle 2026-12-17: "fill in the conference [standings] based on results". With no published standings loaded for the
// season, each team's record is counted from the season's dual results on file: overall W-L and points for / against
// from every dual it wrestled (playoff duals aside), division W-L from the duals against a team of its own division.
// A tied dual counts for the criteria winner when one is on file, else for neither team. Girls: only meets that count
// toward the record. Published standings, once loaded (Past Seasons → standings), replace the counted ones.
import { supabase } from '@/lib/supabase/public-cached'
import { getSchoolSeasonNames } from '@/lib/schoolSeasonNames'
import { conferenceFromSlug } from '@/lib/conferences'

export type ConfSchool = { id: number; display_name: string; logo_url: string | null; header_background: string | null }
export type ConfRow = {
  key: string; division: string; school_id: number | null; school_name: string
  overall_wins: number; overall_losses: number; div_wins: number; div_losses: number; pf: number; pa: number
  school: ConfSchool | null
}
// fromResults: counted from the dual results on file (no published standings loaded); duals = how many were counted
export type ConfStandings = { divisions: { name: string; rows: ConfRow[] }[]; count: number; fromPrior: boolean; fromResults?: boolean; duals?: number }

export const NO_DIVISION = 'Division not set yet'
const pct = (w: number, l: number) => (w + l === 0 ? 0 : w / (w + l))
/** division record, then overall record, then points for */
export const byFinish = (a: ConfRow, b: ConfRow) =>
  pct(b.div_wins, b.div_losses) - pct(a.div_wins, a.div_losses) || pct(b.overall_wins, b.overall_losses) - pct(a.overall_wins, a.overall_losses) || b.pf - a.pf

export function divisionLabel(div: string): string {
  if (!div || div === NO_DIVISION) return div || 'Standings'
  if (/division/i.test(div)) return div
  return div.length <= 2 ? `Division ${div}` : `${div} Division`
}

const SCHOOL = 'id, display_name, logo_url, header_background'
type Raw = Omit<ConfRow, 'key' | 'school'> & { id: number; school: ConfSchool | null }

async function standingsRows(slug: string, g: 'M' | 'F', season: number): Promise<Raw[]> {
  const { data } = await supabase.from('conference_standings')
    .select(`id, division, school_id, school_name, overall_wins, overall_losses, div_wins, div_losses, pf, pa, school:schools(${SCHOOL})`)
    .eq('conference_slug', slug).eq('season_id', season).eq('gender', g)
  return (data ?? []) as unknown as Raw[]
}

function group(rows: ConfRow[]): ConfStandings['divisions'] {
  const names = [...new Set(rows.map(r => r.division))].sort((a, b) => (a === NO_DIVISION ? 1 : b === NO_DIVISION ? -1 : a.localeCompare(b)))
  return names.map(name => ({ name, rows: rows.filter(r => r.division === name) }))
}

/** fills the rows' records from the season's duals on file; returns how many duals were counted */
async function countFromResults(rows: ConfRow[], g: 'M' | 'F', season: number): Promise<number> {
  const by = new Map(rows.filter(r => r.school_id != null).map(r => [r.school_id!, r]))
  const ids = [...by.keys()]
  if (!ids.length) return 0
  type D = { id: string; team1_school_id: number | null; team2_school_id: number | null; team1_score: number | null; team2_score: number | null; criteria_winner_school_id: number | null }
  const seen = new Map<string, D>()
  for (const col of ['team1_school_id', 'team2_school_id']) for (let from = 0; ; from += 1000) {
    let q = supabase.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, team1_school_id, team2_school_id, team1_score, team2_score, criteria_winner_school_id')
      .eq('season_id', season).eq('status', 'final').eq('is_playoff', false).in(col, ids).order('id').range(from, from + 999)
    if (g === 'F') q = q.eq('counts_toward_record', true)
    const { data, error } = await q
    if (error) return 0   // a failed read leaves the 0-0 page, never half a table
    for (const d of (data ?? []) as D[]) seen.set(d.id, d)
    if (!data || data.length < 1000) break
  }
  let n = 0
  for (const d of seen.values()) {
    if (d.team1_school_id == null || d.team2_school_id == null || d.team1_score == null || d.team2_score == null) continue
    const s1 = Number(d.team1_score), s2 = Number(d.team2_score)
    const winner = s1 > s2 ? d.team1_school_id : s2 > s1 ? d.team2_school_id : d.criteria_winner_school_id
    const a = by.get(d.team1_school_id), b = by.get(d.team2_school_id)
    // a division dual: both teams here, in the same named division
    const sameDiv = !!a && !!b && a.division === b.division && a.division !== NO_DIVISION
    for (const [me, pf, pa] of [[a, s1, s2], [b, s2, s1]] as [ConfRow | undefined, number, number][]) {
      if (!me) continue
      me.pf += pf; me.pa += pa
      if (winner != null) {
        if (winner === me.school_id) { me.overall_wins++; if (sameDiv) me.div_wins++ } else { me.overall_losses++; if (sameDiv) me.div_losses++ }
      }
    }
    n++
  }
  return n
}

export async function getConferenceStandings(slug: string, g: 'M' | 'F', season: number): Promise<ConfStandings> {
  const name = conferenceFromSlug(slug)
  const names = await getSchoolSeasonNames(supabase as never, season, g)
  const rename = (s: ConfSchool | null) => (s && names.has(s.id) ? { ...s, display_name: names.get(s.id)! } : s)

  const now = await standingsRows(slug, g, season)
  if (now.length) {
    const rows = now.map(r => ({ ...r, key: String(r.id), division: r.division ?? '', school: rename(r.school) }))
    const divisions = group(rows).map(d => ({ ...d, rows: d.rows.sort(byFinish) }))
    return { divisions, count: rows.length, fromPrior: false }
  }

  // nothing yet this season: last season's standings set the divisions and the order
  const prior = await standingsRows(slug, g, season - 1)
  const priorDiv = new Map<number, { division: string; place: number }>()
  for (const d of group(prior.map(r => ({ ...r, key: '', division: r.division ?? '' })))) {
    d.rows.sort(byFinish).forEach((r, i) => { if (r.school_id != null) priorDiv.set(r.school_id, { division: d.name, place: i }) })
  }

  // the season's members: the side's conference table, else last season's standings, else the schools' conference
  let ids: number[] = []
  if (name) {
    const { data } = await supabase.from(g === 'F' ? 'girls_school_conferences' : 'boys_school_conferences').select('school_id').eq('season_id', season).eq('conference', name)
    ids = (data ?? []).map(r => r.school_id as number)
  }
  if (!ids.length) ids = [...priorDiv.keys()]
  if (!ids.length && name) {
    // no conference rows for the side at all (girls): the schools in the conference with a program last season
    const [{ data: sch }, { data: pp }] = await Promise.all([
      supabase.from('schools').select('id').in('athletic_conference', [name, slug]).eq('is_nj', true).eq('is_combined', false),
      supabase.from('power_points').select('school_id').eq('gender', g).in('season_id', [season, season - 1]),
    ])
    const has = new Set((pp ?? []).map(r => r.school_id as number))
    ids = (sch ?? []).map(r => r.id as number).filter(id => has.has(id))
  }
  if (!ids.length) return { divisions: [], count: 0, fromPrior: true }

  const { data: sch } = await supabase.from('schools').select(SCHOOL).in('id', ids)
  const schools = new Map(((sch ?? []) as ConfSchool[]).map(s => [s.id, rename(s)!]))
  // with no divisions last season (girls), one table in last season's Power Points order
  let ppOrder = new Map<number, number>()
  if (!priorDiv.size) {
    const { data: pp } = await supabase.from('power_points').select('school_id, power_points, frozen_power_points').in('school_id', ids).eq('season_id', season - 1).eq('gender', g)
    ppOrder = new Map((pp ?? []).map(r => [r.school_id as number, Number(r.frozen_power_points ?? r.power_points)]))
  }
  const rows: ConfRow[] = ids.filter(id => schools.has(id)).map(id => ({
    key: `p${id}`, division: priorDiv.size ? (priorDiv.get(id)?.division ?? NO_DIVISION) : '', school_id: id, school_name: schools.get(id)!.display_name,
    overall_wins: 0, overall_losses: 0, div_wins: 0, div_losses: 0, pf: 0, pa: 0, school: schools.get(id)!,
  }))
  const place = (r: ConfRow) => priorDiv.get(r.school_id!)?.place ?? (ppOrder.has(r.school_id!) ? -ppOrder.get(r.school_id!)! : null)
  const byPrior = (a: ConfRow, b: ConfRow) => {
    const pa = place(a), pb = place(b)
    if (pa == null || pb == null) return pa == null && pb == null ? a.school_name.localeCompare(b.school_name) : pa == null ? 1 : -1
    return pa - pb
  }
  // this season's records, counted from the dual results on file
  const counted = await countFromResults(rows, g, season)
  if (counted > 0) {
    // by record; teams level on record (and those yet to wrestle) stay in last season's order
    const divisions = group(rows).map(d => ({ ...d, rows: d.rows.sort((a, b) => byFinish(a, b) || byPrior(a, b)) }))
    return { divisions, count: rows.length, fromPrior: false, fromResults: true, duals: counted }
  }
  const divisions = group(rows).map(d => ({ ...d, rows: d.rows.sort(byPrior) }))
  return { divisions, count: rows.length, fromPrior: true }
}
