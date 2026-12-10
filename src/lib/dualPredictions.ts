// Dual predictions (Kyle 2026-12-07: "when we import the results with matchups and scores, three things need to happen").
// For each dual, with what was known going into the meet day:
//   1. our lineups: the Whiz lineup game. From the lightest weight up, the team sending first alternates — the home
//      team sends first at the first weight, the away team at the next, and so on. The sending team puts out its best
//      man left for the weight (its projected starter there, else its best left at the weight, else one moving up from
//      the weight below); the other team matches with whichever of its men left (at the weight, or moving up from the
//      one below) scores best against him. Each bout is projected (src/lib/projection.ts, the active settings) and
//      scored: pin 6, tech 5, major 4, decision 3; nobody left = a 6-point forfeit; a toss-up scores nothing.
//   2. the actual matchups: the bouts that happened, projected and scored the same way (a forfeit is 6, as it happened).
//   3. what happened: read from the dual itself whenever the report is built.
// The records: the dual's winner (team level) and each weight / bout (dual level), for our lineups and for the actual
// matchups, day by day. Frozen once recorded (docs/migrations/20261207_dual_predictions.sql).
// "Going in": a wrestler's rating is the one his next bout on or after the meet day started from (the WRR log), else
// his current one; finishes, shared opponents and past meetings come from his bouts before the meet day only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { project, rankToScore, finishKind, NO_FINISHES, type Finishes, type Projection, type ProjectionParams } from '@/lib/projection'
import { activeProjectionSettings } from '@/lib/projectionTrack'
import { projectLineupsFull, type PoolMan } from '@/lib/matchCardSchedule'
import { profileNameMap } from '@/lib/snapshot/extra'
import { weightGroup } from '@/lib/weightGroups'

type Side = 'M' | 'F'
type HA = 'home' | 'away'
const WEIGHTS: Record<Side, number[]> = { M: [106, 113, 120, 126, 132, 138, 144, 150, 157, 165, 175, 190, 215, 285], F: [100, 107, 114, 120, 126, 132, 138, 145, 152, 165, 185, 235] }
const PTS: Record<string, number> = { pin: 6, tech: 5, major: 4, dec: 3, ot: 3, forfeit: 6 }
const meetsTable = (g: Side) => (g === 'F' ? 'dual_meets_girls' : 'dual_meets')
const boutsTable = (g: Side) => (g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches')
const seasonLabel = (id: number) => `${id - 1}-${String(id).slice(2)}`
const other = (s: HA): HA => (s === 'home' ? 'away' : 'home')

export type Man = { id: string; name: string; wrr: number | null }
export type LineupBout = { weight: number; first: HA; home: Man | null; away: Man | null; winner: HA | 'even' | null; kind: string | null; pts: number }
export type ActualPredBout = { bout_id: string; weight: number; home_id: string | null; away_id: string | null; winner: HA | 'even' | null; kind: string | null; pts: number }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any>
type LogRow = { wrestler_id: string; opponent_wrestler_id: string | null; match_date: string; outcome_rank: number; pre_match_hammer: number }

/** bouts going in: each wrestler's log rows, oldest first, and a projection for any pair on a day */
function inputsMaker(rows: LogRow[], current: Map<string, number | null>, strength: Map<string, number>, seasonStart: string, params: ProjectionParams, g: Side) {
  const by = new Map<string, LogRow[]>()
  for (const r of rows) (by.get(r.wrestler_id) ?? by.set(r.wrestler_id, []).get(r.wrestler_id)!).push(r)
  for (const l of by.values()) l.sort((a, b) => a.match_date.localeCompare(b.match_date))
  const wrrOn = (id: string, d: string) => by.get(id)?.find(r => r.match_date >= d)?.pre_match_hammer ?? current.get(id) ?? null
  const before = (id: string, d: string) => (by.get(id) ?? []).filter(r => r.match_date >= seasonStart && r.match_date < d)
  const finOf = (id: string, d: string): Finishes => {
    const f = { ...NO_FINISHES }
    for (const r of before(id, d)) {
      const k = r.outcome_rank
      if (k <= 16) { f.wins++; if (k <= 12) { if (k % 2) f.pins++; else f.techs++ } else if (k === 13) f.majors++ }
      else { f.losses++; const w = 33 - k; if (w <= 12) { if (w % 2) f.pinned++; else f.teched++ } }
    }
    return f
  }
  const histOf = (id: string, d: string) => {
    const h = new Map<string, number[]>()
    for (const r of before(id, d)) if (r.opponent_wrestler_id) (h.get(r.opponent_wrestler_id) ?? h.set(r.opponent_wrestler_id, []).get(r.opponent_wrestler_id)!).push(rankToScore(r.outcome_rank))
    return h
  }
  const avg = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
  const cache = new Map<string, Projection>()
  /** a's side projected against b's; edge = who gets a dead-even bout (the home side) */
  return (a: string, b: string, d: string, weight: number, edge: 'a' | 'b'): Projection => {
    const k = `${a}|${b}|${d}|${edge}`
    const hit = cache.get(k); if (hit) return hit
    const hA = histOf(a, d), hB = histOf(b, d)
    let common: number | null = null, tot = 0, n = 0
    for (const [opp, sa] of hA) { if (opp === b) continue; const sb = hB.get(opp); if (sb) { tot += avg(sa) - avg(sb); n++ } }
    if (n) common = tot / n
    const met = hA.get(b)
    const pr = project({
      wrrA: wrrOn(a, d), wrrB: wrrOn(b, d), common, meetings: met?.length ? avg(met) : null, finA: finOf(a, d), finB: finOf(b, d),
      strA: strength.get(a) ?? null, strB: strength.get(b) ?? null, edge, weightGroup: weightGroup(g, weight),
    }, params)
    cache.set(k, pr)
    return pr
  }
}

type Lineup = Awaited<ReturnType<typeof projectLineupsFull>> extends Map<number, infer V> ? V : never

/** the lineup game (Kyle 2026-12-07): from the lightest weight up, the team sending first alternates (home first); the
 *  sender puts out its man at the weight (else its best left there, else one moving up from the weight below); the other
 *  side answers with whoever left scores it the most points (a loss counts against). Each bout projected and scored;
 *  rank = the projection's finish rank (how close it is: 16 / 17 are the even middle) */
function playLineups(L: { home: Lineup; away: Lineup }, names: Map<string, string>, projectPair: ReturnType<typeof inputsMaker>, d: string, ladder: number[]) {
  const used = { home: new Set<string>(), away: new Set<string>() }
  const man = (p: PoolMan): Man => ({ id: p.id, name: p.name || names.get(p.id) || '', wrr: p.wrr })
  const left = (s: HA, w: number) => L[s].pool.filter(p => !used[s].has(p.id) && p.weight === w).sort((a, b) => (b.wrr ?? -1) - (a.wrr ?? -1))
  const lineup: (LineupBout & { rank?: number | null })[] = []
  let H = 0, A = 0
  ladder.forEach((w, i) => {
    const first: HA = i % 2 === 0 ? 'home' : 'away', second = other(first)
    const below = i > 0 ? ladder[i - 1] : null
    const starter = L[first].slots.get(w)
    const send = (starter && !used[first].has(starter.id) ? L[first].pool.find(p => p.id === starter.id) : undefined) ?? left(first, w)[0] ?? (below != null ? left(first, below)[0] : undefined)
    const answers = [...left(second, w), ...(below != null ? left(second, below) : [])]
    const st2 = L[second].slots.get(w)
    if (st2 && !used[second].has(st2.id) && !answers.some(a => a.id === st2.id)) { const p = L[second].pool.find(x => x.id === st2.id); if (p) answers.unshift(p) }
    if (!send && !answers.length) { lineup.push({ weight: w, first, home: null, away: null, winner: null, kind: null, pts: 0 }); return }
    if (!send || !answers.length) {
      // one side has nobody: a forfeit to the other
      const has: HA = send ? first : second
      const p = send ?? answers[0]
      used[has].add(p.id)
      lineup.push({ weight: w, first, home: has === 'home' ? man(p) : null, away: has === 'away' ? man(p) : null, winner: has, kind: 'forfeit', pts: 6 })
      if (has === 'home') H += 6; else A += 6
      return
    }
    used[first].add(send.id)
    let best: { p: PoolMan; s: ReturnType<typeof scored>; v: number; rank: number | null } | null = null
    for (const c of answers) {
      const pr = projectPair(c.id, send.id, d, w, second === 'home' ? 'a' : 'b')
      const s = scored(pr, second)
      const v = s.winner === second ? s.pts : s.winner === first ? -s.pts : 0
      if (!best || v > best.v || (v === best.v && c.weight === w && best.p.weight !== w)) best = { p: c, s, v, rank: pr.rank ?? null }
    }
    used[second].add(best!.p.id)
    const hm = first === 'home' ? send : best!.p, aw = first === 'home' ? best!.p : send
    lineup.push({ weight: w, first, home: man(hm), away: man(aw), winner: best!.s.winner, kind: best!.s.kind, pts: best!.s.pts, rank: best!.rank })
    if (best!.s.winner === 'home') H += best!.s.pts; else if (best!.s.winner === 'away') A += best!.s.pts
  })
  return { lineup, home: H, away: A }
}

/** Upcoming duals (the 7 Things Hub's Upcoming Week, Kyle 2026-12-08): each pair's lineup game, as the dual predictions
 *  play it for an imported dual, from the ratings as they stand. Pairs whose team has no roster come back without one. */
export async function predictUpcoming(db: Db, g: Side, seasonId: number, pairs: { key: string; date: string; homeId: number; awayId: number }[]) {
  const settings = await activeProjectionSettings(db, g)
  const out = new Map<string, { lineup: (LineupBout & { rank?: number | null })[]; home: number; away: number } | null>()
  if (!settings || !pairs.length) return out
  const schools = [...new Set(pairs.flatMap(p => [p.homeId, p.awayId]))]
  const lineups = await projectLineupsFull(db as never, g, seasonId, schools)
  const ids = [...new Set([...lineups.values()].flatMap(l => l.pool.map(p => p.id)))]
  const label = seasonLabel(seasonId)
  const rows: LogRow[] = [], current = new Map<string, number | null>(), strength = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150)
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await db.from('wrestler_match_score_log').select('wrestler_id, opponent_wrestler_id, match_date, outcome_rank, pre_match_hammer')
        .eq('gender', g).eq('season', label).in('wrestler_id', chunk).order('id').range(from, from + 999)
      if (e) throw new Error(`wrestler_match_score_log: ${e.message}`)
      rows.push(...((data ?? []) as LogRow[]))
      if (!data || data.length < 1000) break
    }
    const [{ data: hs }, { data: st }] = await Promise.all([
      db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score').eq('gender', g).eq('season', label).in('wrestler_id', chunk),
      db.from('wrestler_strength').select('wrestler_id, strength').eq('gender', g).eq('season', label).in('wrestler_id', chunk),
    ])
    for (const h of hs ?? []) current.set(h.wrestler_id as string, Number(h.hammer_score))
    for (const x of st ?? []) strength.set(x.wrestler_id as string, Number(x.strength))
  }
  const projectPair = inputsMaker(rows, current, strength, `${seasonId - 1}-08-01`, settings.params, g)
  const names = await profileNameMap(db, ids)
  for (const p of pairs) {
    const L = { home: lineups.get(p.homeId), away: lineups.get(p.awayId) }
    out.set(p.key, L.home?.pool.length && L.away?.pool.length ? playLineups(L as { home: Lineup; away: Lineup }, names, projectPair, p.date, WEIGHTS[g]) : null)
  }
  return out
}

/** a projection from `as`'s side, as points to each side */
function scored(pr: Projection, aSide: HA): { winner: HA | 'even'; kind: string | null; pts: number } {
  if (pr.winner === 'even' || pr.rank == null) return { winner: 'even', kind: null, pts: 0 }
  const kind = finishKind(pr.rank)
  return { winner: pr.winner === 'a' ? aSide : other(aSide), kind, pts: PTS[kind] }
}

/** Record the predictions for the duals given (or every dual of the season, then the dates) that don't have one yet */
/** redo (Kyle 2026-12-08: "a button … that re-runs the tool with the updated records"): make every dual of the dates again,
 *  overwriting what was recorded, instead of only the duals with none yet */
export async function recordDualPredictions(db: Db, g: Side, opts: { seasonId: number; dates?: string[]; how?: 'import' | 'rebuild' | 'backfill'; dryRun?: boolean; redo?: boolean }) {
  const settings = await activeProjectionSettings(db, g)
  if (!settings) return { recorded: 0, skipped: 'no active projection settings' }
  const { seasonId } = opts
  let q = db.from(meetsTable(g)).select(g === 'F' ? 'id, meet_date, team1_school_id, team2_school_id, meet_kind' : 'id, meet_date, team1_school_id, team2_school_id').eq('season_id', seasonId)
  if (opts.dates?.length) q = q.in('meet_date', opts.dates)
  const { data: meetsRaw, error } = await q.limit(5000)
  if (error) throw new Error(`${meetsTable(g)}: ${error.message}`)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let meets = ((meetsRaw ?? []) as any[]).filter(m => m.team1_school_id && m.team2_school_id && (m.meet_kind ?? 'dual') === 'dual')
  if (!meets.length) return { recorded: 0 }
  if (!opts.dryRun && !opts.redo) {
    const have = new Set<string>()
    for (let i = 0; i < meets.length; i += 200) {
      const { data, error: e } = await db.from('dual_predictions').select('dual_meet_id').eq('gender', g).in('dual_meet_id', meets.slice(i, i + 200).map(m => m.id))
      if (e) throw new Error(`dual_predictions: ${e.message}`)
      for (const r of data ?? []) have.add(r.dual_meet_id as string)
    }
    meets = meets.filter(m => !have.has(m.id))
    if (!meets.length) return { recorded: 0 }
  }
  // the bouts
  const bouts: { id: string; dual_meet_id: string; weight_class: string; wrestler_a_id: string | null; wrestler_b_id: string | null; school_a_id: number | null; school_b_id: number | null; is_double_forfeit: boolean | null }[] = []
  for (let i = 0; i < meets.length; i += 100) {
    const { data, error: e } = await db.from(boutsTable(g)).select('id, dual_meet_id, weight_class, wrestler_a_id, wrestler_b_id, school_a_id, school_b_id, is_double_forfeit').in('dual_meet_id', meets.slice(i, i + 100).map(m => m.id))
    if (e) throw new Error(`${boutsTable(g)}: ${e.message}`)
    bouts.push(...((data ?? []) as typeof bouts))
  }
  // home: the scheduled dual's home team, else the second team listed
  const side = g === 'F' ? 'girls' : 'boys'
  const dates = [...new Set(meets.map(m => m.meet_date as string))]
  const { data: evs } = await db.from(`${side}_schedule_events`).select('date_start, teams, home_school_id').eq('kind', 'dual').in('date_start', dates).not('home_school_id', 'is', null)
  const homeOf = (m: { meet_date: string; team1_school_id: number; team2_school_id: number }) => {
    const e = (evs ?? []).find(x => x.date_start === m.meet_date && (x.teams as number[]).includes(m.team1_school_id) && (x.teams as number[]).includes(m.team2_school_id))
    return e?.home_school_id === m.team1_school_id ? m.team1_school_id : m.team2_school_id
  }
  // rosters (with each man's weight and rating) for every school
  const schools = [...new Set(meets.flatMap(m => [m.team1_school_id, m.team2_school_id]))] as number[]
  const lineups = await projectLineupsFull(db as never, g, seasonId, schools)
  // every wrestler involved: the log, current ratings, strength
  const ids = [...new Set([...[...lineups.values()].flatMap(l => l.pool.map(p => p.id)), ...bouts.flatMap(b => [b.wrestler_a_id, b.wrestler_b_id]).filter(Boolean) as string[]])]
  const label = seasonLabel(seasonId)
  const rows: LogRow[] = [], current = new Map<string, number | null>(), strength = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150)
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await db.from('wrestler_match_score_log').select('wrestler_id, opponent_wrestler_id, match_date, outcome_rank, pre_match_hammer')
        .eq('gender', g).eq('season', label).in('wrestler_id', chunk).order('id').range(from, from + 999)
      if (e) throw new Error(`wrestler_match_score_log: ${e.message}`)
      rows.push(...((data ?? []) as LogRow[]))
      if (!data || data.length < 1000) break
    }
    const [{ data: hs }, { data: st }] = await Promise.all([
      db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score').eq('gender', g).eq('season', label).in('wrestler_id', chunk),
      db.from('wrestler_strength').select('wrestler_id, strength').eq('gender', g).eq('season', label).in('wrestler_id', chunk),
    ])
    for (const h of hs ?? []) current.set(h.wrestler_id as string, Number(h.hammer_score))
    for (const s of st ?? []) strength.set(s.wrestler_id as string, Number(s.strength))
  }
  const projectPair = inputsMaker(rows, current, strength, `${seasonId - 1}-08-01`, settings.params, g)
  const names = await profileNameMap(db, ids)
  const ladder = WEIGHTS[g]

  const out: Record<string, unknown>[] = []
  for (const m of meets) {
    const d = m.meet_date as string
    const homeId = homeOf(m), awayId = homeId === m.team1_school_id ? m.team2_school_id : m.team1_school_id
    const row: Record<string, unknown> = { gender: g, season_id: seasonId, dual_meet_id: m.id, match_date: d, home_school_id: homeId, away_school_id: awayId, settings_id: settings.id, recorded_how: opts.how ?? 'import', recorded_at: new Date().toISOString() }
    // 1. our lineups
    const L = { home: lineups.get(homeId), away: lineups.get(awayId) }
    if (!L.home?.pool.length || !L.away?.pool.length) {
      row.lineup_note = `${!L.home?.pool.length ? 'home' : 'away'} team has no roster`
    } else {
      const g1 = playLineups(L as { home: Lineup; away: Lineup }, names, projectPair, d, ladder)
      Object.assign(row, { lineup: g1.lineup, lineup_home: g1.home, lineup_away: g1.away })
    }
    // 2. the actual matchups
    const mine = bouts.filter(b => b.dual_meet_id === m.id)
    const preds: ActualPredBout[] = []
    let PH = 0, PA = 0
    for (const b of mine) {
      const aHome = b.school_a_id === homeId || (b.school_a_id == null && b.school_b_id !== homeId)
      const homeW = aHome ? b.wrestler_a_id : b.wrestler_b_id, awayW = aHome ? b.wrestler_b_id : b.wrestler_a_id
      const w = Number(b.weight_class)
      let s: { winner: HA | 'even' | null; kind: string | null; pts: number }
      if (b.is_double_forfeit || (!homeW && !awayW)) s = { winner: null, kind: null, pts: 0 }
      else if (!homeW || !awayW) s = { winner: homeW ? 'home' : 'away', kind: 'forfeit', pts: 6 }
      else s = scored(projectPair(homeW, awayW, d, w, 'a'), 'home')
      preds.push({ bout_id: b.id, weight: w, home_id: homeW, away_id: awayW, ...s })
      if (s.winner === 'home') PH += s.pts; else if (s.winner === 'away') PA += s.pts
    }
    Object.assign(row, { actual_pred: preds, actual_pred_home: PH, actual_pred_away: PA })
    out.push(row)
  }
  if (opts.dryRun) return { recorded: 0, rows: out }
  for (let i = 0; i < out.length; i += 200) {
    const { error: e } = await db.from('dual_predictions').upsert(out.slice(i, i + 200), { onConflict: 'gender,dual_meet_id', ignoreDuplicates: !opts.redo })
    if (e) throw new Error(`INSERT dual_predictions: ${e.message}`)
  }
  return { recorded: out.length }
}

// ── the report ────────────────────────────────────────────────────────────────────────────────────────────────────

export type Rec = { right: number; wrong: number; tossUps: number }
export type DayTotals = { date: string; duals: number; lineupDuals: Rec; actualDuals: Rec; lineupBouts: Rec; actualBouts: Rec }
export type DualWeight = {
  weight: number
  lineup: { home: string | null; away: string | null; first: HA; pick: HA | 'even' | null; kind: string | null } | null
  actual: { home: string | null; away: string | null; pick: HA | 'even' | null; kind: string | null; result: string | null; won: HA | null } | null
}
export type DualRow = {
  id: string; date: string; home: string; away: string
  lineup: { home: number; away: number } | null; lineupNote: string | null
  actualPred: { home: number; away: number }; actual: { home: number | null; away: number | null }
  weights: DualWeight[]
}

const blank = (): Rec => ({ right: 0, wrong: 0, tossUps: 0 })
const tally = (r: Rec, pick: HA | 'even' | 'tie' | null, won: HA | 'tie' | null) => {
  if (won == null || won === 'tie' || pick == null) return
  if (pick === 'even' || pick === 'tie') r.tossUps++
  else if (pick === won) r.right++
  else r.wrong++
}
const teamPick = (h: number, a: number): HA | 'tie' => (h > a ? 'home' : a > h ? 'away' : 'tie')

/** The day totals for a season (every day with a prediction) and, for one day, each dual in full */
export async function dualPredictionReport(db: Db, g: Side, seasonId: number, day?: string): Promise<{ days: DayTotals[]; duals: DualRow[] }> {
  const preds: Record<string, unknown>[] = []
  for (let from = 0; ; from += 1000) {
    let q = db.from('dual_predictions').select('*').eq('gender', g).eq('season_id', seasonId)
    if (day) q = q.eq('match_date', day)
    const { data, error } = await q.order('id').range(from, from + 999)
    if (error) throw new Error(`dual_predictions: ${error.message}`)
    preds.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  if (!preds.length) return { days: [], duals: [] }
  const meetIds = preds.map(p => p.dual_meet_id as string)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const meets = new Map<string, any>(), bouts = new Map<string, any[]>()
  for (let i = 0; i < meetIds.length; i += 200) {
    const chunk = meetIds.slice(i, i + 200)
    const [{ data: ms }, { data: bs }] = await Promise.all([
      db.from(meetsTable(g)).select('id, team1_school_id, team2_school_id, team1_score, team2_score').in('id', chunk),
      db.from(boutsTable(g)).select('id, dual_meet_id, weight_class, wrestler_a_id, wrestler_b_id, school_a_id, school_b_id, winner_id, result_type, is_double_forfeit').in('dual_meet_id', chunk),
    ])
    for (const m of ms ?? []) meets.set(m.id, m)
    for (const b of bs ?? []) (bouts.get(b.dual_meet_id) ?? bouts.set(b.dual_meet_id, []).get(b.dual_meet_id)!).push(b)
  }
  const dayMap = new Map<string, DayTotals>()
  const duals: DualRow[] = []
  const nameIds = new Set<string>(), schoolIds = new Set<number>()
  for (const p of preds) {
    const m = meets.get(p.dual_meet_id as string)
    if (!m) continue   // the dual was removed
    const homeId = p.home_school_id as number
    const hs = m.team1_school_id === homeId ? m.team1_score : m.team2_score, as = m.team1_school_id === homeId ? m.team2_score : m.team1_score
    const won: HA | 'tie' | null = hs == null || as == null ? null : teamPick(Number(hs), Number(as))
    const date = p.match_date as string
    const t = dayMap.get(date) ?? dayMap.set(date, { date, duals: 0, lineupDuals: blank(), actualDuals: blank(), lineupBouts: blank(), actualBouts: blank() }).get(date)!
    t.duals++
    if (p.lineup_home != null) tally(t.lineupDuals, teamPick(Number(p.lineup_home), Number(p.lineup_away)), won)
    tally(t.actualDuals, teamPick(Number(p.actual_pred_home), Number(p.actual_pred_away)), won)
    // each weight: who won it (home / away), from the bout at that weight
    const wonAt = new Map<number, { won: HA | null; b: Record<string, unknown> }>()
    for (const b of bouts.get(m.id) ?? []) {
      const winnerHome = b.winner_id ? (b.winner_id === b.wrestler_a_id ? b.school_a_id : b.school_b_id) === homeId : null
      wonAt.set(Number(b.weight_class), { won: b.is_double_forfeit || winnerHome == null ? null : winnerHome ? 'home' : 'away', b })
    }
    const lineup = (p.lineup as LineupBout[] | null) ?? null
    for (const lb of lineup ?? []) tally(t.lineupBouts, lb.winner, wonAt.get(lb.weight)?.won ?? null)
    const ap = (p.actual_pred as ActualPredBout[]) ?? []
    // contested bouts only: a forfeit was known before it was "projected"
    for (const x of ap) if (x.kind !== 'forfeit') tally(t.actualBouts, x.winner, wonAt.get(x.weight)?.won ?? null)
    if (day) {
      const weights: DualWeight[] = WEIGHTS[g].map(w => {
        const lb = lineup?.find(x => x.weight === w)
        const a = ap.find(x => x.weight === w), at = wonAt.get(w)
        for (const id of [lb?.home?.id, lb?.away?.id, a?.home_id, a?.away_id]) if (id) nameIds.add(id)
        return {
          weight: w,
          lineup: lb ? { home: lb.home?.id ?? null, away: lb.away?.id ?? null, first: lb.first, pick: lb.winner, kind: lb.kind } : null,
          actual: a || at ? { home: a?.home_id ?? null, away: a?.away_id ?? null, pick: a?.winner ?? null, kind: a?.kind ?? null, result: (at?.b.result_type as string | null) ?? null, won: at?.won ?? null } : null,
        }
      })
      schoolIds.add(homeId); schoolIds.add(p.away_school_id as number)
      duals.push({
        id: m.id, date, home: String(homeId), away: String(p.away_school_id),
        lineup: p.lineup_home != null ? { home: Number(p.lineup_home), away: Number(p.lineup_away) } : null, lineupNote: (p.lineup_note as string | null) ?? null,
        actualPred: { home: Number(p.actual_pred_home), away: Number(p.actual_pred_away) }, actual: { home: hs == null ? null : Number(hs), away: as == null ? null : Number(as) }, weights,
      })
    }
  }
  if (day && duals.length) {
    // names: profiles and schools (never as imported)
    const [nm, { data: sch }] = await Promise.all([profileNameMap(db, nameIds), db.from('schools').select('id, display_name').in('id', [...schoolIds])])
    const sn = new Map((sch ?? []).map(s => [String(s.id), s.display_name as string]))
    for (const d of duals) {
      d.home = sn.get(d.home) ?? 'TBD'; d.away = sn.get(d.away) ?? 'TBD'
      for (const w of d.weights) for (const k of ['lineup', 'actual'] as const) { const x = w[k]; if (x) { x.home = x.home ? nm.get(x.home) ?? 'TBD' : null; x.away = x.away ? nm.get(x.away) ?? 'TBD' : null } }
    }
    duals.sort((a, b) => a.home.localeCompare(b.home))
  }
  return { days: [...dayMap.values()].sort((a, b) => b.date.localeCompare(a.date)), duals }
}
