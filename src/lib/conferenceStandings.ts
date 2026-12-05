// A conference's division standings for a season (the Conferences page and the school profile's Conference box).
// Kyle 2026-12-04: before a season has any standings, "put everyone at 0-0 and just go based on the order of how they
// finished instead of no data". The members are the season's (the side's conference table, else last season's
// standings, else the schools' conference), each in its division from last season, in last season's finishing order.
import { supabase } from '@/lib/supabase/public-cached'
import { getSchoolSeasonNames } from '@/lib/schoolSeasonNames'
import { conferenceFromSlug } from '@/lib/conferences'

export type ConfSchool = { id: number; display_name: string; logo_url: string | null; header_background: string | null }
export type ConfRow = {
  key: string; division: string; school_id: number | null; school_name: string
  overall_wins: number; overall_losses: number; div_wins: number; div_losses: number; pf: number; pa: number
  school: ConfSchool | null
}
export type ConfStandings = { divisions: { name: string; rows: ConfRow[] }[]; count: number; fromPrior: boolean }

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
  const divisions = group(rows).map(d => ({
    ...d,
    rows: d.rows.sort((a, b) => {
      const pa = place(a), pb = place(b)
      if (pa == null || pb == null) return pa == null && pb == null ? a.school_name.localeCompare(b.school_name) : pa == null ? 1 : -1
      return pa - pb
    }),
  }))
  return { divisions, count: rows.length, fromPrior: true }
}
