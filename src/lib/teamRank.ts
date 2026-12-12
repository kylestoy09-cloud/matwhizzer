// Team rankings (Kyle 2026-12-05): "rankings is driven off of team wrestler quality which is based on team wrr ... sorted
// by state, section, group". Team WRR = "the average of the top 14 wrestlers on the team", one per weight (Kyle
// 2026-12-05: schools list everyone at one weight; option 2): the strongest lineup from the roster where each wrestler
// fills his rating's weight or the next one up, one wrestler per weight, added up and divided by 14 (an empty weight
// counts 0). The weight is the rating's (this season's bouts, else projected, else last season's), never the Track one.
// Roster: the season's confirmed Track roster, or last season's rolled over with the transfers (src/lib/rolledRoster.ts).
// Lists (boys): State; North I, North II, Central, South (a Non-Public school by its locale section, as Whiz Rank);
// Group 1–5 statewide (public schools); Non-Public A, Non-Public B. 25 each. Each list starts from Kyle's saved order,
// else the previous week's saved order, else team WRR; one set per ranking week (week 1 = the preseason edition);
// storage team_ranking_lists.
import type { SupabaseClient } from '@supabase/supabase-js'
import { seasonRosters } from '@/lib/rolledRoster'
import { schoolSections, WHIZ_SECTIONS, type Side } from '@/lib/whizRank'
import { getWorkingSeason } from '@/lib/season-context'
import type { createSupabaseAdmin } from '@/lib/supabase/service'
import { WEIGHT_ORDER_BOYS, WEIGHT_ORDER_GIRLS } from '@/lib/hammerScore'
import { project, finishKind, NO_FINISHES, withDefaults, type ProjectionParams } from '@/lib/projection'
import { activeProjectionSettings } from '@/lib/projectionTrack'

export const TEAM_TOP = 25
// the State list ranks deeper (Kyle 2026-12-07: boys 100, girls 75), so every list can judge "ahead / behind" against
// one State order once WRR order stops meaning much; the public lists still show the top 25
export const teamDepth = (g: Side, list: string) => (list === 'State' ? (g === 'M' ? 100 : 75) : TEAM_TOP)
export const TEAM_LINEUP = 14
/** a full lineup: one per weight — boys 14, girls 12 (Kyle 2026-12-11: "dividing by 14 is wrong") */
export const teamLineup = (g: Side) => (g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS).length
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`

export function teamLists(g: Side): string[] {
  if (g === 'F') return ['State', ...WHIZ_SECTIONS.F]
  return ['State', ...WHIZ_SECTIONS.M, 'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Non-Public A', 'Non-Public B']
}

export type TeamRow = {
  school_id: number; school: string; section: string | null; group: string | null
  team_wrr: number; rated: number; top: { wrestler_id: string; name: string; wrr: number; weight: string | null; slot: number }[]
  // the dual test (Kyle 2026-12-11, "option 2"): this lineup against every other ranked team's, each bout projected
  dual: DualTest
  rank: number | null; prev_rank: number | null; wrr_rank: number; dual_rank: number
}
export type DualTest = { w: number; l: number; t: number; pct: number; margin: number }
export type TeamPeriod = { week_id: number; label: string; saved: string[] }

/** Each ranking week; `saved` = the lists saved for it */
export async function teamPeriods(db: SupabaseClient, g: Side): Promise<{ seasonId: number; periods: TeamPeriod[]; tableMissing: boolean }> {
  const season = await getWorkingSeason(g)
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number, week_date').eq('season_id', season.id).eq('gender', g).order('week_number')
  const { data: saved, error } = await db.from('team_ranking_lists').select('week_id, list').eq('gender', g).eq('season_id', season.id)
  const by = new Map<number, string[]>()
  for (const r of saved ?? []) by.set(r.week_id, [...(by.get(r.week_id) ?? []), r.list])
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return {
    seasonId: season.id, tableMissing: !!error && /team_ranking_lists/.test(error.message),
    // Kyle 2026-12-05: "week 1 will be the preseason edition" — no separate preseason list
    periods: (weeks ?? []).map(w => ({ week_id: w.id as number, label: `Wk ${w.week_number} · ${fmt(w.week_date as string)}${w.week_number === 1 ? ' (preseason)' : ''}`, saved: by.get(w.id as number) ?? [] })),
  }
}

/** Every NJ school's team WRR this season (with its top 14) */
/** girls team rankings: the fewest wrestlers a team needs (Kyle 2026-12-07) */
export const GIRLS_MIN_TEAM = 10

async function allTeams(db: SupabaseClient, g: Side, seasonId: number) {
  const [rosters, sections, { data: schools }] = await Promise.all([
    seasonRosters(g, seasonId, null, db as ReturnType<typeof createSupabaseAdmin>),
    schoolSections(db, g),
    db.from('schools').select('id, display_name, section, classification').eq('is_nj', true),
  ])
  const ids = [...new Set([...rosters.values()].flatMap(r => [...r.wrestlers]))]
  const wrr = new Map<string, { v: number; weight: string | null }>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score, weight_class').eq('season', seasonLabel(seasonId)).eq('gender', g).in('wrestler_id', ids.slice(i, i + 300))
    if (error) throw new Error(`wrestler_hammer_scores: ${error.message}`)
    for (const r of data ?? []) wrr.set(r.wrestler_id as string, { v: Number(r.hammer_score) || 0, weight: r.weight_class as string | null })
  }
  const names = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', ids.slice(i, i + 300))
    for (const w of data ?? []) names.set(w.id as string, [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '))
  }
  // girls (Kyle 2026-12-07): only teams with at least 10 wrestlers — "assumed wrestlers, posted rosters whatever" — to
  // leave out schools that most likely won't qualify for the dual season. Size = the roster we count (confirmed, or
  // rolled over, with the schoolless counted) plus the confirmed roster's newcomers not yet tied to a profile
  const newcomers = new Map<number, number>()
  if (g === 'F') {
    for (let f = 0; ; f += 1000) {
      const { data, error } = await db.from('girls_season_rosters').select('school_id').eq('season_id', seasonId).eq('status', 'confirmed').is('wrestler_id', null).order('id').range(f, f + 999)
      if (error) throw new Error(`girls_season_rosters: ${error.message}`)
      for (const r of data ?? []) newcomers.set(r.school_id as number, (newcomers.get(r.school_id as number) ?? 0) + 1)
      if ((data ?? []).length < 1000) break
    }
  }
  const out: (Omit<TeamRow, 'rank' | 'prev_rank' | 'wrr_rank' | 'dual' | 'dual_rank'> & { bench: number[] })[] = []
  for (const s of schools ?? []) {
    const r = rosters.get(s.id as number)
    if (!r) continue
    if (g === 'F' && r.wrestlers.size + (r.source === 'roster' ? newcomers.get(s.id as number) ?? 0 : 0) < GIRLS_MIN_TEAM) continue
    const top = bestLineup(g, [...r.wrestlers].filter(w => wrr.has(w)).map(w => ({ wrestler_id: w, name: names.get(w) ?? '—', wrr: wrr.get(w)!.v, weight: wrr.get(w)!.weight })))
    const np = s.section === 'Non-Public'
    out.push({
      school_id: s.id as number, school: s.display_name as string, section: sections.get(s.id as number) ?? null,
      group: s.classification ? (np ? `Non-Public ${s.classification}` : `Group ${s.classification}`) : null,
      team_wrr: Math.round(top.reduce((a, t) => a + t.wrr, 0) / teamLineup(g) * 100) / 100, rated: top.length, top,
      // girls (Kyle 2026-12-11: a team with girls on its roster doesn't forfeit): everyone left off the lineup — rated
      // girls whose weight is taken, girls with no rating yet (0) — fills the empty weights in the dual test
      bench: g === 'F' ? [
        ...[...r.wrestlers].filter(w => !top.some(t => t.wrestler_id === w)).map(w => wrr.get(w)?.v ?? 0),
        ...Array<number>(r.source === 'roster' ? newcomers.get(s.id as number) ?? 0 : 0).fill(0),
      ].sort((a, b) => b - a) : [],
    })
  }
  const dual = dualTests(g, out, (await activeProjectionSettings(db, g))?.params ?? withDefaults(null))
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return out.map(({ bench: _b, ...t }) => ({ ...t, dual: dual.get(t.school_id)! }))
}

/** The dual test (Kyle 2026-12-11: team rankings "option 2" — a team of six good wrestlers should beat a team of two
 *  stars and empty weights). Every ranked team's best lineup wrestles every other's: each weight's bout is projected from
 *  the two ratings (src/lib/projection.ts, the active settings, WRR only) and scored like a dual — pin 6, tech 5,
 *  major 4, decision / OT 3, a toss-up nothing; an empty weight is a 6-point forfeit (both empty: nothing). Each team's
 *  record against the field, and its average margin. */
const BOUT_PTS: Record<string, number> = { pin: 6, tech: 5, major: 4, dec: 3, ot: 3 }
export function dualTests(g: Side, teams: { school_id: number; top: { wrr: number; slot: number }[]; bench?: number[] }[], params: ProjectionParams) {
  const ladder = g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS
  // the bench (girls) fills the empty weights, lightest first, the best of it first: a girl with no rating wrestles
  // at 0 — she loses to a rated girl, and two of them are a toss-up — instead of a 6-point forfeit
  const lineups = teams.map(t => {
    const l: (number | null)[] = ladder.map(w => t.top.find(x => x.slot === w)?.wrr ?? null)
    const bench = [...(t.bench ?? [])]
    for (let k = 0; k < l.length && bench.length; k++) if (l[k] == null) l[k] = bench.shift()!
    return l
  })
  // one bout's points from the first wrestler's side (+ his team's, − the other's); the same pair always projects the same
  const memo = new Map<string, number>()
  const bout = (a: number | null, b: number | null) => {
    if (a == null && b == null) return 0
    if (a == null) return -6
    if (b == null) return 6
    const k = `${a}|${b}`
    let v = memo.get(k)
    if (v == null) {
      const p = project({ wrrA: a, wrrB: b, common: null, meetings: null, finA: NO_FINISHES, finB: NO_FINISHES }, params)
      v = p.winner === 'even' || p.rank == null ? 0 : (p.winner === 'a' ? 1 : -1) * (BOUT_PTS[finishKind(p.rank)] ?? 3)
      memo.set(k, v)
    }
    return v
  }
  const rec = teams.map(() => ({ w: 0, l: 0, t: 0, sum: 0 }))
  for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
    let m = 0
    for (let k = 0; k < ladder.length; k++) m += bout(lineups[i][k], lineups[j][k])
    rec[i].sum += m; rec[j].sum -= m
    if (m > 0) { rec[i].w++; rec[j].l++ } else if (m < 0) { rec[i].l++; rec[j].w++ } else { rec[i].t++; rec[j].t++ }
  }
  const n = Math.max(1, teams.length - 1)
  return new Map(teams.map((t, i) => [t.school_id, {
    w: rec[i].w, l: rec[i].l, t: rec[i].t,
    pct: Math.round((rec[i].w + rec[i].t / 2) / n * 1000) / 1000, margin: Math.round(rec[i].sum / n * 10) / 10,
  }]))
}
/** the order a list starts from: the dual test (record, then margin), then team WRR */
const byDual = (a: { dual: DualTest; team_wrr: number }, b: { dual: DualTest; team_wrr: number }) =>
  b.dual.pct - a.dual.pct || b.dual.margin - a.dual.margin || b.team_wrr - a.team_wrr

/** The strongest lineup: one wrestler per weight, each at his weight or the next one up (an empty weight counts 0).
 *  Weights in order; at each weight the choice is the wrestler moving up from the weight below (the best one left
 *  there), this weight's best, or nobody — whoever isn't used at his own weight can only move up one. A small DP over
 *  that carry gives the best total. A move up costs 1 point in the choice (Kyle 2026-12-05: Akers at 157, not pushed to
 *  165 for a 0.0 teammate), so wrestlers stay at their own weight unless moving gains more; the total counts real WRR. */
export function bestLineup(g: Side, ws: { wrestler_id: string; name: string; wrr: number; weight: string | null }[]) {
  type W = (typeof ws)[number]
  const ladder = g === 'F' ? WEIGHT_ORDER_GIRLS : WEIGHT_ORDER_BOYS
  const at = ladder.map(w => ws.filter(x => x.weight === String(w)).sort((a, b) => b.wrr - a.wrr))
  // state: the wrestler carried up into this weight (or none) → the best total so far and the picks
  const MOVE_COST = 1
  let states = new Map<string, { carry: W | null; total: number; picks: { w: W; slot: number }[] }>([['', { carry: null, total: 0, picks: [] }]])
  ladder.forEach((slot, i) => {
    const own = at[i], next = new Map<string, { carry: W | null; total: number; picks: { w: W; slot: number }[] }>()
    const put = (carry: W | null, total: number, picks: { w: W; slot: number }[]) => {
      const k = carry?.wrestler_id ?? '', cur = next.get(k)
      if (!cur || total > cur.total) next.set(k, { carry, total, picks })
    }
    for (const st of states.values()) {
      if (st.carry && st.carry.wrr > 0) put(own[0] ?? null, st.total + st.carry.wrr - MOVE_COST, [...st.picks, { w: st.carry, slot }])   // the one moving up
      if (own[0] && own[0].wrr > 0) put(own[1] ?? null, st.total + own[0].wrr, [...st.picks, { w: own[0], slot }])          // this weight's best
      put(own[0] ?? null, st.total, st.picks)                                                                                // nobody
    }
    states = next
  })
  const best = [...states.values()].sort((a, b) => b.total - a.total)[0]
  return best.picks.map(p => ({ ...p.w, slot: p.slot }))
}

async function savedOrder(db: SupabaseClient, g: Side, seasonId: number, weekId: number, list: string): Promise<number[] | null> {
  const { data } = await db.from('team_ranking_lists').select('school_ids').eq('gender', g).eq('season_id', seasonId).eq('week_id', weekId).eq('list', list).maybeSingle()
  return (data?.school_ids as number[] | undefined) ?? null
}

/** The week before this one (week 1, the preseason edition, has none) */
async function previousPeriod(db: SupabaseClient, g: Side, seasonId: number, weekId: number): Promise<number | null> {
  const { data: weeks } = await db.from('individual_ranking_weeks').select('id, week_number').eq('season_id', seasonId).eq('gender', g).order('week_number')
  const i = (weeks ?? []).findIndex(w => w.id === weekId)
  return i <= 0 ? null : (weeks![i - 1].id as number)
}

export async function teamBoard(db: SupabaseClient, g: Side, weekId: number, list: string) {
  const season = await getWorkingSeason(g)
  const teams = (await allTeams(db, g, season.id)).filter(t => list === 'State' || t.section === list || t.group === list)
    .sort((a, b) => b.team_wrr - a.team_wrr)
  const dualRank = new Map([...teams].sort(byDual).map((t, i) => [t.school_id, i + 1]))
  const prevId = await previousPeriod(db, g, season.id, weekId)
  const [saved, prev] = await Promise.all([savedOrder(db, g, season.id, weekId, list), prevId == null ? null : savedOrder(db, g, season.id, prevId, list)])
  const base = saved ?? prev
  const pos = new Map((base ?? []).map((id, i) => [id, i]))
  const prevPos = new Map((prev ?? []).map((id, i) => [id, i + 1]))
  const wrrRank = new Map(teams.map((t, i) => [t.school_id, i + 1]))
  const ordered = [...teams].sort((a, b) => {
    const pa = pos.get(a.school_id), pb = pos.get(b.school_id)
    if (pa != null && pb != null) return pa - pb
    if (pa != null) return -1
    if (pb != null) return 1
    return byDual(a, b)
  })
  const depth = teamDepth(g, list)
  const rows: TeamRow[] = ordered.map((t, i) => ({ ...t, rank: i < depth ? i + 1 : null, prev_rank: prevPos.get(t.school_id) ?? null, wrr_rank: wrrRank.get(t.school_id)!, dual_rank: dualRank.get(t.school_id)! }))
  return { list, depth, week_id: weekId, rows, source: saved ? 'saved' : prev ? 'previous week' : 'team WRR', saved: !!saved }
}

export async function saveTeamList(db: SupabaseClient, g: Side, weekId: number, list: string, order: number[], who: string | null) {
  if (!teamLists(g).includes(list)) throw new Error(`Unknown list ${list}`)
  const season = await getWorkingSeason(g)
  const ids = [...new Set(order.map(Number))].filter(Number.isFinite).slice(0, teamDepth(g, list))
  const teams = new Map((await allTeams(db, g, season.id)).map(t => [t.school_id, t.team_wrr]))
  const { error } = await db.from('team_ranking_lists').upsert({
    gender: g, season_id: season.id, week_id: weekId, list, school_ids: ids,
    team_wrr: Object.fromEntries(ids.map(id => [id, teams.get(id) ?? null])), saved_by: who, saved_at: new Date().toISOString(),
  }, { onConflict: 'gender,season_id,week_id,list' })
  if (error) throw new Error(/team_ranking_lists/.test(error.message) ? 'Run docs/migrations/20261205_team_ranking_lists.sql first' : error.message)
  return { saved: ids.length }
}
