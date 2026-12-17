// ─────────────────────────────────────────────────────────────────────────────
// matchWrestlers.ts
// Server-side only. Matches raw wrestler names from meet rows to wrestler records.
//
// Matching pipeline (in order):
//   1. Exact name + exact weight at school — confidence: 'exact'
//   2. Exact name, any weight at same school — confidence: 'high'
//   3. Fuzzy trigram match within school — score ≥0.85: 'high', 0.6–0.85: 'low'
//   4. Cross-school fuzzy — added to alternates only, never primary
//   5. No match — isNew: true, confidence: 'none'
//
// Who can be suggested (Kyle 2026-12-07: new kids were offered wrestlers from 12 years ago — "Trace Castellanos" got
// Jason Castellanos, Nutley 2015, from the 2013–2024 postseason history): the close-spelling (3) and same-last-name
// steps only offer wrestlers who could still be in school — a roster line this season or last, any dual or in-season
// tournament bout (those go back to 2025-26 only), or a postseason entry in the last 3 seasons — and not one whose
// graduation year has passed (unless he's on a current roster line). An exact full-name match still finds anyone.
//
// isNew: true is NOT an error. Most regular-season wrestlers are not in the DB
// (which holds postseason data only). The import tool will create new records.
//
// Usage:
//   import { matchWrestler } from '@/lib/matchWrestlers'
//   const result = await matchWrestler('Eryk Barcikowski', 53, 113, 'M')
// ─────────────────────────────────────────────────────────────────────────────

import { createClient } from '@supabase/supabase-js'
import { stripNickname } from '@/lib/personName'
import { firstNamesAgree } from '@/lib/nameMatch'

// ── Who is a different person (Kyle 2026-12-14) ───────────────────────────────
// "Luca Pallies" was filed on his brother Landon's profile: same last name, close enough for the loose steps.
//   · the same last name with first names that can't be one name (src/lib/nameMatch.ts) is a different person: never
//     matched by the close-spelling or same-last-name steps, only offered as a choice;
//   · a name that is on the school's roster in its own right, with no profile yet, is that wrestler: the loose steps
//     never hand it to a teammate.
const lastOf = (name: string) => name.trim().split(/\s+/).pop()!.toLowerCase().replace(/[^a-z]/g, '')
const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? ''
function differentPerson(raw: string, onFile: string): boolean {
  const a = stripNickname(raw).trim(), b = onFile.trim()
  if (a.split(/\s+/).length < 2 || b.split(/\s+/).length < 2) return false
  return lastOf(a) === lastOf(b) && !firstNamesAgree(firstOf(a), firstOf(b))
}
const rosterOnly = new Set<string>()   // `${gender}|${school}|${letters of the name}`: roster lines with no profile, newest season
let rosterOnlyAt = 0
async function ensureRosterOnly(): Promise<void> {
  if (Date.now() - rosterOnlyAt < 5 * 60_000) return
  const db = getClient()
  const next = new Set<string>()
  for (const [g, table] of [['M', 'boys_season_rosters'], ['F', 'girls_season_rosters']] as const) {
    const { data: top } = await db.from(table).select('season_id').order('season_id', { ascending: false }).limit(1)
    const season = top?.[0]?.season_id
    if (season == null) continue
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from(table).select('id, school_id, name').eq('season_id', season).is('wrestler_id', null).order('id').range(from, from + 999)
      for (const r of data ?? []) next.add(`${g}|${r.school_id}|${String(r.name ?? '').toLowerCase().replace(/[^a-z]/g, '')}`)
      if (!data || data.length < 1000) break
    }
  }
  rosterOnly.clear(); for (const k of next) rosterOnly.add(k)
  rosterOnlyAt = Date.now()
}
/** is this exact name a line of its own on the school's roster, with no profile yet? */
export async function isRosterOnlyName(name: string, schoolId: number, gender: 'M' | 'F'): Promise<boolean> {
  await ensureRosterOnly().catch(() => {})
  return rosterOnly.has(`${gender}|${schoolId}|${stripNickname(name).toLowerCase().replace(/[^a-z]/g, '')}`)
}
/** roster-only lines at the school with this last name and first initial (the older CSV import's "D. Butenewicz" names) */
export async function rosterOnlyInitialCount(initial: string, lastName: string, schoolId: number, gender: 'M' | 'F'): Promise<number> {
  await ensureRosterOnly().catch(() => {})
  const pre = `${gender}|${schoolId}|${initial.toLowerCase()}`, end = lastName.toLowerCase().replace(/[^a-z]/g, '')
  return [...rosterOnly].filter(k => k.startsWith(pre) && k.endsWith(end)).length
}

export type WrestlerMatch = {
  rawName: string
  schoolId: number
  weightClass: number
  wrestlerId: string | null     // uuid if matched
  displayName: string | null    // matched wrestler's name from DB
  confidence: 'exact' | 'high' | 'low' | 'none'
  isNew: boolean                // true if no match found — this is a new wrestler
  alternates: { wrestlerId: string; displayName: string; score: number }[]
}

type WrestlerRow  = { id: string; first_name: string; last_name: string; suffix: string | null; gender: string | null; graduation_year: number | null }
type WeightClassRow = { id: number; weight: number }
type EntryRow     = { wrestler_id: string; school_id: number | null; weight_class_id: number; tournament_id: string | number | null }
type BoutRow      = { wrestler1_id: string | null; wrestler1_school_id: number | null; wrestler2_id: string | null; wrestler2_school_id: number | null }
type DualMatchRow = { wrestler_a_id: string | null; school_a_id: number | null; wrestler_b_id: string | null; school_b_id: number | null }

// Denormalized record joining wrestler + school + weights
type WrestlerRecord = {
  wrestlerId: string
  displayName: string
  schoolId: number
  gender: string | null
  weights: number[]   // all weights this wrestler has entries for at this school
}

// ── Supabase client ────────────────────────────────────────────────────────────

function getClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL  ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  )
}

// ── In-memory cache ────────────────────────────────────────────────────────────

let cacheReady   = false
let cachePromise: Promise<void> | null = null  // singleton — prevents concurrent loads

// school_id → wrestlers at that school (keyed by wrestlerId for fast lookup)
const schoolIndex = new Map<number, Map<string, WrestlerRecord>>()

// "rawName|schoolId" → { wrestlerId, displayName } — loaded from wrestler_name_aliases
const aliasIndex  = new Map<string, { wrestlerId: string; displayName: string }>()

// "lower(displayName)|gender" → wrestlers — fallback for wrestlers with no school entries
const nameIndex   = new Map<string, { wrestlerId: string; displayName: string }[]>()

// Wrestlers on record at some school (school index or an alias); rebuilt after a reload
let onRecordCache: Set<string> | null = null
function onRecordSomewhere(): Set<string> {
  if (!onRecordCache) {
    onRecordCache = new Set<string>()
    for (const recs of schoolIndex.values()) for (const id of recs.keys()) onRecordCache.add(id)
    for (const a of aliasIndex.values()) onRecordCache.add(a.wrestlerId)
  }
  return onRecordCache
}

// Combined programs (Kyle 2026-12-12: "match wrestlers to wrestlers on both schools' rosters"): a co-op's lead school
// → the schools merged into it that season and side (inactive_school_seasons.merged_into_school_id, src/lib/coops.ts).
// A wrestler printed under the lead school is looked for on every one of those rosters. Re-read at most every 30
// seconds, so a co-op made during an import counts on the next match.
const coopPartners = new Map<string, number[]>()   // `${seasonId}:${gender}:${leadSchoolId}` → partner school ids
let coopSeason: number | null = null               // the newest season, when the caller names none
let coopsAt = 0
async function ensureCoops(): Promise<void> {
  if (Date.now() - coopsAt < 30_000) return
  const supabase = getClient()
  const [rows, seasons] = await Promise.all([
    supabase.from('inactive_school_seasons').select('school_id, season_id, gender, merged_into_school_id').not('merged_into_school_id', 'is', null).limit(20000),
    supabase.from('seasons').select('id').order('id', { ascending: false }).limit(1),
  ])
  if (rows.error) return   // keep what we had
  coopPartners.clear()
  for (const r of rows.data ?? []) {
    const k = `${r.season_id}:${r.gender}:${r.merged_into_school_id}`
    coopPartners.set(k, [...(coopPartners.get(k) ?? []), r.school_id as number])
  }
  coopSeason = (seasons.data?.[0]?.id as number | undefined) ?? coopSeason
  coopsAt = Date.now()
}

// Wrestlers who could still be in school (see the top): the only ones the fuzzy and same-last-name steps offer
const activeIds = new Set<string>()

// wrestlerId → gender — used to gender-check alias matches
const wrestlerGenderMap = new Map<string, string>()

/** Fetches all rows from a Supabase table, paginating in PAGE_SIZE chunks. */
async function fetchAll<T>(
  supabase: ReturnType<typeof getClient>,
  table: string,
  select: string,
): Promise<T[]> {
  const PAGE = 1000
  const rows: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order('id')   // a unique order, or pages overlap and rows go missing
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`matchWrestlers: failed to load ${table} — ${error.message}`)
    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < PAGE) break
    from += PAGE
  }
  return rows
}

async function ensureCache(): Promise<void> {
  if (cacheReady) return
  // All concurrent callers share the same in-flight promise — only one load runs.
  if (!cachePromise) cachePromise = loadCache().catch(err => { cachePromise = null; throw err })
  return cachePromise
}

async function loadCache(): Promise<void> {
  const supabase = getClient()

  // Load weight_classes (small, no pagination needed)
  const wcRes = await supabase.from('weight_classes').select('id, weight').limit(500)
  if (wcRes.error) throw new Error(`matchWrestlers: failed to load weight_classes — ${wcRes.error.message}`)
  const weightClasses = (wcRes.data ?? []) as WeightClassRow[]

  const [wrestlers, entries, bouts, boutsGirls, duals, dualsGirls] = await Promise.all([
    fetchAll<WrestlerRow>(supabase, 'wrestlers', 'id, first_name, last_name, suffix, gender, graduation_year'),
    fetchAll<EntryRow>(supabase, 'tournament_entries', 'wrestler_id, school_id, weight_class_id, tournament_id'),
    fetchAll<BoutRow>(supabase, 'tournament_bouts', 'wrestler1_id, wrestler1_school_id, wrestler2_id, wrestler2_school_id'),
    fetchAll<BoutRow>(supabase, 'tournament_bouts_girls', 'wrestler1_id, wrestler1_school_id, wrestler2_id, wrestler2_school_id'),
    fetchAll<DualMatchRow>(supabase, 'dual_meet_matches', 'wrestler_a_id, school_a_id, wrestler_b_id, school_b_id'),
    fetchAll<DualMatchRow>(supabase, 'dual_meet_matches_girls', 'wrestler_a_id, school_a_id, wrestler_b_id, school_b_id'),
  ])
  // freshmen given a profile before their first bout (Kyle 2026-12-05: freshman starting points rated right away) are
  // on record only through their roster line: index them at that school so their first dual lands on that profile
  const freshLines: { wrestler_id: string; school_id: number }[] = []
  for (const table of ['boys_season_rosters', 'girls_season_rosters']) {
    const { data, error } = await supabase.from(table).select('wrestler_id, school_id').eq('grade', 'Fr').eq('status', 'confirmed').not('wrestler_id', 'is', null).limit(20000)
    if (error) throw new Error(`matchWrestlers: failed to load ${table} — ${error.message}`)
    freshLines.push(...((data ?? []) as { wrestler_id: string; school_id: number }[]))
  }

  // ── who could still be in school ─────────────────────────────────────────────────────────────────────────────
  // the newest season on file (seasons are keyed by their ending year: 2026-27 = 2027)
  const { data: seasonRows, error: sErr } = await supabase.from('seasons').select('id').order('id', { ascending: false }).limit(1)
  if (sErr) throw new Error(`matchWrestlers: failed to load seasons — ${sErr.message}`)
  const current = Number(seasonRows?.[0]?.id ?? 0)
  const { data: tours, error: tErr } = await supabase.from('tournaments').select('id, season_id').limit(20000)
  if (tErr) throw new Error(`matchWrestlers: failed to load tournaments — ${tErr.message}`)
  const tourSeason = new Map((tours ?? []).map(t => [String(t.id), Number(t.season_id)]))
  const onRosterNow = new Set<string>()
  for (const table of ['boys_season_rosters', 'girls_season_rosters']) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select('id, wrestler_id').gte('season_id', current - 1).not('wrestler_id', 'is', null).order('id').range(from, from + 999)
      if (error) throw new Error(`matchWrestlers: failed to load ${table} — ${error.message}`)
      for (const r of data ?? []) onRosterNow.add(r.wrestler_id as string)
      if (!data || data.length < 1000) break
    }
  }
  activeIds.clear()
  for (const id of onRosterNow) activeIds.add(id)
  for (const b of [...bouts, ...boutsGirls]) { if (b.wrestler1_id) activeIds.add(b.wrestler1_id); if (b.wrestler2_id) activeIds.add(b.wrestler2_id) }
  for (const d of [...duals, ...dualsGirls]) { if (d.wrestler_a_id) activeIds.add(d.wrestler_a_id); if (d.wrestler_b_id) activeIds.add(d.wrestler_b_id) }
  for (const e of entries) { const s = e.tournament_id != null ? tourSeason.get(String(e.tournament_id)) : undefined; if (s != null && s >= current - 3) activeIds.add(e.wrestler_id) }
  for (const w of wrestlers) if (w.graduation_year != null && current && w.graduation_year < current && !onRosterNow.has(w.id)) activeIds.delete(w.id)

  // Build fast lookup maps
  const wrestlerMap = new Map<string, WrestlerRow>()
  for (const w of wrestlers) wrestlerMap.set(w.id, w)

  const weightMap = new Map<number, number>()
  for (const wc of weightClasses) weightMap.set(wc.id, wc.weight)

  // Build records: one per (wrestlerId, schoolId) pair, accumulating weights
  // Key: `${wrestlerId}:${schoolId}`
  const recordMap = new Map<string, WrestlerRecord>()

  for (const entry of entries) {
    if (entry.school_id === null) continue
    const wrestler = wrestlerMap.get(entry.wrestler_id)
    if (!wrestler) continue
    const weight = weightMap.get(entry.weight_class_id)
    if (weight === undefined) continue

    const key = `${entry.wrestler_id}:${entry.school_id}`
    const existing = recordMap.get(key)
    if (existing) {
      if (!existing.weights.includes(weight)) existing.weights.push(weight)
    } else {
      recordMap.set(key, {
        wrestlerId:  entry.wrestler_id,
        displayName: buildName(wrestler),
        schoolId:    entry.school_id,
        gender:      wrestler.gender,
        weights:     [weight],
      })
    }
  }

  // Seed school index from tournament_entries (with weight data)
  for (const rec of recordMap.values()) {
    if (!schoolIndex.has(rec.schoolId)) schoolIndex.set(rec.schoolId, new Map())
    schoolIndex.get(rec.schoolId)!.set(rec.wrestlerId, rec)
  }

  // Helper: add a (wrestler_id, school_id) pair to the index if not already present.
  // Used for in-season sources where we have no weight data.
  function addToIndex(wrestlerId: string, schoolId: number) {
    const recKey = `${wrestlerId}:${schoolId}`
    if (recordMap.has(recKey)) return
    const wr = wrestlerMap.get(wrestlerId)
    if (!wr) return
    const rec: WrestlerRecord = {
      wrestlerId,
      displayName: buildName(wr),
      schoolId,
      gender:      wr.gender,
      weights:     [],
    }
    recordMap.set(recKey, rec)
    if (!schoolIndex.has(schoolId)) schoolIndex.set(schoolId, new Map())
    schoolIndex.get(schoolId)!.set(wrestlerId, rec)
  }

  // Seed from tournament_bouts (RTF in-season imports — boys and girls)
  for (const b of [...bouts, ...boutsGirls]) {
    if (b.wrestler1_id && b.wrestler1_school_id) addToIndex(b.wrestler1_id, b.wrestler1_school_id)
    if (b.wrestler2_id && b.wrestler2_school_id) addToIndex(b.wrestler2_id, b.wrestler2_school_id)
  }

  // Seed from dual_meet_matches
  for (const d of duals) {
    if (d.wrestler_a_id && d.school_a_id) addToIndex(d.wrestler_a_id, d.school_a_id)
    if (d.wrestler_b_id && d.school_b_id) addToIndex(d.wrestler_b_id, d.school_b_id)
  }

  for (const r of freshLines) addToIndex(r.wrestler_id, r.school_id)

  // Seed from dual_meet_matches_girls
  for (const d of dualsGirls) {
    if (d.wrestler_a_id && d.school_a_id) addToIndex(d.wrestler_a_id, d.school_a_id)
    if (d.wrestler_b_id && d.school_b_id) addToIndex(d.wrestler_b_id, d.school_b_id)
  }

  // Build name fallback index and gender map from all wrestlers in the DB.
  nameIndex.clear()
  wrestlerGenderMap.clear()
  for (const w of wrestlers) {
    wrestlerGenderMap.set(w.id, w.gender ?? 'M')
    const display = buildName(w)
    const key = `${display.toLowerCase()}|${w.gender ?? 'M'}`
    nameIndex.set(key, [...(nameIndex.get(key) ?? []), { wrestlerId: w.id, displayName: display }])
  }

  onRecordCache = null
  cacheReady = true
}

type AliasRow = {
  raw_name:    string
  school_id:   number
  wrestler_id: string
  wrestlers:   { first_name: string; last_name: string; suffix: string | null } | null
}

/**
 * Reloads the alias index from the DB. Call this once per batch of matchWrestler
 * calls (not per-wrestler) so new aliases from recent imports are always visible.
 * The main wrestler index (schoolIndex) is cached; only aliases reload per-batch.
 */
export async function reloadAliases(): Promise<void> {
  const supabase = getClient()
  const PAGE = 1000
  const allRows: AliasRow[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase
      .from('wrestler_name_aliases')
      .select('raw_name, school_id, wrestler_id, wrestlers(first_name, last_name, suffix)')
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) return
    const page = (data ?? []) as unknown as AliasRow[]
    allRows.push(...page)
    if (page.length < PAGE) break
    from += PAGE
  }
  aliasIndex.clear()
  onRecordCache = null
  for (const a of allRows) {
    if (!a.wrestlers) continue
    aliasIndex.set(`${a.raw_name}|${a.school_id}`, {
      wrestlerId:  a.wrestler_id,
      displayName: buildName(a.wrestlers),
    })
  }
}

// ── Name helpers ───────────────────────────────────────────────────────────────

function buildName(w: Pick<WrestlerRow, 'first_name' | 'last_name' | 'suffix'>): string {
  const base = `${w.first_name} ${w.last_name}`
  return w.suffix ? `${base} ${w.suffix}` : base
}

// ── Name normalization ─────────────────────────────────────────────────────────

// "J.D. Smith" → "JD Smith"  /  "A.J. Caso" → "AJ Caso"
function normalizeInitials(s: string): string {
  return s.replace(/\b([A-Za-z])\./g, '$1').replace(/\s+/g, ' ').trim()
}

// ── Trigram similarity ─────────────────────────────────────────────────────────
// Pads with two spaces (PostgreSQL convention) and computes Jaccard over 3-grams.

function trigrams(s: string): Set<string> {
  const padded = `  ${s.toLowerCase()}  `
  const tris   = new Set<string>()
  for (let i = 0; i < padded.length - 2; i++) tris.add(padded.slice(i, i + 3))
  return tris
}

function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a)
  const tb = trigrams(b)
  let intersection = 0
  for (const t of ta) if (tb.has(t)) intersection++
  const union = ta.size + tb.size - intersection
  return union === 0 ? 0 : intersection / union
}

// ── Public API ─────────────────────────────────────────────────────────────────

export async function matchWrestler(
  name: string,
  schoolId: number,
  weightClass: number,
  gender: 'M' | 'F',
  seasonId?: number | null,
): Promise<WrestlerMatch> {
  await ensureCache()
  await ensureCoops()
  // the school's own roster, then its co-op partners' this season (a combined program wrestles under the lead school)
  const schools = [schoolId, ...(coopPartners.get(`${seasonId ?? coopSeason}:${gender}:${schoolId}`) ?? []).filter(p => p !== schoolId)]

  const raw       = name.trim()
  const rawNorm   = normalizeInitials(raw)
  const nameLower = raw.toLowerCase()
  const normLower = rawNorm.toLowerCase()

  // ── 0. Alias index — confirmed matches from previous imports ─────────────────
  // Gender check: skip alias if the matched wrestler is the wrong gender.
  // Prevents a boy's saved alias from matching a girl import (or vice versa).
  const alias = schools.map(sc => aliasIndex.get(`${raw}|${sc}`)).find(a => a && (wrestlerGenderMap.get(a.wrestlerId) ?? 'M') === gender)
  if (alias && (wrestlerGenderMap.get(alias.wrestlerId) ?? 'M') === gender) {
    return {
      rawName:     raw,
      schoolId,
      weightClass,
      wrestlerId:  alias.wrestlerId,
      displayName: alias.displayName,
      confidence:  'exact',
      isNew:       false,
      alternates:  [],
    }
  }

  const byId = new Map<string, WrestlerRecord>()
  for (const sc of schools) for (const rec of schoolIndex.get(sc)?.values() ?? []) if (rec.gender === gender && !byId.has(rec.wrestlerId)) byId.set(rec.wrestlerId, rec)
  const atSchool = [...byId.values()]
  // letters only: "Aaliyah Gordon Burke" is the same name as "Aaliyah | Gordon Burke" or
  // "Perla Huerta-Vasquez" — imports split names differently (2026-09-10 duplicates)
  // a nickname in parentheses is not part of the name: "Terrance (James) Fearon" is Terrance Fearon
  const compact = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const rawCompact = compact(raw), plainCompact = compact(stripNickname(raw))
  const sameName = (rec: { displayName: string }) => {
    const recNorm = normalizeInitials(rec.displayName).toLowerCase()
    const c = compact(rec.displayName)
    return rec.displayName.toLowerCase() === nameLower || recNorm === normLower
      || (rawCompact.length >= 4 && c === rawCompact) || (plainCompact.length >= 4 && c === plainCompact)
  }

  // ── 1. Exact name + exact weight ─────────────────────────────────────────────
  for (const rec of atSchool) {
    if (sameName(rec) && rec.weights.includes(weightClass)) {
      return match(raw, schoolId, weightClass, rec, 'exact', [])
    }
  }

  // ── 2. Exact name, any weight at same school ──────────────────────────────────
  for (const rec of atSchool) {
    if (sameName(rec)) {
      return match(raw, schoolId, weightClass, rec, 'high', [])
    }
  }

  // ── 3. Fuzzy name within school — score both raw and normalized, take the max ─
  // only wrestlers who could still be in school (see the top) — not a 2015 alumnus with a similar name
  const atSchoolNow = atSchool.filter(r => activeIds.has(r.wrestlerId))
  const schoolScored = atSchoolNow
    .map(rec => {
      const recNorm = normalizeInitials(rec.displayName)
      const score = Math.max(
        trigramSimilarity(raw, rec.displayName),
        trigramSimilarity(rawNorm, recNorm),
      )
      return { wrestlerId: rec.wrestlerId, displayName: rec.displayName, score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)

  // a roster name in its own right, or the same last name under a different first name: a different person. Offered
  // as choices, never matched.
  const ownLine = await isRosterOnlyName(raw, schoolId, gender)
  const asNew = (alternates: WrestlerMatch['alternates']): WrestlerMatch => ({ rawName: raw, schoolId, weightClass, wrestlerId: null, displayName: null, confidence: 'none', isNew: true, alternates })
  if (ownLine) return asNew(schoolScored.filter(x => x.score >= 0.6))
  // a bare initial ("L. Pallies") with two teammates it could be: nobody is picked
  if (firstOf(stripNickname(rawNorm)).replace(/[^A-Za-z]/g, '').length <= 2) {
    const could = atSchoolNow.filter(r => lastOf(r.displayName) === lastOf(stripNickname(rawNorm)) && !differentPerson(raw, r.displayName))
    if (could.length > 1) return asNew(could.slice(0, 5).map(r => ({ wrestlerId: r.wrestlerId, displayName: r.displayName, score: 0.5 })))
  }
  const best = schoolScored.find(x => !differentPerson(raw, x.displayName))
  if (!best && schoolScored[0] && schoolScored[0].score >= 0.6) return asNew(schoolScored)

  if (best && best.score >= 0.85) {
    const rec = byId.get(best.wrestlerId)!
    return match(raw, schoolId, weightClass, rec, 'high', schoolScored)
  }

  if (best && best.score >= 0.6) {
    const rec = byId.get(best.wrestlerId)!
    return match(raw, schoolId, weightClass, rec, 'low', schoolScored)
  }

  // ── 4. Name-only fallback, for a wrestler on record at no school ─────────────
  // Must run BEFORE same-last-name so an exact-name wrestler whose only bouts
  // were in a since-deleted tournament (and is therefore absent from schoolIndex)
  // is preferred over a same-surname sibling who is in the index. A same-name
  // wrestler on record at another school is a different person, never a match.
  const onRecord = onRecordSomewhere()
  const nameFallback = [
    ...(nameIndex.get(`${nameLower}|${gender}`) ?? []),
    ...(nameIndex.get(`${normLower}|${gender}`) ?? []),
  ].find(n => !onRecord.has(n.wrestlerId))
  if (nameFallback) {
    return {
      rawName:     raw,
      schoolId,
      weightClass,
      wrestlerId:  nameFallback.wrestlerId,
      displayName: nameFallback.displayName,
      confidence:  'high',
      isNew:       false,
      alternates:  [],
    }
  }

  // ── 5. Same-last-name fallback ────────────────────────────────────────────────
  // Catches "JD Smith" → "Jake Smith" and brothers/cousins — shown as low confidence.
  const rawLast = rawNorm.trim().split(/\s+/).pop()!.toLowerCase()
  if (rawLast.length >= 2) {
    const sameLastName = atSchoolNow
      .filter(rec => normalizeInitials(rec.displayName).trim().split(/\s+/).pop()?.toLowerCase() === rawLast)
      .map(rec => ({
        wrestlerId:  rec.wrestlerId,
        displayName: rec.displayName,
        score:       trigramSimilarity(rawNorm, normalizeInitials(rec.displayName)),
      }))
      .sort((a, b) => b.score - a.score)

    // only a first name that can be the same name is matched ("JD Smith" → "Jake Smith" is offered, not matched)
    const agree = sameLastName.filter(x => !differentPerson(raw, x.displayName))
    if (agree.length > 0) {
      const rec = byId.get(agree[0].wrestlerId)!
      return match(raw, schoolId, weightClass, rec, 'low', sameLastName.slice(0, 3))
    }
    if (sameLastName.length > 0) return asNew(sameLastName.slice(0, 3))
  }

  // ── 6. No match ───────────────────────────────────────────────────────────────
  return {
    rawName:     raw,
    schoolId,
    weightClass,
    wrestlerId:  null,
    displayName: null,
    confidence:  'none',
    isNew:       true,
    alternates:  [],
  }
}

/**
 * Returns true if the OOS school already has wrestlers in the index.
 * Used by the match route to decide whether to flag new-looking OOS wrestlers
 * (returning wrestler with a different name) vs. silently auto-create (first import).
 */
/** the wrestlers on record at a school (and its co-op partners), for a matcher that needs the list itself */
export async function wrestlersAtSchool(schoolId: number, gender: 'M' | 'F'): Promise<{ wrestlerId: string; displayName: string; weights: number[] }[]> {
  await ensureCache()
  await ensureCoops()
  const schools = [schoolId, ...(coopPartners.get(`${coopSeason}:${gender}:${schoolId}`) ?? []).filter(p => p !== schoolId)]
  const out = new Map<string, { wrestlerId: string; displayName: string; weights: number[] }>()
  for (const sc of schools) for (const rec of schoolIndex.get(sc)?.values() ?? []) if (rec.gender === gender && activeIds.has(rec.wrestlerId)) out.set(rec.wrestlerId, { wrestlerId: rec.wrestlerId, displayName: rec.displayName, weights: [...new Set([...(out.get(rec.wrestlerId)?.weights ?? []), ...rec.weights])] })
  return [...out.values()]
}

export async function oosSchoolHasPrior(schoolId: number): Promise<boolean> {
  await ensureCache()
  return (schoolIndex.get(schoolId)?.size ?? 0) > 0
}

/** Clears the in-memory cache — useful in tests or after DB updates. */
export function clearWrestlerCache(): void {
  cacheReady   = false
  cachePromise = null
  schoolIndex.clear()
  aliasIndex.clear()
  nameIndex.clear()
  wrestlerGenderMap.clear()
  activeIds.clear()
  onRecordCache = null
}

// ── Internal helpers ───────────────────────────────────────────────────────────

function match(
  rawName:    string,
  schoolId:   number,
  weightClass: number,
  rec:        WrestlerRecord,
  confidence: WrestlerMatch['confidence'],
  alternates: WrestlerMatch['alternates'],
): WrestlerMatch {
  return {
    rawName,
    schoolId,
    weightClass,
    wrestlerId:  rec.wrestlerId,
    displayName: rec.displayName,
    confidence,
    isNew:       false,
    alternates,
  }
}
