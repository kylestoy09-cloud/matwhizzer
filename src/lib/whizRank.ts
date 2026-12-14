// Whiz Rank — the weekly individual rankings (Kyle 2026-11-17). One board per week × weight × section, top 25:
// boys North I / North II / Central / South, girls North / South. Week 1 starts in WRR order; every later week starts
// from the previous week's Whiz Rank (wrestlers not on it follow by WRR). Saving writes the order; Submit locks the
// weight/section; when every weight/section is submitted the week is ready and the publisher releases it Monday
// 8 AM Eastern (individual_ranking_weeks.publish_at). Storage: individual_rankings (stage 'section', stage_entity =
// the section, manual_rank = Whiz Rank) and individual_ranking_completion (Submit).
// Each row also carries the WRR (rank in the board and score), last season's district / region / State finish, and
// the Off-Season board rank at the weight; its match drop-down (wrestlerMatches) shows recent bouts against
// expectation and the record for the week.
import { silentNow } from '@/lib/schoolless'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getExpectedOutcomeRank, OUTCOME_LABELS, WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import { loadOffseasonBoard } from '@/lib/offseasonPublic'
import { schoolsOfWrestlers } from '@/lib/hubSchools'
import { addDays } from '@/lib/challenge'
import { latestTransfers, tableMissing } from '@/lib/transfers'

export type Side = 'M' | 'F'
export const WHIZ_TOP = 25
// the State boards rank 100 deep (Kyle 2026-12-07: "i guess they should be at 100"), so section / region / district
// boards can judge a week against one State order; every public reader shows the top WHIZ_TOP only
export const whizDepth = (list: string) => (list === WHIZ_STATE ? 100 : WHIZ_TOP)
export const WHIZ_SECTIONS: Record<Side, string[]> = { M: ['North I', 'North II', 'Central', 'South'], F: ['North', 'South'] }
export const WHIZ_WEIGHTS: Record<Side, number[]> = { M: WEIGHT_ORDER_BOYS, F: WEIGHT_ORDER_GIRLS }
const STAGE = 'section'
// State and pound-for-pound (Kyle 2026-12-05: "add state and p4p to whiz rank"; spec 12/04: state + each section, each
// P4P + every weight, 25 deep). The State boards are stage 'state' (stage_entity 'state'); P4P is weight 0, its pool
// every rated wrestler there whatever the weight (the top P4P_POOL by WRR, to keep the board quick).
export const WHIZ_STATE = 'State'
export const WHIZ_P4P = 0
const P4P_POOL = 200
// Regions and districts get their own boards too (Kyle 2026-12-06: "give them their own shine"): 'Region 4' is stage
// 'region' / stage_entity '4', 'District 13' stage 'district' / '13'. A wrestler's region and district are his school's
// this season ({side}_school_regions / _districts). Boys only for now (girls' structure comes later).
const WHIZ_REGIONS: Record<Side, string[]> = { M: Array.from({ length: 8 }, (_, i) => `Region ${i + 1}`), F: [] }
const WHIZ_DISTRICTS: Record<Side, string[]> = { M: Array.from({ length: 32 }, (_, i) => `District ${i + 1}`), F: [] }
const stageOf = (list: string) => (list === WHIZ_STATE ? 'state' : list.startsWith('Region ') ? 'region' : list.startsWith('District ') ? 'district' : STAGE)
const entityOf = (list: string) => (list === WHIZ_STATE ? 'state' : /^(Region|District) \d+$/.test(list) ? list.split(' ')[1] : list)
/** a board's list name from its stage and entity */
export const listOf = (stage: string, entity: string) => (stage === 'state' ? WHIZ_STATE : stage === 'region' ? `Region ${entity}` : stage === 'district' ? `District ${entity}` : entity)
export const WHIZ_STAGES = ['state', STAGE, 'region', 'district']
/** the boards: State then the sections (then the regions and districts); P4P then the weights */
export const whizLists = (g: Side) => ({ sections: [WHIZ_STATE, ...WHIZ_SECTIONS[g]], regions: WHIZ_REGIONS[g], districts: WHIZ_DISTRICTS[g], weights: [WHIZ_P4P, ...WHIZ_WEIGHTS[g]] })
/** every list a week has: State, sections, regions, districts */
export const whizAllLists = (g: Side) => { const l = whizLists(g); return [...l.sections, ...l.regions, ...l.districts] }

/** each school's region and district this season, by list name ('Region 4', 'District 13') */
export async function schoolAlignment(db: SupabaseClient, g: Side, seasonId: number): Promise<Map<number, { region: string | null; district: string | null }>> {
  const side = g === 'F' ? 'girls' : 'boys'
  const newest = async (t: string, col: string) => {
    const m = new Map<number, { season_id: number; v: number | null }>()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(t).select(`school_id, season_id, ${col}`).lte('season_id', seasonId).order('school_id').order('season_id').range(from, from + 999)
      if (error) throw new Error(`${t}: ${error.message}`)
      for (const r of (data ?? []) as unknown as Record<string, number>[]) { const c = m.get(r.school_id); if (!c || c.season_id < r.season_id) m.set(r.school_id, { season_id: r.season_id, v: r[col] ?? null }) }
      if (!data || data.length < 1000) break
    }
    return m
  }
  const [d, r] = await Promise.all([newest(`${side}_school_districts`, 'district_id'), newest(`${side}_school_regions`, 'region_id')])
  const out = new Map<number, { region: string | null; district: string | null }>()
  for (const id of new Set([...d.keys(), ...r.keys()])) out.set(id, { district: d.get(id)?.v != null ? `District ${d.get(id)!.v}` : null, region: r.get(id)?.v != null ? `Region ${r.get(id)!.v}` : null })
  return out
}
/** is a school in a list (State, a section, a region, a district) */
function inListOf(list: string, sections: Map<number, string>, align: Map<number, { region: string | null; district: string | null }>) {
  return (school: number) => list === WHIZ_STATE ? sections.has(school) : list.startsWith('Region ') ? align.get(school)?.region === list : list.startsWith('District ') ? align.get(school)?.district === list : sections.get(school) === list
}
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

export type WhizWeek = { id: number; season_id: number; week_number: number; week_date: string; publish_at: string | null; ready_at: string | null; published_at: string | null }

export async function whizWeeks(db: SupabaseClient, g: Side, seasonId: number): Promise<WhizWeek[]> {
  const { data, error } = await db.from('individual_ranking_weeks').select('id, season_id, week_number, week_date, publish_at, ready_at, published_at')
    .eq('season_id', seasonId).eq('gender', g).order('week_number')
  if (error) throw new Error(`individual_ranking_weeks: ${error.message}`)
  return (data ?? []) as WhizWeek[]
}

/** Each school's ranking section: its section, or for a Non-Public school its locale_section (the geographic
 *  section set on the school profile — the rule the daily report uses). Girls rank North / South: North I and
 *  North II are North, Central and South are South. A Non-Public school with no locale_section has no section yet. */
export async function schoolSections(db: SupabaseClient, g: Side): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  const { data: schools, error } = await db.from('schools').select('id, section, locale_section').eq('is_nj', true)
  if (error) throw new Error(`schools: ${error.message}`)
  for (const s of schools ?? []) {
    const geo = s.section === 'Non-Public' ? s.locale_section : s.section
    if (!geo || !WHIZ_SECTIONS.M.includes(geo)) continue
    out.set(s.id, g === 'M' ? geo : geo.startsWith('North') ? 'North' : 'South')
  }
  return out
}

export type Finish = { district: number | null; region: number | null; state: number | null }

/** Last season's district / region / State place for each wrestler (best place if more than one) */
async function lastSeasonFinishes(db: SupabaseClient, g: Side, seasonId: number, wrestlerIds: string[]): Promise<Map<string, Finish>> {
  const out = new Map<string, Finish>()
  const { data: ts, error } = await db.from('tournaments').select('id, tournament_type').eq('season_id', seasonId - 1).eq('gender', g)
  if (error) throw new Error(`tournaments: ${error.message}`)
  const level = new Map((ts ?? []).map(t => [t.id as number, /state/.test(t.tournament_type) ? 'state' : /region/.test(t.tournament_type) ? 'region' : 'district']))
  if (!level.size) return out
  const want = new Set(wrestlerIds)
  for (let i = 0; i < wrestlerIds.length; i += 200) {
    const { data: entries } = await db.from('tournament_entries').select('id, wrestler_id, tournament_id').in('wrestler_id', wrestlerIds.slice(i, i + 200)).in('tournament_id', [...level.keys()])
    const byEntry = new Map((entries ?? []).map(e => [e.id as number, e]))
    if (!byEntry.size) continue
    const { data: pl } = await db.from('placements').select('entry_id, place').in('entry_id', [...byEntry.keys()])
    for (const p of pl ?? []) {
      const e = byEntry.get(p.entry_id)
      if (!e || !want.has(e.wrestler_id)) continue
      const f = out.get(e.wrestler_id) ?? { district: null, region: null, state: null }
      const k = level.get(e.tournament_id) as keyof Finish
      if (f[k] == null || p.place < f[k]!) f[k] = p.place
      out.set(e.wrestler_id, f)
    }
  }
  return out
}

/** Off-Season rank at the weight: the wrestler's place on the Off-Season board's list for that weight, as set on the
 *  Offseason Hub's "Public board" tab (Kyle's saved order, then by score) — the cached board, nothing recalculated */
async function offseasonRanks(g: Side, weight: number): Promise<Map<string, { rank: number; score: number }>> {
  const out = new Map<string, { rank: number; score: number }>()
  const board = await loadOffseasonBoard(g)
  if (!board) return out
  const score = new Map(board.entries.map(e => [e.wrestler_id, e.score]))
  ;(board.lists[weight === WHIZ_P4P ? 'overall' : String(weight)] ?? []).forEach((id, i) => out.set(id, { rank: i + 1, score: score.get(id) ?? 0 }))
  return out
}

export type WhizRow = {
  wrestler_id: string; name: string; grade: string | null; school_id: number | null; school: string | null
  whiz: number | null; prev_whiz: number | null; wrr: number; wrr_rank: number
  parts: { postseason: number; tournament: number; match: number }   // the WRR's three parts (Kyle 2026-12-05)
  finish: Finish; offseason: { rank: number; score: number } | null
  // Kyle 2026-12-14: ranked at another weight in the last ranking → which way he moved, and his spots there
  moved?: { from: number; dir: 'up' | 'down'; ranks: { list: string; rank: number }[] } | null
  // teammates rated at this weight who are left off (one wrestler a school at a weight: the highest WRR stays)
  also?: { name: string; wrr: number; duals: number }[]
  // dual bouts this season (set when a teammate shares the weight): 0 while a teammate has some = the backup
  duals?: number
}
export type WhizNotice = { id: number; message: string; created_at: string }
export type WhizBoard = { week: WhizWeek; weight: number; section: string; depth: number; rows: WhizRow[]; saved: boolean; submitted: boolean; source: 'saved' | 'previous week' | 'WRR'; unplaced: number; notices: WhizNotice[] }

async function savedOrder(db: SupabaseClient, g: Side, weekId: number, weight: number, section: string): Promise<Map<string, number>> {
  const { data, error } = await db.from('individual_rankings').select('wrestler_id, manual_rank')
    .eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('stage', stageOf(section)).eq('stage_entity', entityOf(section)).not('manual_rank', 'is', null)
  if (error) throw new Error(`individual_rankings: ${error.message}`)
  return new Map((data ?? []).map(r => [r.wrestler_id as string, r.manual_rank as number]))
}

/** The board: everyone rated at the weight in the section, in Whiz Rank order (saved → previous week → WRR) */
export async function whizBoard(db: SupabaseClient, g: Side, weekId: number, weight: number, section: string): Promise<WhizBoard> {
  const { data: wk, error: wErr } = await db.from('individual_ranking_weeks').select('id, season_id, week_number, week_date, publish_at, ready_at, published_at').eq('id', weekId).eq('gender', g).maybeSingle()
  if (wErr) throw new Error(wErr.message)
  if (!wk) throw new Error('Week not found')
  const week = wk as WhizWeek
  const sections = await schoolSections(db, g)

  const rated: { wrestler_id: string; school_id: number | null; hammer_score: number; postseason_adjusted: number; tournament_score: number; match_score: number }[] = []
  for (let from = 0; ; from += 1000) {
    let q = db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, postseason_adjusted, tournament_score, match_score').eq('season', seasonLabel(week.season_id)).eq('gender', g)
    if (weight !== WHIZ_P4P) q = q.eq('weight_class', String(weight))
    const { data, error } = await q.order('wrestler_id').range(from, from + 999)
    if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
    rated.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  // a logged transfer is their school now (Kyle 2026-11-17: no ratings run needed); a status takes them off
  const moved = await latestTransfers(db, rated.map(r => r.wrestler_id))
  for (const r of rated) { const t = moved.get(r.wrestler_id); if (t && t.season_id <= week.season_id) r.school_id = t.school_id }
  const off = await offBoards(db, rated.map(r => r.wrestler_id), week.season_id)
  const inList = inListOf(section, sections, /^(Region|District) /.test(section) ? await schoolAlignment(db, g, week.season_id) : new Map())
  const pool0 = rated.filter(r => !off.has(r.wrestler_id) && r.school_id != null && inList(r.school_id)).sort((a, b) => b.hammer_score - a.hammer_score)
    .slice(0, weight === WHIZ_P4P ? P4P_POOL : undefined)
  // one wrestler from a school at a weight (Kyle 2026-12-14): the school's highest WRR there stays; a teammate already
  // saved on this week's board stays too (a saved board is never changed from under you). Not on the P4P board.
  const keptSaved = weight === WHIZ_P4P ? new Map<string, number>() : await savedOrder(db, g, weekId, weight, section)
  const left = new Map<number, string[]>()     // school → teammates left off
  // who starts (Kyle 2026-12-14): a dual has one starter a weight, so among teammates at a weight the one with dual
  // bouts this season is the starter and one with none is the backup, whatever the WRR; both with dual bouts (or
  // neither): the higher WRR stays and the row is marked as sharing the weight
  const dualBouts = new Map<string, number>()
  if (weight !== WHIZ_P4P) {
    const n = new Map<number, number>(); for (const r of pool0) n.set(r.school_id!, (n.get(r.school_id!) ?? 0) + 1)
    const shared = pool0.filter(r => (n.get(r.school_id!) ?? 0) > 1).map(r => r.wrestler_id)
    for (let i = 0; i < shared.length; i += 200) {
      const { data } = await db.from('wrestler_match_score_log').select('wrestler_id').eq('season', seasonLabel(week.season_id)).eq('match_source', 'dual_meet').in('wrestler_id', shared.slice(i, i + 200)).limit(20000)
      for (const r of data ?? []) dualBouts.set(r.wrestler_id, (dualBouts.get(r.wrestler_id) ?? 0) + 1)
    }
    for (const id of shared) if (!dualBouts.has(id)) dualBouts.set(id, 0)
    // starters ahead of backups for the pick below (the board itself is put back in WRR order after)
    const starter = (id: string) => (dualBouts.has(id) && !dualBouts.get(id) ? 0 : 1)
    pool0.sort((a, b) => starter(b.wrestler_id) - starter(a.wrestler_id) || b.hammer_score - a.hammer_score)
  }
  const pool = weight === WHIZ_P4P ? pool0 : (() => {
    const has = new Set<number>(pool0.filter(r => keptSaved.has(r.wrestler_id)).map(r => r.school_id!))
    return pool0.filter(r => {
      if (keptSaved.has(r.wrestler_id)) return true
      if (has.has(r.school_id!)) { left.set(r.school_id!, [...(left.get(r.school_id!) ?? []), r.wrestler_id]); return false }
      has.add(r.school_id!); return true
    }).sort((a, b) => b.hammer_score - a.hammer_score)
  })()
  const leftWrr = new Map(pool0.map(r => [r.wrestler_id, Number(r.hammer_score)]))
  // rated at this weight but on no board: no school on the rating row, or a school with no section (Non-Public without its locale section)
  const unplaced = rated.filter(r => !off.has(r.wrestler_id) && (r.school_id == null || !sections.has(r.school_id))).length
  const ids = pool.map(r => r.wrestler_id)
  const leftIds = [...left.values()].flat()

  const [saved, prevWeek, people, schools, finishes, offseason, { data: comp }, notices] = await Promise.all([
    savedOrder(db, g, weekId, weight, section),
    (async () => {
      const { data } = await db.from('individual_ranking_weeks').select('id').eq('season_id', week.season_id).eq('gender', g).eq('week_number', week.week_number - 1).maybeSingle()
      return data ? savedOrder(db, g, data.id, weight, section) : new Map<string, number>()
    })(),
    (async () => {
      const m = new Map<string, { name: string; grade: string | null }>()
      const all = [...ids, ...leftIds]
      for (let i = 0; i < all.length; i += 300) {
        const { data } = await db.from('wrestlers').select('id, first_name, last_name, suffix, grade').in('id', all.slice(i, i + 300))
        for (const w of data ?? []) m.set(w.id, { name: [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '), grade: w.grade })
      }
      return m
    })(),
    (async () => {
      const sIds = [...new Set(pool.map(r => r.school_id!))]
      const { data } = sIds.length ? await db.from('schools').select('id, display_name').in('id', sIds) : { data: [] }
      return new Map((data ?? []).map(s => [s.id as number, s.display_name as string]))
    })(),
    lastSeasonFinishes(db, g, week.season_id, ids),
    offseasonRanks(g, weight),
    db.from('individual_ranking_completion').select('id').eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('stage', stageOf(section)).eq('stage_entity', entityOf(section)).maybeSingle(),
    boardNotices(db, g, weekId, weight, section),
  ])

  // ranked at another weight in the last ranking: which way he moved and his spots there
  const movedFrom = new Map<string, { from: number; ranks: { list: string; rank: number }[] }>()
  if (weight !== WHIZ_P4P) {
    const { data: pw } = await db.from('individual_ranking_weeks').select('id').eq('season_id', week.season_id).eq('gender', g).eq('week_number', week.week_number - 1).maybeSingle()
    if (pw) for (let i = 0; i < ids.length; i += 300) {
      const { data } = await db.from('individual_rankings').select('wrestler_id, weight_class, stage, stage_entity, manual_rank').eq('week_id', pw.id).eq('gender', g).gt('weight_class', WHIZ_P4P).neq('weight_class', weight).not('manual_rank', 'is', null).in('wrestler_id', ids.slice(i, i + 300)).limit(5000)
      for (const r of data ?? []) {
        if (prevWeek.has(r.wrestler_id)) continue   // on this weight's board last week too: not a move
        const m = movedFrom.get(r.wrestler_id) ?? { from: r.weight_class as number, ranks: [] }
        if (m.from === r.weight_class) m.ranks.push({ list: listOf(r.stage as string, r.stage_entity as string), rank: r.manual_rank as number })
        movedFrom.set(r.wrestler_id, m)
      }
    }
  }
  const stageRank = (l: string) => (l === WHIZ_STATE ? 0 : l.startsWith('Region ') ? 2 : l.startsWith('District ') ? 3 : 1)
  const base = saved.size ? saved : prevWeek
  const source: WhizBoard['source'] = saved.size ? 'saved' : prevWeek.size ? 'previous week' : 'WRR'
  const wrrRank = new Map(pool.map((r, i) => [r.wrestler_id, i + 1]))
  const ordered = [...pool].sort((a, b) => {
    const ra = base.get(a.wrestler_id), rb = base.get(b.wrestler_id)
    if (ra != null && rb != null) return ra - rb
    if (ra != null) return -1
    if (rb != null) return 1
    return b.hammer_score - a.hammer_score
  })
  const rows: WhizRow[] = ordered.map((r, i) => ({
    wrestler_id: r.wrestler_id, name: people.get(r.wrestler_id)?.name ?? '—', grade: people.get(r.wrestler_id)?.grade ?? null,
    school_id: r.school_id, school: r.school_id != null ? schools.get(r.school_id) ?? null : null,
    whiz: i < whizDepth(section) ? i + 1 : null, prev_whiz: prevWeek.get(r.wrestler_id) ?? null,
    wrr: Number(r.hammer_score), wrr_rank: wrrRank.get(r.wrestler_id)!,
    parts: { postseason: Number(r.postseason_adjusted), tournament: Number(r.tournament_score), match: Number(r.match_score) },
    finish: finishes.get(r.wrestler_id) ?? { district: null, region: null, state: null },
    offseason: offseason.get(r.wrestler_id) ?? null,
    moved: movedFrom.has(r.wrestler_id) ? { from: movedFrom.get(r.wrestler_id)!.from, dir: weight > movedFrom.get(r.wrestler_id)!.from ? 'up' : 'down', ranks: movedFrom.get(r.wrestler_id)!.ranks.sort((a, b) => stageRank(a.list) - stageRank(b.list)) } : null,
    also: (left.get(r.school_id!) ?? []).map(id => ({ name: people.get(id)?.name ?? '—', wrr: leftWrr.get(id) ?? 0, duals: dualBouts.get(id) ?? 0 })),
    duals: dualBouts.get(r.wrestler_id),
  }))
  return { week, weight, section, depth: whizDepth(section), rows, saved: saved.size > 0, submitted: !!comp, source, unplaced, notices }
}

/** Save the order (top 25, by wrestler id); a submitted or published board can't change */
export async function saveWhizOrder(db: SupabaseClient, g: Side, weekId: number, weight: number, section: string, order: string[]): Promise<void> {
  const ids = [...new Set(order)].slice(0, whizDepth(section))
  const { data: wk } = await db.from('individual_ranking_weeks').select('season_id, published_at').eq('id', weekId).maybeSingle()
  if (!wk) throw new Error('Week not found')
  if (wk.published_at) throw new Error('This week is published')
  if (!whizAllLists(g).includes(section) || !whizLists(g).weights.includes(weight)) throw new Error(`No ${weight} ${section} board`)
  const { data: comp } = await db.from('individual_ranking_completion').select('id').eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('stage', stageOf(section)).eq('stage_entity', entityOf(section)).maybeSingle()
  if (comp) throw new Error('Submitted: reopen it to change the order')
  const { data: ratings } = ids.length ? await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score').eq('season', seasonLabel(wk.season_id)).eq('gender', g).in('wrestler_id', ids) : { data: [] }
  const rating = new Map((ratings ?? []).map(r => [r.wrestler_id as string, r]))
  const { error: dErr } = await db.from('individual_rankings').delete().eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('stage', stageOf(section)).eq('stage_entity', entityOf(section))
  if (dErr) throw new Error(dErr.message)
  if (!ids.length) return
  const { error } = await db.from('individual_rankings').insert(ids.map((id, i) => ({
    week_id: weekId, gender: g, weight_class: weight, stage: stageOf(section), stage_entity: entityOf(section), wrestler_id: id,
    school_id: rating.get(id)?.school_id ?? null, manual_rank: i + 1, hammer_score_snapshot: rating.get(id)?.hammer_score ?? null,
  })))
  if (error) throw new Error(error.message)
}

/** Submit (lock) or reopen a weight/section; the week is ready once every weight/section is submitted */
export async function setSubmitted(db: SupabaseClient, g: Side, weekId: number, weight: number, section: string, on: boolean, by: string): Promise<{ ready: boolean; done: number; total: number }> {
  const { data: wk } = await db.from('individual_ranking_weeks').select('published_at').eq('id', weekId).maybeSingle()
  if (!wk) throw new Error('Week not found')
  if (wk.published_at) throw new Error('This week is published')
  const key = { week_id: weekId, gender: g, weight_class: weight, stage: stageOf(section), stage_entity: entityOf(section) }
  if (on) {
    const saved = await savedOrder(db, g, weekId, weight, section)
    if (!saved.size) throw new Error('Save the order before submitting')
    const { error } = await db.from('individual_ranking_completion').upsert({ ...key, completed_by: by }, { onConflict: 'week_id,gender,weight_class,stage,stage_entity', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
    // submitting again = the board's notices have been dealt with
    await db.from('whiz_rank_notices').delete().eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('section', section)
  } else {
    const { error } = await db.from('individual_ranking_completion').delete().match(key)
    if (error) throw new Error(error.message)
  }
  return weekReadiness(db, g, weekId, by)
}

/** how many of the week's boards are submitted; the week is ready (publishes at its time) once all are */
async function weekReadiness(db: SupabaseClient, g: Side, weekId: number, by: string): Promise<{ ready: boolean; done: number; total: number }> {
  const { data: all } = await db.from('individual_ranking_completion').select('weight_class, stage, stage_entity').eq('week_id', weekId).eq('gender', g).in('stage', WHIZ_STAGES)
  const lists = whizAllLists(g), { weights } = whizLists(g)
  const total = weights.length * lists.length
  const done = new Set((all ?? []).map(c => ({ w: c.weight_class as number, s: listOf(c.stage, c.stage_entity) }))
    .filter(c => weights.includes(c.w) && lists.includes(c.s)).map(c => `${c.w}|${c.s}`)).size
  const ready = done === total
  await db.from('individual_ranking_weeks').update(ready ? { ready_at: new Date().toISOString(), ready_by: by } : { ready_at: null, ready_by: null }).eq('id', weekId)
  return { ready, done, total }
}

/** Submit many boards at once (Kyle 2026-12-05/06: "submit all" for a weight, a list, or a whole level — the regions
 *  and districts are mostly automatic). A board with no saved order is saved in the order it shows (saved → previous
 *  week → WRR, as whizBoard), all computed from one read of the ratings; boards already submitted are left alone.
 *  by.level: 'main' (State + sections), 'regions', 'districts'; by.list: one list; by.weight: one weight. */
export async function submitAll(db: SupabaseClient, g: Side, weekId: number, by: { weight?: number; section?: string; level?: 'main' | 'regions' | 'districts' }, who: string) {
  const L = whizLists(g)
  let lists = by.level === 'regions' ? L.regions : by.level === 'districts' ? L.districts : by.level === 'main' ? L.sections : whizAllLists(g)
  if (by.section) lists = lists.filter(l => l === by.section)
  const weights = by.weight != null ? L.weights.filter(w => w === by.weight) : L.weights
  if (!lists.length || !weights.length) throw new Error('Nothing to submit')
  const { data: wk } = await db.from('individual_ranking_weeks').select('id, season_id, week_number, published_at').eq('id', weekId).eq('gender', g).maybeSingle()
  if (!wk) throw new Error('Week not found')
  if (wk.published_at) throw new Error('This week is published')
  const key = (w: number, l: string) => `${w}|${l}`
  // what's already in: submitted boards; saved orders this week and last
  const done = new Set<string>()
  const { data: comp } = await db.from('individual_ranking_completion').select('weight_class, stage, stage_entity').eq('week_id', weekId).eq('gender', g).in('stage', WHIZ_STAGES)
  for (const c of comp ?? []) done.add(key(c.weight_class, listOf(c.stage, c.stage_entity)))
  const orders = async (wid: number) => {
    const m = new Map<string, { id: string; rank: number }[]>()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('individual_rankings').select('weight_class, stage, stage_entity, wrestler_id, manual_rank').eq('week_id', wid).eq('gender', g).in('stage', WHIZ_STAGES).not('manual_rank', 'is', null).order('id').range(from, from + 999)
      if (error) throw new Error(`individual_rankings: ${error.message}`)
      for (const r of data ?? []) { const k = key(r.weight_class, listOf(r.stage, r.stage_entity)); m.set(k, [...(m.get(k) ?? []), { id: r.wrestler_id, rank: r.manual_rank }]) }
      if (!data || data.length < 1000) break
    }
    return new Map([...m].map(([k, v]) => [k, new Map(v.map(x => [x.id, x.rank]))]))
  }
  const { data: prevWk } = await db.from('individual_ranking_weeks').select('id').eq('season_id', wk.season_id).eq('gender', g).eq('week_number', wk.week_number - 1).maybeSingle()
  const [saved, prev] = await Promise.all([orders(weekId), prevWk ? orders(prevWk.id) : Promise.resolve(new Map<string, Map<string, number>>())])
  // one read of the ratings, as whizBoard sees them (transfers, statuses)
  const rated: { wrestler_id: string; school_id: number | null; hammer_score: number; weight_class: string | null }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('wrestler_hammer_scores').select('wrestler_id, school_id, hammer_score, weight_class').eq('season', seasonLabel(wk.season_id)).eq('gender', g).order('wrestler_id').range(from, from + 999)
    if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
    rated.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  const moved = await latestTransfers(db, rated.map(r => r.wrestler_id))
  for (const r of rated) { const t = moved.get(r.wrestler_id); if (t && t.season_id <= wk.season_id) r.school_id = t.school_id }
  const off = await offBoards(db, rated.map(r => r.wrestler_id), wk.season_id)
  const [sections, align] = await Promise.all([schoolSections(db, g), schoolAlignment(db, g, wk.season_id)])
  const live = rated.filter(r => !off.has(r.wrestler_id) && r.school_id != null).sort((a, b) => b.hammer_score - a.hammer_score)
  const rankRows: Record<string, unknown>[] = [], compRows: Record<string, unknown>[] = []
  let submitted = 0, savedFromStart = 0, already = 0
  for (const l of lists) {
    const inList = inListOf(l, sections, align)
    for (const w of weights) {
      const k = key(w, l)
      if (done.has(k)) { already++; continue }
      const board = { week_id: weekId, gender: g, weight_class: w, stage: stageOf(l), stage_entity: entityOf(l) }
      if (!saved.get(k)?.size) {
        let pool = live.filter(r => inList(r.school_id!) && (w === WHIZ_P4P || r.weight_class === String(w)))
        if (w === WHIZ_P4P) pool = pool.slice(0, P4P_POOL)
        const base = prev.get(k) ?? new Map<string, number>()
        const order = [...pool].sort((a, b) => {
          const ra = base.get(a.wrestler_id), rb = base.get(b.wrestler_id)
          if (ra != null && rb != null) return ra - rb
          if (ra != null) return -1
          if (rb != null) return 1
          return b.hammer_score - a.hammer_score
        }).slice(0, whizDepth(l))
        order.forEach((r, i) => rankRows.push({ ...board, wrestler_id: r.wrestler_id, school_id: r.school_id, manual_rank: i + 1, hammer_score_snapshot: r.hammer_score }))
        savedFromStart++
      }
      compRows.push({ ...board, completed_by: who })
      submitted++
    }
  }
  // a run that overlaps another (a second click while the first is still going) writes the same rows: skip them
  // instead of failing (Kyle 2026-12-06 hit "duplicate key ... individual_rankings_week_id_gender_weight_class_stage_stage_key")
  for (let i = 0; i < rankRows.length; i += 1000) {
    const { error } = await db.from('individual_rankings').upsert(rankRows.slice(i, i + 1000), { onConflict: 'week_id,gender,weight_class,stage,stage_entity,wrestler_id', ignoreDuplicates: true })
    if (error) throw new Error(`individual_rankings: ${error.message}`)
  }
  for (let i = 0; i < compRows.length; i += 1000) {
    const { error } = await db.from('individual_ranking_completion').upsert(compRows.slice(i, i + 1000), { onConflict: 'week_id,gender,weight_class,stage,stage_entity', ignoreDuplicates: true })
    if (error) throw new Error(`individual_ranking_completion: ${error.message}`)
  }
  return { submitted, savedFromStart, already, ...await weekReadiness(db, g, weekId, who) }
}

export type WhizMatch = {
  date: string; opponent_id: string | null; opponent: string; opponent_school: string | null
  opponent_whiz: { rank: number; weight: number; section: string } | null; opponent_wrr: number
  expected: string; actual: string; vs: 'above' | 'below' | 'met'
  // Kyle 2026-12-14: the bout's WRR score (what it added or took away), how many result levels it beat (+) or missed (−)
  // the expected result by, and whether it was won
  score: number; steps: number; won: boolean; event: string | null
}
export type WhizFinish = { tournament: string; place: number; weight: number; date: string }

/** A wrestler's row drop-down: their record for the 7 days before the ranking (Kyle 2026-11-17), up to 3 notable
 *  wins and 3 notable losses from their last 20 rated bouts, and the recent bouts against expectation — the expected
 *  result from the WRR gap before the bout (getExpectedOutcomeRank), the actual result, and whether it beat or fell
 *  short of that. Notable win = beat the strongest opponents (highest WRR before the bout); notable loss = lost when
 *  expected to do better, the furthest below expectation first. Opponent Whiz Rank = this week's (else last week's). */
export async function wrestlerMatches(db: SupabaseClient, g: Side, weekId: number, wrestlerId: string, limit = 10): Promise<{ record: { wins: number; losses: number; from: string; to: string }; notableWins: WhizMatch[]; notableLosses: WhizMatch[]; matches: WhizMatch[]; week: WhizMatch[]; weekScore: number; finishes: WhizFinish[]; rating: { now: number | null; last: number | null; change: number | null } }> {
  const { data: wk } = await db.from('individual_ranking_weeks').select('season_id, week_number, week_date').eq('id', weekId).maybeSingle()
  if (!wk) throw new Error('Week not found')
  // the week: since the last ranking (the day after its date), as the board's grades count it; week 1: the 7 days before
  const { data: prevWk } = await db.from('individual_ranking_weeks').select('id, week_date').eq('season_id', wk.season_id).eq('gender', g).eq('week_number', wk.week_number - 1).maybeSingle()
  const from = prevWk?.week_date ? addDays(prevWk.week_date, 1) : addDays(wk.week_date, -6), to = wk.week_date
  const { data: log, error } = await db.from('wrestler_match_score_log')
    .select('match_date, match_source, source_id, opponent_wrestler_id, pre_match_hammer, opponent_pre_match_hammer, outcome_rank, is_winner, score_earned')
    .eq('wrestler_id', wrestlerId).lte('match_date', to).order('match_date', { ascending: false }).limit(200)
  if (error) throw new Error(`wrestler_match_score_log: ${error.message}`)
  const rows = log ?? []
  const week = rows.filter(r => r.match_date >= from && r.match_date <= to)
  const last20 = rows.slice(0, 20)
  const expectedRank = (me: number, opp: number) => { const d = me - opp; return d >= 0 ? getExpectedOutcomeRank(d) : 33 - getExpectedOutcomeRank(-d) }
  const miss = (r: (typeof rows)[number]) => r.outcome_rank - expectedRank(Number(r.pre_match_hammer), Number(r.opponent_pre_match_hammer))
  const winsBest = last20.filter(r => r.is_winner).sort((a, b) => Number(b.opponent_pre_match_hammer) - Number(a.opponent_pre_match_hammer)).slice(0, 3)
  const lossesWorst = last20.filter(r => !r.is_winner && miss(r) > 0).sort((a, b) => miss(b) - miss(a)).slice(0, 3)
  const recent = rows.slice(0, limit)

  const oppIds = [...new Set([...recent, ...week, ...winsBest, ...lossesWorst].map(r => r.opponent_wrestler_id).filter(Boolean) as string[])]
  const [{ data: opps }, oppSchools, { data: ranks }] = await Promise.all([
    oppIds.length ? db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', oppIds) : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string; suffix: string | null }[] }),
    schoolsOfWrestlers(db, oppIds),
    (async () => {
      const { data: prev } = await db.from('individual_ranking_weeks').select('id').eq('season_id', wk.season_id).eq('gender', g).eq('week_number', wk.week_number - 1).maybeSingle()
      return db.from('individual_rankings').select('week_id, wrestler_id, weight_class, stage_entity, manual_rank')
        .in('week_id', [weekId, prev?.id ?? -1]).eq('gender', g).eq('stage', STAGE).gt('weight_class', WHIZ_P4P).in('wrestler_id', oppIds.length ? oppIds : ['00000000-0000-0000-0000-000000000000'])
    })(),
  ])
  const oppName = new Map((opps ?? []).map(o => [o.id, [o.first_name, o.last_name, o.suffix].filter(Boolean).join(' ')]))
  const oppRank = new Map<string, { rank: number; weight: number; section: string }>()
  for (const r of [...(ranks ?? [])].sort((a, b) => (a.week_id === weekId ? -1 : 1) - (b.week_id === weekId ? -1 : 1))) {
    if (!oppRank.has(r.wrestler_id) && r.manual_rank != null) oppRank.set(r.wrestler_id, { rank: r.manual_rank, weight: r.weight_class, section: r.stage_entity })
  }

  const toMatch = (r: (typeof rows)[number]): WhizMatch => {
    const exp = expectedRank(Number(r.pre_match_hammer), Number(r.opponent_pre_match_hammer))
    return {
      date: r.match_date, opponent_id: r.opponent_wrestler_id, opponent: r.opponent_wrestler_id ? oppName.get(r.opponent_wrestler_id) ?? '—' : 'Unknown',
      opponent_school: r.opponent_wrestler_id ? oppSchools.get(r.opponent_wrestler_id) ?? null : null,
      opponent_whiz: r.opponent_wrestler_id ? oppRank.get(r.opponent_wrestler_id) ?? null : null,
      opponent_wrr: Number(r.opponent_pre_match_hammer),
      expected: OUTCOME_LABELS[exp], actual: OUTCOME_LABELS[r.outcome_rank],
      vs: r.outcome_rank < exp ? 'above' : r.outcome_rank > exp ? 'below' : 'met',
      score: Number(r.score_earned ?? 0), steps: exp - r.outcome_rank, won: !!r.is_winner,
      event: r.match_source === 'tournament_bout' ? eventOf.get(r.source_id) ?? 'Tournament' : r.match_source === 'dual_meet' ? 'Dual' : null,
    }
  }
  // the week's tournaments: each bout's event name, and how the wrestler finished (placements)
  const eventOf = new Map<string, string>()
  const finishes: WhizFinish[] = []
  {
    const tT = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments', bT = g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts'
    const tb = week.filter(r => r.match_source === 'tournament_bout').map(r => r.source_id as string)
    const { data: bs } = tb.length ? await db.from(bT).select('id, in_season_tournament_id').in('id', tb) : { data: [] as { id: string; in_season_tournament_id: string }[] }
    const { data: pl } = await db.from('tournament_placements').select('in_season_tournament_id, place, weight_class').eq('wrestler_id', wrestlerId)
    const tids = [...new Set([...(bs ?? []).map(b => b.in_season_tournament_id), ...(pl ?? []).map(p => p.in_season_tournament_id)].filter(Boolean))] as string[]
    const { data: ts } = tids.length ? await db.from(tT).select('id, name, start_date, end_date').in('id', tids) : { data: [] as { id: string; name: string; start_date: string; end_date: string | null }[] }
    const tn = new Map((ts ?? []).map(t => [t.id, t]))
    for (const b of bs ?? []) { const t = tn.get(b.in_season_tournament_id); if (t) eventOf.set(b.id, t.name) }
    for (const p of pl ?? []) { const t = tn.get(p.in_season_tournament_id); const day = t ? t.end_date ?? t.start_date : null; if (t && day && day >= from && t.start_date <= to) finishes.push({ tournament: t.name, place: p.place, weight: Number(p.weight_class), date: day }) }
  }
  // the rating now against the last ranking: the WRR saved with that ranking; not ranked then: the WRR going into the
  // week's first bout
  const season = `${wk.season_id - 1}-${String(wk.season_id).slice(2)}`
  const [{ data: nowRow }, { data: snaps }] = await Promise.all([
    db.from('wrestler_hammer_scores').select('hammer_score').eq('wrestler_id', wrestlerId).eq('season', season).eq('gender', g).maybeSingle(),
    prevWk ? db.from('individual_rankings').select('hammer_score_snapshot').eq('week_id', prevWk.id).eq('wrestler_id', wrestlerId).not('hammer_score_snapshot', 'is', null).limit(1) : Promise.resolve({ data: [] as { hammer_score_snapshot: number }[] }),
  ])
  const firstOfWeek = [...week].sort((a, b) => a.match_date.localeCompare(b.match_date))[0]
  const now = nowRow ? Number(nowRow.hammer_score) : null
  const last = snaps?.[0] ? Number(snaps[0].hammer_score_snapshot) : firstOfWeek ? Number(firstOfWeek.pre_match_hammer) : now
  const weekAsc = [...week].sort((a, b) => a.match_date.localeCompare(b.match_date))
  return {
    record: { wins: week.filter(r => r.is_winner).length, losses: week.filter(r => !r.is_winner).length, from, to },
    notableWins: winsBest.map(toMatch), notableLosses: lossesWorst.map(toMatch), matches: recent.map(toMatch),
    week: weekAsc.map(toMatch), weekScore: Math.round(weekAsc.reduce((n, r) => n + Number(r.score_earned ?? 0), 0) * 100) / 100, finishes,
    rating: { now, last, change: now != null && last != null ? Math.round((now - last) * 100) / 100 : null },
  }
}

/** Wrestlers off every board this season: status deceased, or out for this season (wrestlers.status) */
export async function offBoards(db: SupabaseClient, ids: string[], seasonId: number): Promise<Set<string>> {
  const out = new Set<string>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from('wrestlers').select('id, status, status_season_id').in('id', ids.slice(i, i + 300)).not('status', 'is', null)
    if (error) { if (/status/.test(error.message)) return out; throw new Error(`wrestlers: ${error.message}`) }   // before the status migration
    for (const w of data ?? []) if (w.status === 'deceased' || (w.status === 'out_for_season' && w.status_season_id === seasonId)) out.add(w.id)
    // held silently this season — not wrestling (src/lib/schoolless.ts; Kyle 2026-12-07: Ella Poalillo "off the new
    // season's rankings"). Her past seasons stay on her profile
    // (a silent wrestler who has wrestled this season counts again by himself)
    for (const x of await silentNow(db as never, seasonId, ids.slice(i, i + 300))) out.add(x)
  }
  return out
}

async function boardNotices(db: SupabaseClient, g: Side, weekId: number, weight: number, section: string): Promise<WhizNotice[]> {
  const { data, error } = await db.from('whiz_rank_notices').select('id, message, created_at').eq('week_id', weekId).eq('gender', g).eq('weight_class', weight).eq('section', section).order('created_at')
  if (error) { if (tableMissing(error)) return []; throw new Error(`whiz_rank_notices: ${error.message}`) }
  return (data ?? []) as WhizNotice[]
}

/** Take a wrestler off the saved boards of every unpublished week this season (Kyle 2026-11-17): a transfer to a
 *  school in another section (newSection), or a status (newSection null). The rest of that board moves up one, a
 *  submitted board reopens (and the week stops being ready), and a notice goes on the board — and, for a transfer,
 *  on the new section's board at the same weight. Published weeks are left as they went out. */
export async function pullFromBoards(db: SupabaseClient, g: Side, seasonId: number, wrestlerId: string, why: string, newSection: string | null): Promise<number> {
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id').eq('season_id', seasonId).eq('gender', g).is('published_at', null)
  const weekIds = (weeks ?? []).map(w => w.id as number)
  if (!weekIds.length) return 0
  const { data: rows, error } = await db.from('individual_rankings').select('id, week_id, weight_class, stage, stage_entity, manual_rank')
    .eq('wrestler_id', wrestlerId).eq('gender', g).in('stage', WHIZ_STAGES).in('week_id', weekIds)
  if (error) throw new Error(`individual_rankings: ${error.message}`)
  let pulled = 0
  for (const r of rows ?? []) {
    if (newSection && (r.stage === 'state' || r.stage_entity === newSection)) continue   // same section, or the State board: only the school name changes
    const board = { week_id: r.week_id, gender: g, weight_class: r.weight_class, stage: r.stage, stage_entity: r.stage_entity }
    const listName = listOf(r.stage, r.stage_entity)
    await db.from('individual_rankings').delete().eq('id', r.id)
    // everyone below moves up one
    const { data: below } = await db.from('individual_rankings').select('id, manual_rank').match(board).gt('manual_rank', r.manual_rank ?? 0).order('manual_rank')
    for (const b of below ?? []) await db.from('individual_rankings').update({ manual_rank: (b.manual_rank as number) - 1 }).eq('id', b.id)
    const { data: comp } = await db.from('individual_ranking_completion').delete().match(board).select('id')
    if ((comp ?? []).length) await db.from('individual_ranking_weeks').update({ ready_at: null, ready_by: null }).eq('id', r.week_id)
    const notices = [{ week_id: r.week_id, gender: g, weight_class: r.weight_class, section: listName, wrestler_id: wrestlerId, message: `Removed from #${r.manual_rank}: ${why}${(comp ?? []).length ? ' — board reopened' : ''}` }]
    if (newSection) notices.push({ week_id: r.week_id, gender: g, weight_class: r.weight_class, section: newSection, wrestler_id: wrestlerId, message: `Transferred in (was #${r.manual_rank} in ${listName}): ${why} — place him` })
    const { error: nErr } = await db.from('whiz_rank_notices').insert(notices)
    if (nErr && !tableMissing(nErr)) throw new Error(`whiz_rank_notices: ${nErr.message}`)
    pulled++
  }
  return pulled
}

/** A wrestler's Whiz Rank for the profile (Kyle 2026-11-19): his highest group ranking in the latest published week
 *  of the season — State over section over region over district — as "1st in State" / "10th in South". 'unranked'
 *  when a week is out and he isn't on it; null when no week has been published yet (the profile shows a dash). */
export async function profileWhizRank(db: SupabaseClient, g: Side, seasonId: number, wrestlerId: string): Promise<{ text: string; weight: number } | 'unranked' | null> {
  const { data: wk, error } = await db.from('individual_ranking_weeks').select('id').eq('season_id', seasonId).eq('gender', g)
    .not('published_at', 'is', null).order('week_number', { ascending: false }).limit(1).maybeSingle()
  if (error || !wk) return null
  const { data: rows } = await db.from('individual_rankings').select('stage, stage_entity, manual_rank, weight_class')
    .eq('week_id', wk.id).eq('gender', g).eq('wrestler_id', wrestlerId).not('manual_rank', 'is', null).lte('manual_rank', WHIZ_TOP).gt('weight_class', WHIZ_P4P)   // a weight ranking, not P4P
  const ORDER = ['state', 'section', 'region', 'district']
  const best = [...(rows ?? [])].sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage) || a.manual_rank - b.manual_rank)[0]
  if (!best) return 'unranked'
  const n = best.manual_rank as number, ord = `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`
  const where = best.stage === 'state' ? 'State' : best.stage === 'region' ? `Region ${best.stage_entity}` : best.stage === 'district' ? `District ${best.stage_entity}` : best.stage_entity
  return { text: `${ord} in ${where}`, weight: best.weight_class as number }
}
