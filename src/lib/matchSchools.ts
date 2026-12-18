// ─────────────────────────────────────────────────────────────────────────────
// matchSchools.ts
// Server-side only. Matches raw school names from meet headers to school records.
//
// Matching pipeline (in order):
//   1. Exact NJ display_name match (case-insensitive)
//   2. Exact alias match — NJ aliases return 'exact', OOS aliases return 'oos'
//   3. Suffix-stripped exact + alias retry
//   4. Exact OOS display_name match → 'oos'
//   5. Suffix-stripped OOS display_name → 'oos'
//   6. JS trigram fuzzy over NJ + OOS schools (pg_trgm not available)
//
// OOS alias rows (alias_type 'oos') carry the OOS school_id in school_id (now NOT NULL) and, as a string,
// in notes, which this file reads; older rows may have only notes.
// ─────────────────────────────────────────────────────────────────────────────

import { createClient } from '@supabase/supabase-js'
import { getWorkingSeason } from '@/lib/season-context'

export type SchoolMatch = {
  rawName: string
  schoolId: number | null
  displayName: string | null
  confidence: 'exact' | 'high' | 'low' | 'none' | 'oos'
  alternates: { schoolId: number; displayName: string; score: number; isOos?: boolean }[]
  canCreateOutOfState?: boolean
}

type NjSchoolRow  = { id: number; display_name: string }
type OosSchoolRow = { id: number; display_name: string }
type AliasRow     = { school_id: number | null; alias: string; alias_type: string | null; notes: string | null }

function getClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL  ?? '',
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  )
}

// ── In-memory caches ───────────────────────────────────────────────────────────

let njSchoolCache:  NjSchoolRow[]  | null = null
let oosSchoolCache: OosSchoolRow[] | null = null
let aliasCache:     AliasRow[]     | null = null

async function withRetry<T>(label: string, fn: () => Promise<T>, retries = 2): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (attempt === retries) throw err
      await new Promise(r => setTimeout(r, 400 * (attempt + 1)))
      console.warn(`[match-schools] ${label} failed (attempt ${attempt + 1}/${retries + 1}), retrying…`)
    }
  }
  throw new Error('unreachable')
}

async function loadNjSchools(): Promise<NjSchoolRow[]> {
  if (njSchoolCache) return njSchoolCache
  return withRetry('loadNjSchools', async () => {
    const { data, error } = await getClient().from('schools').select('id, display_name').eq('is_nj', true).order('id')
    if (error) throw new Error(`matchSchools: failed to load NJ schools — ${error.message}`)
    njSchoolCache = (data ?? []) as NjSchoolRow[]
    return njSchoolCache!
  })
}

async function loadOosSchools(): Promise<OosSchoolRow[]> {
  if (oosSchoolCache) return oosSchoolCache
  return withRetry('loadOosSchools', async () => {
    const { data, error } = await getClient().from('schools').select('id, display_name').eq('is_nj', false).order('id')
    if (error) throw new Error(`matchSchools: failed to load OOS schools — ${error.message}`)
    oosSchoolCache = (data ?? []) as OosSchoolRow[]
    return oosSchoolCache!
  })
}

async function loadAliases(): Promise<AliasRow[]> {
  if (aliasCache) return aliasCache
  return withRetry('loadAliases', async () => {
    const { data, error } = await getClient().from('school_aliases').select('school_id, alias, alias_type, notes')
    if (error) throw new Error(`matchSchools: failed to load aliases — ${error.message}`)
    aliasCache = (data ?? []) as AliasRow[]
    return aliasCache!
  })
}

// ── Trigram similarity ─────────────────────────────────────────────────────────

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

// ── Token overlap ──────────────────────────────────────────────────────────────
// Fraction of `query` word-tokens (len > 2) that appear in `target`.
// Handles containment cases: "Notre Dame" scores 1.0 against
// "Notre Dame HS - Green Pond" where trigram similarity is only ~0.35.

function tokenOverlap(query: string, target: string): number {
  const qToks = query.toLowerCase().split(/\W+/).filter(t => t.length > 2)
  if (qToks.length === 0) return 0
  const tToks = new Set(target.toLowerCase().split(/\W+/).filter(t => t.length > 2))
  return qToks.filter(t => tToks.has(t)).length / qToks.length
}

// Combined OOS score: max of trigram (raw and stripped OOS name) plus token overlap.
// Scaled so a full token-overlap match (~0.9) auto-resolves while a partial one
// shows as a high-confidence alternate.
function oosScore(query: string, oos: OosSchoolRow): number {
  const strippedName = stripSuffixes(untagState(oos.display_name))
  const trig = Math.max(
    trigramSimilarity(query, oos.display_name),
    trigramSimilarity(query, strippedName),
  )
  const overlap = tokenOverlap(query, oos.display_name)
  return Math.max(trig, overlap * 0.9)
}

// ── Suffix stripping ───────────────────────────────────────────────────────────

const STRIP_SUFFIXES = [
  ' h.s.', ' hs', ' high school', ' high',
  ' regional', ' jr/sr', ' jr-sr', ' sr', ' jr',
  ' academy', ' charter', ' school',
]

// Out-of-state names carry a state tag (2026-11-10): "Saucon Valley (PA)", "Perry (Massillon, OH)". Imports print
// the school without it, so OOS names are compared with the tag removed.
function untagState(name: string): string {
  return name.replace(/\s*\(\s*[A-Z]{2}\s*\)\s*$/, '').replace(/,\s*[A-Z]{2}\s*\)\s*$/, ')').trim()
}

function stripSuffixes(name: string): string {
  const lower = name.toLowerCase().trimEnd()
  for (const suffix of STRIP_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      return stripSuffixes(name.slice(0, name.length - suffix.length).trimEnd())
    }
  }
  return name.trim()
}

// ── Result builders ────────────────────────────────────────────────────────────

function njExactResult(rawName: string, school: NjSchoolRow): SchoolMatch {
  return { rawName, schoolId: school.id, displayName: school.display_name, confidence: 'exact', alternates: [] }
}

function oosExactResult(rawName: string, school: OosSchoolRow): SchoolMatch {
  return { rawName, schoolId: school.id, displayName: school.display_name, confidence: 'oos', alternates: [] }
}

function aliasResult(
  rawName: string,
  aliasHit: AliasRow,
  njSchools: NjSchoolRow[],
  oosSchools: OosSchoolRow[],
): SchoolMatch {
  if (aliasHit.alias_type === 'oos') {
    // OOS aliases normally store school_id in notes (school_id column = null).
    // Fallback: if the NOT NULL migration hadn't applied when the alias was saved,
    // school_id may hold the OOS school's id directly.
    let oos: OosSchoolRow | undefined
    if (aliasHit.notes) {
      const parsed = parseInt(aliasHit.notes, 10)
      if (!isNaN(parsed)) oos = oosSchools.find(s => s.id === parsed)
    }
    if (!oos && aliasHit.school_id != null) {
      oos = oosSchools.find(s => s.id === aliasHit.school_id!)
    }
    // Legacy OOS aliases (no notes, no school_id): fall back to display_name lookup
    if (!oos) oos = oosSchools.find(s => s.display_name.toLowerCase() === aliasHit.alias.toLowerCase())
    return {
      rawName,
      schoolId:    oos?.id ?? null,
      displayName: oos?.display_name ?? aliasHit.alias,
      confidence:  'oos',
      alternates:  [],
    }
  }
  // a saved name of any other kind that sits on an out-of-state school (an old PDF import's "TRINITY HS (Camp Hill)"
  // on Trinity High School (Camp Hill, PA)) is an out-of-state match under the school's own name, never an NJ-style one
  // (Kyle 2026-12-13: "fix it so it shows as out of state")
  const away = aliasHit.school_id != null ? oosSchools.find(s => s.id === aliasHit.school_id) : undefined
  if (away) return { rawName, schoolId: away.id, displayName: away.display_name, confidence: 'oos', alternates: [] }
  const school = njSchools.find(s => s.id === aliasHit.school_id) ?? null
  return {
    rawName,
    schoolId:    aliasHit.school_id,
    displayName: school?.display_name ?? aliasHit.alias,
    confidence:  'exact',
    alternates:  [],
  }
}

// ── Inactive school IDs for a gender/season ───────────────────────────────────

async function loadInactiveSchoolIds(seasonId: number, gender?: 'M' | 'F'): Promise<Set<number>> {
  const client = getClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q: any = client.from('inactive_school_seasons').select('school_id').eq('season_id', seasonId)
  if (gender) q = q.eq('gender', gender)
  const { data, error } = await q
  if (error) throw new Error(`matchSchools: failed to load inactive school IDs — ${error.message}`)
  return new Set<number>((data ?? []).map((r: { school_id: number }) => r.school_id))
}

// ── Gender-program school IDs (authoritative) ──────────────────────────────────
// Queries the gender-specific conference/district/region assignment tables to get
// the definitive list of schools competing in a given gender's program for a season.
// This is the correct filter for school matching — it separates boys and girls programs
// at the data level rather than relying on dual-meet/tournament heuristics.

async function loadGenderProgramSchoolIds(gender: 'M' | 'F', seasonId: number): Promise<Set<number> | null> {
  const prefix     = gender === 'F' ? 'girls' : 'boys'
  const supabase   = getClient()
  const read = async (season: number) => {
    const [confData, distData, regData] = await Promise.all([
      supabase.from(`${prefix}_school_conferences`).select('school_id').eq('season_id', season),
      supabase.from(`${prefix}_school_districts`).select('school_id').eq('season_id', season),
      supabase.from(`${prefix}_school_regions`).select('school_id').eq('season_id', season),
    ])
    return new Set(([...(confData.data ?? []), ...(distData.data ?? []), ...(regData.data ?? [])] as { school_id: number }[]).map(r => r.school_id))
  }
  const ids = await read(seasonId)
  // A season whose alignment isn't loaded yet (Kyle 2026-12-17: girls 2026-27 had one school on it — the alignment
  // comes in January — so "Cliffside Park" was no school at all on a girls import and its wrestler had to be
  // confirmed by hand): while this season's list is under half of last season's, last season's schools count too.
  // Once the real alignment is in, it is the list on its own again.
  const before = await read(seasonId - 1)
  if (ids.size < before.size / 2) for (const id of before) ids.add(id)
  // Return null if no program data exists yet (no filter applied — fall back to all NJ schools)
  return ids.size > 0 ? ids : null
}

// ── Public API ─────────────────────────────────────────────────────────────────

// ── This season's school names ────────────────────────────────────────────────
// A school's name follows the season (school_season_names): Mendham is "Chatham/Mendham" for boys 2026-27. The
// import must know those names without being told, and must show them (Kyle 2026-12-13: "if we knew it's a combo
// school, why wasn't the combo an option on confirm and why did it make me confirm?").
const seasonNameCache = new Map<string, { at: number; names: Map<number, string> }>()
async function loadSeasonNames(gender: 'M' | 'F', seasonId: number): Promise<Map<number, string>> {
  const key = `${gender}:${seasonId}`, hit = seasonNameCache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit.names
  const { data } = await getClient().from('school_season_names').select('school_id, display_name').eq('gender', gender).eq('season_id', seasonId)
  const names = new Map((data ?? []).map(r => [r.school_id as number, r.display_name as string]))
  seasonNameCache.set(key, { at: Date.now(), names })
  return names
}
/** "Mendham / Chatham" = "Chatham/Mendham": case, spacing and the order of a combined name's schools don't matter */
function comboKey(name: string): string {
  return name.toLowerCase().split('/').map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).sort().join('/')
}

// A school merged into another this season (Kyle 2026-12-13: "why even merge if this is the result of a merge?"): on that
// side and season it IS the school that carries the program. Whatever name found it (its own name, a saved name, a close
// spelling), the answer is the carrier. school → carrier, for one side and season.
const mergedCache = new Map<string, { at: number; into: Map<number, number> }>()
export async function loadMerged(gender: 'M' | 'F', seasonId: number): Promise<Map<number, number>> {
  const key = `${gender}:${seasonId}`, hit = mergedCache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit.into
  const { data } = await getClient().from('inactive_school_seasons').select('school_id, merged_into_school_id').eq('gender', gender).eq('season_id', seasonId).not('merged_into_school_id', 'is', null)
  const raw = new Map((data ?? []).map(r => [r.school_id as number, r.merged_into_school_id as number]))
  const into = new Map<number, number>()
  for (const id of raw.keys()) { let to = raw.get(id)!; for (let n = 0; n < 4 && raw.has(to) && raw.get(to) !== to; n++) to = raw.get(to)!; if (to !== id) into.set(id, to) }
  mergedCache.set(key, { at: Date.now(), into })
  return into
}

export async function matchSchoolNames(
  rawName: string,
  opts?: { gender?: 'M' | 'F'; seasonId?: number },
): Promise<SchoolMatch> {
  // the season's names and merges: the season given, else the side's working season (callers that pass only a side)
  const nameSeason = opts?.gender ? opts.seasonId ?? (await getWorkingSeason(opts.gender).then(x => x.id).catch(() => undefined)) : undefined
  const none = new Map<number, never>()
  const [seasonNames, merged] = opts?.gender && nameSeason
    ? await Promise.all([loadSeasonNames(opts.gender, nameSeason).catch(() => new Map<number, string>()), loadMerged(opts.gender, nameSeason).catch(() => new Map<number, number>())])
    : [none as Map<number, string>, none as Map<number, number>]
  let m = await matchCore(rawName, opts, seasonNames, merged)
  if (!seasonNames.size && !merged.size) return m
  const nj = merged.size ? await loadNjSchools() : []
  // Not settled, and it reads as one merged program by any name its schools go by ("Northern Valley" = the girls'
  // Demarest-Old Tappan: both schools are "Northern Valley Regional at …"; "NV Old Tappan"; Kyle 2026-12-13). Each
  // part of the name (split on / and -) must run, in order, through a name or saved name of one of the program's
  // schools, initials allowed ("NV"), at least two words in all, and only one program may fit.
  if (merged.size && !(m.schoolId != null && ['exact', 'high', 'oos'].includes(m.confidence))) {
    const STOP = new Set(['hs', 'high', 'school', 'at', 'the', 'of', 'and', 'coop', 'co', 'op'])
    const words = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && !STOP.has(w))
    // how many of the phrase's words the tokens cover when they run through it in order (0 = they don't)
    const runs = (tok: string[], ph: string[]) => {
      let i = 0, used = 0
      for (const t of tok) {
        let hit = -1, len = 1
        for (let j = i; j < ph.length && hit < 0; j++) {
          if (ph[j] === t) hit = j
          else if (t.length >= 2 && t.length <= 4 && j + t.length <= ph.length && ph.slice(j, j + t.length).map(w => w[0]).join('') === t) { hit = j; len = t.length }
        }
        if (hit < 0) return 0
        i = hit + len; used += len
      }
      return used
    }
    const aliases = await loadAliases()
    const programs = new Map<number, number[]>()
    for (const [p, c] of merged) programs.set(c, [...(programs.get(c) ?? [c]), p])
    const parts = rawName.split(/[\/]|\s-\s|-/).map(words).filter(p => p.length)
    const fits: number[] = []
    for (const [carrier, members] of programs) {
      const phrases = [seasonNames.get(carrier) ?? '', ...members.map(id => nj.find(x => x.id === id)?.display_name ?? ''), ...aliases.filter(a => a.school_id != null && members.includes(a.school_id)).map(a => a.alias)].map(words).filter(p => p.length)
      let total = 0
      const ok = parts.length > 0 && parts.every(part => { const best = Math.max(0, ...phrases.map(ph => runs(part, ph))); total += best; return best > 0 })
      if (ok && total >= 2) fits.push(carrier)
    }
    if (fits.length === 1) { const sch = nj.find(x => x.id === fits[0]); if (sch) m = njExactResult(rawName, sch) }
  }
  const shown = (id: number, own: string) => seasonNames.get(id) ?? own
  // a merged school is its carrier; every name shown is the season's name
  const carry = (id: number, own: string): { id: number; name: string } => {
    const to = merged.get(id)
    return to == null ? { id, name: shown(id, own) } : { id: to, name: shown(to, nj.find(x => x.id === to)?.display_name ?? own) }
  }
  const top = m.schoolId != null && m.confidence !== 'oos' ? carry(m.schoolId, m.displayName ?? '') : null
  const seen = new Set<number>()
  return {
    ...m,
    schoolId: top ? top.id : m.schoolId,
    displayName: top ? top.name : m.displayName,
    alternates: m.alternates.map(a => { if (a.isOos) return a; const c = carry(a.schoolId, a.displayName); return { ...a, schoolId: c.id, displayName: c.name } })
      .filter(a => (a.isOos ? true : seen.has(a.schoolId) ? false : (seen.add(a.schoolId), true))),
  }
}

async function matchCore(
  rawName: string,
  opts: { gender?: 'M' | 'F'; seasonId?: number } | undefined,
  seasonNames: Map<number, string>,
  merged: Map<number, number> = new Map(),
): Promise<SchoolMatch> {
  const raw = rawName.trim()

  const [allNjSchools, oosSchools, aliases] = await Promise.all([loadNjSchools(), loadOosSchools(), loadAliases()])

  // Filter NJ school pool when gender+season context is provided.
  // The primary filter is the gender-specific program list (conference/district/region
  // assignments) — this is the authoritative source of which schools compete in each
  // gender's program. Boys and girls programs are fully separate: Jefferson may be in
  // boys but not girls; Jefferson-Sparta may be in girls but not boys.
  // A gender-specific inactive override can further remove a school from the pool.
  let njSchools = allNjSchools
  let njFuzzyPool = allNjSchools
  if (opts?.gender && opts?.seasonId) {
    const [programIds, inactiveIds] = await Promise.all([
      loadGenderProgramSchoolIds(opts.gender, opts.seasonId),
      loadInactiveSchoolIds(opts.seasonId, opts.gender),
    ])
    if (programIds && programIds.size > 0) {
      // Restrict the entire NJ pool to this gender's program schools only.
      njSchools   = allNjSchools.filter(s => programIds.has(s.id) && !inactiveIds.has(s.id))
      njFuzzyPool = njSchools
    } else if (inactiveIds.size > 0) {
      // No program data yet — fall back to all NJ schools minus inactive
      njSchools   = allNjSchools.filter(s => !inactiveIds.has(s.id))
      njFuzzyPool = njSchools
    }
  }

  // ── 0. Gender-specific alias override ────────────────────────────────────────
  // Checked BEFORE exact NJ match so a co-op school can redirect its component
  // school name (e.g. "Jefferson" → "Jefferson-Sparta" for girls) even when the
  // component school exists as a valid NJ record for the other gender.
  // Aliases opt in by setting notes = "gender:F" or notes = "gender:M".
  if (opts?.gender) {
    const genderAlias = aliases.find(a =>
      a.alias.toLowerCase() === raw.toLowerCase() &&
      a.notes === `gender:${opts.gender}`
    )
    if (genderAlias) return aliasResult(raw, genderAlias, njSchools, oosSchools)
  }

  // ── 0b. This season's name for a school ("Chatham/Mendham") ──────────────────
  if (seasonNames.size) {
    const want = [comboKey(raw), comboKey(stripSuffixes(raw))]
    const ids = [...seasonNames].filter(([, n]) => want.includes(comboKey(n))).map(([id]) => id)
    if (ids.length === 1) {
      const sch = allNjSchools.find(x => x.id === ids[0])
      if (sch) return njExactResult(raw, sch)
    }
  }

  // ── 0b2. A merged program named by its schools in any spelling ("Fair Lawn Elmwood", "Fair Lawn-Elmwood Park",
  //         "Elmwood/Fair Lawn"): every word belongs to the program, and two or more of its schools are named. One
  //         program only. (Kyle 2026-12-13: a pasted team list asked him to pick Fair Lawn or Elmwood for the merged team.)
  if (merged.size) {
    const words = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w && !['hs', 'high', 'school', 'regional', 'and', 'the', 'coop', 'co', 'op'].includes(w))
    const rawWords = words(raw)
    const programs = new Map<number, number[]>()   // carrier → its schools
    for (const [p, c] of merged) programs.set(c, [...(programs.get(c) ?? [c]), p])
    const hits: number[] = []
    for (const [carrier, members] of programs) {
      const sets = members.map(id => new Set(words(allNjSchools.find(x => x.id === id)?.display_name ?? '')))
      const all = new Set([...sets.flatMap(x => [...x]), ...words(seasonNames.get(carrier) ?? '')])
      if (!rawWords.length || !rawWords.every(w => all.has(w))) continue
      // a school is named when one of its own words (not shared with another school of the program) is there
      const named = sets.filter((own, i) => [...own].some(w => rawWords.includes(w) && !sets.some((o, j) => j !== i && o.has(w)))).length
      if (named >= 2) hits.push(carrier)
    }
    if (hits.length === 1) { const sch = allNjSchools.find(x => x.id === hits[0]); if (sch) return njExactResult(raw, sch) }
  }

  // ── 0c. A school merged into another this season, by its own name: found here (it is off the season's list), and
  //        matchSchoolNames then answers with the school that carries it
  if (merged.size) {
    const want = [raw.toLowerCase(), stripSuffixes(raw).toLowerCase()]
    const part = allNjSchools.filter(x => merged.has(x.id) && want.includes(x.display_name.toLowerCase()))
    if (part.length === 1) return njExactResult(raw, part[0])
  }

  // ── 1. Exact NJ display_name ─────────────────────────────────────────────────
  const exactNj = njSchools.find(s => s.display_name.toLowerCase() === raw.toLowerCase())
  if (exactNj) return njExactResult(raw, exactNj)

  // ── 2. Alias exact match ─────────────────────────────────────────────────────
  const aliasHit = aliases.find(a => a.alias.toLowerCase() === raw.toLowerCase())
  if (aliasHit) return aliasResult(raw, aliasHit, njSchools, oosSchools)

  // ── 3. Suffix-stripped NJ + alias retry ──────────────────────────────────────
  const stripped = stripSuffixes(raw)
  if (stripped !== raw && stripped.length > 0) {
    const strippedNj = njSchools.find(s => s.display_name.toLowerCase() === stripped.toLowerCase())
    if (strippedNj) return njExactResult(raw, strippedNj)

    const strippedAlias = aliases.find(a => a.alias.toLowerCase() === stripped.toLowerCase())
    if (strippedAlias) return aliasResult(raw, strippedAlias, njSchools, oosSchools)
  }

  // ── 3b. Strip leading "The " prefix, then retry exact + suffix + alias ───────
  const deTheed = raw.replace(/^the\s+/i, '').trim()
  if (deTheed !== raw && deTheed.length > 0) {
    const dtNj = njSchools.find(s => s.display_name.toLowerCase() === deTheed.toLowerCase())
    if (dtNj) return njExactResult(raw, dtNj)
    const dtAlias = aliases.find(a => a.alias.toLowerCase() === deTheed.toLowerCase())
    if (dtAlias) return aliasResult(raw, dtAlias, njSchools, oosSchools)
    const strippedDt = stripSuffixes(deTheed)
    if (strippedDt.length > 0 && strippedDt !== deTheed) {
      const sdNj = njSchools.find(s => s.display_name.toLowerCase() === strippedDt.toLowerCase())
      if (sdNj) return njExactResult(raw, sdNj)
      const sdAlias = aliases.find(a => a.alias.toLowerCase() === strippedDt.toLowerCase())
      if (sdAlias) return aliasResult(raw, sdAlias, njSchools, oosSchools)
    }
  }

  // ── 4. Exact OOS display_name (with or without its state tag) ────────────────
  const exactOos = oosSchools.find(s => s.display_name.toLowerCase() === raw.toLowerCase())
    ?? oosSchools.find(s => untagState(s.display_name).toLowerCase() === raw.toLowerCase())
    // "Dover, DE" as printed by imports = "Dover (DE)" as stored
    ?? (/,\s*[A-Za-z]{2}$/.test(raw.trim()) ? oosSchools.find(s => s.display_name.toLowerCase() === raw.trim().replace(/,\s*([A-Za-z]{2})$/, (_, st) => ` (${st.toUpperCase()})`).toLowerCase()) : undefined)
  if (exactOos) return oosExactResult(raw, exactOos)

  // ── 5. Suffix-stripped exact OOS ─────────────────────────────────────────────
  // 5a. Strip raw → match against OOS names
  if (stripped !== raw && stripped.length > 0) {
    const strippedOos = oosSchools.find(s => untagState(s.display_name).toLowerCase() === stripped.toLowerCase())
    if (strippedOos) return oosExactResult(raw, strippedOos)
  }
  // 5b. Strip OOS name → match against raw and stripped raw
  for (const oos of oosSchools) {
    const sOos = stripSuffixes(untagState(oos.display_name)).toLowerCase()
    if (sOos === raw.toLowerCase() || (stripped.length > 0 && sOos === stripped.toLowerCase())) {
      return oosExactResult(raw, oos)
    }
  }

  // ── 6. Fuzzy: NJ (trigram) and OOS (trigram + token overlap) separately ──────
  const queryName = (stripped !== raw && stripped.length > 0) ? stripped : raw

  // NJ: trigram only — 400+ schools, token overlap would produce too many false positives
  // Use njFuzzyPool (active-season schools) when available to rank likely competitors first
  const njCandidates = njFuzzyPool
    .map(s => ({ schoolId: s.id, displayName: s.display_name, score: Math.max(trigramSimilarity(queryName, s.display_name), seasonNames.has(s.id) ? trigramSimilarity(queryName, seasonNames.get(s.id)!) : 0), isOos: false as const }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)

  // OOS: combined score so "Notre Dame" → "Notre Dame HS - Green Pond" gets ~0.9
  const oosCandidates = oosSchools
    .map(s => ({ schoolId: s.id, displayName: s.display_name, score: oosScore(queryName, s), isOos: true as const }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)

  const bestNj  = njCandidates[0]
  const bestOos = oosCandidates[0]

  // High-confidence NJ (≥0.85) wins over everything
  if (bestNj && bestNj.score >= 0.85) {
    const alternates = [...njCandidates, ...oosCandidates.filter(o => o.score >= 0.4)]
      .sort((a, b) => b.score - a.score)
    return { rawName, schoolId: bestNj.schoolId, displayName: bestNj.displayName, confidence: 'high', alternates }
  }

  // Build merged alternates — always include top OOS so they're visible even when
  // NJ schools rank higher (OOS don't compete for the same 5 slots)
  const allAlternates = [...njCandidates, ...oosCandidates.filter(o => o.score >= 0.35)]
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  if (!bestNj || bestNj.score < 0.6) {
    return { rawName, schoolId: null, displayName: null, confidence: 'none', alternates: allAlternates, canCreateOutOfState: true }
  }

  const confidence: SchoolMatch['confidence'] = bestNj.score >= 0.85 ? 'high' : 'low'
  return { rawName, schoolId: bestNj.schoolId, displayName: bestNj.displayName, confidence, alternates: allAlternates }
}

// ── NJ lookalike check ──────────────────────────────────────────────────────────
// True when an out-of-state school name could be mistaken for an NJ school
// ("Dover, DE" vs Dover, "Delaware Valley, PA" vs Delaware Valley). These never
// get a saved OOS alias and are never bulk-confirmed at OOS events: a person has
// to look at them every time. Clearly distinct names ("Bishop McCort") return false.

const STATE_SUFFIX = /[\s,]*(\(\s*[A-Za-z]{2}\s*\)|,\s*[A-Za-z]{2}\.?)\s*$/

function lookalikeKey(name: string): string {
  return stripSuffixes(name.replace(STATE_SUFFIX, '').replace(/[.'`’]/g, '').trim()).toLowerCase()
}

function nameTokens(name: string): string[] {
  return name.split(/[^a-z0-9]+/).filter(t => t.length > 2)
}

export async function isNjLookalike(name: string): Promise<boolean> {
  const [njSchools, aliases] = await Promise.all([loadNjSchools(), loadAliases()])
  const key = lookalikeKey(name)
  if (!key) return false
  const toks = nameTokens(key)
  const njIds = new Set(njSchools.map(s => s.id))
  const njNames = [
    ...njSchools.map(s => s.display_name),
    ...aliases.filter(a => a.alias_type !== 'oos' && a.school_id != null && njIds.has(a.school_id)).map(a => a.alias),
  ]
  for (const nj of njNames) {
    const njKey = lookalikeKey(nj)
    if (!njKey) continue
    if (njKey === key) return true
    const njToks = nameTokens(njKey)
    // One name's words all appear in the other ("Delaware Valley" ⊂ "Delaware Valley, PA")
    if (njToks.length > 0 && toks.length > 0 &&
        (njToks.every(t => toks.includes(t)) || toks.every(t => njToks.includes(t)))) return true
    if (trigramSimilarity(key, njKey) >= 0.5) return true
  }
  return false
}

export function clearSchoolCache(): void {
  njSchoolCache  = null
  oosSchoolCache = null
  aliasCache     = null
  seasonNameCache.clear()
  mergedCache.clear()
}
