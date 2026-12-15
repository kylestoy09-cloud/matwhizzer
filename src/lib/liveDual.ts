// Live dual scoring (match card Part 2, Kyle 2026-12-02/03). An admin scores a match card's dual live; everyone sees it
// as it happens; finalizing writes the official dual (dual_meets(_girls) + its bouts) marked live_scored, which a later
// TrackWrestling import never overwrites (it only records where it differs). One scorer at a time: a scorer seen in the
// last 2 minutes holds the dual; anyone else may take it over (on purpose, with a button). Server key only.
// docs/migrations/20261204_live_dual_scoring.sql
import { type ScoreMode, SCORE_MODES } from '@/lib/scoreModes'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { scheduledCard } from '@/lib/matchCardSchedule'
import { recordDualPredictions } from '@/lib/dualPredictions'
import { deductionLabel, type Deduction, type DeductionInput } from '@/lib/deductionTypes'

type Db = ReturnType<typeof createSupabaseAdmin>
export const HOLD_MS = 2 * 60 * 1000   // a scorer seen this recently still holds the dual
// team points: NJSIAA dual scoring
export const POINTS: Record<string, number> = { FALL: 6, FORFEIT: 6, INJ: 6, DQ: 6, TF: 5, MD: 4, DEC: 3, DFF: 0 }
// the result as dual_meet_matches spells it
const DB_TYPE: Record<string, string> = { FALL: 'Fall', FORFEIT: 'For', INJ: 'Def.', DQ: 'DQ', TF: 'TF', MD: 'MD', DEC: 'Dec', DFF: 'Double Forfeit' }

// the scorer's log for a bout (Kyle 2026-12-11, scoring modes + stats; docs/migrations/20261211_bout_stats.sql):
// w = 'a' (away) / 'b' (home) while live; at finalize each becomes `by` = the wrestler's id
export type { ScoreMode }
export { SCORE_MODES }
export type LiveAction = { period: string | number; t: number | null; w: 'a' | 'b'; pts: number; label: string }
const PERIODS = new Set(['1', '2', '3', 'OT', 'TB1', 'TB2', 'UTB'])
/** a log from the browser, cleaned: known periods, whole points 0–6, short labels, at most 200 */
export function cleanActions(v: unknown): LiveAction[] | null {
  if (!Array.isArray(v)) return null
  return v.slice(0, 200).flatMap(a => {
    const x = a as Record<string, unknown>
    const period = String(x?.period ?? '')
    const pts = Number(x?.pts), t = x?.t == null ? null : Math.round(Number(x.t))
    if (!PERIODS.has(period) || !(x?.w === 'a' || x?.w === 'b') || !Number.isInteger(pts) || pts < 0 || pts > 6) return []
    return [{ period: /^\d$/.test(period) ? Number(period) : period, t: t != null && Number.isFinite(t) && t >= 0 && t <= 600 ? t : null, w: x.w as 'a' | 'b', pts, label: String(x?.label ?? '').slice(0, 40) }]
  })
}
const noStatCols = (msg: string) => /actions|scoring_mode|bout_actions/.test(msg)

export type LiveBout = {
  weight: number; order_index: number
  away_wrestler_id: string | null; home_wrestler_id: string | null; away_open: boolean; home_open: boolean
  winner: 'a' | 'b' | null; result_type: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null
  away_points: number; home_points: number
  // New Wrestler (Kyle 2026-12-15): someone not on the list; the name typed, or "New Wrestler". No profile: Mat Whizzer
  // adds the wrestler off the official results later (docs/migrations/20261215_live_new_wrestler.sql)
  away_new_name?: string | null; home_new_name?: string | null
  actions?: LiveAction[] | null; scoring_mode?: ScoreMode | null
}
export type LiveState = {
  card_id: string; gender: 'M' | 'F'; status: 'live' | 'final'; away_score: number; home_score: number
  scorer: { email: string | null; seenAgo: number | null; holding: boolean }; dual_meet_id: string | null
  bouts: (LiveBout & { away_name: string | null; home_name: string | null; away_new?: boolean; home_new?: boolean })[]
  // team point deductions (Kyle 2026-12-11): side a = away, b = home; counted in the team score
  deductions: Deduction[]
  // parent scoring (Kyle 2026-12-11, docs/migrations/20261211_parent_dual_review.sql): a parent scored it; hidden = not live
  // for the public (a dual a parent added); submitted = waiting for Mat Whizzer to approve it
  by_parent?: boolean; hidden?: boolean; submitted_at?: string | null
}

/** the live dual's deductions (none before docs/migrations/20261211_coach_deductions.sql) */
async function liveDeductions(card: string, db: Db): Promise<(Deduction & { added_by: string | null })[]> {
  const { data, error } = await db.from('live_deductions').select('*').eq('card_id', card).order('id')
  if (error) return []
  return (data ?? []).map(r => ({ id: r.id, side: r.side, points: Number(r.points), reason: r.reason, weight: r.weight, wrestler_id: r.wrestler_id, added_by: r.added_by, removable: true }))
}

const missing = (msg: string) => /live_duals|live_bouts|live_scored|dual_import_disagreements/.test(msg) ? 'Run docs/migrations/20261204_live_dual_scoring.sql first' : msg

/** the card's live state, for everyone (null: not being scored) */
export async function liveState(card: string, db: Db = createSupabaseAdmin()): Promise<LiveState | null> {
  const { data: d, error } = await db.from('live_duals').select('*').eq('card_id', card).maybeSingle()
  if (error || !d) return null
  const { data: bouts } = await db.from('live_bouts').select('*').eq('card_id', card).order('order_index')
  const ids = [...new Set((bouts ?? []).flatMap(b => [b.away_wrestler_id, b.home_wrestler_id]).filter(Boolean))] as string[]
  const { data: ws } = ids.length ? await db.from('wrestlers').select('id, first_name, last_name').in('id', ids) : { data: [] }
  const ded = await liveDeductions(card, db)
  const missingNames = [...new Set(ded.map(x => x.wrestler_id).filter((x): x is string => !!x && !ids.includes(x)))]
  const { data: ws2 } = missingNames.length ? await db.from('wrestlers').select('id, first_name, last_name').in('id', missingNames) : { data: [] }
  const nm = new Map([...(ws ?? []), ...(ws2 ?? [])].map(w => [w.id, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()]))
  const seen = d.heartbeat_at ? Date.now() - Date.parse(d.heartbeat_at) : null
  return {
    card_id: card, gender: d.gender, status: d.status, away_score: Number(d.away_score), home_score: Number(d.home_score), dual_meet_id: d.dual_meet_id,
    by_parent: !!d.by_parent, hidden: !!d.hidden, submitted_at: d.submitted_at ?? null,
    scorer: { email: d.scorer_email, seenAgo: seen, holding: d.status === 'live' && seen != null && seen < HOLD_MS },
    deductions: ded.map(x => ({ ...x, wrestler_name: x.wrestler_id ? nm.get(x.wrestler_id) ?? null : null, label: deductionLabel(x.reason, x.weight, x.wrestler_id ? nm.get(x.wrestler_id) ?? null : null) })),
    bouts: (bouts ?? []).map(b => ({ ...b, away_points: Number(b.away_points), home_points: Number(b.home_points), away_name: b.away_wrestler_id ? nm.get(b.away_wrestler_id) ?? null : b.away_new_name ?? null, home_name: b.home_wrestler_id ? nm.get(b.home_wrestler_id) ?? null : b.home_new_name ?? null,
      away_new: !b.away_wrestler_id && !!b.away_new_name, home_new: !b.home_wrestler_id && !!b.home_new_name })),
  }
}

/** start scoring (or take over): the dual is created from the card on first use — its lineup the card's projected one */
export async function claim(card: string, g: 'M' | 'F', user: { id: string; email: string | null }, takeover: boolean, db: Db = createSupabaseAdmin()) {
  const now = new Date().toISOString()
  const { data: d, error } = await db.from('live_duals').select('*').eq('card_id', card).maybeSingle()
  if (error) return { error: missing(error.message) }
  if (d?.status === 'final') return { error: 'This dual is final.' }
  // a parent's submitted dual waits for Mat Whizzer: nobody scores it again (code review 2026-12-11)
  if (d?.submitted_at) return { error: d.submitted_by_id === user.id ? 'You submitted this dual: Mat Whizzer is checking it.' : 'This dual was submitted: Mat Whizzer is checking it.' }
  if (d) {
    const held = d.scorer_id && d.scorer_id !== user.id && d.heartbeat_at && Date.now() - Date.parse(d.heartbeat_at) < HOLD_MS
    if (held && !takeover) return { error: 'held', holder: d.scorer_email }
    const e = (await db.from('live_duals').update({ scorer_id: user.id, scorer_email: user.email, claimed_at: now, heartbeat_at: now, updated_at: now }).eq('card_id', card)).error
    return e ? { error: e.message } : { ok: true, tookOver: !!held }
  }
  const c = await scheduledCard(g, card)
  if (!c) return { error: 'Not a scheduled dual or tri / quad pairing.' }
  const m = c.meet as { meet_date: string; season_id: number; school_a_id: number | null; school_b_id: number | null }
  const ins = await db.from('live_duals').insert({ card_id: card, gender: g, season_id: m.season_id, meet_date: m.meet_date, away_school_id: m.school_a_id, home_school_id: m.school_b_id, scorer_id: user.id, scorer_email: user.email, claimed_at: now, heartbeat_at: now })
  if (ins.error) return { error: missing(ins.error.message) }
  const rows = c.matches.map(x => ({ card_id: card, weight: Number(x.weight_class), order_index: x.order_index, away_wrestler_id: x.wrestler_a_id, home_wrestler_id: x.wrestler_b_id }))
  const e = (await db.from('live_bouts').insert(rows)).error
  return e ? { error: e.message } : { ok: true, started: true }
}

/** the scorer's writes check they still hold the dual (a take-over moves it) */
async function mine(card: string, userId: string, db: Db, review = false) {
  const { data: d } = await db.from('live_duals').select('*').eq('card_id', card).maybeSingle()
  if (!d) return 'Start scoring first.'
  if (d.status === 'final') return 'This dual is final.'
  if (d.scorer_id !== userId) return 'Someone else took over this dual.'
  if (d.submitted_at && !review) return d.submitted_by_id === userId ? 'You submitted this dual: Mat Whizzer is checking it.' : 'This dual was submitted: Mat Whizzer is checking it.'
  return null
}

async function retotal(card: string, db: Db) {
  const { data: bouts } = await db.from('live_bouts').select('away_points, home_points').eq('card_id', card)
  const ded = await liveDeductions(card, db)
  const off = (side: 'a' | 'b') => ded.filter(x => x.side === side).reduce((n, x) => n + x.points, 0)
  const away = (bouts ?? []).reduce((n, b) => n + Number(b.away_points), 0) + off('a'), home = (bouts ?? []).reduce((n, b) => n + Number(b.home_points), 0) + off('b')
  await db.from('live_duals').update({ away_score: away, home_score: home, updated_at: new Date().toISOString() }).eq('card_id', card)
}

export async function heartbeat(card: string, userId: string, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  await db.from('live_duals').update({ heartbeat_at: new Date().toISOString() }).eq('card_id', card)
  return { ok: true }
}

/** the dual's starting weight (Kyle 2026-12-08: Kingsway–PPB started at 126, the card ran 106 first): the weights in
 *  order from it, wrapping round — the running score, the final bout and the saved dual all follow this order */
export async function setStart(card: string, userId: string, weight: number, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  const { data: rows, error } = await db.from('live_bouts').select('weight').eq('card_id', card)
  if (error) return { error: error.message }
  const ws = (rows ?? []).map(r => Number(r.weight)).sort((a, b) => a - b)
  const at = ws.indexOf(weight)
  if (at < 0) return { error: `No ${weight} on this card` }
  const order = [...ws.slice(at), ...ws.slice(0, at)]
  for (let i = 0; i < order.length; i++) {
    const e = (await db.from('live_bouts').update({ order_index: i }).eq('card_id', card).eq('weight', order[i])).error
    if (e) return { error: e.message }
  }
  return { ok: true }
}

export const NEW_WRESTLER = 'New Wrestler'
/** a weight's lineup: a wrestler, open (a forfeit), or a New Wrestler (newName: the name typed, '' = none given) */
export async function setLineup(card: string, userId: string, weight: number, side: 'a' | 'b', wrestlerId: string | null, db: Db = createSupabaseAdmin(), newName?: string | null) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  const isNew = !wrestlerId && newName != null
  const name = isNew ? (newName!.replace(/\s+/g, ' ').trim().slice(0, 60) || NEW_WRESTLER) : null
  const patch = side === 'a' ? { away_wrestler_id: wrestlerId, away_open: !wrestlerId && !isNew } : { home_wrestler_id: wrestlerId, home_open: !wrestlerId && !isNew }
  const now = new Date().toISOString()
  let e = (await db.from('live_bouts').update({ ...patch, [side === 'a' ? 'away_new_name' : 'home_new_name']: name, updated_at: now }).eq('card_id', card).eq('weight', weight)).error
  if (e && /new_name/.test(e.message)) {
    if (isNew) return { error: 'Run docs/migrations/20261215_live_new_wrestler.sql first' }
    e = (await db.from('live_bouts').update({ ...patch, updated_at: now }).eq('card_id', card).eq('weight', weight)).error
  }
  if (e) return { error: e.message }
  return scoreOpenWeight(card, weight, db)
}

/** an open weight scores itself (Kyle 2026-12-08: a 120 left open never counted the forfeit — it took a second tap):
 *  one side open, the other with a wrestler → a forfeit win (6) for the other side; both open → a double forfeit (0);
 *  a lineup that's no longer open clears the forfeit it had. A bout already wrestled is left alone. */
export async function scoreOpenWeight(card: string, weight: number, db: Db = createSupabaseAdmin()) {
  const { data: b, error } = await db.from('live_bouts').select('*').eq('card_id', card).eq('weight', weight).maybeSingle()
  if (error || !b) return error ? { error: error.message } : { ok: true }
  const awayHas = b.away_wrestler_id || b.away_new_name, homeHas = b.home_wrestler_id || b.home_new_name
  const auto = b.result_type === 'FORFEIT' || b.result_type === 'DFF'
  if (b.winner && !auto) return { ok: true }
  const want: { winner: 'a' | 'b' | null; rt: string | null } =
    b.away_open && b.home_open ? { winner: null, rt: 'DFF' }
    : b.away_open && homeHas ? { winner: 'b', rt: 'FORFEIT' }
    : b.home_open && awayHas ? { winner: 'a', rt: 'FORFEIT' }
    : { winner: null, rt: null }
  if (!want.rt && !auto) return { ok: true }
  const pts = want.winner ? POINTS.FORFEIT : 0
  const u = (await db.from('live_bouts').update({
    winner: want.winner, result_type: want.rt, winner_score: null, loser_score: null, fall_time_seconds: null,
    away_points: want.winner === 'a' ? pts : 0, home_points: want.winner === 'b' ? pts : 0, updated_at: new Date().toISOString(),
  }).eq('card_id', card).eq('weight', weight)).error
  if (u) return { error: u.message }
  await retotal(card, db)
  return { ok: true }
}

/** a bout's result (winner null = clear it) */
export async function setBout(card: string, userId: string, weight: number, r: { winner: 'a' | 'b' | null; result_type?: string; winner_score?: number | null; loser_score?: number | null; fall_time_seconds?: number | null; actions?: unknown; scoring_mode?: unknown }, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  const rt = (r.result_type ?? '').toUpperCase()
  if (r.winner && !(rt in POINTS)) return { error: `Unknown result "${r.result_type}"` }
  const pts = r.winner ? POINTS[rt] : 0
  const row = {
    winner: r.winner, result_type: r.winner || rt === 'DFF' ? rt : null, winner_score: r.winner_score ?? null, loser_score: r.loser_score ?? null, fall_time_seconds: r.fall_time_seconds ?? null,
    away_points: r.winner === 'a' ? pts : 0, home_points: r.winner === 'b' ? pts : 0, updated_at: new Date().toISOString(),
  }
  // the log goes with the result (cleared with it); a result with no log (final score only) has none
  const mode = SCORE_MODES.includes(r.scoring_mode as ScoreMode) ? r.scoring_mode as ScoreMode : null
  const stats = { actions: r.winner ? cleanActions(r.actions) : null, scoring_mode: r.winner ? mode : null }
  let e = (await db.from('live_bouts').update({ ...row, ...stats }).eq('card_id', card).eq('weight', weight)).error
  // before docs/migrations/20261211_bout_stats.sql: the result still saves, without the log
  if (e && noStatCols(e.message)) e = (await db.from('live_bouts').update(row).eq('card_id', card).eq('weight', weight)).error
  if (e) return { error: e.message }
  await retotal(card, db)
  return { ok: true }
}

/** a team point deduction while scoring (Kyle 2026-12-11: "for team or for a wrestler"); counted in the team score */
export async function addLiveDeduction(card: string, user: { id: string; email: string | null }, d: DeductionInput, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, user.id, db)
  if (bad) return { error: bad }
  const { error } = await db.from('live_deductions').insert({ card_id: card, side: d.side, points: d.points, reason: d.reason, weight: d.weight, wrestler_id: d.wrestler_id, added_by: user.email })
  if (error) return { error: /live_deductions/.test(error.message) ? 'Run docs/migrations/20261211_coach_deductions.sql first' : error.message }
  await retotal(card, db)
  return { ok: true }
}
export async function removeLiveDeduction(card: string, userId: string, id: number, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  const { error } = await db.from('live_deductions').delete().eq('id', id).eq('card_id', card)
  if (error) return { error: error.message }
  await retotal(card, db)
  return { ok: true }
}

/** stop scoring (Kyle 2026-12-11: "when you back out of the live score, ask to save scores or else they will be reset"):
 *  save → the scores stay and the dual is free for anyone to resume (no one holds it);
 *  reset → this live dual and its weights are cleared (it was never final, so nothing official goes) and the card is
 *  back to not started. The cleared rows are returned for the log. */
export async function stopScoring(card: string, userId: string, how: 'save' | 'reset', db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, userId, db)
  if (bad) return { error: bad }
  if (how === 'save') {
    const e = (await db.from('live_duals').update({ scorer_id: null, scorer_email: null, heartbeat_at: null, updated_at: new Date().toISOString() }).eq('card_id', card)).error
    return e ? { error: e.message } : { ok: true }
  }
  const [{ data: dual }, { data: bouts }] = await Promise.all([
    db.from('live_duals').select('*').eq('card_id', card).single(),
    db.from('live_bouts').select('*').eq('card_id', card),
  ])
  if (dual?.status !== 'live' || dual?.dual_meet_id) return { error: 'This dual is final.' }
  const e = (await db.from('live_duals').delete().eq('card_id', card).eq('status', 'live')).error   // its weights go with it (cascade)
  return e ? { error: e.message } : { ok: true, cleared: { dual, bouts } }
}

/** final: the official dual (team1 = home) with its bouts, marked live_scored; the pairing links to it */
/** why a dual can't be finalized yet (null: it can) */
function unready(s: LiveState | null): string | null {
  if (!s) return 'Start scoring first.'
  const open = s.bouts.filter(b => !b.winner && b.result_type !== 'DFF')
  if (open.length) return `${open.length} weight${open.length === 1 ? '' : 's'} not scored yet: ${open.map(b => b.weight).join(', ')}`
  // every result needs its wrestlers: both for a bout, the winner for a forfeit (rehearsal 2026-12-04: weights with no
  // projected wrestler could be scored with nobody on the line)
  // a New Wrestler counts as someone on the line (Kyle 2026-12-15: a coach can finalize with one; we add the profile after)
  const has = (b: LiveState['bouts'][number], side: 'a' | 'b') => (side === 'a' ? !!b.away_wrestler_id || !!b.away_new : !!b.home_wrestler_id || !!b.home_new)
  const who = s.bouts.filter(b => b.result_type !== 'DFF' && (b.result_type === 'FORFEIT' ? !has(b, b.winner === 'a' ? 'a' : 'b') : !has(b, 'a') || !has(b, 'b')))
  if (who.length) return `Pick the wrestlers first at ${who.map(b => b.weight).join(', ')}.`
  return null
}

/** a parent's Submit (Kyle 2026-12-11: "we will verify all parent input duals"): the dual waits for Mat Whizzer, who
 *  finalizes it (approveParentDual) or clears it (rejectParentDual). The parent can't change it after. */
export async function submitForReview(card: string, user: { id: string; email: string | null }, db: Db = createSupabaseAdmin()) {
  const bad = await mine(card, user.id, db)
  if (bad) return { error: bad }
  const notReady = unready(await liveState(card, db))
  if (notReady) return { error: notReady }
  const now = new Date().toISOString()
  const { error } = await db.from('live_duals').update({ submitted_at: now, submitted_by: user.email, submitted_by_id: user.id, heartbeat_at: null, updated_at: now }).eq('card_id', card).eq('status', 'live')
  return error ? { error: /submitted/.test(error.message) ? 'Run docs/migrations/20261211_parent_dual_review.sql first' : error.message } : { ok: true, submitted: true }
}

/** Mat Whizzer approves a parent's dual: it's finalized as the official dual, and a dual the parent added goes on the schedule */
export async function approveParentDual(card: string, admin: { id: string; email: string | null }, db: Db = createSupabaseAdmin()) {
  const { data: d } = await db.from('live_duals').select('*').eq('card_id', card).maybeSingle()
  if (!d || d.status !== 'live' || !d.submitted_at) return { error: 'Not waiting for review' }
  const now = new Date().toISOString()
  await db.from('live_duals').update({ scorer_id: admin.id, scorer_email: admin.email, updated_at: now }).eq('card_id', card)
  const out = await finalize(card, admin, db, true)
  if ('error' in out && out.error) {
    await db.from('live_duals').update({ scorer_id: d.submitted_by_id, scorer_email: d.submitted_by }).eq('card_id', card)
    return out
  }
  const evT = d.gender === 'F' ? 'girls_schedule_events' : 'boys_schedule_events'
  // a dual the parent added: on the schedule now — unless the schedules picked up the same dual meanwhile (same two schools,
  // same day), when that one stands and the parent's comes off (no second copy, Kyle 2026-12-11); the result shows on it
  const { data: ev } = await db.from(evT).select('id, season_id, date_start, teams, status, parent_user_id').eq('id', card).maybeSingle()
  if (ev?.parent_user_id && ev.status !== 'pushed') {
    const [a, b] = ev.teams as number[]
    const { data: twins } = await db.from(evT).select('id, teams').eq('season_id', ev.season_id).eq('date_start', ev.date_start).eq('kind', 'dual').eq('status', 'pushed').contains('teams', [a, b]).neq('id', card)
    const twin = (twins ?? []).find(t => (t.teams as number[]).length === 2)
    await db.from(evT).update(twin
      ? { status: 'hidden', reason: `Same dual as one on the schedule (${twin.id}); the parent's result was approved`, decided_by: admin.email, decided_at: now, updated_at: now }
      : { status: 'pushed', pushed_at: now, decided_by: admin.email, decided_at: now, updated_at: now }).eq('id', card)
  }
  await db.from('live_duals').update({ hidden: false, reviewed_at: now, reviewed_by: admin.email }).eq('card_id', card)
  return out
}

/** Mat Whizzer rejects a parent's dual: its scores are cleared; a dual the parent added comes off (hidden) */
export async function rejectParentDual(card: string, admin: { email: string | null }, db: Db = createSupabaseAdmin()) {
  const { data: d } = await db.from('live_duals').select('gender, status, submitted_at, by_parent').eq('card_id', card).maybeSingle()
  // only a parent's submitted dual: never one someone is scoring (code review 2026-12-11)
  if (!d || d.status !== 'live' || !d.submitted_at || !d.by_parent) return { error: 'Not waiting for review' }
  const e = (await db.from('live_duals').delete().eq('card_id', card).eq('status', 'live')).error   // its weights go with it (cascade)
  if (e) return { error: e.message }
  const evT = d.gender === 'F' ? 'girls_schedule_events' : 'boys_schedule_events'
  const now = new Date().toISOString()
  await db.from(evT).update({ status: 'hidden', reason: `Parent dual rejected by ${admin.email ?? 'Mat Whizzer'}`, updated_at: now }).eq('id', card).not('parent_user_id', 'is', null).neq('status', 'pushed')
  return { ok: true }
}

export async function finalize(card: string, user: { id: string; email: string | null }, db: Db = createSupabaseAdmin(), review = false) {
  const bad = await mine(card, user.id, db, review)
  if (bad) return { error: bad }
  const s = await liveState(card, db)
  const notReady = unready(s)
  if (notReady || !s) return { error: notReady ?? 'Start scoring first.' }
  const { data: d } = await db.from('live_duals').select('*').eq('card_id', card).single()
  const g = d.gender as 'M' | 'F'
  const dmT = g === 'F' ? 'dual_meets_girls' : 'dual_meets', dmmT = g === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  // an import may have beaten us to it: the live-scored result is the official one (Kyle), so it takes that dual over
  const { data: existing } = await db.from(dmT).select('id').eq('meet_date', d.meet_date).or(`and(team1_school_id.eq.${d.home_school_id},team2_school_id.eq.${d.away_school_id}),and(team1_school_id.eq.${d.away_school_id},team2_school_id.eq.${d.home_school_id})`).limit(1)
  if (existing?.length) return { error: 'A result for this dual was already imported. Compare it in the Dual Result Import before finalizing.' }
  const ins = await db.from(dmT).insert({
    season_id: d.season_id, meet_date: d.meet_date, team1_school_id: d.home_school_id, team2_school_id: d.away_school_id,
    team1_score: s.home_score, team2_score: s.away_score, gender: g, status: 'final', live_scored: true, live_card_id: card,
  }).select('id').single()
  if (ins.error || !ins.data) return { error: missing(ins.error?.message ?? 'no dual') }
  const dualId = ins.data.id as string
  const rows = s.bouts.map(b => {
    const homeW = b.home_wrestler_id, awayW = b.away_wrestler_id
    const winnerId = b.winner === 'b' ? homeW : b.winner === 'a' ? awayW : null
    const detail = b.result_type === 'DEC' || b.result_type === 'MD' || b.result_type === 'TF' ? (b.winner_score != null ? `${b.winner_score}-${b.loser_score}` : null) : null
    return {
      dual_meet_id: dualId, weight_class: b.weight, order_index: b.order_index,
      wrestler_a_id: homeW, wrestler_b_id: awayW, school_a_id: d.home_school_id, school_b_id: d.away_school_id,
      // a New Wrestler has no profile yet: its side stays empty (the site shows TBD) and the name typed is kept, admin-only,
      // for adding the wrestler off the official results. A bout a New Wrestler won has no winner_id until then; the team
      // points are right either way.
      ...(b.home_new ? { wrestler_a_name_raw: b.home_name } : {}), ...(b.away_new ? { wrestler_b_name_raw: b.away_name } : {}),
      winner_id: winnerId, result_type: DB_TYPE[b.result_type ?? ''] ?? b.result_type, result_detail: detail,
      fall_time_seconds: b.fall_time_seconds, winner_score: b.winner_score, loser_score: b.loser_score,
      team1_points: b.home_points, team2_points: b.away_points,
      is_forfeit_win: b.result_type === 'FORFEIT', is_double_forfeit: b.result_type === 'DFF', validated: true,
      // the scorer's log, by wrestler id (home / away can't get crossed later)
      bout_actions: b.actions?.length ? b.actions.map(a => ({ period: a.period, t: a.t, by: a.w === 'b' ? homeW : awayW, pts: a.pts, label: a.label })) : null,
      scoring_mode: b.scoring_mode ?? null,
    }
  })
  let e = (await db.from(dmmT).insert(rows)).error
  if (e && noStatCols(e.message)) e = (await db.from(dmmT).insert(rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'bout_actions' && k !== 'scoring_mode'))))).error
  if (e) { await db.from(dmT).delete().eq('id', dualId); return { error: e.message } }
  // the deductions go onto the official dual (team1 = home = side b), as the dual page lists them
  if (s.deductions.length) {
    const ddT = g === 'F' ? 'dual_meet_deductions_girls' : 'dual_meet_deductions'
    const de = (await db.from(ddT).insert(s.deductions.map(x => ({ dual_meet_id: dualId, label: x.label ?? x.reason, team1_points: x.side === 'b' ? x.points : 0, team2_points: x.side === 'a' ? x.points : 0, weight: x.weight, wrestler_id: x.wrestler_id, added_by: (x as { added_by?: string | null }).added_by ?? user.email ?? 'scorer' })))).error
    if (de) { await db.from(dmmT).delete().eq('dual_meet_id', dualId); await db.from(dmT).delete().eq('id', dualId); return { error: de.message } }
  }
  const now = new Date().toISOString()
  await db.from('live_duals').update({ status: 'final', dual_meet_id: dualId, finalized_at: now, finalized_by: user.email, updated_at: now }).eq('card_id', card)
  // a tri / quad pairing links to its dual
  await db.from(g === 'F' ? 'girls_schedule_matchups' : 'boys_schedule_matchups').update({ dual_meet_id: dualId, status: 'wrestled' }).eq('id', card)
  // its dual predictions, as an import makes them (Kyle 2026-12-08: a live-scored Kingsway dual had none). Never fails the finalize.
  try { await recordDualPredictions(db as never, g, { seasonId: d.season_id, dates: [d.meet_date], how: 'import' }) } catch { /* the Dual Predictions page's Re-run fills it */ }
  return { ok: true, dual_meet_id: dualId }
}

/** a TrackWrestling import met a live-scored dual (it skips it): what differs goes on the review list */
export async function recordDisagreements(g: 'M' | 'F', dualId: string, meetDate: string, imported: { team1Score: number | null; team2Score: number | null; team1SchoolId: number; team2SchoolId: number }, db: Db = createSupabaseAdmin()) {
  const dmT = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const { data: d } = await db.from(dmT).select('team1_school_id, team1_score, team2_score, live_scored').eq('id', dualId).maybeSingle()
  if (!d?.live_scored) return 0
  // the import's team1 may be the other school
  const flip = imported.team1SchoolId !== d.team1_school_id
  const imp1 = flip ? imported.team2Score : imported.team1Score, imp2 = flip ? imported.team1Score : imported.team2Score
  if (imp1 == null || imp2 == null || (Number(imp1) === Number(d.team1_score) && Number(imp2) === Number(d.team2_score))) return 0
  const { error } = await db.from('dual_import_disagreements').insert({ gender: g, dual_meet_id: dualId, meet_date: meetDate, what: 'team score', live_value: `${d.team1_score}-${d.team2_score}`, import_value: `${imp1}-${imp2}` })
  return error ? 0 : 1
}
