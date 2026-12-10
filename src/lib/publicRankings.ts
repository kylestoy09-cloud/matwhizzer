// The public rankings (Kyle 2026-12-06): Insight → Rankings (Preseason / Season) and the home page's 7 Things card.
//   Preseason: the 7 categories of the 7 Things preseason edition — Conferences, Counties, Districts (Kyle's saved
//     lists: last season's postseason counts + top 3 wrestlers), Teams and Individuals (week 1 = the preseason edition,
//     public once that week is published), Classes (saved lists; a freshman's best 2026 result), Off-Season (the
//     Offseason Hub's public board).
//   Season: each published ranking week — Team (State + the sections) and Individual (State, sections, regions,
//     districts; P4P + each weight). Every published week stays viewable.
// Nothing here shows before it's published; no WRR is shown. Cached; the API adds CDN caching.
import { unstable_cache } from 'next/cache'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getWorkingSeason } from '@/lib/season-context'
import { groupBoard, type GroupKind } from '@/lib/groupRank'
import { classBoard } from '@/lib/classRank'
import { loadOffseasonBoard } from '@/lib/offseasonPublic'
import { whizLists, WHIZ_SECTIONS, type Side } from '@/lib/whizRank'

const db = () => createSupabaseAdmin()
// a list stays built until a save or publish clears it (the pre-build below fills it right back in)
const TTL = 86400
/** each list's own cache tag: a save clears just that list (src/lib/rankingsRefresh.ts) */
export const listTag = {
  group: (g: Side, kind: string, w: number) => `pr-group-${g}-${kind}-${w}`,
  class: (g: Side, grade: string, scope: string, w: number) => `pr-class-${g}-${grade}-${scope.replace(/\s+/g, '_')}-${w}`,
  team: (g: Side, weekId: number, list: string) => `pr-team-${g}-${weekId}-${list.replace(/\s+/g, '_')}`,
}
export type Week = { id: number; week_number: number; week_date: string }
export type Line = {
  key: string; title: string; sub?: string | null; href?: string | null
  post?: { district_champs: number; region_placers: number; state_qualifiers: number; state_podium: number } | null
  top?: { name: string; school: string; weight: string | null }[]
  note?: { label: string; text: string } | null
}

/** the season's published ranking weeks, newest last */
export const publishedWeeks = (g: Side) => unstable_cache(async (): Promise<Week[]> => {
  const season = await getWorkingSeason(g)
  const { data } = await db().from('individual_ranking_weeks').select('id, week_number, week_date').eq('gender', g).eq('season_id', season.id).not('published_at', 'is', null).order('week_number')
  return (data ?? []) as Week[]
}, ['public-rank-weeks', g], { revalidate: 120, tags: ['public-rankings'] })()

/** the boys' group team lists (girls have no groups) */
export const GROUP_LISTS = ['Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Non-Public A', 'Non-Public B']

/** the lists a side ranks: team lists, individual lists (by level), the weights */
export function rankingLists(g: Side) {
  const L = whizLists(g)
  return {
    // the groups too, boys (Kyle 2026-12-09: a school's News lines link to its group list)
    team: ['State', ...WHIZ_SECTIONS[g], ...(g === 'M' ? GROUP_LISTS : [])],
    individual: { State: ['State'], Section: WHIZ_SECTIONS[g], Region: L.regions, District: L.districts },
    weights: L.weights,
    preseasonTeams: g === 'M' ? ['State', ...WHIZ_SECTIONS.M, 'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5'] : ['State', ...WHIZ_SECTIONS.F],
  }
}

const stageOf = (list: string) => (list === 'State' ? ['state', 'state'] : /^Region \d+$/.test(list) ? ['region', list.split(' ')[1]] : /^District \d+$/.test(list) ? ['district', list.split(' ')[1]] : ['section', list])

async function names(ids: string[]) {
  const m = new Map<string, { name: string; grade: string | null }>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db().from('wrestlers').select('id, first_name, last_name, suffix, grade').in('id', ids.slice(i, i + 300))
    for (const w of data ?? []) m.set(w.id as string, { name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), grade: w.grade as string | null })
  }
  return m
}
async function schoolNames(ids: number[]) {
  if (!ids.length) return new Map<number, string>()
  const { data } = await db().from('schools').select('id, display_name').in('id', ids)
  return new Map((data ?? []).map(s => [s.id as number, s.display_name as string]))
}
async function isPublished(g: Side, weekId: number) { return (await publishedWeeks(g)).some(w => w.id === weekId) }

/** a published week's individual list (top 25) */
export const individualList = (g: Side, weekId: number, list: string, weight: number) => unstable_cache(async (): Promise<Line[] | null> => {
  if (!(await isPublished(g, weekId))) return null
  const [stage, entity] = stageOf(list)
  const { data } = await db().from('individual_rankings').select('wrestler_id, school_id, manual_rank').eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('stage', stage).eq('stage_entity', entity).not('manual_rank', 'is', null).lte('manual_rank', 25).order('manual_rank')   // the public top 25 (State boards rank 100 deep)
  const rows = data ?? []
  const [nm, sch] = await Promise.all([names(rows.map(r => r.wrestler_id as string)), schoolNames([...new Set(rows.map(r => r.school_id as number).filter(Boolean))])])
  return rows.map(r => ({ key: r.wrestler_id as string, title: nm.get(r.wrestler_id)?.name ?? '—', sub: [r.school_id ? sch.get(r.school_id) : null, nm.get(r.wrestler_id)?.grade].filter(Boolean).join(' · '), href: `/wrestler/${r.wrestler_id}` }))
}, ['public-rank-ind', g, String(weekId), list, String(weight)], { revalidate: TTL, tags: ['public-rankings', `pr-ind-${g}-${weekId}`] })()

/** a published week's team list (top 25) */
export const teamList = (g: Side, weekId: number, list: string) => unstable_cache(async (): Promise<Line[] | null> => {
  if (!(await isPublished(g, weekId))) return null
  const season = await getWorkingSeason(g)
  const { data } = await db().from('team_ranking_lists').select('school_ids').eq('gender', g).eq('season_id', season.id).eq('week_id', weekId).eq('list', list).maybeSingle()
  const ids = ((data?.school_ids ?? []) as number[]).slice(0, 25)
  const sch = await schoolNames(ids)
  return ids.map(id => ({ key: String(id), title: sch.get(id) ?? '—', href: `/${g === 'F' ? 'girls' : 'boys'}/schools/${id}` }))
}, ['public-rank-team', g, String(weekId), list], { revalidate: TTL, tags: ['public-rankings', listTag.team(g, weekId, list)] })()

/** Conferences / Counties / Districts: Kyle's saved top 7, with last season's postseason counts and the top 3 */
export const groupList = (g: Side, kind: GroupKind, weight: number) => unstable_cache(async (): Promise<Line[]> => {
  const season = await getWorkingSeason(g)
  const { data: saved } = await db().from('preseason_group_rankings').select('names').eq('gender', g).eq('season_id', season.id).eq('kind', kind).eq('weight', weight).maybeSingle()
  if (!saved) return []
  const b = await groupBoard(db(), g, kind, weight)
  const by = new Map(b.rows.map(r => [r.name, r]))
  return ((saved.names ?? []) as string[]).slice(0, 7).map(n => {
    const r = by.get(n)
    return { key: n, title: kind === 'county' ? `${n} County` : n, post: r?.post ?? null, top: (r?.top ?? []).slice(0, 3).map(t => ({ name: t.name, school: t.school, weight: weight ? null : t.weight })) }
  })
}, ['public-rank-group', g, kind, String(weight)], { revalidate: TTL, tags: ['public-rankings', listTag.group(g, kind, weight)] })()

/** Classes: Kyle's saved top 7 for a grade, State or a section, P4P or a weight */
export const classList = (g: Side, grade: string, scope: string, weight: number) => unstable_cache(async (): Promise<Line[]> => {
  const season = await getWorkingSeason(g)
  const { data: saved } = await db().from('class_ranking_lists').select('id').eq('gender', g).eq('season_id', season.id).eq('grade', grade).eq('scope', scope).eq('weight', weight).maybeSingle()
  if (!saved) return []
  const b = await classBoard(db(), g, grade, scope, weight)
  return b.rows.filter(r => r.rank != null).map(r => ({ key: r.wrestler_id, title: r.name, sub: [r.school, weight ? null : r.weight].filter(Boolean).join(' · '), href: `/wrestler/${r.wrestler_id}`,
    note: grade === 'Fr' ? { label: 'Best result in 2026', text: r.best_2026 ?? 'none in 2026' } : null }))
}, ['public-rank-class', g, grade, scope, String(weight)], { revalidate: TTL, tags: ['public-rankings', listTag.class(g, grade, scope, weight), `pr-class-${g}-${grade}`] })()

/** Off-Season: the Offseason Hub's public board, top 7 (P4P = its overall list), each with the best finish */
export async function offseasonList(g: Side, weight: number): Promise<Line[]> {
  const board = await loadOffseasonBoard(g)
  if (!board) return []
  const by = new Map(board.entries.map(e => [e.wrestler_id, e]))
  return (board.lists[weight ? String(weight) : 'overall'] ?? []).slice(0, 7).map(id => by.get(id)).filter(e => !!e).map(e => ({
    key: e!.wrestler_id, title: e!.name, sub: [e!.school, weight ? null : e!.weight].filter(Boolean).join(' · '), href: `/wrestler/${e!.wrestler_id}`,
    note: { label: 'Best off-season finish', text: e!.best_result ?? 'none on file' },
  }))
}

/** week 1, the preseason edition (its date and whether it's out) */
export const preseasonWeek = (g: Side) => unstable_cache(async () => {
  const season = await getWorkingSeason(g)
  const { data } = await db().from('individual_ranking_weeks').select('id, week_date, published_at').eq('gender', g).eq('season_id', season.id).eq('week_number', 1).maybeSingle()
  return data ? { id: data.id as number, date: data.week_date as string, published: !!data.published_at } : null
}, ['public-rank-preseason-week', g], { revalidate: 120, tags: ['public-rankings'] })()

/** Each ranked school's place in the newest published week (Kyle 2026-12-06: the rank in front of the school name on its
 *  profile and the match card; the section rank in the profile's stat table; the ticker's Top 25 box scores).
 *  { school_id: { state: 1–25 | null, section: { name, rank } | null } }; empty until a week is published. */
// group: the school's place on its group list (Group 1-5, Non-Public A/B; Kyle 2026-12-06: the school stat table shows
// state / group / section ranks); of: how many that list ranks
export type TeamRank = { state: number | null; section: { name: string; rank: number; of: number } | null; group?: { name: string; rank: number; of: number } | null }
export const teamRanks = (g: Side) => unstable_cache(async (): Promise<Record<number, TeamRank>> => {
  const weeks = await publishedWeeks(g)
  const wk = weeks[weeks.length - 1]
  if (!wk) return {}
  const season = await getWorkingSeason(g)
  const { data } = await db().from('team_ranking_lists').select('list, school_ids').eq('gender', g).eq('season_id', season.id).eq('week_id', wk.id).in('list', ['State', ...WHIZ_SECTIONS[g], ...GROUP_LISTS])
  const out: Record<number, TeamRank> = {}
  for (const l of data ?? []) {
    const ids = ((l.school_ids ?? []) as number[]).slice(0, 25)
    ids.forEach((id, i) => {
      const o = out[id] ?? (out[id] = { state: null, section: null, group: null })
      if (l.list === 'State') o.state = i + 1
      else if (GROUP_LISTS.includes(l.list as string)) o.group = { name: l.list as string, rank: i + 1, of: ids.length }
      else o.section = { name: l.list as string, rank: i + 1, of: ids.length }
    })
  }
  return out
}, ['public-team-ranks-v2', g], { revalidate: 120, tags: ['public-rankings'] })()

/** Build every preseason list ahead of time (2026-12-06: the 7 Things preseason edition loaded slowly — each list was
 *  built on its first click). Run after a save or a publish (src/lib/rankingsRefresh.ts): the lists are cached for a
 *  day, so every visitor, the first one included, gets a built list. The heavy reads are shared (src/lib/shortMemo.ts). */
export async function prebuildPreseason(g: Side) {
  const L = rankingLists(g), t0 = Date.now()
  let n = 0
  const run = async (f: () => Promise<unknown>) => { try { await f(); n++ } catch { /* a list that fails builds on its first click */ } }
  // girls: counties, districts, regions (no girls conferences — Kyle 2026-12-07)
  for (const kind of (g === 'F' ? ['county', 'district', 'region'] : ['conference', 'county', 'district']) as GroupKind[]) for (const w of L.weights) await run(() => groupList(g, kind, w))
  for (const grade of ['Fr', 'So', 'Jr', 'Sr']) for (const scope of ['State', ...L.individual.Section]) for (const w of L.weights) await run(() => classList(g, grade, scope, w))
  for (const w of L.weights) await run(() => offseasonList(g, w))
  const pw = await preseasonWeek(g)
  if (pw?.published) {
    for (const l of L.preseasonTeams) await run(() => teamList(g, pw.id, l))
    for (const l of ['State', ...L.individual.Section]) for (const w of L.weights) await run(() => individualList(g, pw.id, l, w))
  }
  return { built: n, ms: Date.now() - t0 }
}

/** A school's ranked wrestlers (Kyle 2026-12-07: the school page's Ranked tab — "any ranked wrestler on any list ...
 *  show the best one of the row and then give an expand option to see rankings at lower levels"): every wrestler of
 *  the school on a list in the newest published week, each with their State and sectional rankings (no region or district), best first
 *  (State, then section; a weight before P4P), and the wrestlers in order of their best ranking. One per weight. */
export type RankedSpot = { level: string; where: string; weight: string; rank: number }
export type RankedWrestler = { wrestler_id: string; name: string; grade: string | null; weight: string | null; best: RankedSpot; others: RankedSpot[] }
export const schoolRanked = (g: Side, schoolId: number) => unstable_cache(async (): Promise<{ week: Week | null; rows: RankedWrestler[] }> => {
  const weeks = await publishedWeeks(g)
  const wk = weeks[weeks.length - 1] ?? null
  if (!wk) return { week: null, rows: [] }
  const { data } = await db().from('individual_rankings').select('wrestler_id, stage, stage_entity, weight_class, manual_rank').eq('week_id', wk.id).eq('gender', g).eq('school_id', schoolId).not('manual_rank', 'is', null).lte('manual_rank', 25)
    .in('stage', ['state', 'section'])   // State and sectional only (Kyle 2026-12-07: "no region or district rankings")
  const ORDER = ['state', 'section', 'region', 'district']
  const spot = (r: { stage: string; stage_entity: string; weight_class: number; manual_rank: number }): RankedSpot & { o: number } => ({
    level: r.stage, where: r.stage === 'state' ? 'State' : r.stage === 'region' ? `Region ${r.stage_entity}` : r.stage === 'district' ? `District ${r.stage_entity}` : r.stage_entity,
    weight: r.weight_class ? String(r.weight_class) : 'P4P', rank: r.manual_rank, o: ORDER.indexOf(r.stage) * 1000 + (r.weight_class ? 0 : 500) + r.manual_rank,
  })
  const by = new Map<string, (RankedSpot & { o: number })[]>()
  for (const r of data ?? []) by.set(r.wrestler_id as string, [...(by.get(r.wrestler_id as string) ?? []), spot(r as never)])
  const nm = await names([...by.keys()])
  const rows = [...by].map(([id, spots]) => {
    const s = spots.sort((a, b) => a.o - b.o)
    const strip = ({ o: _o, ...x }: RankedSpot & { o: number }) => x   // eslint-disable-line @typescript-eslint/no-unused-vars
    const w = s.find(x => x.weight !== 'P4P')?.weight ?? null
    return { wrestler_id: id, name: nm.get(id)?.name ?? '—', grade: nm.get(id)?.grade ?? null, weight: w, best: strip(s[0]), others: s.slice(1).map(strip), o: s[0].o }
  }).sort((a, b) => a.o - b.o)
  // one wrestler per weight: the school's best-ranked one there (Kyle 2026-12-07: "there can only be the top rated guy -
  // if they have another wrestler at that weight, they don't show"); rows come best first, so the first at a weight stays
  const seen = new Set<string>()
  const one = rows.filter(r => { if (!r.weight) return true; if (seen.has(r.weight)) return false; seen.add(r.weight); return true })
    .map(({ o: _o, ...r }) => r)   // eslint-disable-line @typescript-eslint/no-unused-vars
  return { week: wk, rows: one }
}, ['public-rank-school', g, String(schoolId)], { revalidate: TTL, tags: ['public-rankings'] })()

/** Each State-ranked wrestler's State rank at their weight on the newest published week (Kyle 2026-12-10: "state ranked
 *  wrestlers should carry their state ranking around with them" — "#3 Name" on the match card). The public top 25; a
 *  wrestler ranked at two weights carries the better one. { wrestler_id: rank } */
export const wrestlerStateRanks = (g: Side) => unstable_cache(async (): Promise<Record<string, number>> => {
  const weeks = await publishedWeeks(g)
  const wk = weeks[weeks.length - 1]
  if (!wk) return {}
  const { data } = await db().from('individual_rankings').select('wrestler_id, manual_rank').eq('week_id', wk.id).eq('gender', g).eq('stage', 'state')
    .gt('weight_class', 0).not('manual_rank', 'is', null).lte('manual_rank', 25)
  const out: Record<string, number> = {}
  for (const r of data ?? []) { const id = r.wrestler_id as string, n = r.manual_rank as number; if (!(id in out) || n < out[id]) out[id] = n }
  return out
}, ['public-wrestler-state-ranks', g], { revalidate: 120, tags: ['public-rankings'] })()

/** The same as of a day (a finished dual: the State ranks that stood the day it was wrestled — Kyle 2026-12-10, "lock
 *  in that days ranking, not current"): the week published on or before that day in that season. */
export const wrestlerStateRanksOn = (g: Side, seasonId: number, date: string) => unstable_cache(async (): Promise<Record<string, number>> => {
  const { data: wk } = await db().from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', seasonId)
    .not('published_at', 'is', null).lte('published_at', `${date}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (!wk) return {}
  const { data } = await db().from('individual_rankings').select('wrestler_id, manual_rank').eq('week_id', wk.id).eq('gender', g).eq('stage', 'state')
    .gt('weight_class', 0).not('manual_rank', 'is', null).lte('manual_rank', 25)
  const out: Record<string, number> = {}
  for (const r of data ?? []) { const id = r.wrestler_id as string, n = r.manual_rank as number; if (!(id in out) || n < out[id]) out[id] = n }
  return out
}, ['public-wrestler-state-ranks-on', g, String(seasonId), date], { revalidate: 86400, tags: ['public-rankings'] })()

/** Each ranked school's place as of a day (a finished dual: the team ranks that stood the day it was wrestled — Kyle
 *  2026-12-10, "team seeds should lock at match time as well"): the week published on or before that day, that season. */
export const teamRanksOn = (g: Side, seasonId: number, date: string) => unstable_cache(async (): Promise<Record<number, TeamRank>> => {
  const { data: wk } = await db().from('individual_ranking_weeks').select('id').eq('gender', g).eq('season_id', seasonId)
    .not('published_at', 'is', null).lte('published_at', `${date}T23:59:59.999Z`).order('published_at', { ascending: false }).limit(1).maybeSingle()
  if (!wk) return {}
  const { data } = await db().from('team_ranking_lists').select('list, school_ids').eq('gender', g).eq('season_id', seasonId).eq('week_id', wk.id).in('list', ['State', ...WHIZ_SECTIONS[g], ...GROUP_LISTS])
  const out: Record<number, TeamRank> = {}
  for (const l of data ?? []) {
    const ids = ((l.school_ids ?? []) as number[]).slice(0, 25)
    ids.forEach((id, i) => {
      const o = out[id] ?? (out[id] = { state: null, section: null, group: null })
      if (l.list === 'State') o.state = i + 1
      else if (GROUP_LISTS.includes(l.list as string)) o.group = { name: l.list as string, rank: i + 1, of: ids.length }
      else o.section = { name: l.list as string, rank: i + 1, of: ids.length }
    })
  }
  return out
}, ['public-team-ranks-on', g, String(seasonId), date], { revalidate: 86400, tags: ['public-rankings'] })()
