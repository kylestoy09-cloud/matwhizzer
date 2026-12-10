// 7 Things Hub — the database side (Kyle 2026-12-07). The rules and the browser-safe parts: src/lib/sevenThingsShared.ts.
import type { SupabaseClient } from '@supabase/supabase-js'
import { schoolSections, WHIZ_P4P, WHIZ_SECTIONS, WHIZ_TOP } from '@/lib/whizRank'
import { schoolGroups } from '@/lib/groupRank'
import type { ExtraScope } from '@/lib/snapshot/extra'
import { liveTags, MAX_TAG_WORDS, parseKey, RANK_ORDER, tagText, type Side, type Tab, type TabOptions, type TagKind, type TagRank } from '@/lib/sevenThingsShared'
import { getWorkingSeason } from '@/lib/season-context'
import { publishedTeamRanks } from '@/lib/snapshot/publishedTeamRanks'
import { easternDate } from '@/lib/challenge'
import { tableMissing } from '@/lib/transfers'
import { searchWrestlers, hitLine } from '@/lib/wrestlerSearch'
import { schoolIlikeOr } from '@/lib/saintNames'
export * from '@/lib/sevenThingsShared'

// ── the tabs a blank edition can add, and each tab's schools for its report ──────────────────────────────────────────


const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true })

/** Every tab a blank edition can add for this side, grouped by kind */
export async function tabOptions(db: SupabaseClient, g: Side, seasonId: number): Promise<TabOptions> {
  const groups = await schoolGroups(db, g, seasonId)
  const vals = (k: 'county' | 'conference' | 'region' | 'district') => [...new Set([...groups.values()].map(s => s[k]).filter((v): v is string => !!v))].sort(byName)
  const out: TabOptions = [
    { kind: 'state', label: 'State', options: [{ key: 'state', label: 'State' }] },
    { kind: 'section', label: 'Sections', options: WHIZ_SECTIONS[g].map(s => ({ key: `section:${s}`, label: s })) },
  ]
  if (g === 'M') {
    // groups (boys only — there are no girls groups): Public 1–5, Non-Public A / B
    const { data } = await db.from('schools').select('classification').eq('is_nj', true).not('classification', 'is', null)
    const cls = [...new Set((data ?? []).map(r => String(r.classification)))].filter(c => /^[1-5AB]$/.test(c)).sort(byName)
    out.push({ kind: 'group', label: 'Groups', options: cls.map(c => ({ key: `group:${c}`, label: /^[AB]$/.test(c) ? `Non-Public ${c}` : `Group ${c}` })) })
  }
  out.push(
    { kind: 'district', label: 'Districts', options: vals('district').map(v => ({ key: `district:${v}`, label: v })) },
    { kind: 'region', label: 'Regions', options: vals('region').map(v => ({ key: `region:${v}`, label: v })) },
    { kind: 'county', label: 'Counties', options: vals('county').map(v => ({ key: `county:${v}`, label: `${v} County` })) },
    { kind: 'conference', label: 'Conferences', options: vals('conference').map(v => ({ key: `conference:${v}`, label: v })) },
  )
  return out.filter(k => k.options.length)
}

/** The Snap Shot scope for a tab: a saved section key (boys sections, State) or an extra scope with its schools */
export async function tabScope(db: SupabaseClient, g: Side, seasonId: number, key: string): Promise<{ section: 'state' | 'north_i' | 'north_ii' | 'central' | 'south' } | { extra: ExtraScope }> {
  const { kind, value } = parseKey(key)
  if (kind === 'state') return { section: 'state' }
  if (kind === 'section' && g === 'M') {
    const m: Record<string, 'north_i' | 'north_ii' | 'central' | 'south'> = { 'North I': 'north_i', 'North II': 'north_ii', Central: 'central', South: 'south' }
    if (!m[value]) throw new Error(`No section ${value}`)
    return { section: m[value] }
  }
  let ids: number[] = []
  let rank: ExtraScope['rank']
  if (kind === 'section') {   // girls North / South (North I + North II, Central + South: as Whiz Rank sorts them)
    const secs = await schoolSections(db, g)
    ids = [...secs].filter(([, s]) => s === value).map(([id]) => id)
    rank = { scope: 'section', id: value }
  } else if (kind === 'group') {
    const { data, error } = await db.from('schools').select('id').eq('is_nj', true).eq('classification', value)
    if (error) throw new Error(`schools: ${error.message}`)
    ids = (data ?? []).map(r => r.id as number)
    rank = { scope: 'group', id: /^[AB]$/.test(value) ? `Non-Public ${value}` : `Group ${value}` }   // its Whiz Rank group list
  } else if (['district', 'region', 'county', 'conference'].includes(kind)) {
    const groups = await schoolGroups(db, g, seasonId)
    ids = [...groups].filter(([, s]) => s[kind as 'district' | 'region' | 'county' | 'conference'] === value).map(([id]) => id)
  } else throw new Error(`Unknown tab ${key}`)
  return { extra: { key, schoolIds: ids, rank } }
}


// ── tags (Kyle 2026-12-09): the rows a profile reads, and matching a #name to a wrestler or school ───────────────────

/** Rebuild an edition's tag rows from its tabs (the tabs hold the tags; the rows are for profiles to find them).
 *  Before the migration (docs/migrations/20261209_seven_things_tags.sql) there is no table: 'missing', nothing lost. */
export async function syncTagRows(db: SupabaseClient, g: Side, e: { id: string; tabs: Tab[] }): Promise<'ok' | 'missing'> {
  const T = `${g === 'F' ? 'girls' : 'boys'}_seven_things_tags`
  const rows = e.tabs.flatMap(t => (t.tags ?? []).flatMap((list, i) => liveTags(t.things[i] ?? '', list).map(x => ({
    edition_id: e.id, tab_key: t.key, box: i + 1, kind: x.kind, tag_text: x.text,
    wrestler_id: x.kind === 'wrestler' ? x.id : null, school_id: x.kind === 'school' ? Number(x.id) : null,
  }))))
  const del = await db.from(T).delete().eq('edition_id', e.id)
  if (del.error) { if (tableMissing(del.error)) return 'missing'; throw new Error(`${T}: ${del.error.message}`) }
  if (rows.length) { const ins = await db.from(T).insert(rows); if (ins.error) throw new Error(`${T}: ${ins.error.message}`) }
  return 'ok'
}

export type TagHit = { kind: TagKind; id: string; name: string; line: string }
const letters = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

/** wrestlers (this side, the header search's ranking) and schools for the words typed */
export async function searchTagTargets(db: SupabaseClient, g: Side, q: string): Promise<{ wrestlers: TagHit[]; schools: TagHit[] }> {
  const text = q.replace(/\s+/g, ' ').trim().slice(0, 80)
  if (text.length < 2) return { wrestlers: [], schools: [] }
  const [w, s] = await Promise.all([
    searchWrestlers(db, text, g, { limit: 8 }),
    db.from('schools').select('id, display_name, is_nj').or(schoolIlikeOr(text)).order('is_nj', { ascending: false }).order('display_name').limit(8),
  ])
  if (s.error) throw new Error(`schools: ${s.error.message}`)
  return {
    wrestlers: w.rows.map(h => ({ kind: 'wrestler' as const, id: h.id, name: h.name, line: hitLine(h) })),
    schools: ((s.data ?? []) as { id: number; display_name: string; is_nj: boolean }[]).map(x => ({ kind: 'school' as const, id: String(x.id), name: x.display_name, line: x.is_nj ? 'School' : 'School · out of state' })),
  }
}

/** The best match for a #: the most words after it that are exactly a school's name or an active wrestler's (one of
 *  each name only: two active wrestlers with it is no match — Kyle picks); n = how many words it links.
 *  Fast path (Kyle 2026-12-10, "the tag matching is stuck"): this used to run the header's full wrestler search (≈15
 *  queries, a 5,000-row "letters close to it" scan when a word like "pinned" matched nobody) once per word count, for
 *  every card at once — enough to queue the database and leave cards on "Matching…". It only needs exact names, so:
 *  the schools for each word count in parallel (a small table), one query for every exact last name the words could
 *  end in, and the full search (for who is active) only for the word count that has an exact-name wrestler. */
export async function matchTag(db: SupabaseClient, g: Side, words: string[]): Promise<(TagHit & { n: number }) | null> {
  const ws = words.slice(0, MAX_TAG_WORDS).map(w => w.replace(/["\\,()]/g, '')).filter(Boolean)
  const counts = [...Array(ws.length).keys()].map(i => ws.length - i).filter(n => letters(tagText(ws, n)).length >= 3)
  if (!counts.length) return null
  // every way the words could split into first name + last name ("Mary Kate Smith", "Juan De La Cruz")
  const lasts = new Set<string>()
  for (const n of counts) for (let k = 1; k < n; k++) lasts.add(ws.slice(k, n).join(' '))
  const [schoolLists, people] = await Promise.all([
    Promise.all(counts.map(async n => {
      const r = await db.from('schools').select('id, display_name, is_nj').or(schoolIlikeOr(tagText(ws, n))).limit(20)
      if (r.error) throw new Error(`schools: ${r.error.message}`)
      return (r.data ?? []) as { id: number; display_name: string; is_nj: boolean }[]
    })),
    lasts.size
      ? db.from('wrestlers').select('id, first_name, last_name').eq('gender', g).eq('is_oos', false)
          .or([...lasts].map(l => `last_name.ilike."${l}"`).join(',')).limit(5000)
      : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string }[], error: null }),
  ])
  if (people.error) throw new Error(`wrestlers: ${people.error.message}`)
  for (const [i, n] of counts.entries()) {
    const text = tagText(ws, n), key = letters(text)
    const school = schoolLists[i].filter(x => letters(x.display_name) === key)
    if (school.length === 1) { const x = school[0]; return { kind: 'school', id: String(x.id), name: x.display_name, line: x.is_nj ? 'School' : 'School · out of state', n } }
    if (n < 2) continue
    const same = (people.data ?? []).filter(w => letters(`${w.first_name} ${w.last_name}`) === key)
    if (!same.length) continue
    // who of them is active: the header search's line, for these few only
    const ids = new Set(same.map(w => w.id))
    const hits = (await searchWrestlers(db, text, g, { limit: 20 })).rows.filter(h => ids.has(h.id))
    const active = hits.filter(h => hitLine(h).startsWith('Active'))
    if (active.length === 1) return { kind: 'wrestler', id: active[0].id, name: active[0].name, line: hitLine(active[0]), n }
    if (active.length || same.length !== 1) continue   // two of that name: Kyle picks
    const w = same[0], h = hits[0]
    return { kind: 'wrestler', id: w.id, name: h?.name ?? `${w.first_name} ${w.last_name}`.trim(), line: h ? hitLine(h) : '', n }
  }
  return null
}

// a wrestler's ranking rows as buttons: a weight ranking (State, section; region only at No. 1) or the P4P board
// (Kyle 2026-12-10: "add p4p ranks for wrestler options"; State and section)
type RankRow = { stage: string; stage_entity: unknown; manual_rank: number | null; weight_class: unknown }
// full (the hover, Kyle 2026-12-10: "show their ranks everywhere they have them"): every region and district ranking too
function rankRows(rows: RankRow[], full = false): TagRank[] {
  return rows.flatMap((r): TagRank[] => {
    const w = Number(r.weight_class), p4p = w === WHIZ_P4P
    if (!full && r.stage === 'region' && (p4p || r.manual_rank !== 1)) return []
    const where = r.stage === 'state' ? 'State' : r.stage === 'region' ? `Region ${r.stage_entity}` : r.stage === 'district' ? `District ${r.stage_entity}` : String(r.stage_entity)
    return [{ scope: r.stage as TagRank['scope'], where, rank: r.manual_rank as number, ...(p4p ? { p4p: true } : { weight: w }) }]
  })
}
const sortRanks = (l: TagRank[]) => l.sort((a, b) => RANK_ORDER.indexOf(a.scope) - RANK_ORDER.indexOf(b.scope) || Number(!!a.p4p) - Number(!!b.p4p))

/** A tagged team's or wrestler's rankings for the tag card's buttons (Kyle 2026-12-09, "ranking intelligence"): from the
 *  newest ranking week published by today. A team: its place on the State, section and group lists (top 25). A wrestler:
 *  State and section (top 25, a weight ranking, never P4P), and his region only when he is No. 1 there. */
export async function tagRanks(db: SupabaseClient, g: Side, kind: TagKind, id: string): Promise<TagRank[]> {
  const season = await getWorkingSeason(g)
  const today = easternDate()
  if (kind === 'school') {
    const lists = await publishedTeamRanks(db, g, season.id, today)
    const out: TagRank[] = []
    for (const l of lists) {
      const r = l.results.find(x => String(x.school_id) === id)
      if (r) out.push({ scope: l.scope as TagRank['scope'], where: l.scope === 'state' ? 'State' : String(l.scope_id), rank: r.rank })
    }
    return out.sort((a, b) => RANK_ORDER.indexOf(a.scope) - RANK_ORDER.indexOf(b.scope))
  }
  const { data: wk, error } = await db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', season.id)
    .not('published_at', 'is', null).lte('published_at', `${today}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(`ranking weeks: ${error.message}`)
  if (!wk) return []
  const { data: rows, error: e2 } = await db.from('individual_rankings').select('stage, stage_entity, manual_rank, weight_class')
    .eq('week_id', wk.id).eq('gender', g).eq('wrestler_id', id).in('stage', ['state', 'section', 'region'])
    .not('manual_rank', 'is', null).lte('manual_rank', WHIZ_TOP).gte('weight_class', WHIZ_P4P)
  if (e2) throw new Error(`individual rankings: ${e2.message}`)
  const best = new Map<string, TagRank>()
  for (const t of rankRows(rows ?? [])) { const k = `${t.scope}${t.p4p ? ':p4p' : ''}`; const have = best.get(k); if (!have || t.rank < have.rank) best.set(k, t) }
  return sortRanks([...best.values()])
}

// ── the people in Daily Report lines (Kyle 2026-12-10): "i click one of the stats from the daily report. this gives thing
// 1 all of the wrestlers from that stat in the report, all the schools, and their mascots. add p4p ranks for wrestler
// options". The lines hold names only (as the Snap Shot printed them), so they are matched back: a cell (or part of one:
// "#19 Pope John XXIII @ Depaul Catholic", "W 71–10 vs Middle Township") that is a school's name → that school; a cell
// that is a wrestler's full name → the wrestler on a school in the same line this season (else the only active one).
export type PeopleSchool = { id: string; name: string; mascot: string | null; nickname: string | null; ranks: TagRank[] }
export type PeopleWrestler = { id: string; name: string; school: string | null; ranks: TagRank[] }
// a dual between two schools named on one report line (Kyle 2026-12-10, link the match card): this season, newest first
export type PeopleMatch = { id: string; label: string; date: string | null }
export async function peopleFromRows(db: SupabaseClient, g: Side, rows: { headers: string[]; cells: string[] }[], full = false): Promise<{ schools: PeopleSchool[]; wrestlers: PeopleWrestler[]; matches: PeopleMatch[] }> {
  const side = g === 'F' ? 'girls' : 'boys'
  const season = await getWorkingSeason(g)
  const [{ data: sideSchools, error: e1 }, { data: all, error: e2 }] = await Promise.all([
    db.from(`${side}_schools`).select('school_id, display_name'),
    db.from('schools').select('id, display_name, mascot, nickname'),
  ])
  if (e1 || e2) throw new Error(`schools: ${(e1 ?? e2)!.message}`)
  const info = new Map(((all ?? []) as { id: number; display_name: string; mascot: string | null; nickname: string | null }[]).map(x => [x.id, x]))
  const byKey = new Map<string, number>()
  for (const x of info.values()) byKey.set(letters(x.display_name), x.id)
  for (const x of (sideSchools ?? []) as { school_id: number; display_name: string }[]) byKey.set(letters(x.display_name), x.school_id)   // this side's name wins
  // the pieces of a cell that could be a name
  const pieces = (c: string) => String(c ?? '').replace(/[★*]/g, '').split(/\s+(?:@|vs\.?|over)\s+|,\s*/i)
    .map(x => x.replace(/^#\d+\s+/, '').replace(/^[WLT]\s+\d+[–-]\d+\s*/, '').replace(/\s+\d+[–-]\d+$/, '').trim()).filter(Boolean)
  const schoolIds: number[] = [], rowSchools: Set<number>[] = [], names: { name: string; row: number }[] = []
  rows.slice(0, 60).forEach((r, i) => {
    const here = new Set<number>()
    for (const c of r.cells) for (const p of pieces(c)) {
      const id = byKey.get(letters(p))
      if (id) { here.add(id); if (!schoolIds.includes(id)) schoolIds.push(id); continue }
      // a person's name: two to five words, letters (no numbers, times, scores)
      if (/^[A-Za-zÀ-ÿ.'’ -]+$/.test(p) && p.split(/\s+/).length >= 2 && p.split(/\s+/).length <= 5) names.push({ name: p, row: i })
    }
    rowSchools.push(here)
  })
  // every exact full name, one query (any split into first + last)
  const lasts = new Set<string>()
  for (const { name } of names) { const w = name.split(/\s+/); for (let k = 1; k < w.length; k++) lasts.add(w.slice(k).join(' ')) }
  const people: { id: string; first_name: string; last_name: string }[] = []
  const lastList = [...lasts]
  for (let i = 0; i < lastList.length; i += 60) {
    const { data, error } = await db.from('wrestlers').select('id, first_name, last_name').eq('gender', g).eq('is_oos', false)
      .or(lastList.slice(i, i + 60).map(l => `last_name.ilike."${l.replace(/"/g, '')}"`).join(',')).limit(5000)
    if (error) throw new Error(`wrestlers: ${error.message}`)
    people.push(...((data ?? []) as typeof people))
  }
  const ids = [...new Set(people.map(p => p.id))]
  const onTeam = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from(`${side}_season_rosters`).select('wrestler_id, school_id').eq('season_id', season.id).in('wrestler_id', ids.slice(i, i + 300))
    if (error) throw new Error(`rosters: ${error.message}`)
    for (const r of (data ?? []) as { wrestler_id: string; school_id: number }[]) onTeam.set(r.wrestler_id, r.school_id)
  }
  const wrestlers: { id: string; name: string; schoolId: number | null }[] = []
  for (const { name, row } of names) {
    const same = people.filter(p => letters(`${p.first_name} ${p.last_name}`) === letters(name))
    if (!same.length) continue
    const pick = same.find(p => rowSchools[row].has(onTeam.get(p.id) ?? -1)) ?? (same.filter(p => onTeam.has(p.id)).length === 1 ? same.find(p => onTeam.has(p.id)) : same.length === 1 ? same[0] : undefined)
    if (!pick || wrestlers.some(w => w.id === pick.id)) continue
    const sid = onTeam.get(pick.id) ?? null
    wrestlers.push({ id: pick.id, name: `${pick.first_name} ${pick.last_name}`.trim(), schoolId: sid })
    if (sid && !schoolIds.includes(sid)) schoolIds.push(sid)
    if (sid) rowSchools[row].add(sid)   // his school counts for his line (a bout line → the dual)
  }
  // rankings: the newest published week, every wrestler at once; teams from the published lists
  const today = easternDate()
  const wrRanks = new Map<string, TagRank[]>()
  const { data: wk } = await db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', season.id)
    .not('published_at', 'is', null).lte('published_at', `${today}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (wk && wrestlers.length) {
    const { data, error } = await db.from('individual_rankings').select('wrestler_id, stage, stage_entity, manual_rank, weight_class')
      .eq('week_id', wk.id).eq('gender', g).in('wrestler_id', wrestlers.map(w => w.id)).in('stage', full ? ['state', 'section', 'region', 'district'] : ['state', 'section', 'region'])
      .not('manual_rank', 'is', null).lte('manual_rank', WHIZ_TOP).gte('weight_class', WHIZ_P4P)
    if (error) throw new Error(`individual rankings: ${error.message}`)
    const by = new Map<string, RankRow[]>()
    for (const r of (data ?? []) as (RankRow & { wrestler_id: string })[]) by.set(r.wrestler_id, [...(by.get(r.wrestler_id) ?? []), r])
    for (const [id, rs] of by) {
      const best = new Map<string, TagRank>()
      for (const t of rankRows(rs, full)) { const k = `${t.scope}:${t.where}${t.p4p ? ':p4p' : ''}`; const have = best.get(k); if (!have || t.rank < have.rank) best.set(k, t) }
      wrRanks.set(id, sortRanks([...best.values()]))
    }
  }
  const lists = schoolIds.length ? await publishedTeamRanks(db, g, season.id, today) : []
  const teamRanks = (id: number): TagRank[] => sortRanks(lists.flatMap(l => { const r = l.results.find(x => x.school_id === id); return r ? [{ scope: l.scope as TagRank['scope'], where: l.scope === 'state' ? 'State' : String(l.scope_id), rank: r.rank }] : [] }))
  const nameOf = (id: number) => ((sideSchools ?? []) as { school_id: number; display_name: string }[]).find(x => x.school_id === id)?.display_name ?? info.get(id)?.display_name ?? String(id)
  const nameOfEarly = (id: number) => ((sideSchools ?? []) as { school_id: number; display_name: string }[]).find(x => x.school_id === id)?.display_name ?? info.get(id)?.display_name ?? String(id)
  // the duals: every pair of schools on one line, this season (a wrestler's school counts for his line)
  const pairs = new Set<string>()
  for (const set of rowSchools) { const xs = [...set]; for (let a = 0; a < xs.length; a++) for (let b = a + 1; b < xs.length; b++) pairs.add([xs[a], xs[b]].sort((x, y) => x - y).join('-')) }
  const lineIds = [...new Set(rowSchools.flatMap(s => [...s]))]
  const matches: PeopleMatch[] = []
  if (pairs.size && lineIds.length) {
    const { data, error } = await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('id, meet_date, team1_school_id, team2_school_id, team1_score, team2_score')
      .eq('season_id', season.id).in('team1_school_id', lineIds).in('team2_school_id', lineIds).order('meet_date', { ascending: false }).limit(200)
    if (error) throw new Error(`duals: ${error.message}`)
    for (const d of (data ?? []) as { id: string; meet_date: string | null; team1_school_id: number; team2_school_id: number; team1_score: number | null; team2_score: number | null }[]) {
      if (!pairs.has([d.team1_school_id, d.team2_school_id].sort((x, y) => x - y).join('-'))) continue
      const score = d.team1_score != null && d.team2_score != null ? ` ${d.team2_score}-${d.team1_score}` : ''
      matches.push({ id: d.id, label: `${nameOfEarly(d.team2_school_id)} @ ${nameOfEarly(d.team1_school_id)}${score}`, date: d.meet_date })
    }
  }
  return {
    matches,
    schools: schoolIds.map(id => ({ id: String(id), name: nameOf(id), mascot: info.get(id)?.mascot ?? null, nickname: info.get(id)?.nickname && info.get(id)!.nickname !== nameOf(id) ? info.get(id)!.nickname : null, ranks: teamRanks(id) })),
    wrestlers: wrestlers.map(w => ({ id: w.id, name: w.name, school: w.schoolId ? nameOf(w.schoolId) : null, ranks: wrRanks.get(w.id) ?? [] })),
  }
}

/** Every ranking one wrestler or school holds on the newest published week (Kyle 2026-12-10, the rankings hover: "show
 *  their ranks everywhere they have them"): a school's place on the State, section and group lists; a wrestler's at every
 *  stage (State, section, region, district) and on the P4P boards. Only published weeks, so it is safe for the site. */
// on (Kyle 2026-12-10, finished dual results: "lock in that days ranking, not current"): the week published on or before
// that day in that season, instead of the newest
export async function allRanks(db: SupabaseClient, g: Side, kind: TagKind, id: string, on?: { date: string; seasonId: number }): Promise<{ name: string; ranks: TagRank[] }> {
  const side = g === 'F' ? 'girls' : 'boys'
  const season = on ? { id: on.seasonId } : await getWorkingSeason(g)
  const today = on?.date ?? easternDate()
  if (kind === 'school') {
    const sid = Number(id)
    const [{ data: nm }, lists] = await Promise.all([
      db.from(`${side}_schools`).select('display_name').eq('school_id', sid).maybeSingle(),
      publishedTeamRanks(db, g, season.id, today),
    ])
    const ranks = sortRanks(lists.flatMap(l => { const r = l.results.find(x => x.school_id === sid); return r ? [{ scope: l.scope as TagRank['scope'], where: l.scope === 'state' ? 'State' : String(l.scope_id), rank: r.rank }] : [] }))
    return { name: (nm?.display_name as string | undefined) ?? '', ranks }
  }
  const [{ data: w }, { data: wk }] = await Promise.all([
    db.from('wrestlers').select('first_name, last_name, gender').eq('id', id).maybeSingle(),
    db.from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', season.id)
      .not('published_at', 'is', null).lte('published_at', `${today}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (!w || w.gender !== g) return { name: '', ranks: [] }
  const name = `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()
  if (!wk) return { name, ranks: [] }
  const { data: rows, error } = await db.from('individual_rankings').select('stage, stage_entity, manual_rank, weight_class')
    .eq('week_id', wk.id).eq('gender', g).eq('wrestler_id', id).in('stage', ['state', 'section', 'region', 'district'])
    .not('manual_rank', 'is', null).lte('manual_rank', WHIZ_TOP).gte('weight_class', WHIZ_P4P)
  if (error) throw new Error(`individual rankings: ${error.message}`)
  const best = new Map<string, TagRank>()
  for (const t of rankRows((rows ?? []) as RankRow[], true)) { const k = `${t.scope}:${t.where}${t.p4p ? ':p4p' : ''}`; const have = best.get(k); if (!have || t.rank < have.rank) best.set(k, t) }
  return { name, ranks: sortRanks([...best.values()]) }
}
