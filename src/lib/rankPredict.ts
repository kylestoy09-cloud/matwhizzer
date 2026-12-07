// Predicting the week's rankings (Kyle 2026-12-07: "analyze how changes are going and start predicting the rankings based
// on what happens on a given week and compare it to how past week's changed the rankings"). Learns from every finished
// week pair of the season (last week's saved order → this week's saved order, on the State and section boards): how many
// spots Kyle moved a wrestler (or team) for each week grade (A–F, src/lib/whizWeekReport.ts gradeOf), plus a green or
// red WRR circle. A board's prediction starts from its opening order and applies the learned moves. Each finished week
// is also predicted from the weeks before it, to show how close the predictions come (average miss in spots).
import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { whizWeekReport } from '@/lib/whizWeekReport'
import { teamWeekReport } from '@/lib/teamWeekReport'
import { WHIZ_SECTIONS, WHIZ_WEIGHTS } from '@/lib/whizRank'

type Side = 'M' | 'F'
export type Model = { pairs: number; byGrade: Record<string, { n: number; move: number }>; circle: { green: number; red: number }; accuracy: { week: number; miss: number }[] }
type Line = { id: string; wrr: number; grade: string | null }

const NONE = '·'   // no bouts this week
const circleOf = (order: Line[], i: number) => (order.slice(0, i).some(x => order[i].wrr > x.wrr) ? 'green' : order.slice(i + 1).some(x => order[i].wrr < x.wrr) ? 'red' : null)

/** the predicted spot of each one on a board: its opening spot moved by what was learned (spots up = smaller number) */
export function predictOrder(order: Line[], m: Model | null): Map<string, number> {
  const score = order.map((o, i) => {
    const g = m?.byGrade[o.grade ?? NONE]?.move ?? 0, c = circleOf(order, i)
    return { id: o.id, at: i + 1 - g - (c === 'green' ? m?.circle.green ?? 0 : c === 'red' ? m?.circle.red ?? 0 : 0), i }
  }).sort((a, b) => a.at - b.at || a.i - b.i)
  return new Map(score.map((s, k) => [s.id, k + 1]))
}

/** learn from moves: each sample is a line's grade, circle and how many spots it rose (negative = fell) */
type Sample = { grade: string; circle: string | null; rose: number }
function fit(samples: Sample[]): Omit<Model, 'accuracy' | 'pairs'> {
  const byGrade: Model['byGrade'] = {}
  for (const s of samples) { const b = byGrade[s.grade] ?? (byGrade[s.grade] = { n: 0, move: 0 }); b.move = (b.move * b.n + s.rose) / (b.n + 1); b.n++ }
  // the circle: what's left after the grade, on average
  const rest = (c: string) => { const xs = samples.filter(s => s.circle === c).map(s => s.rose - (byGrade[s.grade]?.move ?? 0)); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0 }
  return { byGrade, circle: { green: rest('green'), red: rest('red') } }
}

type Board = { week: { id: number; season_id: number; week_number: number; week_date: string }; to: string[]; lines: Line[] }
function samplesOf(b: Board): Sample[] {
  const at = new Map(b.to.map((id, i) => [id, i + 1]))
  return b.lines.flatMap((l, i) => at.has(l.id) ? [{ grade: l.grade ?? NONE, circle: circleOf(b.lines, i), rose: i + 1 - at.get(l.id)! }] : [])
}
function modelFrom(boards: Board[]): Model {
  const weeks = [...new Set(boards.map(b => b.week.week_number))].sort((a, b) => a - b)
  const accuracy: Model['accuracy'] = []
  for (const w of weeks) {
    const before = boards.filter(b => b.week.week_number < w)
    if (!before.length) continue
    const m = { pairs: 0, accuracy: [], ...fit(before.flatMap(samplesOf)) }
    let miss = 0, n = 0
    for (const b of boards.filter(x => x.week.week_number === w)) {
      const p = predictOrder(b.lines, m), at = new Map(b.to.map((id, i) => [id, i + 1]))
      for (const [id, s] of p) if (at.has(id)) { miss += Math.abs(s - at.get(id)!); n++ }
    }
    if (n) accuracy.push({ week: w, miss: Math.round((miss / n) * 10) / 10 })
  }
  return { pairs: weeks.length, accuracy, ...fit(boards.flatMap(samplesOf)) }
}

/** wrestlers: the State and section boards of every finished week pair */
type Wk = { id: number; season_id: number; week_number: number; week_date: string }
const seasonWeeks = async (db: SupabaseClient, g: Side, seasonId: number) => ((await db.from('individual_ranking_weeks').select('id, season_id, week_number, week_date').eq('season_id', seasonId).eq('gender', g).order('week_number')).data ?? []) as Wk[]

/** one finished week pair's wrestler boards (worked out once; a save clears it) */
const wrestlerPair = (g: Side, prev: Wk, cur: Wk) => unstable_cache(async (): Promise<Board[]> => {
  const db = createSupabaseAdmin() as unknown as SupabaseClient
  const out: Board[] = []
  {
    for (const list of ['State', ...WHIZ_SECTIONS[g]]) for (const w of WHIZ_WEIGHTS[g]) {
      const read = async (wid: number) => { const { data } = await db.from('individual_rankings').select('wrestler_id, manual_rank, hammer_score_snapshot').eq('week_id', wid).eq('gender', g).eq('weight_class', w).eq('stage', list === 'State' ? 'state' : 'section').eq('stage_entity', list === 'State' ? 'state' : list).not('manual_rank', 'is', null).order('manual_rank'); return data ?? [] }
      const [a, b] = await Promise.all([read(prev.id), read(cur.id)])
      if (!a.length || !b.length) continue
      const wrr = new Map([...a, ...b].map(r => [r.wrestler_id as string, Number(r.hammer_score_snapshot) || 0]))
      // graded as the live board grades it: against the State board at the weight (last week's saved order)
      const ref = list === 'State' ? undefined : (await db.from('individual_rankings').select('wrestler_id').eq('week_id', prev.id).eq('gender', g).eq('weight_class', w).eq('stage', 'state').eq('stage_entity', 'state').not('manual_rank', 'is', null).order('manual_rank')).data?.map(r => r.wrestler_id as string)
      const rep = await whizWeekReport(db, g, cur, a.map(r => ({ wrestler_id: r.wrestler_id as string, wrr: wrr.get(r.wrestler_id) ?? 0 })), ref?.length ? ref : undefined)
      out.push({ week: cur, to: b.map(r => r.wrestler_id as string), lines: a.map(r => ({ id: r.wrestler_id as string, wrr: wrr.get(r.wrestler_id) ?? 0, grade: rep[r.wrestler_id]?.grade ?? null })) })
    }
  }
  return out
}, ['rank-predict-w', g, String(cur.id)], { revalidate: 86400, tags: ['rank-predict', `rp-w-${g}-${prev.id}`, `rp-w-${g}-${cur.id}`] })()

/** wrestlers: the State and section boards of every finished week pair */
// beforeWeek: learn only from weeks before the one being ranked (code review 2026-12-07: a save of this week mustn't feed
// this week's prediction, or make the next board relearn it)
export async function wrestlerModel(g: Side, seasonId: number, beforeWeek = Infinity): Promise<Model | null> {
  const weeks = (await seasonWeeks(createSupabaseAdmin() as unknown as SupabaseClient, g, seasonId)).filter(w => w.week_number < beforeWeek)
  const boards: Board[] = []
  for (let k = 1; k < weeks.length; k++) boards.push(...await wrestlerPair(g, weeks[k - 1], weeks[k]))
  return boards.length ? modelFrom(boards) : null
}

/** teams: the State and section lists of every finished week pair */
const teamPair = (g: Side, seasonId: number, prev: Wk, cur: Wk) => unstable_cache(async (): Promise<Board[]> => {
  const db = createSupabaseAdmin() as unknown as SupabaseClient
  const out: Board[] = []
  {
    for (const list of ['State', ...WHIZ_SECTIONS[g]]) {
      const read = async (wid: number, l = list) => { const { data } = await db.from('team_ranking_lists').select('school_ids, team_wrr').eq('gender', g).eq('season_id', seasonId).eq('week_id', wid).eq('list', l).maybeSingle(); return data }
      const [a, b] = await Promise.all([read(prev.id), read(cur.id)])
      if (!a?.school_ids?.length || !b?.school_ids?.length) continue
      const ids = (a.school_ids as number[]).map(String), wrr = new Map(Object.entries({ ...((a.team_wrr ?? {}) as Record<string, number>), ...((b.team_wrr ?? {}) as Record<string, number>) }).map(([k2, v]) => [k2, Number(v) || 0]))
      // graded against the State list (last week's saved order), as the live board grades it
      const ref = list === 'State' ? undefined : ((await read(prev.id, 'State'))?.school_ids as number[] | undefined)
      const rep = await teamWeekReport(db, g, cur.id, (a.school_ids as number[]), ref?.length ? ref : undefined)
      out.push({ week: cur, to: (b.school_ids as number[]).map(String), lines: ids.map(id => ({ id, wrr: wrr.get(id) ?? 0, grade: rep[Number(id)]?.grade ?? null })) })
    }
  }
  return out
}, ['rank-predict-t', g, String(cur.id)], { revalidate: 86400, tags: ['rank-predict', `rp-t-${g}-${prev.id}`, `rp-t-${g}-${cur.id}`] })()

/** teams: the State and section lists of every finished week pair */
export async function teamModel(g: Side, seasonId: number, beforeWeek = Infinity): Promise<Model | null> {
  const weeks = (await seasonWeeks(createSupabaseAdmin() as unknown as SupabaseClient, g, seasonId)).filter(w => w.week_number < beforeWeek)
  const boards: Board[] = []
  for (let k = 1; k < weeks.length; k++) boards.push(...await teamPair(g, seasonId, weeks[k - 1], weeks[k]))
  return boards.length ? modelFrom(boards) : null
}
