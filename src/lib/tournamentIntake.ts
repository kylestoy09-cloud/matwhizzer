// In-season tournament intake, the database side (Kyle 2026-12-03: create → seed → results). The browser reads the
// FloWrestling files (src/lib/bracketIntake: the bracket PDF's draw, the results CSV, the fit); this file saves them.
//   seed:    each weight's draw → in_season_tournament_draws(_girls) (every line: seed, wrestler, school), the seeds
//            (seeded lines) → in_season_tournament_seeds(_girls), the schools → the tournament's participants.
//   results: the placed bouts → tournament_bouts(_girls) (round codes as the site reads them), the place matches →
//            tournament_placements; a wrestler with no profile gets one at their first bout (Kyle 2026-12-02).
//   team scores: the official standings when pasted (the truth); otherwise calculated (scoreTournament) and marked so.
// Server key only. Raw names stay in the draw rows (admin); the site shows profiles and schools by id.
import { buildDrawBracket, buildWeightBracket, hasFinal, resultText, type BracketBout, type BracketPerson, type WeightBracket } from '@/lib/boutBracket'
import { addOosAlias } from '@/lib/oosSchool'
import { keepTournamentCodes, tournamentCodes } from './tournamentCodes'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { rrOrder, norm, shortFor } from '@/lib/bracketIntake/fit'
import { schoolKey } from '@/lib/bracketIntake/floWrestlerList'
import { matchSchoolNames, loadMerged } from '@/lib/matchSchools'
import { getWorkingSeason } from '@/lib/season-context'
import { seasonRosters } from '@/lib/rolledRoster'
import { logAdmin } from '@/lib/adminLog'
import { rateTournament } from '@/lib/tournamentRating'
import type { WeightDraw } from '@/lib/bracketIntake/flo'
import { firstNamesAgree } from '@/lib/nameMatch'

type Db = ReturnType<typeof createSupabaseAdmin>
export type G = 'M' | 'F'
const T = (g: G) => ({
  tourn: g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments',
  draws: g === 'F' ? 'in_season_tournament_draws_girls' : 'in_season_tournament_draws',
  seeds: g === 'F' ? 'in_season_tournament_seeds_girls' : 'in_season_tournament_seeds',
  parts: g === 'F' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants',
  bouts: g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts',
  rosters: g === 'F' ? 'girls_season_rosters' : 'boys_season_rosters',
})

// ── seeding ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type CodeGuess = { code: string; school_id: number | null; name: string | null; options: { id: number; name: string }[] }

/** each school code on the PDF → its school: the code's abbreviation alias, the tournament's teams first */
export async function guessCodes(g: G, tid: string, codes: string[], db: Db = createSupabaseAdmin()): Promise<CodeGuess[]> {
  const { data: parts } = await db.from(T(g).parts).select('school_id').eq('in_season_tournament_id', tid)
  const teamIds = new Set((parts ?? []).map(p => p.school_id as number))
  const { data: teamRows } = teamIds.size ? await db.from('schools').select('id, display_name').in('id', [...teamIds]) : { data: [] }
  const teams = (teamRows ?? []).map(s => ({ id: s.id as number, name: s.display_name as string })).sort((a, b) => a.name.localeCompare(b.name))
  const uniq = [...new Set(codes.map(c => c.trim()).filter(Boolean))]
  const { data: njRows } = await db.from('schools').select('id, display_name').eq('is_nj', true).limit(2000)
  const nj = (njRows ?? []).map(s => ({ id: s.id as number, name: s.display_name as string }))
  const words = (n: string) => n.replace(/\(.*?\)/g, ' ').match(/[A-Za-z]+/g) ?? []
  const byName = (code: string, list: { id: number; name: string }[]) => {
    const c = code.toUpperCase().replace(/[^A-Z]/g, '')
    if (!c) return null
    // Flo's own codes are the first two letters of the first two words ("BECA" Bethlehem Catholic, "BiWa" Big Walnut)
    const two = (n: string) => { const w = words(n); return w.length >= 2 && c.length === 4 && ((w[0] ?? '').slice(0, 2) + (w[1] ?? '').slice(0, 2)).toUpperCase() === c }
    for (const test of [(n: string) => words(n).map(w => w[0]).join('').toUpperCase() === c, two, (n: string) => words(n).join('').toUpperCase().startsWith(c)]) {
      const hit = list.filter(t => test(t.name))
      if (hit.length === 1) return hit[0].id
      if (hit.length > 1) return null
    }
    return null
  }
  // this tournament's own codes (its Teams page paste, picks on this step): the only codes trusted (Kyle 2026-12-12:
  // Flo's codes change from event to event). Saved school aliases are read only for a tournament with no codes of
  // its own, and never ahead of a team that fits by name.
  const own = await tournamentCodes(db, g, tid)
  const { data: al } = uniq.length && !own.size ? await db.from('school_aliases').select('school_id, alias').in('alias', uniq) : { data: [] }
  const ids = [...new Set([...(al ?? []).map(a => a.school_id as number), ...own.values()])]
  const { data: sch } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const nm = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  return uniq.map(code => {
    const mine = own.get(code)
    if (mine != null) return { code, school_id: mine, name: nm.get(mine) ?? null, options: teams }
    const hits = [...new Set((al ?? []).filter(a => a.alias === code).map(a => a.school_id as number))]
    const here = hits.filter(h => teamIds.has(h))
    const pick = here.length === 1 ? here[0] : null
    if (hits.length > 1 && here.length > 1) return { code, school_id: null, name: null, options: teams }
    // a team here comes first: by its saved code, then by its name. A code saved for a school that isn't here (BECA is
    // Bergen Catholic's, and Bethlehem Catholic's at the Ironman) only counts when no team fits (Kyle 2026-12-12)
    // a tournament whose teams are set up: a code is only ever read as one of its teams, never as some other school
    // on file (Ironman 2026: NORT fit four teams there, so it fell through to North Star Academy; Kyle 2026-12-13)
    const id = pick ?? byName(code, teams) ?? (teamIds.size ? null : (hits.length === 1 ? hits[0] : null) ?? byName(code, nj))
    return { code, school_id: id, name: id != null ? nm.get(id) ?? [...teams, ...nj].find(t => t.id === id)?.name ?? null : null, options: teams }
  })
}

type Season = { id: number; label: string }
async function seasonOf(db: Db, g: G, tid: string): Promise<Season | null> {
  const { data: t } = await db.from(T(g).tourn).select('season').eq('id', tid).maybeSingle()
  if (!t) return null
  const { data: s } = await db.from('seasons').select('id, year_label').eq('year_label', t.season).maybeSingle()
  return s ? { id: s.id as number, label: s.year_label as string } : null
}

/** a line's wrestler at its school: the season's roster, then anyone at the school with that name */
// short: the bracket printed only the last name (a seed who enters in the second round): the one wrestler of that last
// name at the school is the match, and the line takes that wrestler's full name
type Pooled = { id: string; full: string; last: string; first: string; name: string }
/** everyone who could be wrestling for each school: this season's roster, anyone in its duals this season or last, and
 *  its rosters of the two seasons before */
async function schoolPools(db: Db, g: G, seasonId: number | null, schools: number[]): Promise<Map<number, Pooled[]>> {
  const bySchool = new Map<number, Pooled[]>()
  const add = (sid: number, w: { id: string; first_name: string | null; last_name: string | null }) => {
    const list = bySchool.get(sid) ?? []
    if (!list.some(x => x.id === w.id)) list.push({ id: w.id, full: norm(`${w.first_name ?? ''} ${w.last_name ?? ''}`), last: norm(w.last_name ?? ''), first: norm(w.first_name ?? ''), name: `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim() })
    bySchool.set(sid, list)
  }
  if (schools.length) {
    if (seasonId != null) {
      const { data: ro } = await db.from(T(g).rosters).select('school_id, wrestler_id').eq('season_id', seasonId).in('school_id', schools).not('wrestler_id', 'is', null).limit(20000)
      const ids = [...new Set((ro ?? []).map(r => r.wrestler_id as string))]
      for (let i = 0; i < ids.length; i += 300) {
        const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids.slice(i, i + 300))
        const by = new Map((ws ?? []).map(w => [w.id, w]))
        for (const r of ro ?? []) { const w = by.get(r.wrestler_id); if (w) add(r.school_id, w) }
      }
    }
    // anyone who wrestled a dual for the school this season or last (rosters start with 2026-27)
    if (seasonId != null) {
      const dm = g === 'F' ? 'dual_meets_girls' : 'dual_meets', dmm = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
      const meetIds = new Set<string>()
      for (const col of ['team1_school_id', 'team2_school_id']) {
        const { data } = await db.from(dm).select('id').in('season_id', [seasonId, seasonId - 1]).in(col, schools).limit(20000)
        for (const r of data ?? []) meetIds.add(r.id)
      }
      const pairs: { school: number; id: string }[] = []
      const mids = [...meetIds]
      for (let i = 0; i < mids.length; i += 200) {
        const { data } = await db.from(dmm).select('school_a_id, school_b_id, wrestler_a_id, wrestler_b_id').in('dual_meet_id', mids.slice(i, i + 200)).limit(5000)
        for (const r of data ?? []) {
          if (r.wrestler_a_id && schools.includes(r.school_a_id)) pairs.push({ school: r.school_a_id, id: r.wrestler_a_id })
          if (r.wrestler_b_id && schools.includes(r.school_b_id)) pairs.push({ school: r.school_b_id, id: r.wrestler_b_id })
        }
      }
      const ids3 = [...new Set(pairs.map(p => p.id))]
      for (let i = 0; i < ids3.length; i += 300) {
        const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids3.slice(i, i + 300))
        const by = new Map((ws ?? []).map(w => [w.id, w]))
        for (const p of pairs) { const w = by.get(p.id); if (w) add(p.school, w) }
      }
    }
    // anyone who wrestled a tournament bout for the school this season or last: the only place an out-of-state school's
    // wrestlers are on file (2026-12-14: five Suffern (NY) wrestlers at the Harry McLaughlin Invitational were made new
    // profiles though each had one from last season)
    if (seasonId != null) {
      const labels = [seasonId, seasonId - 1].map(y => `${y - 1}-${String(y).slice(2)}`)
      const { data: ts } = await db.from(T(g).tourn).select('id').in('season', labels).limit(5000)
      const tids = (ts ?? []).map(t => t.id as string)
      const pairs: { school: number; id: string }[] = []
      for (let i = 0; i < tids.length; i += 100) for (const n of [1, 2] as const) {
        const { data } = await db.from(T(g).bouts).select(`wrestler${n}_id, wrestler${n}_school_id`).in('in_season_tournament_id', tids.slice(i, i + 100)).in(`wrestler${n}_school_id`, schools).not(`wrestler${n}_id`, 'is', null).limit(20000)
        for (const r of (data ?? []) as unknown as Record<string, string | number>[]) pairs.push({ school: r[`wrestler${n}_school_id`] as number, id: r[`wrestler${n}_id`] as string })
      }
      const ids4 = [...new Set(pairs.map(p => p.id))]
      for (let i = 0; i < ids4.length; i += 300) {
        const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids4.slice(i, i + 300))
        const by = new Map((ws ?? []).map(w => [w.id, w]))
        for (const p of pairs) { const w = by.get(p.id); if (w) add(p.school, w) }
      }
    }
    // the school's rosters of the last two seasons too (a profile carries no school)
    if (seasonId != null) {
      const { data: ro2 } = await db.from(T(g).rosters).select('school_id, wrestler_id').in('season_id', [seasonId - 1, seasonId - 2]).in('school_id', schools).not('wrestler_id', 'is', null).limit(20000)
      const ids2 = [...new Set((ro2 ?? []).map(r => r.wrestler_id as string))]
      for (let i = 0; i < ids2.length; i += 300) {
        const { data: ws } = await db.from('wrestlers').select('id, first_name, last_name').in('id', ids2.slice(i, i + 300))
        const by = new Map((ws ?? []).map(w => [w.id, w]))
        for (const r of ro2 ?? []) { const w = by.get(r.wrestler_id); if (w) add(r.school_id, w) }
      }
    }
  }
  return bySchool
}

/**
 * Seeds printed by last name only, looked up before the draw is saved (Kyle 2026-12-13: "every seed it's asking me to
 * confirm has this information ... it can't automatically be matched"): the one wrestler of that last name at the
 * school is the answer (`name`); two or more are offered to pick from (`options`); none = not on file at that school.
 */
export async function lookUpLastNames(g: G, tid: string, lines: { key: string; name: string; school_id: number | null }[], db: Db = createSupabaseAdmin()) {
  const season = await seasonOf(db, g, tid)
  const pools = await schoolPools(db, g, season?.id ?? null, [...new Set(lines.map(l => l.school_id).filter((x): x is number => x != null))])
  return { hits: Object.fromEntries(lines.map(l => {
    const same = l.school_id == null ? [] : (pools.get(l.school_id) ?? []).filter(w => w.last === norm(l.name))
    return [l.key, { name: same.length === 1 ? same[0].name : null, options: same.length > 1 ? same.map(w => w.name).sort() : [] }]
  })) }
}

export async function matchWrestlers(db: Db, g: G, seasonId: number | null, lines: { name: string; school_id: number | null; short?: boolean }[]) {
  const schools = [...new Set(lines.map(l => l.school_id).filter((x): x is number => x != null))]
  const bySchool = await schoolPools(db, g, seasonId, schools)
  // the roster's own lines with no profile yet ("new"): a name that is on the roster in its own right is that wrestler,
  // never a teammate with the same last name (Kyle 2026-12-14: Luca Pallies, a freshman with no profile, went onto
  // Landon Pallies)
  const rosterOnly = new Map<number, Set<string>>()
  if (seasonId != null && schools.length) {
    const { data } = await db.from(T(g).rosters).select('school_id, name').eq('season_id', seasonId).in('school_id', schools).is('wrestler_id', null).limit(20000)
    for (const r of data ?? []) (rosterOnly.get(r.school_id) ?? rosterOnly.set(r.school_id, new Set()).get(r.school_id)!).add(norm(String(r.name ?? '')))
  }
  const how: ('exact' | 'loose' | null)[] = []
  const out = lines.map((l, i) => {
    how[i] = null
    if (l.school_id == null) return null
    const c = bySchool.get(l.school_id) ?? [], n = norm(l.name)
    const exact = c.filter(w => w.full === n)
    if (exact.length === 1) { how[i] = 'exact'; return exact[0].id }
    if (l.short) {
      const sameLast = c.filter(w => w.last === n)
      if (sameLast.length !== 1) return null
      l.name = sameLast[0].name; l.short = false
      how[i] = 'loose'
      return sameLast[0].id
    }
    if (rosterOnly.get(l.school_id)?.has(n)) return null
    // "Mike Smith" vs "Michael Smith": the same last name and a first name that can be the same name
    // (src/lib/nameMatch.ts — a shared first initial is not enough), only one at the school
    const parts = l.name.trim().split(/\s+/), last = norm(parts.slice(1).join(' '))
    const loose = c.filter(w => w.last === last && firstNamesAgree(parts[0] ?? '', w.first))
    if (loose.length !== 1) return null
    how[i] = 'loose'
    return loose[0].id
  })
  // one profile, one line: a profile taken by its exact name can't also be taken by a different name; two different
  // names that both fall to one profile by the loose rule → neither (two people, a brother or a namesake)
  const lineOf = new Map<string, number[]>()
  out.forEach((id, i) => { if (id) lineOf.set(id, [...(lineOf.get(id) ?? []), i]) })
  for (const idx of lineOf.values()) {
    if (idx.length < 2) continue
    const names = new Set(idx.map(i => norm(lines[i].name)))
    if (names.size < 2) continue   // the same name twice: left for the caller's two-lines check
    for (const i of idx) if (how[i] !== 'exact') out[i] = null
  }
  return out
}

/** one wrestler on two lines of a tournament (two weights, or twice at one): never right in a bracket tournament */
export function onTwoLines(rows: { wrestler_id: string | null; weight: number | string; name: string | null }[]): string[] {
  const m = new Map<string, Map<string, string>>()
  for (const r of rows) if (r.wrestler_id) (m.get(r.wrestler_id) ?? m.set(r.wrestler_id, new Map()).get(r.wrestler_id)!).set(String(parseInt(String(r.weight))), r.name ?? '—')
  return [...m.values()].filter(v => v.size > 1).map(v => [...v].map(([w, n]) => `${n} at ${w}`).join(' and '))
}

// a line's school_id, when given, is the wrestler list's word on its school and comes ahead of its code (Kyle 2026-12-12)
export type SeedInput = { weight: number; pool: string; lines: ({ seed: number | null; name: string; code: string; school_id?: number | null; short?: boolean } | null)[] }[]

/**
 * The school names on a pasted Flo wrestler list → schools: one of the tournament's teams by name (state tag and
 * "High School" aside); else the school on file that the name matches, offered as a suggestion only (the list carries
 * no state, so "Harrison" could be anyone's).
 */
export async function listSchools(g: G, tid: string, names: string[], db: Db = createSupabaseAdmin()) {
  const { data: parts } = await db.from(T(g).parts).select('school_id').eq('in_season_tournament_id', tid)
  const ids = [...new Set((parts ?? []).map(p => p.school_id as number))]
  const { data: rows } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const wsid = (await getWorkingSeason(g).catch(() => null))?.id
  const tsn = new Map((wsid ? (await db.from('school_season_names').select('school_id, display_name').eq('season_id', wsid).eq('gender', g).in('school_id', ids.length ? ids : [-1])).data ?? [] : []).map(r => [r.school_id as number, r.display_name as string]))
  const teams = (rows ?? []).map(s => ({ id: s.id as number, name: tsn.get(s.id as number) ?? (s.display_name as string) })).sort((a, b) => a.name.localeCompare(b.name))
  const loose = (n: string) => schoolKey(n.replace(/(\s*\([A-Za-z]{2}\))+\s*$/, '').replace(/\s+(school|academy|area)\s*$/i, ''))
  const onFile: { id: number; name: string; nj: boolean; label?: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from('schools').select('id, display_name, is_nj').order('id').range(from, from + 999)
    for (const r of data ?? []) onFile.push({ id: r.id as number, name: r.display_name as string, nj: !!r.is_nj })
    if ((data ?? []).length < 1000) break
  }
  // a school merged into another this season is that school here (Kyle 2026-12-13: "a merge is a merge is a merge"):
  // its own name still finds it, and what it finds is the school that carries the program
  {
    const sid = (await getWorkingSeason(g)).id
    const merged = await loadMerged(g, sid).catch(() => new Map<number, number>())
    // shown under this season's name ("Fair Lawn/Elmwood Park")
    const sn = new Map(((await db.from('school_season_names').select('school_id, display_name').eq('season_id', sid).eq('gender', g)).data ?? []).map(r => [r.school_id as number, r.display_name as string]))
    if (merged.size || sn.size) {
      const byId = new Map(onFile.map(x => [x.id, x]))
      const out = onFile.flatMap(x => { const to = merged.get(x.id); if (to == null) return [sn.has(x.id) ? { ...x, label: sn.get(x.id) } : x]; const c = byId.get(to); return c ? [{ id: c.id, name: x.name, nj: c.nj, label: sn.get(c.id) ?? c.name }] : [] })
      onFile.splice(0, onFile.length, ...out)
    }
  }
  const schools: { name: string; school_id: number | null; file: { id: number; name: string } | null; suggest: { id: number; name: string } | null; others?: { id: number; name: string }[] }[] = []
  // every name each team is already known by (Kyle 2026-12-13: "why can't you match what already has been matched?"):
  // the names saved when its team list was confirmed (the Teams page's printed names) and any pick made here before
  const aliasKeys = new Map<string, Set<number>>()
  for (let i = 0; i < ids.length; i += 200) for (const a of (await db.from('school_aliases').select('school_id, alias').in('school_id', ids.slice(i, i + 200)).limit(20000)).data ?? []) {
    const k = loose(String(a.alias).replace(/\s*,\s*[A-Za-z]{2}\s*$/, ''))
    if (k.length >= 4) aliasKeys.set(k, (aliasKeys.get(k) ?? new Set<number>()).add(a.school_id as number))
  }
  const teamOf = new Map(teams.map(t => [t.id, t]))
  for (const name of [...new Set(names.map(n => String(n).trim()).filter(Boolean))].slice(0, 600)) {
    let hit = teams.filter(t => schoolKey(t.name) === schoolKey(name))
    if (hit.length !== 1) { const l = teams.filter(t => loose(t.name) === loose(name)); if (l.length === 1 && !hit.length) hit = l }
    if (hit.length !== 1) { const a = [...(aliasKeys.get(loose(name)) ?? [])]; if (a.length === 1) hit = [teamOf.get(a[0])!] }
    // a name the page cut short ("Christian Brothers Academ"), or printed longer than ours: one team only begins that way
    if (hit.length !== 1 && loose(name).length >= 8) {
      const k = loose(name)
      const cut = new Set<number>([...teams.filter(t => { const x = loose(t.name); return x.length >= 8 && (x.startsWith(k) || k.startsWith(x)) }).map(t => t.id),
        ...[...aliasKeys].filter(([x]) => x.length >= 8 && (x.startsWith(k) || k.startsWith(x))).flatMap(([, s]) => [...s])])
      if (cut.size === 1) hit = [teamOf.get([...cut][0])!]
    }
    // a team here under this season's name or a merged program's name in any spelling ("Dover/Roxbury" = Dover on the
    // girls side; Kyle 2026-12-13: the Seed step asked him to pick Dover or Roxbury): the matcher knows both
    let m: Awaited<ReturnType<typeof matchSchoolNames>> | null | undefined
    if (hit.length !== 1) {
      m = await matchSchoolNames(name, { gender: g }).catch(() => null)
      if (m && m.schoolId != null && m.confidence === 'exact' && teamOf.has(m.schoolId)) hit = [teamOf.get(m.schoolId)!]
    }
    if (hit.length === 1) { schools.push({ name, school_id: hit[0].id, file: null, suggest: null }); continue }
    // not a team here by name: the one out-of-state school on file with this name (`file`: taken, shown to be checked,
    // since the list carries no state); an NJSIAA school of this name is only offered (`suggest`)
    let same = onFile.filter(t => schoolKey(t.name) === schoolKey(name))
    if (!same.length) same = onFile.filter(t => loose(t.name) === loose(name))   // "Northampton" = "Northampton Area (PA)"
    const away = same.filter(t => !t.nj)
    if (same.length === 1 && away.length === 1) { schools.push({ name, school_id: null, file: { id: away[0].id, name: away[0].label ?? away[0].name }, suggest: null }); continue }
    if (same.length) m = null
    const ok = m && m.schoolId != null && (m.confidence === 'exact' || m.confidence === 'high') && !ids.includes(m.schoolId)
    const sug = same.length === 1 ? { id: same[0].id, name: same[0].label ?? same[0].name } : ok ? { id: m!.schoolId as number, name: m!.displayName ?? '' } : null
    schools.push({ name, school_id: null, file: null, suggest: sug, others: same.length > 1 ? same.map(t => ({ id: t.id, name: t.label ?? t.name })) : [] })
  }
  return { teams, schools }
}

/** a pick made on the Seed step's wrestler list is remembered as a name of that school, so it is asked once: an
 *  out-of-state school keeps it as an alias (never one that reads like an NJ school: those stay a pick) */
export async function rememberListPick(name: string, schoolId: number, db: Db = createSupabaseAdmin()) {
  const { data: s } = await db.from('schools').select('id, display_name, is_nj').eq('id', schoolId).maybeSingle()
  if (!s || s.is_nj || !name.trim()) return { kept: false }
  await addOosAlias(db, name.trim(), s.id as number, s.display_name as string)
  return { kept: true }
}

// opts.dryRun (the rehearsal on a throwaway tournament): no new school codes kept, no new profiles made
export async function saveDraw(g: G, tid: string, draws: SeedInput, codeSchool: Record<string, number | null>, who: string | null, db: Db = createSupabaseAdmin(), opts: { dryRun?: boolean } = {}) {
  const season = await seasonOf(db, g, tid)
  const flat = draws.flatMap(d => d.lines.map((l, line) => (l ? { weight: d.weight, size: d.lines.length, line, pool: d.pool, seed: l.seed, name: l.name, code: l.code, short: l.short === true, school_id: (Number.isInteger(l.school_id) ? l.school_id as number : null) ?? codeSchool[l.code] ?? null } : null)).filter((x): x is NonNullable<typeof x> => !!x))
  const wid = await matchWrestlers(db, g, season?.id ?? null, flat)
  const t = T(g)
  // one wrestler on two bracket lines: nothing is saved until it is settled (Kyle 2026-12-14)
  const twice = onTwoLines(flat.map((r, i) => ({ wrestler_id: wid[i], weight: r.weight, name: r.name })))
  if (twice.length) return { error: `One wrestler can't be at two weights in a tournament. The bracket has the same wrestler twice: ${twice.join('; ')}. Fix the name on one of the lines (or tell Claude which is which), then save again. Nothing was saved.` }
  // seeding again keeps the profiles this tournament already linked (made at a first bout): same weight, name and
  // school — so a reload never makes a second profile for the same kid (code review 2026-12-03)
  const { data: before } = await db.from(t.draws).select('weight, name_raw, school_id, wrestler_id').eq('in_season_tournament_id', tid).not('wrestler_id', 'is', null)
  const kept = new Map((before ?? []).map(b => [`${b.weight}|${norm(b.name_raw)}|${b.school_id}`, b.wrestler_id as string]))
  const rows = flat.map((r, i) => ({ in_season_tournament_id: tid, weight: r.weight, size: r.size, line: r.line, seed: r.seed, name_raw: r.name, code: r.code, school_id: r.school_id,
    wrestler_id: wid[i] ?? kept.get(`${r.weight}|${norm(r.name)}|${r.school_id}`) ?? null, pool: r.pool, created_by: who }))
  let e = (await db.from(t.draws).delete().eq('in_season_tournament_id', tid)).error
  if (e) return { error: /draws/.test(e.message) ? 'Run docs/migrations/20261203_tournament_draws.sql first' : e.message }
  for (let i = 0; i < rows.length; i += 500) { e = (await db.from(t.draws).insert(rows.slice(i, i + 500))).error; if (e) return { error: e.message } }
  // the seeds list (seeded lines) — replaces any typed seeds
  e = (await db.from(t.seeds).delete().eq('in_season_tournament_id', tid)).error
  if (e) return { error: e.message }
  const seeds = rows.filter(r => r.seed != null).map(r => ({ in_season_tournament_id: tid, weight_class: r.weight, seed: r.seed, wrestler_name_raw: r.name_raw, school_name_raw: r.code, wrestler_id: r.wrestler_id, school_id: r.school_id }))
  if (seeds.length) { e = (await db.from(t.seeds).insert(seeds)).error; if (e) return { error: e.message } }
  // the schools on the brackets are the tournament's teams
  const schoolIds = [...new Set(rows.map(r => r.school_id).filter((x): x is number => x != null))]
  const { data: have } = await db.from(t.parts).select('school_id').eq('in_season_tournament_id', tid)
  const add = schoolIds.filter(s => !(have ?? []).some(h => h.school_id === s)).map(s => ({ in_season_tournament_id: tid, school_id: s, added_via: 'manual' }))
  if (add.length) { await db.from(t.parts).insert(add); if (!opts.dryRun) await rateTournament(g, tid, db) }
  // a confirmed code is kept for this tournament only (dropping the PDF again remembers the picks), never as an alias
  if (!opts.dryRun) await keepTournamentCodes(db, g, tid, Object.entries(codeSchool).filter(([c, sc]) => sc != null && !c.startsWith('?')).map(([code, school_id]) => ({ code, school_id: school_id as number })), { replace: true })
  return { lines: rows.length, seeds: seeds.length, lastNameOnly: flat.filter(r => r.short).length, matched: rows.filter(r => r.wrestler_id).length, newWrestlers: rows.filter(r => !r.wrestler_id).length, schools: schoolIds.length, teamsAdded: add.length }
}

/** the saved draw, as the fit reads it (a missing line = a bye) */
export async function loadDraws(g: G, tid: string, db: Db = createSupabaseAdmin()): Promise<{ draws: WeightDraw[]; rows: DrawRow[] }> {
  const { data, error } = await db.from(T(g).draws).select('weight, size, line, seed, name_raw, code, school_id, wrestler_id, pool').eq('in_season_tournament_id', tid).order('weight').order('line').limit(5000)
  if (error) return { draws: [], rows: [] }
  const rows = (data ?? []) as DrawRow[]
  const by = new Map<number, DrawRow[]>()
  for (const r of rows) by.set(r.weight, [...(by.get(r.weight) ?? []), r])
  const draws: WeightDraw[] = [...by].map(([weight, rs]) => {
    const lines: WeightDraw['lines'] = Array.from({ length: rs[0].size }, () => null)
    for (const r of rs) lines[r.line] = { seed: r.seed, name: r.name_raw, code: r.code ?? '' }
    return { page: 0, event: '', weight, pool: rs[0].pool, paged: true, lines, tops: lines.map(() => null), x: 0 }
  })
  return { draws, rows }
}
export type DrawRow = { weight: number; size: number; line: number; seed: number | null; name_raw: string; code: string | null; school_id: number | null; wrestler_id: string | null; pool: string }

// ── results ───────────────────────────────────────────────────────────────────────────────────────────────────────
// names: the file's two names (winner, loser): a draw line printed by last name only takes its full name from them
// side 'rr': a round-robin weight's bout. rrPlaces (on any one of a round-robin weight's bouts): its wrestlers' lines in
// finishing order, set by hand when the record alone leaves a tie
export type PlacedBout = { weight: number; side: 'champ' | 'cons' | 'rr'; lines: [number, number]; round: string; winType: string; result: string; names?: [string, string]; rrPlaces?: number[] }

const meetCol = (a: number, c: number) => 31 - Math.clz32(a ^ c)
/** the site's round codes: R1 / R2 / QF / SF / F on the championship side; C1… / CQF / CSF / 3rd/5th/7th_Place */
export function roundCode(b: PlacedBout, size: number): string {
  if (b.side === 'rr') return `Round ${/(\d+)/.exec(b.round)?.[1] ?? '1'}`
  const D = Math.log2(size)
  if (b.side === 'champ') {
    const lvl = meetCol(b.lines[0], b.lines[1])
    return lvl === D - 1 ? 'F' : lvl === D - 2 ? 'SF' : lvl === D - 3 ? 'QF' : `R${lvl + 1}`
  }
  // Flo: "Cons. Round 2", "Cons. Semi"; TrackWrestling on Flo: "Consi of 8", "Consi of 4", "Consi-Semis"
  const l = b.round.trim()
  const n = /consi?\.?\s*round\s*(\d+)/i.exec(l)
  if (n) return `C${n[1]}`
  if (/consi?\.?[\s-]*semi/i.test(l)) return 'CSF'
  if (/consi?\.?[\s-]*quarter/i.test(l)) return 'CQF'
  const of = /consi?\.?\s*of\s*(\d+)/i.exec(l)
  if (of) return of[1] === '4' ? 'CQF' : of[1] === '8' ? 'C2' : 'C1'
  const p = /(3|5|7)(rd|th)\s*place/i.exec(l)
  if (p) return `${p[1]}${p[1] === '3' ? 'rd' : 'th'}_Place`
  return 'C'
}
/** Flo's win type and result → the site's result_type / detail / fall time / score */
export function resultOf(winType: string, result: string) {
  const t = winType.toUpperCase(), time = /(\d{1,2}):(\d{2})/.exec(result), score = /(\d+)-(\d+)/.exec(result)
  const secs = time ? Number(time[1]) * 60 + Number(time[2]) : null
  const base = { result_detail: null as string | null, fall_time_seconds: null as number | null, result_time_estimated: false, winner_score: null as number | null, loser_score: null as number | null }
  if (t === 'F' || t === 'FALL') return { ...base, result_type: 'Fall', fall_time_seconds: secs ?? 360, result_time_estimated: secs == null }
  if (t === 'TF') return { ...base, result_type: 'TF', result_detail: score ? score[0] : null, fall_time_seconds: secs ?? 360, result_time_estimated: secs == null, winner_score: score ? Number(score[1]) : null, loser_score: score ? Number(score[2]) : null }
  if (t === 'MD' || t === 'DEC' || t === 'SV' || t === 'TB' || t === 'UTB') return { ...base, result_type: t === 'MD' ? 'MD' : 'Dec', result_detail: score ? score[0] : null, winner_score: score ? Number(score[1]) : null, loser_score: score ? Number(score[2]) : null }
  if (t === 'FOR' || t === 'FF') return { ...base, result_type: 'Forfeit' }
  if (t === 'M FOR' || t === 'MFOR' || t === 'MFF') return { ...base, result_type: 'M. For.' }
  if (t === 'NC') return { ...base, result_type: 'NC' }
  if (t === 'DEF' || t === 'INJ') return { ...base, result_type: 'Inj.' }
  if (t === 'DQ') return { ...base, result_type: 'DQ' }
  return { ...base, result_type: winType || 'Unknown', result_detail: result || null }
}

// opts.replace: the tournament already has bouts / placements — replace them (asked first with the counts: the
// CLAUDE.md delete rule; the old rows are kept in the activity log). New rows go in before the old come out, so a
// failed save leaves the tournament as it was (code review 2026-12-03).
export async function saveResults(g: G, tid: string, bouts: PlacedBout[], who: string | null, db: Db = createSupabaseAdmin(), opts: { dryRun?: boolean; replace?: boolean } = {}) {
  const t = T(g)
  const { rows } = await loadDraws(g, tid, db)
  if (!rows.length) return { error: 'Seed the tournament first (its bracket PDF).' }
  const [{ data: oldBouts }, { data: oldPl }] = await Promise.all([
    db.from(t.bouts).select('*').eq('in_season_tournament_id', tid).limit(10000),
    db.from('tournament_placements').select('*').eq('in_season_tournament_id', tid).limit(5000),
  ])
  if ((oldBouts?.length || oldPl?.length) && !opts.replace) {
    const kinds = [...new Set((oldBouts ?? []).map(b => b.source_format ?? 'unknown'))].join(', ')
    return { error: 'confirm', confirm: `This tournament already has ${oldBouts?.length ?? 0} bouts${kinds ? ` (from ${kinds})` : ''} and ${oldPl?.length ?? 0} placements. Replace them with this file? The old ones are kept in the activity log.`, bouts: oldBouts?.length ?? 0, placements: oldPl?.length ?? 0 }
  }
  if (oldBouts?.length || oldPl?.length) await logAdmin(db, { admin_email: who, action: 'tournament_results_replaced_backup', entity_type: t.bouts, entity_id: tid, details: { bouts: oldBouts, placements: oldPl } })
  const at = new Map(rows.map(r => [`${r.weight}|${r.line}`, r]))
  // a line the bracket printed by last name only ("Franco"): the results file has the full name ("Kendall Franco")
  const named = new Map<string, DrawRow>()
  for (const b of bouts) (b.names ?? []).forEach((full, k) => {
    const r = at.get(`${b.weight}|${b.lines[k]}`)
    if (r && typeof full === 'string' && shortFor(r.name_raw, full)) { r.name_raw = full.trim().replace(/\s+/g, ' '); named.set(`${r.weight}|${r.line}`, r) }
  })
  if (named.size) {
    const list = [...named.values()], open = list.filter(r => !r.wrestler_id)
    const season = open.length ? await seasonOf(db, g, tid) : null
    const ids = open.length ? await matchWrestlers(db, g, season?.id ?? null, open.map(r => ({ name: r.name_raw, school_id: r.school_id }))) : []
    open.forEach((r, i) => { r.wrestler_id = ids[i] })
    if (!opts.dryRun) for (const r of list) {
      await db.from(t.draws).update({ name_raw: r.name_raw, wrestler_id: r.wrestler_id }).eq('in_season_tournament_id', tid).eq('weight', r.weight).eq('line', r.line)
      if (r.seed != null) await db.from(t.seeds).update({ wrestler_name_raw: r.name_raw, wrestler_id: r.wrestler_id }).eq('in_season_tournament_id', tid).eq('weight_class', r.weight).eq('seed', r.seed)
    }
  }
  // profiles for wrestlers with none yet: made now, at their first bout (Kyle 2026-12-02)
  const need = new Map<string, DrawRow>()
  for (const b of bouts) for (const l of b.lines) { const r = at.get(`${b.weight}|${l}`); if (r && !r.wrestler_id && r.school_id != null) need.set(`${r.weight}|${r.line}`, r) }
  let made = 0
  if (need.size && !opts.dryRun) {
    const { data: sch } = await db.from('schools').select('id, is_nj').in('id', [...new Set([...need.values()].map(r => r.school_id!))])
    const oos = new Set((sch ?? []).filter(s => s.is_nj === false).map(s => s.id))
    for (const r of need.values()) {
      const parts = r.name_raw.trim().split(/\s+/)
      const { data: w, error } = await db.from('wrestlers').insert({ first_name: parts[0], last_name: parts.slice(1).join(' ') || parts[0], gender: g, is_oos: oos.has(r.school_id!) }).select('id').single()
      if (error || !w) return { error: `Couldn't make a profile for ${r.name_raw}: ${error?.message}` }
      r.wrestler_id = w.id; made++
      await db.from(t.draws).update({ wrestler_id: w.id }).eq('in_season_tournament_id', tid).eq('weight', r.weight).eq('line', r.line)
    }
  }
  const boutRows = bouts.map(b => {
    const w = at.get(`${b.weight}|${b.lines[0]}`), l = at.get(`${b.weight}|${b.lines[1]}`)
    return {
      in_season_tournament_id: tid, weight_class: b.weight, round: roundCode(b, w?.size ?? 16), winner: 1,
      wrestler1_id: w?.wrestler_id ?? null, wrestler1_name_raw: w?.name_raw ?? null, wrestler1_school_id: w?.school_id ?? null, wrestler1_school_raw: w?.code ?? null,
      wrestler2_id: l?.wrestler_id ?? null, wrestler2_name_raw: l?.name_raw ?? null, wrestler2_school_id: l?.school_id ?? null, wrestler2_school_raw: l?.code ?? null,
      source_format: 'csv', ...resultOf(b.winType, b.result),
    }
  })
  // one wrestler at two weights: nothing is saved (Kyle 2026-12-14)
  {
    const twice = onTwoLines(boutRows.flatMap(b => [{ wrestler_id: b.wrestler1_id, weight: b.weight_class, name: b.wrestler1_name_raw }, { wrestler_id: b.wrestler2_id, weight: b.weight_class, name: b.wrestler2_name_raw }]))
    if (twice.length) return { error: `One wrestler can't be at two weights in a tournament: ${twice.join('; ')}. These are two people filed on one profile, or one bracket line with the wrong name. Nothing was saved.` }
  }
  // A bout that is already live, the same one (same weight, round, wrestlers and score): it stays where it is and takes
  // the new file's result details. Inserting it again broke the table's one-row-per-bout rule ("tb_unique_bout"), so
  // confirming a file that had been confirmed before could never go through (Robin Leff, Kyle 2026-12-13).
  const keyOf = (b: { weight_class: unknown; round: unknown; wrestler1_id: unknown; wrestler2_id: unknown; winner_score: unknown; loser_score: unknown }) =>
    b.wrestler1_id == null || b.wrestler2_id == null || b.winner_score == null || b.loser_score == null ? null : [b.weight_class, b.round, b.wrestler1_id, b.wrestler2_id, b.winner_score, b.loser_score].join('|')
  const liveByKey = new Map<string, string>()
  for (const o of oldBouts ?? []) { const k = keyOf(o as never); if (k) liveByKey.set(k, o.id as string) }
  const kept = new Set<string>(), fresh: typeof boutRows = [], same: (typeof boutRows[number] & { id: string })[] = []
  for (const b of boutRows) { const k = keyOf(b), id = k ? liveByKey.get(k) : undefined; if (id && !kept.has(id)) { kept.add(id); same.push({ ...b, id }) } else fresh.push(b) }
  // the new bouts in first; any failure takes back what went in and leaves the old ones untouched
  const newIds: string[] = []
  for (let i = 0; i < same.length; i += 500) {
    const r = await db.from(t.bouts).upsert(same.slice(i, i + 500), { onConflict: 'id' })
    if (r.error) return { error: r.error.message }
  }
  for (let i = 0; i < fresh.length; i += 500) {
    const r = await db.from(t.bouts).insert(fresh.slice(i, i + 500)).select('id')
    if (r.error) { await undo(db, t.bouts, newIds); return { error: r.error.message } }
    newIds.push(...(r.data ?? []).map(x => x.id as string))
  }
  // placements from the place matches: the final → 1st / 2nd, 3rd / 5th / 7th place matches → the pair
  const place: Record<string, number> = { F: 1, '3rd_Place': 3, '5th_Place': 5, '7th_Place': 7 }
  // a round-robin weight: its places by record (wins, then the head-to-head between two who are level), or the order
  // set by hand; an unbroken tie with no order given gets no places
  const rrPl: { in_season_tournament_id: string; weight_class: number; place: number; wrestler_id: string | null; wrestler_name_raw: string | null; school_id: number | null; school_name_raw: string | null; bracket: string }[] = []
  for (const w of [...new Set(bouts.filter(b => b.side === 'rr').map(b => b.weight))]) {
    const mine = bouts.filter(b => b.side === 'rr' && b.weight === w)
    const order = mine.find(b => Array.isArray(b.rrPlaces) && b.rrPlaces.length)?.rrPlaces ?? rrOrder(mine).order
    if (!order) continue
    order.forEach((line, i) => { const r = at.get(`${w}|${line}`); if (r) rrPl.push({ in_season_tournament_id: tid, weight_class: w, place: i + 1, wrestler_id: r.wrestler_id, wrestler_name_raw: r.name_raw, school_id: r.school_id, school_name_raw: r.code, bracket: '' }) })
  }
  const pl = [...rrPl, ...boutRows.filter(b => place[b.round]).flatMap(b => [
    { in_season_tournament_id: tid, weight_class: b.weight_class, place: place[b.round], wrestler_id: b.wrestler1_id, wrestler_name_raw: b.wrestler1_name_raw, school_id: b.wrestler1_school_id, school_name_raw: b.wrestler1_school_raw, bracket: '' },
    { in_season_tournament_id: tid, weight_class: b.weight_class, place: place[b.round] + 1, wrestler_id: b.wrestler2_id, wrestler_name_raw: b.wrestler2_name_raw, school_id: b.wrestler2_school_id, school_name_raw: b.wrestler2_school_raw, bracket: '' },
  ])]
  // placements are unique per weight and place, so the old come out first; if the new ones fail, the old go back
  // (one placements table for both sides: tournament ids are unique across them)
  await undo(db, 'tournament_placements', (oldPl ?? []).map(p => p.id as string))
  const plIns = pl.length ? await db.from('tournament_placements').insert(pl).select('id') : { data: [], error: null }
  if (plIns.error) {
    await undo(db, t.bouts, newIds)
    if (oldPl?.length) await db.from('tournament_placements').insert(oldPl)
    return { error: plIns.error.message }
  }
  // then the old bouts out
  await undo(db, t.bouts, (oldBouts ?? []).map(b => b.id as string).filter(id => !kept.has(id)))
  return { bouts: boutRows.length, placements: pl.length, profilesMade: made, by: who }
}

// ── results held until the bracket is confirmed (Kyle 2026-12-13: "hold back everything until i confirm the bracket") ──
// The Results step holds the placed bouts (tournament_results_pending); the Bracket tab draws them and Confirm writes
// them with saveResults. Nothing public reads the held rows.
const PENDING = 'tournament_results_pending'
const noTable = (m: string) => /tournament_results_pending|schema cache/i.test(m)

export async function holdResults(g: G, tid: string, bouts: PlacedBout[], fileName: string | null, who: string | null, db: Db = createSupabaseAdmin()) {
  if (!bouts.length) return { error: 'No bouts to hold.' }
  const { rows } = await loadDraws(g, tid, db)
  if (!rows.length) return { error: 'Seed the tournament first (its bracket PDF).' }
  const { error } = await db.from(PENDING).upsert({ gender: g, in_season_tournament_id: tid, bouts, file_name: fileName, saved_by: who, saved_at: new Date().toISOString() })
  if (error) return { error: noTable(error.message) ? 'Run docs/migrations/20261213_tournament_results_pending.sql in the Supabase SQL editor first. Nothing was saved.' : error.message }
  return { held: bouts.length }
}

/** what is waiting for a tournament, drawn as its brackets (from the saved seeds + the held bouts; nothing is written) */
export async function pendingResults(g: G, tid: string, db: Db = createSupabaseAdmin()) {
  const { data, error } = await db.from(PENDING).select('bouts, file_name, saved_by, saved_at').eq('gender', g).eq('in_season_tournament_id', tid).maybeSingle()
  if (error) return { pending: null, ready: !noTable(error.message) }
  if (!data) return { pending: null, ready: true }
  const bouts = (data.bouts ?? []) as PlacedBout[]
  const { rows } = await loadDraws(g, tid, db)
  const at = new Map(rows.map(r => [`${r.weight}|${r.line}`, r]))
  const sIds = [...new Set(rows.map(r => r.school_id).filter((x): x is number => x != null))]
  const names = new Map<number, string>()
  for (let i = 0; i < sIds.length; i += 200) for (const s of (await db.from('schools').select('id, display_name').in('id', sIds.slice(i, i + 200))).data ?? []) names.set(s.id as number, s.display_name as string)
  const person = (b: PlacedBout, k: 0 | 1): BracketPerson | null => {
    const r = at.get(`${b.weight}|${b.lines[k]}`); if (!r) return null
    const full = b.names?.[k]
    return { id: r.wrestler_id ?? `line:${r.weight}:${r.line}`, name: full && shortFor(r.name_raw, full) ? full : r.name_raw, school: r.school_id != null ? names.get(r.school_id) ?? null : null, schoolId: r.school_id, seed: r.seed }
  }
  const byW = new Map<number, BracketBout[]>()
  bouts.forEach((b, i) => {
    const size = at.get(`${b.weight}|${b.lines[0]}`)?.size ?? 16, res = resultOf(b.winType, b.result)
    const bb: BracketBout = { id: `p${i}`, round: roundCode(b, size), top: person(b, 0), bottom: person(b, 1), winner: 'top', result: resultText(res.result_type, res.result_time_estimated ? null : res.fall_time_seconds, res.winner_score, res.loser_score) }
    byW.set(b.weight, [...(byW.get(b.weight) ?? []), bb])
  })
  const weights = [...byW.keys()].sort((a, b) => a - b)
  const brackets: Record<number, WeightBracket> = {}
  // a file loaded partway through has no final to hang the tree from: the bracket is laid out from the seeded lines
  const rowPerson = (r: DrawRow): BracketPerson => ({ id: r.wrestler_id ?? `line:${r.weight}:${r.line}`, name: r.name_raw, school: r.school_id != null ? names.get(r.school_id) ?? null : null, schoolId: r.school_id, seed: r.seed })
  for (const w of weights) {
    const old = buildWeightBracket(byW.get(w)!)
    const mine = rows.filter(r => r.weight === w)
    const size = mine[0]?.size ?? 0, entrants: (BracketPerson | null)[] = Array.from({ length: size }, () => null)
    for (const r of mine) if (r.line < size) entrants[r.line] = rowPerson(r)
    brackets[w] = (hasFinal(old) || !mine.length || mine[0].pool ? null : buildDrawBracket(size, entrants, byW.get(w)!)) ?? old
  }
  const t = T(g)
  const { count: live } = await db.from(t.bouts).select('id', { count: 'exact', head: true }).eq('in_season_tournament_id', tid)
  return { ready: true, pending: { bouts: bouts.length, file: data.file_name as string | null, by: data.saved_by as string | null, at: data.saved_at as string, weights, brackets, live: live ?? 0 } }
}

export async function confirmResults(g: G, tid: string, who: string | null, db: Db = createSupabaseAdmin()) {
  const { data, error } = await db.from(PENDING).select('bouts').eq('gender', g).eq('in_season_tournament_id', tid).maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'Nothing is waiting for this tournament.' }
  const out = await saveResults(g, tid, (data.bouts ?? []) as PlacedBout[], who, db, { replace: true })
  if ('error' in out && out.error) return out
  await db.from(PENDING).delete().eq('gender', g).eq('in_season_tournament_id', tid)
  return out
}

export async function discardResults(g: G, tid: string, db: Db = createSupabaseAdmin()) {
  const { error } = await db.from(PENDING).delete().eq('gender', g).eq('in_season_tournament_id', tid)
  return error ? { error: error.message } : { discarded: true }
}

/** delete rows by id, in chunks */
async function undo(db: Db, table: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += 300) await db.from(table).delete().in('id', ids.slice(i, i + 300))
}

// ── team scores ───────────────────────────────────────────────────────────────────────────────────────────────────
// Kyle 2026-12-03: "same as post season". NJSIAA individual tournament scoring: advancement 2 per championship win,
// 1 per consolation win; bonus 2 for a fall / forfeit / default / DQ, 1.5 for a tech fall, 1 for a major; placement
// points by place (8 places: 16-12-9-7-5-3-2-1). Byes earn nothing here. Calculated totals are marked so on the site.
export const PLACE_POINTS = [16, 12, 9, 7, 5, 3, 2, 1]
const BONUS: Record<string, number> = { Fall: 2, Forfeit: 2, 'M. For.': 2, 'Inj.': 2, DQ: 2, TF: 1.5, MD: 1 }

export async function scoreTournament(g: G, tid: string, db: Db = createSupabaseAdmin()) {
  const { data: bouts } = await db.from(T(g).bouts).select('round, winner, result_type, wrestler1_school_id, wrestler2_school_id').eq('in_season_tournament_id', tid).limit(5000)
  const pts = new Map<number, number>()
  const add = (s: number | null, n: number) => { if (s != null) pts.set(s, (pts.get(s) ?? 0) + n) }
  const placeOf: Record<string, number> = { F: 1, '3rd_Place': 3, '5th_Place': 5, '7th_Place': 7 }
  for (const b of bouts ?? []) {
    const win = b.winner === 2 ? b.wrestler2_school_id : b.wrestler1_school_id, lose = b.winner === 2 ? b.wrestler1_school_id : b.wrestler2_school_id
    const champ = /^(R\d+|QF|SF)$/.test(b.round), cons = /^(C\d*|CQF|CSF)$/.test(b.round)
    if (champ) add(win, 2); else if (cons) add(win, 1)
    add(win, BONUS[b.result_type] ?? 0)
    const p = placeOf[b.round]
    if (p) { add(win, PLACE_POINTS[p - 1] ?? 0); add(lose, PLACE_POINTS[p] ?? 0) }
  }
  return [...pts].map(([school_id, score]) => ({ school_id, score })).sort((a, b) => b.score - a.score)
}

/** save team standings: the official ones (pasted) or the calculation; replaces the tournament's */
export async function saveTeamScores(tid: string, rows: { school_id: number | null; school_name: string; score: number }[], source: 'official' | 'calculated', db: Db = createSupabaseAdmin()) {
  const sorted = [...rows].sort((a, b) => b.score - a.score)
  let place = 0, prev: number | null = null
  const out = sorted.map((r, i) => { if (r.score !== prev) place = i + 1; prev = r.score; return { tournament_id: tid, place, school_id: r.school_id, school_name: r.school_name, score: r.score, source } })
  // the tournament's own standings are the truth (CLAUDE.md): our calculation never replaces them (code review 2026-12-03)
  if (source === 'calculated') {
    const { count } = await db.from('in_season_tournament_team_scores').select('*', { count: 'exact', head: true }).eq('tournament_id', tid).eq('source', 'official')
    if (count) return { error: `The tournament's official standings are saved (${count} teams). The calculation never replaces them.` }
  }
  let e = (await db.from('in_season_tournament_team_scores').delete().eq('tournament_id', tid)).error
  if (!e && out.length) e = (await db.from('in_season_tournament_team_scores').insert(out)).error
  return e ? { error: e.message } : { saved: out.length }
}

/** the team scores saved for a tournament, as the site shows them (the Results tab lists them so it's plain they're in) */
/**
 * A pasted standings name → its school: one of the tournament's own teams first (the same name rules as the wrestler
 * list: state tag ignored, the names its team list was confirmed under, cut-off names), and only then the general
 * matcher's school when that school is a team here or the tournament has no teams yet (Kyle 2026-12-13: Ironman's 99
 * scores all saved by name only, because "Blair Academy" was never tried against "Blair Academy (NJ)").
 */
export async function teamScoreSchools(g: G, tid: string, rows: { school_id: number | null; school_name: string; score: number }[], db: Db = createSupabaseAdmin()) {
  const { data: parts } = await db.from(T(g).parts).select('school_id').eq('in_season_tournament_id', tid)
  const here = new Set((parts ?? []).map(p => p.school_id as number))
  const found = new Map((await listSchools(g, tid, rows.map(r => r.school_name), db)).schools.map(s => [s.name, s.school_id]))
  const out = rows.map(r => ({ ...r, school_id: found.get(r.school_name.trim()) ?? (r.school_id != null && (!here.size || here.has(r.school_id)) ? r.school_id : null) }))
  // a typo in the posted standings ("East Brunwick"): one letter off one team that has no score yet, and no other
  const open = out.filter(r => r.school_id == null)
  if (open.length && here.size) {
    const used = new Set(out.map(r => r.school_id).filter((x): x is number => x != null))
    const { data: tn } = await db.from('schools').select('id, display_name').in('id', [...here].filter(id => !used.has(id)))
    const key = (n: string) => n.replace(/(\s*\([^)]*\))+\s*$/, '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const near = (a: string, b: string) => { if (a.length < b.length) [a, b] = [b, a]; if (a.length - b.length > 1) return false; let i = 0; while (i < b.length && a[i] === b[i]) i++; return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i) }
    for (const r of open) {
      const k = key(r.school_name); if (k.length < 8) continue
      const fit = (tn ?? []).filter(t => near(key(t.display_name as string), k))
      if (fit.length === 1 && open.filter(o => near(key(o.school_name), key(fit[0].display_name as string))).length === 1) r.school_id = fit[0].id as number
    }
  }
  // two names on one team: neither is trusted
  const n = new Map<number, number>(); for (const r of out) if (r.school_id != null) n.set(r.school_id, (n.get(r.school_id) ?? 0) + 1)
  return out.map(r => (r.school_id != null && n.get(r.school_id)! > 1 ? { ...r, school_id: null } : r))
}
/** one saved name-only score tied to its team by hand (and the name remembered for an out-of-state school).
 *  A team the standings list under several names (Kyle 2026-12-17: "gateway", "woodbury" and "Gateway Reg/ Woodbury"
 *  were one team, and the second name was refused): the extra name's line joins the team's line — its points are added,
 *  the extra line goes (kept in the activity log), and the places are counted again. */
export async function setTeamScoreSchool(tid: string, name: string, schoolId: number, db: Db = createSupabaseAdmin()) {
  const TS = 'in_season_tournament_team_scores'
  const { data: mine, error: e0 } = await db.from(TS).select('id, school_name, score').eq('tournament_id', tid).eq('school_name', name).is('school_id', null)
  if (e0) return { error: e0.message }
  if (!mine?.length) return { set: 0 }
  const { data: dup } = await db.from(TS).select('id, school_name, score').eq('tournament_id', tid).eq('school_id', schoolId).limit(1)
  if (!dup?.length) {
    const { data, error } = await db.from(TS).update({ school_id: schoolId }).eq('tournament_id', tid).eq('school_name', name).is('school_id', null).select('id')
    if (error) return { error: error.message }
    if (data?.length) await rememberListPick(name, schoolId, db)
    return { set: data?.length ?? 0 }
  }
  const add = mine.reduce((n, r) => n + Number(r.score), 0), total = Math.round((Number(dup[0].score) + add) * 100) / 100
  if (add !== 0) { const { error } = await db.from(TS).update({ score: total }).eq('id', dup[0].id); if (error) return { error: error.message } }
  const { error: e1 } = await db.from(TS).delete().in('id', mine.map(r => r.id))
  if (e1) return { error: e1.message }
  // the places, counted again from the scores (the same way a save counts them)
  const { data: all } = await db.from(TS).select('id, place, score').eq('tournament_id', tid).limit(2000)
  let place = 0, prev: number | null = null
  for (const [i, r] of [...(all ?? [])].sort((a, b) => Number(b.score) - Number(a.score)).entries()) {
    if (Number(r.score) !== prev) place = i + 1
    prev = Number(r.score)
    if (r.place !== place) await db.from(TS).update({ place }).eq('id', r.id)
  }
  await rememberListPick(name, schoolId, db)
  return { set: mine.length, joined: { name, score: add, into: dup[0].school_name as string, was: Number(dup[0].score), now: total } }
}

/**
 * No standings posted: score the tournament from its saved bouts and post that, in one step (Kyle 2026-12-13: "give
 * me a button to click to run scores to post if they didn't post"). Saved as calculated; real official standings are
 * never replaced (rows of all 0 are a blank paste, not standings: those are replaced).
 */
export async function scoreAndPost(g: G, tid: string, db: Db = createSupabaseAdmin()) {
  const { data: off } = await db.from('in_season_tournament_team_scores').select('score').eq('tournament_id', tid).eq('source', 'official')
  if ((off ?? []).some(r => Number(r.score) !== 0)) return { error: `The tournament's official standings are saved (${off!.length} teams). Our calculation never replaces them.` }
  const rows = await scoreTournament(g, tid, db)
  if (!rows.length) return { error: 'Nothing to score: no results are live for this tournament yet (confirm the bracket first).' }
  const { data: s } = await db.from('schools').select('id, display_name').in('id', rows.map(r => r.school_id))
  const nm = new Map((s ?? []).map(x => [x.id as number, x.display_name as string]))
  if (off?.length) { const { error } = await db.from('in_season_tournament_team_scores').delete().eq('tournament_id', tid).eq('source', 'official').eq('score', 0); if (error) return { error: error.message } }
  return saveTeamScores(tid, rows.map(r => ({ school_id: r.school_id, school_name: nm.get(r.school_id) ?? '', score: r.score })), 'calculated', db)
}

/** undo a team match: the score goes back to name-only, to be picked again (Kyle 2026-12-13: "i can't figure out how to go back") */
export async function clearTeamScoreSchool(tid: string, name: string, db: Db = createSupabaseAdmin()) {
  const { data, error } = await db.from('in_season_tournament_team_scores').update({ school_id: null }).eq('tournament_id', tid).eq('school_name', name).select('id')
  return error ? { error: error.message } : { cleared: data?.length ?? 0 }
}

export async function savedTeamScores(tid: string, db: Db = createSupabaseAdmin()) {
  const { data, error } = await db.from('in_season_tournament_team_scores').select('place, school_id, school_name, score, source, schools(display_name)').eq('tournament_id', tid).order('place').limit(1000)
  if (error) return { scores: [] }
  return { scores: (data ?? []).map(r => ({ raw: r.school_name as string, school_id: (r.school_id ?? null) as number | null, place: r.place as number, name: ((r as { schools?: { display_name?: string } | null }).schools?.display_name ?? r.school_name) as string, matched: r.school_id != null, score: Number(r.score), source: (r.source ?? 'official') as string })) }
}

// ── dual tournaments: the teams ranked (Kyle 2026-12-03) ──────────────────────────────────────────────────────────
export async function teamSeeds(g: G, tid: string, db: Db = createSupabaseAdmin()) {
  const { data, error } = await db.from(T(g).parts).select('school_id, team_seed').eq('in_season_tournament_id', tid)
  if (error) return { error: /team_seed/.test(error.message) ? 'Run docs/migrations/20261203_dual_tournament_team_seeds.sql first' : error.message, teams: [] }
  const ids = (data ?? []).map(r => r.school_id as number)
  const { data: s } = ids.length ? await db.from('schools').select('id, display_name').in('id', ids) : { data: [] }
  const nm = new Map((s ?? []).map(x => [x.id as number, x.display_name as string]))
  const w = await whizzerOrder(g, tid, ids, db)
  return { teams: (data ?? []).map(r => ({ school_id: r.school_id as number, name: nm.get(r.school_id) ?? `school ${r.school_id}`, seed: (r.team_seed as number | null) ?? null, strength: w.score.get(r.school_id as number) ?? null })), suggested: w.order, basis: w.basis }
}

/** the teams in team Whizzer ranking order (Kyle 2026-12-03: "can the initial seeding be based on team whizzer
 *  rankings?"): the newest published state team ranking when there is one; until then its measure — the team's
 *  returning strength, the sum of its roster's Whizzer Resume Ratings (this season's confirmed roster; seniors gone) */
async function whizzerOrder(g: G, tid: string, ids: number[], db: Db) {
  const score = new Map<number, number>()
  const { data: pub } = await db.from('ranking_published').select('results, period_end').eq('ranking_type', 'team').eq('scope', 'state').eq('gender', g).order('period_end', { ascending: false }).limit(1).maybeSingle()
  const ranks = new Map<number, number>()
  for (const r of ((pub?.results ?? []) as { rank: number; school_id?: number }[])) if (r.school_id != null) ranks.set(r.school_id, r.rank)
  if (ranks.size && ids.some(i => ranks.has(i))) {
    const order = [...ids].sort((a, b) => (ranks.get(a) ?? 9999) - (ranks.get(b) ?? 9999))
    for (const i of ids) if (ranks.has(i)) score.set(i, ranks.get(i)!)
    return { order, score, basis: `the team Whizzer ranking of ${pub!.period_end}` }
  }
  const season = await seasonOf(db, g, tid)
  if (season && ids.length) {
    // the season's roster, or last season's rolled over with the logged transfers (src/lib/rolledRoster.ts)
    const rosters = await seasonRosters(g, season.id, ids, db)
    const ro = [...rosters].flatMap(([school_id, r]) => [...r.wrestlers].map(wrestler_id => ({ school_id, wrestler_id })))
    const wids = [...new Set(ro.map(r => r.wrestler_id))]
    const best = new Map<string, { season: string; v: number }>()
    for (let i = 0; i < wids.length; i += 300) {
      const { data: hs } = await db.from('wrestler_hammer_scores').select('wrestler_id, season, hammer_score').in('wrestler_id', wids.slice(i, i + 300))
      for (const h of hs ?? []) { const c = best.get(h.wrestler_id); if (!c || h.season > c.season) best.set(h.wrestler_id, { season: h.season, v: Number(h.hammer_score) || 0 }) }
    }
    for (const r of ro) score.set(r.school_id, (score.get(r.school_id) ?? 0) + (best.get(r.wrestler_id)?.v ?? 0))
    for (const [k, v] of score) score.set(k, Math.round(v * 10) / 10)
  }
  return { order: [...ids].sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0)), score, basis: 'returning strength (the team ranking isn\'t published yet): each roster\'s Whizzer Resume Ratings added up' }
}
export async function saveTeamSeeds(g: G, tid: string, order: number[], db: Db = createSupabaseAdmin()) {
  const t = T(g)
  const e0 = (await db.from(t.parts).update({ team_seed: null }).eq('in_season_tournament_id', tid)).error
  if (e0) return { error: /team_seed/.test(e0.message) ? 'Run docs/migrations/20261203_dual_tournament_team_seeds.sql first' : e0.message }
  for (const [i, school_id] of order.entries()) {
    const e = (await db.from(t.parts).update({ team_seed: i + 1 }).eq('in_season_tournament_id', tid).eq('school_id', school_id)).error
    if (e) return { error: e.message }
  }
  return { ranked: order.length }
}
