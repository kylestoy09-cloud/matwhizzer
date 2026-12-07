// School Data Review (preseason step 1, Kyle 2026-11-28): each team on Track's season Teams page matched to our school
// and checked against what we hold for that season — district and region (the point of the step), plus Track's
// names and abbreviation, which are saved as aliases so the roster and schedule imports match by them. A Track team
// we don't have is a new school ("we also need to be prepared to see new schools overall").
// Server only (service role). Boys and girls are separate: every table here is the side's own.
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { looseName, isTestTeam, type TrackTeam } from './teams'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type Side = 'boys' | 'girls'

export type StoredTeam = {
  season_id: number; season_name: string; global_name: string; state: string; abbr: string | null; gov_body: string | null
  leagues: string[]; school_id: number | null; status: 'pending' | 'confirmed' | 'skipped' | 'added'; note: string | null
  reviewed_at: string | null; reviewed_by: string | null; first_seen: string
}

// Districts and regions are NOT checked against Track (Kyle 2026-11-28): Track's Teams page still had last season's
// alignment, and this season's came from the NJSIAA file (Alignment Import). The review shows ours; a Diff is only a
// program with no district / region for the season — a real gap to fill.
export type Diff = { field: 'district' | 'region'; ours: number | null; track: number[]; last: number | null; stale: boolean }
// Co-ops (Kyle 2026-11-28): "if there are new combos, you need to provide me with the two existing schools and we need
// to mark one inactive and make the other one a co-op… same with co-ops that split"
export type CoopCase =
  | { kind: 'new'; name: string; members: { id: number; name: string; program: boolean; inactive: boolean }[] }   // Track's season team joins 2+ of our schools we don't hold as a co-op this season
  | { kind: 'split'; schoolId: number; name: string; mergedInto: { id: number; name: string } | null }             // inactive this season, Track lists it as its own team and not the co-op
  | { kind: 'merged'; schoolId: number; name: string; mergedInto: { id: number; name: string } }                   // in a co-op this season; Track still keeps its old team too (North Warren Reg beside Belvidere/North Warren)
export type ReviewRow = {
  key: string                       // season_name|global_name
  team: TrackTeam
  status: StoredTeam['status']
  note: string | null
  schoolId: number | null
  how: 'reviewed' | 'name' | 'abbreviation' | 'close name' | 'co-op part' | null   // how the school was found ('name' alone is certain enough to confirm in bulk)
  noProgram: boolean                // the school is ours, but not (yet) a program on this side
  ourName: string | null
  diffs: Diff[]                     // district / region disagreements (Kyle settles these)
  info: string[]                    // things to know, not to settle (Track's other leagues vs our conference, county)
  newAliases: string[]              // Track names / abbreviation we'd save for this school
  aliasClash: string[]              // a Track name we can't save: it already names another school
  suggestions: { id: number; name: string }[]
  alignment: { district: number | null; region: number | null }   // ours for the season (NJSIAA alignment)
  coop: CoopCase | null
  firstSeen: string | null          // when this Track team first appeared (a round-2 addition shows a later date)
  skipHint: string | null           // why it looks like something to skip
}

export type OurData = {
  schools: Map<number, { id: number; name: string; county: string | null; town: string | null }>
  programs: Set<number>             // this side's programs
  inactive: Set<number>             // programs marked inactive this season
  mergedInto: Map<number, number>   // inactive this season because of a co-op: school → the co-op's primary school
  district: Map<number, number>
  region: Map<number, number>
  lastDistrict: Map<number, number>          // the season before (to tell a stale Track value from a real difference)
  lastRegion: Map<number, number>
  conference: Map<number, string>
  aliasByLower: Map<string, { schoolId: number; alias: string; type: string | null }>
  namesBySchool: Map<number, Set<string>>      // every name and alias we know a school by (lower case)
}

const keyOf = (t: { seasonName: string; globalName: string }) => `${t.seasonName}|${t.globalName}`

export async function loadOurData(db: Db, side: Side, seasonId: number): Promise<OurData> {
  const g = side === 'boys' ? 'M' : 'F'
  const [schools, programs, inactive, districts, regions, confs, names, aliases, lastD, lastR] = await Promise.all([
    fetchAllRows<{ id: number; display_name: string; county: string | null; town: string | null; is_nj: boolean }>((f, t) => db.from('schools').select('id, display_name, county, town, is_nj').eq('is_nj', true).order('id').range(f, t)),
    fetchAllRows<{ school_id: number }>((f, t) => db.from(`${side}_schools`).select('school_id').order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; merged_into_school_id: number | null }>((f, t) => db.from('inactive_school_seasons').select('school_id, merged_into_school_id').eq('season_id', seasonId).eq('gender', g).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; district_id: number }>((f, t) => db.from(`${side}_school_districts`).select('school_id, district_id').eq('season_id', seasonId).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; region_id: number }>((f, t) => db.from(`${side}_school_regions`).select('school_id, region_id').eq('season_id', seasonId).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; conference: string }>((f, t) => db.from(`${side}_school_conferences`).select('school_id, conference').eq('season_id', seasonId).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; display_name: string }>((f, t) => db.from('school_season_names').select('school_id, display_name').eq('season_id', seasonId).eq('gender', g).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number | null; alias: string; alias_type: string | null }>((f, t) => db.from('school_aliases').select('school_id, alias, alias_type').order('id').range(f, t)),
    fetchAllRows<{ school_id: number; district_id: number }>((f, t) => db.from(`${side}_school_districts`).select('school_id, district_id').eq('season_id', seasonId - 1).order('school_id').range(f, t)),
    fetchAllRows<{ school_id: number; region_id: number }>((f, t) => db.from(`${side}_school_regions`).select('school_id, region_id').eq('season_id', seasonId - 1).order('school_id').range(f, t)),
  ])
  for (const r of [schools, programs, inactive, districts, regions, confs, names, aliases, lastD, lastR]) if (r.error) throw new Error(r.error.message)
  const out: OurData = {
    schools: new Map((schools.data ?? []).map(s => [s.id, { id: s.id, name: s.display_name, county: s.county, town: s.town }])),
    programs: new Set((programs.data ?? []).map(p => p.school_id)),
    inactive: new Set((inactive.data ?? []).map(p => p.school_id)),
    mergedInto: new Map((inactive.data ?? []).filter(p => p.merged_into_school_id != null).map(p => [p.school_id, p.merged_into_school_id as number])),
    district: new Map((districts.data ?? []).map(r => [r.school_id, r.district_id])),
    region: new Map((regions.data ?? []).map(r => [r.school_id, r.region_id])),
    conference: new Map((confs.data ?? []).map(r => [r.school_id, r.conference])),
    lastDistrict: new Map((lastD.data ?? []).map(r => [r.school_id, r.district_id])),
    lastRegion: new Map((lastR.data ?? []).map(r => [r.school_id, r.region_id])),
    aliasByLower: new Map(),
    namesBySchool: new Map(),
  }
  const know = (id: number, n: string) => { if (!out.namesBySchool.has(id)) out.namesBySchool.set(id, new Set()); out.namesBySchool.get(id)!.add(n.toLowerCase()) }
  for (const s of out.schools.values()) know(s.id, s.name)
  for (const n of names.data ?? []) if (out.schools.has(n.school_id)) know(n.school_id, n.display_name)
  for (const a of aliases.data ?? []) {
    out.aliasByLower.set(a.alias.toLowerCase(), { schoolId: a.school_id ?? -1, alias: a.alias, type: a.alias_type })
    if (a.school_id != null && a.alias_type !== 'oos' && out.schools.has(a.school_id)) know(a.school_id, a.alias)
  }
  return out
}

/** one Track team against our data */
export function reviewTeam(team: TrackTeam, stored: StoredTeam | null, our: OurData): ReviewRow {
  const row: ReviewRow = {
    key: keyOf(team), team, status: stored?.status ?? 'pending', note: stored?.note ?? null, schoolId: null, how: null, ourName: null, noProgram: false,
    diffs: [], info: [], newAliases: [], aliasClash: [], suggestions: [], alignment: { district: null, region: null }, coop: null, firstSeen: stored?.first_seen ?? null,
    skipHint: isTestTeam(team) ? 'A Track test team' : team.state && team.state !== 'NJ' ? `Out of state (${team.state})` : team.govBody && team.govBody !== 'NJSIAA' ? `Governed by ${team.govBody}, not the NJSIAA` : null,
  }
  // the school: one we settled before, else one school known by exactly this name, else by the abbreviation, else by
  // the same name once punctuation, "High School", "Regional", "Township" are dropped
  const byName = (n: string) => { const ids = new Set<number>(); for (const [id, ns] of our.namesBySchool) if (ns.has(n.toLowerCase())) ids.add(id); return ids }
  // one school, or among several the one that's a program on this side
  const one = (ids: Set<number>) => { if (ids.size === 1) return [...ids][0]; const p = [...ids].filter(i => our.programs.has(i)); return p.length === 1 ? p[0] : null }
  let id: number | null = stored?.school_id ?? null
  if (id != null) row.how = 'reviewed'
  // the season name first: a co-op's global name is one member ("Chatham/Mendham", global "Chatham"; our program is Mendham)
  if (id == null) { id = one(byName(team.seasonName)); if (id != null) row.how = 'name' }
  if (id == null && !team.seasonName.includes('/')) { id = one(byName(team.globalName)); if (id != null) row.how = 'name' }
  // the same name but for punctuation ("St Joseph (Montvale) HS" / "St. Joseph (Montvale) HS"), parentheses kept
  if (id == null) {
    const tight = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
    const want = new Set([tight(team.seasonName), ...(team.seasonName.includes('/') ? [] : [tight(team.globalName)])])
    const ids = new Set<number>()
    for (const [sid, ns] of our.namesBySchool) for (const n of ns) if (want.has(tight(n))) ids.add(sid)
    id = one(ids); if (id != null) row.how = 'name'
  }
  if (id == null && team.abbr) { const a = our.aliasByLower.get(team.abbr.toLowerCase()); if (a && a.type === 'abbreviation' && our.schools.has(a.schoolId)) { id = a.schoolId; row.how = 'abbreviation' } }
  if (id == null) {
    const want = new Set(team.seasonName.includes('/') ? [looseName(team.seasonName)] : [looseName(team.seasonName), looseName(team.globalName)])
    const ids = new Set<number>()
    for (const [sid, ns] of our.namesBySchool) for (const n of ns) if (want.has(looseName(n))) ids.add(sid)
    id = one(ids); if (id != null) row.how = 'close name'
  }
  if (id == null && team.seasonName.includes('/')) {
    // a co-op: the member that's a program on this side
    const ids = new Set<number>()
    for (const part of team.seasonName.split('/').map(x => x.trim()).filter(Boolean)) for (const i of byName(part)) if (our.programs.has(i)) ids.add(i)
    if (ids.size === 1) { id = [...ids][0]; row.how = 'co-op part' }
  }
  if (id == null) {
    // suggestions: schools sharing the most words with Track's names
    const words = new Set(`${looseName(team.seasonName)} ${looseName(team.globalName)}`.split(' ').filter(w => w.length > 2))
    const scored = [...our.schools.values()].map(s => ({ s, n: [...new Set(looseName(s.name).split(' '))].filter(w => words.has(w)).length })).filter(x => x.n > 0)
    row.suggestions = scored.sort((a, b) => b.n - a.n || (our.programs.has(b.s.id) ? 1 : 0) - (our.programs.has(a.s.id) ? 1 : 0)).slice(0, 4).map(x => ({ id: x.s.id, name: x.s.name }))
    return row
  }
  const s = our.schools.get(id)
  row.schoolId = id
  row.ourName = s?.name ?? `school ${id}`
  row.noProgram = !our.programs.has(id)
  // this season's alignment (ours, from the NJSIAA file): a gap only when a program has none
  row.alignment = { district: our.district.get(id) ?? null, region: our.region.get(id) ?? null }
  // the NJSIAA list is the master (Kyle 2026-11-28): a school it doesn't place doesn't wrestle districts — that's a
  // match, not a gap (Bergen Charter, Ranney, Weehawken in 2026-27). Nothing to settle; noted on the card
  if (!row.noProgram && !our.inactive.has(id) && row.alignment.district == null && row.alignment.region == null) row.info.push('Not on the NJSIAA alignment this season: no district or region (doesn’t wrestle districts)')
  // co-ops: a split (inactive this season, Track lists it alone) or a new one (Track's season team joins 2+ of our schools)
  if (our.inactive.has(id) && !team.seasonName.includes('/')) {
    // in a co-op: Track's old team, unless Track doesn't list the co-op at all (then it may have split: summarize)
    const into = our.mergedInto.get(id) ?? null
    row.coop = into != null
      ? { kind: 'merged', schoolId: id, name: row.ourName, mergedInto: { id: into, name: our.schools.get(into)?.name ?? `school ${into}` } }
      : { kind: 'split', schoolId: id, name: row.ourName, mergedInto: null }
  } else {
    const whole = [...our.namesBySchool].some(([, ns]) => ns.has(team.seasonName.toLowerCase()))   // a combined school we hold as one ("Clayton/Glassboro")
    const parts = team.seasonName.split(/\s*\/\s*|\s+co-op w\/\s+/i).map(x => x.trim()).filter(Boolean)
    // a combined school we hold under the whole name is checked too (Kyle 2026-12-07: girls "Cherry Hill East/Cherry Hill
    // West" matched Cherry Hill East whole, so Cherry Hill West stayed an active program of its own): its other schools
    // that are still active programs on this side are offered for merging, the matched school first (the carrier)
    if (parts.length >= 2) {
      const ids = parts.map(p => { const e = [...byName(p)]; if (e.length === 1) return e[0]; const pr = e.filter(i => our.programs.has(i)); if (pr.length === 1) return pr[0]; const l = [...our.namesBySchool].filter(([, ns]) => [...ns].some(n => looseName(n) === looseName(p))).map(([i]) => i); return l.length === 1 ? l[0] : null })
      let members = [...new Set(ids.filter((x): x is number => x != null))]
      if (whole) members = members.includes(id) ? [id, ...members.filter(m => m !== id)] : members.some(m => our.programs.has(m) && !our.inactive.has(m) && m !== id) ? [id, ...members] : []
      // already a co-op this season: every other member is inactive, merged into one of them
      const held = members.some(p => members.filter(o => o !== p).every(o => our.mergedInto.get(o) === p))
      if (members.length >= 2 && !held) row.coop = { kind: 'new', name: team.seasonName, members: members.map(m => ({ id: m, name: our.schools.get(m)?.name ?? `school ${m}`, program: our.programs.has(m), inactive: our.inactive.has(m) })) }
    }
  }
  const conf = our.conference.get(id) ?? null
  const leagues = team.others.filter(l => !/county$/i.test(l))
  if (leagues.length && !leagues.some(l => conf && looseName(conf).includes(looseName(l).replace(/ conference$/, '')))) row.info.push(`Track lists ${leagues.join(', ')}; our conference is ${conf ?? 'not set'}`)
  const county = team.others.find(l => /county$/i.test(l))
  if (county && s?.county && looseName(county) !== looseName(`${s.county} County`)) row.info.push(`Track lists ${county}; our county is ${s.county}`)
  // Track's names and abbreviation, saved as this school's aliases (an alias names one school only)
  const known = our.namesBySchool.get(id) ?? new Set<string>()
  for (const n of [team.seasonName, team.globalName, team.abbr]) {
    if (!n || known.has(n.toLowerCase()) || row.newAliases.includes(n)) continue
    const a = our.aliasByLower.get(n.toLowerCase())
    if (a && a.schoolId !== id) { row.aliasClash.push(`“${n}” already names ${our.schools.get(a.schoolId)?.name ?? 'another school'}`); continue }
    const other = [...our.namesBySchool].find(([sid, ns]) => sid !== id && ns.has(n.toLowerCase()))
    if (other) { row.aliasClash.push(`“${n}” is also ${our.schools.get(other[0])?.name}`); continue }
    row.newAliases.push(n)
  }
  return row
}

export type ReviewSummary = {
  rows: ReviewRow[]
  ourMissing: { id: number; name: string }[]   // our programs Track doesn't list (only meaningful once every page is in)
  total: number | null                          // Track's count ("of 322")
  inactive: { id: number; name: string; mergedInto: { id: number; name: string } | null }[]
}

export function summarize(rows: ReviewRow[], our: OurData, total: number | null): ReviewSummary {
  // a co-op partner whose co-op Track doesn't list (no team matched to the co-op's school): it may have split
  const listed = new Set(rows.map(r => r.schoolId).filter((x): x is number => x != null))
  for (const r of rows) if (r.coop?.kind === 'merged' && !listed.has(r.coop.mergedInto.id)) r.coop = { kind: 'split', schoolId: r.coop.schoolId, name: r.coop.name, mergedInto: r.coop.mergedInto }
  const seen = new Set(rows.map(r => r.schoolId).filter((x): x is number => x != null))
  const ourMissing = [...our.programs].filter(id => !seen.has(id) && !our.inactive.has(id) && our.schools.has(id)).map(id => ({ id, name: our.schools.get(id)!.name })).sort((a, b) => a.name.localeCompare(b.name))
  // inactive this season (a co-op partner, or closed): each can be made active again
  const inactive = [...our.inactive].filter(id => our.programs.has(id) && our.schools.has(id)).map(id => ({ id, name: our.schools.get(id)!.name, mergedInto: our.mergedInto.has(id) ? { id: our.mergedInto.get(id)!, name: our.schools.get(our.mergedInto.get(id)!)?.name ?? '' } : null })).sort((a, b) => a.name.localeCompare(b.name))
  return { rows, ourMissing, total, inactive }
}
