// Roster Import (preseason step 3, Kyle 2026-11-28): this season's TrackWrestling rosters against what last season's
// rollover expects at each school.
//   Expected at a school: our wrestlers who were on its roster or wrestled for it last season and still belong to it
//   (src/lib/hubSchools.ts: a logged transfer moves them), active (not graduated), plus transfers in, plus the stored
//   Track roster players (roster_grade_import, rolled over a grade) at that school.
//   Each Track wrestler:
//     exact name among the expected, same grade   → confirmed (our wrestler, or the stored roster player)
//     exact name, different grade                 → review
//     close spelling among the expected            → review (suggested)
//     same name and grade as someone expected at another school but missing from that school's new roster
//                                                 → review: a transfer ("this isn't a lock, but should be reviewed")
//                                                   — never for a Track freshman (no high school past; Kyle 2026-11-30)
//     same name at a school whose roster isn't in yet → review
//     a new name: a freshman                       → confirmed as new (stored, so match uploads find the grade)
//                 anyone else                      → review (a transfer from out of state, a misspelling, …)
//   Expected wrestlers Track doesn't list are the school's "missing" (left the team, transferred, or not entered yet).
//   On the school page, a confirmed wrestler shows on the preseason roster only if they wrestled varsity last season.
// Server only. Boys and girls each use their own tables.
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { schoolIdsOfWrestlers } from '@/lib/hubSchools'
import { transferTable } from '@/lib/transfers'
import { closeName, personKey, type TrackRoster, type TrackRosterRow } from './rosters'
import { looseName } from './teams'
import type { OurData, Side } from './teamReview'
import { hubTables, placeLabel, hubSeasonLabel, type HubGender, type HubKey } from '@/lib/hub'
import { countsAsMiddleSchool } from '@/lib/hubAgeBands'
import { miles, norm, townAt, townIn } from '@/lib/njGeo'
import { njWeight } from '@/lib/njWeight'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
const OPEN = ['pending', 'school_matched', 'wrestler_matched', 'no_match']
const NEXT: Record<string, number> = { Fr: 9, So: 10, Jr: 11, Sr: 12 }

export type Person = { id: string; name: string; key: string; grade: string | null; schoolId: number | null; kind: 'wrestler' | 'pool' }
// prospect: a kid from the Middle School pool (pool 'X') or the side's Off-Season Hub list (pool 'M' / 'F'); id is the
// prospect's id. weak: a name-only hint (class year off by 2+), never confirmed without Kyle
// place (a hub kid, Kyle 2026-11-28: "use the location of their middle school club and high school to help verify it"):
// fits = his club is in this school's town or other kids from his club wrestle here; other = his club is another
// school's town; unknown = nothing to go on
export type Suggestion = { kind: 'wrestler' | 'pool' | 'prospect'; id: string; name: string; grade: string | null; schoolId: number | null; school: string | null; why: string; pool?: HubGender; weak?: boolean; place?: 'fits' | 'other' | 'unknown'; placeWhy?: string }
export type PlannedRow = {
  schoolId: number; team: string; row: TrackRosterRow
  match: 'wrestler' | 'pool' | 'new'; wrestlerId: string | null; poolId: string | null
  expectedGrade: string | null; varsity: boolean; lastWeight: number | null
  status: 'confirmed' | 'review'; reason: string | null; suggestions: Suggestion[]
}
export type SchoolPlan = { schoolId: number; team: string; rows: PlannedRow[]; missing: { id: string; name: string; grade: string | null; kind: 'wrestler' | 'pool' }[] }
export type RosterPlan = { schools: SchoolPlan[]; unmatchedTeams: { team: string; count: number; suggestions: { id: number; name: string }[] }[] }

/** a roster's "<School> Roster" heading → our school: Track's names saved in the School Data Review, else one school
 *  by exactly that name, else by the same loose name */
export function schoolOfTeam(team: string, our: OurData): number | null {
  const lower = team.toLowerCase()
  const exact = [...our.namesBySchool].filter(([, ns]) => ns.has(lower)).map(([id]) => id)
  const pick = (ids: number[]) => (ids.length === 1 ? ids[0] : ids.filter(i => our.programs.has(i)).length === 1 ? ids.filter(i => our.programs.has(i))[0] : null)
  const a = pick(exact)
  if (a != null) return a
  const l = looseName(team)
  return pick([...our.namesBySchool].filter(([, ns]) => [...ns].some(n => looseName(n) === l)).map(([id]) => id))
}

// size: ids per request. A request returns at most `limit` rows (the project allows 100,000): bouts by school go 25
// schools at a time so a season's bouts never reach it; a request that comes back full is an error, never cut short
async function inChunks<T>(ids: (string | number)[], q: (chunk: (string | number)[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, size = 200, limit = 50000): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += size) {
    const { data, error } = await q(ids.slice(i, i + size))
    if (error) throw new Error(error.message)
    if ((data?.length ?? 0) >= limit) throw new Error(`a request reached ${limit} rows: split it smaller`)
    out.push(...(data ?? []))
  }
  return out
}

/** who wrestled a varsity bout in a season (duals, in-season tournaments, the postseason), among these wrestlers →
 *  each one's most common weight that season */
export async function varsityIn(db: Db, side: Side, seasonId: number, seasonLabel: string, wrestlerIds: string[]): Promise<Map<string, number | null>> {
  const g = side === 'boys' ? 'M' : 'F'
  const tally = new Map<string, Map<number, number>>()
  const add = (w: string | null, wt: number | null) => { if (!w) return; const m = tally.get(w) ?? new Map<number, number>(); if (wt != null) m.set(wt, (m.get(wt) ?? 0) + 1); tally.set(w, m) }
  if (!wrestlerIds.length) return new Map()
  const meetT = side === 'boys' ? 'dual_meets' : 'dual_meets_girls', boutT = side === 'boys' ? 'dual_meet_matches' : 'dual_meet_matches_girls'
  const tourT = side === 'boys' ? 'in_season_tournaments' : 'in_season_tournaments_girls', tbT = side === 'boys' ? 'tournament_bouts' : 'tournament_bouts_girls'
  let mq = db.from(meetT).select('id').eq('season_id', seasonId)
  if (side === 'boys') mq = mq.eq('gender', 'M')
  const meets = new Set((await fetchAllRows<{ id: string }>((f, t) => mq.order('id').range(f, t))).data.map(m => m.id))
  const tours = new Set((await fetchAllRows<{ id: string }>((f, t) => db.from(tourT).select('id').eq('season', seasonLabel).order('id').range(f, t))).data.map(m => m.id))
  const posts = new Set((await fetchAllRows<{ id: number }>((f, t) => db.from('tournaments').select('id').eq('season_id', seasonId).eq('gender', g).order('id').range(f, t))).data.map(m => m.id))
  for (const col of ['wrestler_a_id', 'wrestler_b_id']) {
    const rows = await inChunks<{ dual_meet_id: string; weight_class: number | null; wrestler_a_id: string | null; wrestler_b_id: string | null }>(wrestlerIds, c => db.from(boutT).select('dual_meet_id, weight_class, wrestler_a_id, wrestler_b_id').in(col, c).limit(50000))
    for (const r of rows) if (meets.has(r.dual_meet_id)) add((r as Record<string, unknown>)[col] as string | null, r.weight_class)
  }
  for (const col of ['wrestler1_id', 'wrestler2_id']) {
    const rows = await inChunks<{ in_season_tournament_id: string; weight_class: number | null; wrestler1_id: string | null; wrestler2_id: string | null }>(wrestlerIds, c => db.from(tbT).select('in_season_tournament_id, weight_class, wrestler1_id, wrestler2_id').in(col, c).limit(50000))
    for (const r of rows) if (tours.has(r.in_season_tournament_id)) add((r as Record<string, unknown>)[col] as string | null, njWeight(r.weight_class, g))
  }
  const entries = await inChunks<{ wrestler_id: string; tournament_id: number }>(wrestlerIds, c => db.from('tournament_entries').select('wrestler_id, tournament_id').in('wrestler_id', c).limit(50000))
  for (const e of entries) if (posts.has(e.tournament_id)) add(e.wrestler_id, null)
  return new Map([...tally].map(([w, m]) => [w, [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null]))
}

const GENERIC_WORDS = new Set(['shore', 'central', 'regional', 'valley', 'county', 'memorial', 'catholic', 'academy', 'christian', 'technical', 'vocational'])

/** does a hub kid's club fit this high school? (Kyle 2026-11-28: "a kid from a high point club didn't wrestle for lower
 *  cape may… if its within 30-45 minutes, that makes sense")
 *  fits:   other kids from his club already wrestle here (hub kids linked to our wrestlers), or the club is within 30
 *          straight-line miles of the school (about 45 minutes' drive)
 *  other:  more than 40 miles (45 for a non-public school or a regional academy: their kids travel farther)
 *  unknown: in between, or no place for the club or the school
 *  The club is placed by a school or town in its name ("High Point", "Kinnelon"), else its town on our club list, else
 *  where its kids already wrestle (the middle of their schools). The school by its town (its county when the name is shared). */
async function placeChecker(db: Db, g: 'M' | 'F', our: OurData) {
  // one club however it's spelled: "Este Built WC" = "Estebuilt WC" = "EsteBuilt" (Kyle 2026-11-29: Caleb Stanley's club
  // showed 13 and 31 miles away), "Red Nose" = "Rednose", "Stray Dawgs" = "Straydawgs": spaces and punctuation ignored
  const clubKey = (c: string | null) => (c ? looseName(c).replace(/\b(wrestling|wc|club|academy|trained|youth|jr|junior|rec|recreation|program|team|the)\b/g, ' ').replace(/[^a-z0-9]/g, '') : '')
  const feeders = new Map<string, Map<number, number>>()
  for (const pool of [g, 'X'] as HubGender[]) {
    const linked = (await fetchAllRows<{ id: number; wrestler_id: string; club_listed: string | null }>((f, t) => db.from(hubTables(pool).prospects).select('id, wrestler_id, club_listed').not('wrestler_id', 'is', null).not('club_listed', 'is', null).order('id').range(f, t))).data
    const sch = linked.length ? await schoolIdsOfWrestlers(db, linked.map(l => l.wrestler_id)) : new Map<string, number>()
    for (const l of linked) { const k = clubKey(l.club_listed), s = sch.get(l.wrestler_id); if (!k || s == null) continue; const m = feeders.get(k) ?? new Map<number, number>(); m.set(s, (m.get(s) ?? 0) + 1); feeders.set(k, m) }
  }
  const nonPublic = new Set(((await db.from(`${g === 'M' ? 'boys' : 'girls'}_school_profiles`).select('school_id, section').eq('section', 'Non-Public').limit(5000)).data ?? []).map((r: { school_id: number }) => r.school_id))
  const schoolAt = new Map<number, [number, number]>()
  for (const s of our.schools.values()) { const at = townAt(s.town, s.county); if (at) schoolAt.set(s.id, at) }
  // a school named in the club ("High Point" → High Point Regional's town): our schools' own names, loose
  const schoolNamed = (text: string): [number, number] | null => {
    const t = ` ${norm(text)} `
    let best: { n: string; at: [number, number] } | null = null
    for (const s of our.schools.values()) {
      const n = norm(looseName(s.name)); const at = schoolAt.get(s.id)
      // a one-word name must be a real name, not a word ("Shore" for Shore Regional would catch "Shore Thing")
      if (!at || n.length < 5 || n.split(' ').every(w => w.length < 4) || (!n.includes(' ') && (n.length < 6 || GENERIC_WORDS.has(n)))) continue
      if (t.includes(` ${n} `) && (!best || n.length > best.n.length)) best = { n, at }
    }
    return best?.at ?? null
  }
  return (k: { club: string | null; clubTown: string | null }, schoolId: number): { place: 'fits' | 'other' | 'unknown'; placeWhy: string } => {
    const club = /^\s*(unattached|ua|none|n\/a)\s*$/i.test(k.club ?? '') ? null : k.club
    if (!club && !k.clubTown) return { place: 'unknown', placeWhy: k.club ? `${k.club}: no club` : 'no club listed' }
    const label = club ?? k.clubTown!
    const fed = feeders.get(clubKey(club))
    const n = fed?.get(schoolId) ?? 0
    if (n) return { place: 'fits', placeWhy: `${label}: ${n} other kid${n === 1 ? '' : 's'} from this club wrestle${n === 1 ? 's' : ''} here` }
    const at = schoolAt.get(schoolId)
    if (!at) return { place: 'unknown', placeWhy: `${label}: the school's town isn't placed` }
    // where the club is
    let where: [number, number] | null = club ? schoolNamed(club) ?? townIn(club)?.at ?? null : null
    let how = 'by its name'
    if (!where && k.clubTown) { where = townAt(k.clubTown); how = `in ${k.clubTown}` }
    // else by where its kids already wrestle: the nearest of those schools (a regional academy's middle means nothing)
    if (!where && fed?.size) {
      const pts = [...fed.keys()].map(id => schoolAt.get(id)).filter((x): x is [number, number] => !!x).sort((a, b) => miles(a, at) - miles(b, at))
      if (pts.length) { where = pts[0]; how = fed.size === 1 ? `its kids wrestle at ${our.schools.get([...fed.keys()][0])?.name}` : 'nearest school its kids wrestle at' }
    }
    if (!where) return { place: 'unknown', placeWhy: `${label}: not placed` }
    const d = Math.round(miles(where, at))
    const far = nonPublic.has(schoolId) || (fed?.size ?? 0) >= 3 ? 45 : 40
    if (d <= 30) return { place: 'fits', placeWhy: `${label}: ${d} mi away (${how})` }
    if (d > far) return { place: 'other', placeWhy: `${label}: ${d} mi away (${how})` }
    return { place: 'unknown', placeWhy: `${label}: ${d} mi away (${how}), a long drive` }
  }
}

type Kid = { id: number; pool: HubGender; name: string; classYear: number | null; wrestlerId: string | null; wrestlerSchool: number | null; wrestlerGrade: string | null; wrestlerActive: boolean; best: string | null; bestPlace: number | null; msTop4: boolean; club: string | null; clubTown: string | null }
/** hub kids by name key (only the names asked for): the Middle School pool and the side's Off-Season list, NJ or no
 *  state; each with its best finish */
async function prospectsNamed(db: Db, g: 'M' | 'F', keys: Set<string>): Promise<Map<string, Kid[]>> {
  const out = new Map<string, Kid[]>()
  if (!keys.size) return out
  const kids: Kid[] = []
  for (const pool of [g, 'X'] as HubGender[]) {
    const T = hubTables(pool)
    const rows = (await fetchAllRows<{ id: number; first_name: string; last_name: string; state: string | null; class_year: number | null; wrestler_id: string | null; club_id: number | null; club_listed: string | null }>((f, t) => db.from(T.prospects).select('id, first_name, last_name, state, class_year, wrestler_id, club_id, club_listed').order('id').range(f, t))).data
    const hit = rows.filter(p => (!p.state || p.state === 'NJ') && keys.has(personKey(`${p.first_name} ${p.last_name}`)))
    if (!hit.length) continue
    // best finish: the lowest place, newest season first on ties
    const pl = await inChunks<{ prospect_id: number; event_id: number; weight: string; place: number; place_to: number | null; division: string | null }>(hit.map(h => h.id), c => db.from(T.placements).select('prospect_id, event_id, weight, place, place_to, division').in('prospect_id', c).limit(50000))
    const evIds = [...new Set(pl.map(p => p.event_id))]
    const evs = evIds.length ? await inChunks<{ id: number; season: number; tournament_id: number }>(evIds, c => db.from(T.events).select('id, season, tournament_id').in('id', c)) : []
    const ts = evs.length ? await inChunks<{ id: number; name: string; hub: HubKey }>([...new Set(evs.map(e => e.tournament_id))], c => db.from(T.tournaments).select('id, name, hub').in('id', c)) : []
    const ev = new Map(evs.map(e => [e.id, e])), tn = new Map(ts.map(t => [t.id, t]))
    const best = new Map<number, string>(), bestPlace = new Map<number, number>()
    // a top-4 in a middle school division (6th–8th: src/lib/hubAgeBands.ts), not a Tot or Bantam medal
    const msTop4 = new Set(pl.filter(p => p.place <= 4 && countsAsMiddleSchool(p.division)).map(p => p.prospect_id))
    for (const p of [...pl].sort((a, b) => a.place - b.place || (ev.get(b.event_id)?.season ?? 0) - (ev.get(a.event_id)?.season ?? 0))) {
      if (best.has(p.prospect_id)) continue
      bestPlace.set(p.prospect_id, p.place)
      const e = ev.get(p.event_id), t = e ? tn.get(e.tournament_id) : undefined
      best.set(p.prospect_id, `${placeLabel(p.place, p.place_to)} at ${t?.name ?? 'a tournament'}${e && t ? ` (${hubSeasonLabel(t.hub, e.season)})` : ''}, ${p.weight}`)
    }
    const clubs = new Map(((await db.from('wrestling_clubs').select('id, name, town').limit(5000)).data ?? []).map((c: { id: number; name: string; town: string | null }) => [c.id, c]))
    for (const h of hit) { const c = h.club_id != null ? clubs.get(h.club_id) : undefined; kids.push({ id: h.id, pool, name: `${h.first_name} ${h.last_name}`, classYear: h.class_year, wrestlerId: h.wrestler_id, wrestlerSchool: null, wrestlerGrade: null, wrestlerActive: true, best: best.get(h.id) ?? null, bestPlace: bestPlace.get(h.id) ?? null, msTop4: msTop4.has(h.id), club: h.club_listed ?? c?.name ?? null, clubTown: c?.town ?? null }) }
  }
  const linked = kids.filter(k => k.wrestlerId)
  if (linked.length) {
    const sch = await schoolIdsOfWrestlers(db, linked.map(k => k.wrestlerId!))
    const ws = new Map((await inChunks<{ id: string; grade: string | null; is_active: boolean | null }>(linked.map(k => k.wrestlerId!), c => db.from('wrestlers').select('id, grade, is_active').in('id', c))).map(w => [w.id, w]))
    for (const k of linked) { k.wrestlerSchool = sch.get(k.wrestlerId!) ?? null; k.wrestlerGrade = ws.get(k.wrestlerId!)?.grade ?? null; k.wrestlerActive = ws.get(k.wrestlerId!)?.is_active !== false }
  }
  for (const k of kids) { const key = personKey(k.name); out.set(key, [...(out.get(key) ?? []), k]) }
  return out
}

/** last season's people at these schools, where they belong now, and the stored roster players at them */
async function expectedAt(db: Db, side: Side, seasonId: number, prevLabel: string, loadedIds: number[]) {
  const g = side === 'boys' ? 'M' : 'F'
  const prev = seasonId - 1
  const cand = new Set<string>()
  // where each was found last season (roster, dual, tournament, postseason): his school when nothing newer says one
  // (Kyle 2026-11-28: a wrestler whose only record is a postseason entry came out with no school)
  const foundAt = new Map<string, number>()
  const found = (w: string | null | undefined, s: number | null | undefined) => { if (!w) return; cand.add(w); if (s != null && !foundAt.has(w)) foundAt.set(w, s) }
  // a co-op this season (src/lib/coops.ts): its partners' wrestlers are expected on the co-op's roster
  const { data: merged } = await db.from('inactive_school_seasons').select('school_id, merged_into_school_id').eq('season_id', seasonId).eq('gender', g).in('merged_into_school_id', loadedIds)
  const into = new Map<number, number>((merged ?? []).map((m: { school_id: number; merged_into_school_id: number }) => [m.school_id, m.merged_into_school_id]))
  const schoolIds = [...new Set([...loadedIds, ...into.keys()])]
  // last season's Track rosters (tied to our wrestlers), last season's bouts and postseason entries for these schools
  for (const r of await inChunks<{ wrestler_id: string | null; school_id: number | null }>(schoolIds, c => db.from('roster_grade_import').select('wrestler_id, school_id').eq('gender', g).eq('season_id', prev).in('school_id', c).not('wrestler_id', 'is', null).limit(50000))) found(r.wrestler_id, r.school_id)
  const meetT = side === 'boys' ? 'dual_meets' : 'dual_meets_girls', boutT = side === 'boys' ? 'dual_meet_matches' : 'dual_meet_matches_girls'
  let mq = db.from(meetT).select('id').eq('season_id', prev)
  if (side === 'boys') mq = mq.eq('gender', 'M')
  const meetIds = (await fetchAllRows<{ id: string }>((f, t) => mq.order('id').range(f, t))).data.map(m => m.id)
  const meetSet = new Set(meetIds)
  for (const [w, s] of [['wrestler_a_id', 'school_a_id'], ['wrestler_b_id', 'school_b_id']]) {
    const rows = await inChunks<Record<string, string | number | null>>(schoolIds, c => db.from(boutT).select(`dual_meet_id, ${w}, ${s}`).in(s, c).limit(50000) as unknown as PromiseLike<{ data: Record<string, string | number | null>[] | null; error: { message: string } | null }>, 25)
    for (const r of rows) if (meetSet.has(r.dual_meet_id as string)) found(r[w] as string | null, r[s] as number | null)
  }
  const tourT = side === 'boys' ? 'in_season_tournaments' : 'in_season_tournaments_girls', tbT = side === 'boys' ? 'tournament_bouts' : 'tournament_bouts_girls'
  const tours = new Set((await fetchAllRows<{ id: string }>((f, t) => db.from(tourT).select('id').eq('season', prevLabel).order('id').range(f, t))).data.map(m => m.id))
  for (const [w, s] of [['wrestler1_id', 'wrestler1_school_id'], ['wrestler2_id', 'wrestler2_school_id']]) {
    const rows = await inChunks<Record<string, string | number | null>>(schoolIds, c => db.from(tbT).select(`in_season_tournament_id, ${w}, ${s}`).in(s, c).limit(50000) as unknown as PromiseLike<{ data: Record<string, string | number | null>[] | null; error: { message: string } | null }>, 25)
    for (const r of rows) if (tours.has(r.in_season_tournament_id as string)) found(r[w] as string | null, r[s] as number | null)
  }
  const posts = (await fetchAllRows<{ id: number }>((f, t) => db.from('tournaments').select('id').eq('season_id', prev).eq('gender', g).order('id').range(f, t))).data.map(m => m.id)
  for (const r of await inChunks<{ wrestler_id: string | null; school_id: number | null }>(schoolIds, c => db.from('tournament_entries').select('wrestler_id, school_id').in('tournament_id', posts).in('school_id', c).limit(50000))) found(r.wrestler_id, r.school_id)
  // transfers into these schools this season
  const tIn = await inChunks<{ wrestler_id: string }>(schoolIds, c => db.from(transferTable(g)).select('wrestler_id').eq('season_id', seasonId).in('to_school_id', c))
  for (const t of tIn) cand.add(t.wrestler_id)

  const ids = [...cand]
  const people = await inChunks<{ id: string; first_name: string | null; last_name: string | null; suffix: string | null; grade: string | null; gender: string; is_active: boolean | null; is_oos: boolean | null }>(ids, c => db.from('wrestlers').select('id, first_name, last_name, suffix, grade, gender, is_active, is_oos').in('id', c))
  const live = people.filter(p => p.gender === g && p.is_active !== false && !p.is_oos && p.first_name !== 'Unknown')
  const school = await schoolIdsOfWrestlers(db, live.map(p => p.id))
  const at = (id: number | null) => (id != null && into.has(id) ? into.get(id)! : id)
  const wrestlers: Person[] = live.map(p => { const name = [p.first_name, p.last_name].filter(Boolean).join(' '); return { id: p.id, name, key: personKey(name), grade: p.grade, schoolId: at(school.get(p.id) ?? foundAt.get(p.id) ?? null), kind: 'wrestler' as const } })
  const pool = await inChunks<{ id: string; first_name_raw: string | null; last_name_raw: string | null; grade: string | null; school_id: number | null }>(schoolIds, c => db.from('roster_grade_import').select('id, first_name_raw, last_name_raw, grade, school_id').eq('gender', g).eq('season_id', seasonId).in('status', OPEN).is('wrestler_id', null).not('import_batch', 'like', '%_track_roster_r%').in('school_id', c).limit(50000))
  const pooled: Person[] = pool.map(p => { const name = [p.first_name_raw, p.last_name_raw].filter(Boolean).join(' '); return { id: p.id, name, key: personKey(name), grade: p.grade, schoolId: at(p.school_id), kind: 'pool' as const } })
  return { wrestlers: wrestlers.filter(w => w.schoolId != null && loadedIds.includes(w.schoolId)), pool: pooled }
}

/** the plan for a file: every row matched (nothing written) */
export async function planRosters(db: Db, side: Side, season: { id: number; label: string }, prevLabel: string, rosters: TrackRoster[], our: OurData, loadedElsewhere: Map<string, { schoolId: number; name: string }[]>): Promise<RosterPlan> {
  const g = side === 'boys' ? 'M' : 'F'
  const unmatchedTeams: RosterPlan['unmatchedTeams'] = []
  const bySchool = new Map<number, TrackRoster>()
  for (const r of rosters) {
    const id = schoolOfTeam(r.team, our)
    if (id == null) {
      const words = new Set(looseName(r.team).split(' ').filter(w => w.length > 2))
      const sugg = [...our.schools.values()].map(s => ({ s, n: looseName(s.name).split(' ').filter(w => words.has(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 4).map(x => ({ id: x.s.id, name: x.s.name }))
      unmatchedTeams.push({ team: r.team, count: r.rows.length, suggestions: sugg }); continue
    }
    const had = bySchool.get(id)
    bySchool.set(id, had ? { team: had.team, rows: [...had.rows, ...r.rows] } : r)
  }
  const schoolIds = [...bySchool.keys()]
  const { wrestlers, pool } = await expectedAt(db, side, season.id, prevLabel, schoolIds)
  const expected = new Map<number, Person[]>()
  for (const p of [...wrestlers, ...pool]) if (p.schoolId != null) expected.set(p.schoolId, [...(expected.get(p.schoolId) ?? []), p])
  // a school off this season's list (out of state, inactive) printed as "null" in the cards (Kyle 2026-11-30): say so instead
  const name = (id: number | null) => (id == null ? null : our.schools.get(id)?.name ?? 'a school not on this season’s list')

  // pass 1: each school's own expected people (exact, then close)
  const plans: SchoolPlan[] = []
  const usedAt = new Map<number, Set<string>>()
  for (const [schoolId, roster] of bySchool) {
    const exp = expected.get(schoolId) ?? []
    const used = new Set<string>()
    const rows: PlannedRow[] = []
    // a name listed twice on one roster counts once
    const seen = new Set<string>()
    for (const row of roster.rows) {
      const key = personKey(row.name)
      if (seen.has(key)) continue
      seen.add(key)
      const base: PlannedRow = { schoolId, team: roster.team, row, match: 'new', wrestlerId: null, poolId: null, expectedGrade: null, varsity: false, lastWeight: null, status: 'review', reason: null, suggestions: [] }
      const hits = exp.filter(p => p.key === key && !used.has(p.id))
      const sugg = (p: Person, why: string): Suggestion => ({ kind: p.kind, id: p.id, name: p.name, grade: p.grade, schoolId: p.schoolId, school: name(p.schoolId), why })
      if (hits.length === 1 || (hits.length > 1 && hits.filter(h => h.kind === 'wrestler').length === 1)) {
        const p = hits.length === 1 ? hits[0] : hits.find(h => h.kind === 'wrestler')!
        used.add(p.id)
        Object.assign(base, { match: p.kind, wrestlerId: p.kind === 'wrestler' ? p.id : null, poolId: p.kind === 'pool' ? p.id : null, expectedGrade: p.grade })
        if (row.gender !== g) Object.assign(base, { reason: `Track lists ${row.gender === 'F' ? 'a girl' : 'a boy'} on this ${side} roster` })
        else if (row.grade && p.grade && row.grade !== p.grade) Object.assign(base, { reason: `Grade: Track ${row.grade}, the rollover ${p.grade}` })
        else base.status = 'confirmed'
      } else if (hits.length > 1) {
        Object.assign(base, { reason: 'More than one of ours has this name here', suggestions: hits.map(p => sugg(p, 'same name')) })
      } else {
        const close = exp.filter(p => !used.has(p.id) && closeName(key, p.key))
        if (close.length) Object.assign(base, { reason: 'A close spelling of someone expected here', suggestions: close.map(p => sugg(p, 'close spelling')) })
      }
      rows.push(base)
    }
    for (const r of rows) for (const s of r.suggestions) used.add(s.id)   // a suggested person isn't "missing" yet
    usedAt.set(schoolId, used)
    plans.push({ schoolId, team: roster.team, rows, missing: [] })
  }
  // missing: expected and not on the school's new roster
  for (const p of plans) {
    const used = usedAt.get(p.schoolId)!
    p.missing = (expected.get(p.schoolId) ?? []).filter(x => !used.has(x.id)).map(x => ({ id: x.id, name: x.name, grade: x.grade, kind: x.kind }))
  }
  // pass 2: names still new — a transfer from a school whose new roster doesn't have them, or the same name elsewhere
  const missingByKey = new Map<string, { p: Person; from: number }[]>()
  for (const p of plans) for (const m of p.missing) if (m.kind === 'wrestler') {
    const person = wrestlers.find(w => w.id === m.id)!
    missingByKey.set(person.key, [...(missingByKey.get(person.key) ?? []), { p: person, from: p.schoolId }])
  }
  const stillNew = plans.flatMap(p => p.rows.filter(r => r.match === 'new' && !r.suggestions.length))
  // the same name anywhere on our list (a school whose roster isn't in yet)
  const keys = [...new Set(stillNew.map(r => personKey(r.row.name)))]
  const anywhere = new Map<string, Person[]>()
  // wrestlers with a high school past (a rating from an earlier season = bouts in it): never a Track freshman
  // (Kyle 2026-12-04: "i never set it up so that graduating seniors can become freshman again" — a freshman Isaias Perez
  // at Central Regional was matched to last season's senior of that name, whose profile had no grade on file)
  const hsPast = new Set<string>()
  if (keys.length) {
    const all = (await fetchAllRows<{ id: string; first_name: string | null; last_name: string | null; grade: string | null }>((f, t) => db.from('wrestlers').select('id, first_name, last_name, grade').eq('gender', g).eq('is_active', true).order('id').range(f, t))).data
    const want = new Set(keys)
    const hits = all.filter(w => want.has(personKey([w.first_name, w.last_name].filter(Boolean).join(' '))))
    const sch = await schoolIdsOfWrestlers(db, hits.map(h => h.id))
    for (const r of await inChunks<{ wrestler_id: string }>(hits.map(h => h.id), c => db.from('wrestler_hammer_scores').select('wrestler_id').in('wrestler_id', c).lt('season', season.label).limit(50000))) hsPast.add(r.wrestler_id)
    // no school from the usual places: his newest postseason entry's school
    const noSchool = hits.filter(h => !sch.has(h.id)).map(h => h.id)
    if (noSchool.length) {
      const ent = await inChunks<{ wrestler_id: string; school_id: number | null; tournament_id: number }>(noSchool, c => db.from('tournament_entries').select('wrestler_id, school_id, tournament_id').in('wrestler_id', c).not('school_id', 'is', null).limit(50000))
      const tIds = [...new Set(ent.map(e => e.tournament_id))]
      const tSeason = new Map((tIds.length ? await inChunks<{ id: number; season_id: number }>(tIds, c => db.from('tournaments').select('id, season_id').in('id', c)) : []).map(t => [t.id, t.season_id]))
      for (const e of ent.sort((a, b) => (tSeason.get(b.tournament_id) ?? 0) - (tSeason.get(a.tournament_id) ?? 0))) if (!sch.has(e.wrestler_id) && e.school_id != null) sch.set(e.wrestler_id, e.school_id)
    }
    for (const h of hits) { const n = [h.first_name, h.last_name].filter(Boolean).join(' '), k = personKey(n); anywhere.set(k, [...(anywhere.get(k) ?? []), { id: h.id, name: n, key: k, grade: h.grade, schoolId: sch.get(h.id) ?? null, kind: 'wrestler' }]) }
  }
  const gradeFits = (a: string | null, b: string | null) => !a || !b || Math.abs((NEXT[a] ?? 0) - (NEXT[b] ?? 0)) <= 1
  // last season's Track roster players at OTHER schools (never wrestled varsity, rolled up a grade): a JV kid who moved.
  // Players this season's import stored (import_batch "…_track_roster_rN") are this season's lines, not last season's list
  const poolElse = new Map<string, Person[]>()
  for (const p of (await fetchAllRows<{ id: string; first_name_raw: string | null; last_name_raw: string | null; grade: string | null; school_id: number | null }>((f, t) => db.from('roster_grade_import').select('id, first_name_raw, last_name_raw, grade, school_id').eq('gender', g).eq('season_id', season.id).in('status', OPEN).is('wrestler_id', null).not('import_batch', 'like', '%_track_roster_r%').order('id').range(f, t))).data) {
    const n = [p.first_name_raw, p.last_name_raw].filter(Boolean).join(' '), k = personKey(n)
    if (keys.includes(k)) poolElse.set(k, [...(poolElse.get(k) ?? []), { id: p.id, name: n, key: k, grade: p.grade, schoolId: p.school_id, kind: 'pool' }])
  }
  // the Middle School pool and the side's Off-Season Hub list (src/lib/hub.ts), NJ (or no state) kids
  const prospects = await prospectsNamed(db, g, new Set(keys))
  const placeOf = await placeChecker(db, g, our)
  // whether the other school's new roster lists the name (it's in this file, or loaded before)
  const rosterNote = (schoolId: number | null, key: string) => {
    if (schoolId == null || schoolId === undefined) return ''
    const inFile = bySchool.get(schoolId)
    const listed = inFile ? inFile.rows.some(x => personKey(x.name) === key) : (loadedElsewhere.get(key) ?? []).some(l => l.schoolId === schoolId)
    const loaded = !!inFile || [...loadedElsewhere.values()].some(ls => ls.some(l => l.schoolId === schoolId))
    return !loaded ? `; ${name(schoolId)}’s roster isn’t in the file` : listed ? `; also on ${name(schoolId)}’s new roster` : `; not on ${name(schoolId)}’s new roster`
  }
  const classOf = (grade: string | null) => (grade && NEXT[grade] ? season.id + (12 - NEXT[grade]) : null)   // Fr in 2026-27 → class of 2030
  for (const r of stillNew) {
    const key = personKey(r.row.name)
    // a Track freshman has no high school past (Kyle 2026-11-30: "are you asking me to review freshman that transfered to
    // repeat freshman year?"): no transfer, same-name or moved suggestion — straight to the hubs, else new
    const fresh = r.row.grade === 'Fr'
    const gone = fresh ? [] : (missingByKey.get(key) ?? []).filter(x => x.from !== r.schoolId && gradeFits(x.p.grade, r.row.grade))
    if (gone.length) {
      r.suggestions = gone.map(x => ({ kind: 'wrestler', id: x.p.id, name: x.p.name, grade: x.p.grade, schoolId: x.from, school: name(x.from), why: `transfer: not on ${name(x.from)}’s new roster` }))
      r.reason = gone.length === 1 ? `Transfer from ${name(gone[0].from)}?` : 'A transfer? Several schools are missing this name'
      continue
    }
    // our wrestler at THIS school from an earlier season (no record last season: Dylan Tighe, Kittatinny, wrestled
    // districts in 2024-25): it's him — automatic with the same grade, else Kyle settles the grade
    const here = (anywhere.get(key) ?? []).filter(x => x.schoolId === r.schoolId && gradeFits(x.grade, r.row.grade) && (!fresh || ((!x.grade || x.grade === 'Fr') && !hsPast.has(x.id))))
    if (here.length === 1) {
      const x = here[0]
      Object.assign(r, { match: 'wrestler', wrestlerId: x.id, poolId: null, expectedGrade: x.grade })
      if (r.row.gender !== g) r.reason = `Track lists ${r.row.gender === 'F' ? 'a girl' : 'a boy'} on this ${side} roster`
      else if (r.row.grade && x.grade && r.row.grade !== x.grade) r.reason = `Grade: Track ${r.row.grade}, ours ${x.grade} (our wrestler here, not on last season’s records)`
      else r.status = 'confirmed'
      continue
    }
    // the same name elsewhere is common (Jordan Brown, Anthony Morales): only with the same grade
    const elsewhere = fresh ? [] : (anywhere.get(key) ?? []).filter(x => x.schoolId !== r.schoolId && (!x.grade || !r.row.grade || x.grade === r.row.grade))
    const notLoaded = elsewhere.filter(x => x.schoolId == null || !bySchool.has(x.schoolId))
    const loadedBefore = elsewhere.filter(x => x.schoolId != null && (loadedElsewhere.get(key) ?? []).some(l => l.schoolId === x.schoolId))
    if (notLoaded.length) {
      r.suggestions = notLoaded.map(x => ({ kind: 'wrestler', id: x.id, name: x.name, grade: x.grade, schoolId: x.schoolId, school: name(x.schoolId), why: x.schoolId == null ? 'same name, our wrestler with no school on record' : `our wrestler at ${name(x.schoolId)}; ${name(x.schoolId)}’s roster isn’t in the file, so we can’t tell if he’s still there` }))
      r.reason = 'Same name at another school: a transfer?'
      continue
    }
    if (loadedBefore.length) { r.reason = 'Same name on another school’s roster too'; continue }
    // on another school's roster last season (no varsity bouts): moved schools?
    const movedPool = fresh ? [] : (poolElse.get(key) ?? []).filter(x => x.schoolId !== r.schoolId && gradeFits(x.grade, r.row.grade))
    if (movedPool.length) {
      r.suggestions = movedPool.map(x => ({ kind: 'pool', id: x.id, name: x.name, grade: x.grade, schoolId: x.schoolId, school: name(x.schoolId), why: `on ${name(x.schoolId)}’s roster last season (no varsity bouts)` }))
      r.reason = 'On another school’s roster last season: moved?'
      continue
    }
    // a Middle School / Off-Season Hub kid (Kyle 2026-11-28): the class year must fit Track's grade (±1)
    const want = classOf(r.row.grade)
    // never a kid whose class has graduated, or one linked to a graduated / inactive wrestler (Kyle 2026-11-28: Angel
    // Lopez, New Brunswick Sr, was offered Roselle Park's Angel Lopez, class of 2026)
    // a freshman is matched to a Middle School kid only with a top-4 finish in a 6th–8th grade division (Kyle 2026-11-28/29: the MS match is "just to see
    // if we can rate some of these kids a little higher", and feeds the freshman article); Off-Season kids as before
    const kids = (prospects.get(key) ?? []).filter(k => (k.classYear == null || k.classYear >= season.id) && (!k.wrestlerId || k.wrestlerActive)
      && !(r.row.grade === 'Fr' && k.pool === 'X' && !k.msTop4))
    const fit = kids.filter(k => k.classYear == null || want == null || Math.abs(k.classYear - want) <= 1)
    if (fit.length) {
      r.suggestions = fit.map(k => k.wrestlerId
        ? { kind: 'wrestler' as const, id: k.wrestlerId, name: k.name, grade: k.wrestlerGrade, schoolId: k.wrestlerSchool, school: name(k.wrestlerSchool), why: `our wrestler (linked through the ${k.pool === 'X' ? 'Middle School' : 'Off-Season'} Hub)${rosterNote(k.wrestlerSchool, key)}` }
        : { kind: 'prospect' as const, id: String(k.id), name: k.name, grade: null, schoolId: null, school: null, pool: k.pool, why: `${k.pool === 'X' ? 'Middle School' : 'Off-Season'} Hub${k.best ? `: ${k.best}` : ''}${k.classYear ? ` · class of ${k.classYear}` : ''}`, ...placeOf(k, r.schoolId) })
      r.reason = fit.some(k => k.wrestlerId) ? 'Linked to one of our wrestlers through the hubs' : `In the ${[...new Set(fit.map(k => (k.pool === 'X' ? 'Middle School' : 'Off-Season')))].join(' and ')} Hub: the same kid?`
      continue
    }
    if (kids.length) {
      // the name only (class year 2+ off): a hint, never confirmed without Kyle
      r.suggestions = kids.map(k => ({ kind: 'prospect' as const, id: String(k.id), name: k.name, grade: null, schoolId: null, school: null, pool: k.pool, weak: true, why: `name only: ${k.pool === 'X' ? 'Middle School' : 'Off-Season'} Hub, class of ${k.classYear}`, ...placeOf(k, r.schoolId) }))
      r.reason = 'A hub kid with this name, but the class year doesn’t fit'
      continue
    }
    // nothing anywhere: brand new — stored, waiting for a varsity match (Kyle 2026-11-28: "if we can establish they are
    // brand new, just store the name")
    if (r.row.gender !== g) r.reason = `Track lists ${r.row.gender === 'F' ? 'a girl' : 'a boy'} on this ${side} roster`
    else r.status = 'confirmed'
  }
  // varsity last season, for everyone matched to one of our wrestlers (and suggested ones, for the review)
  const ids = [...new Set(plans.flatMap(p => p.rows.flatMap(r => [r.wrestlerId, ...r.suggestions.filter(s => s.kind === 'wrestler').map(s => s.id)]).filter((x): x is string => !!x)))]
  const varsity = await varsityIn(db, side, season.id - 1, prevLabel, ids)
  for (const p of plans) for (const r of p.rows) if (r.wrestlerId && varsity.has(r.wrestlerId)) { r.varsity = true; r.lastWeight = varsity.get(r.wrestlerId) ?? null }
  return { schools: plans, unmatchedTeams }
}
