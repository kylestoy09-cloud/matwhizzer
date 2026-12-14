// A parent-scored dual checked against the official result that comes in (Kyle 2026-12-14: "they need to be verified
// against the match result that comes in - any disputes need to be resolved. if the match comes in automatically - via
// email - check the two against each other, if anything is a miss - its a notification and review on that match - post
// the email result immediately and we'll settle the issue").
//
// When a TrackWrestling result (an email, or a pasted import) meets a dual a parent scored:
//   - every bout is compared by weight: the two wrestlers, who won, how (fall / tech / major / decision / forfeit),
//     the score, the fall time; and the team score
//   - everything the same → the dual is marked checked ("match"); the parent's result and stat logs stand
//   - anything different → the SOURCE's value goes on the site at once (the bout is changed in place, its stat log
//     kept), and each difference is put on the review list with both versions saved, so either can be put back
//   - a bout the source has with a wrestler the parent didn't list can't be posted by itself (it needs a profile
//     picked): it is listed as "not posted"
// A parent's dual still waiting for approval is approved by the result arriving (the result proves the dual happened).
// docs/migrations/20261214_parent_dual_checks.sql
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ParsedMeet, ParsedMatch } from '@/lib/parseDualMeet'
import { matchSchoolNames } from '@/lib/matchSchools'
import { approveParentDual } from '@/lib/liveDual'
import { logAdmin } from '@/lib/adminLog'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>
export type Source = 'email' | 'import'
// a bout as compared: sides by wrestler id
export type BoutVals = { winner_id: string | null; result_type: string | null; result_detail: string | null; winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null; team1_points: number; team2_points: number; is_forfeit_win: boolean; is_double_forfeit: boolean }
export type Diff = { weight: number | null; what: string; live_value: string; import_value: string; match_id: string | null; canPost: boolean; parent_row: Record<string, unknown> | null; source_row: Record<string, unknown> | null }

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, ' ').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()
const last = (s: string) => norm(s).split(' ').slice(-1)[0] ?? ''
/** the same person? full name, or the same last name with the same first initial ("Mike" / "Michael") */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = norm(a), y = norm(b)
  if (!x || !y) return false
  if (x === y) return true
  return last(x) === last(y) && x[0] === y[0]
}
/** how a bout ended, in one family: a tech fall is a tech fall however it is labelled (TF-1.5 = TF-1) */
export function kindOf(t: string | null | undefined): string {
  const s = (t ?? '').trim().toLowerCase()
  if (/^double/.test(s) || s === 'dff') return 'Double Forfeit'
  if (/^(m\.?\s*for|mffl)/.test(s)) return 'Medical Forfeit'
  if (/^for/.test(s)) return 'Forfeit'
  if (/^fall/.test(s)) return 'Fall'
  if (/^tf/.test(s)) return 'TF'
  if (/^md/.test(s)) return 'MD'
  if (/^(dec|sv|tb|utb|ot)/.test(s)) return 'Dec'
  if (/^(inj|def)/.test(s)) return 'Default'
  if (/^dq/.test(s)) return 'DQ'
  return t ?? ''
}
const secs = (d: string | null | undefined) => { const m = /(\d{1,2}):(\d{2})/.exec(d ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
const score = (d: string | null | undefined) => { const m = /(\d{1,2})\s*-\s*(\d{1,2})/.exec(d ?? ''); return m ? [Number(m[1]), Number(m[2])] as const : null }

export type OfficialBout = BoutVals & { id: string; weight_class: number; wrestler_a_id: string | null; wrestler_b_id: string | null; a_name: string; b_name: string; school_a_id: number; school_b_id: number }
export type Official = { team1_school_id: number; team2_school_id: number; team1_score: number; team2_score: number; bouts: OfficialBout[] }

/** the comparison itself (no database): the parent's official dual against the source's meet. `src1` = the school id of
 *  the source's team1. Returns every difference, with the source's values ready to post where they can be. */
export function compareDual(off: Official, meet: ParsedMeet, src1: number): Diff[] {
  const out: Diff[] = []
  const flip = src1 !== off.team1_school_id
  const s1 = flip ? meet.team2Score : meet.team1Score, s2 = flip ? meet.team1Score : meet.team2Score
  if (Number(s1) !== Number(off.team1_score) || Number(s2) !== Number(off.team2_score)) {
    out.push({ weight: null, what: 'team score', live_value: `${off.team1_score}-${off.team2_score}`, import_value: `${s1}-${s2}`, match_id: null, canPost: true,
      parent_row: { team1_score: off.team1_score, team2_score: off.team2_score }, source_row: { team1_score: s1, team2_score: s2 } })
  }
  const byW = new Map<number, ParsedMatch>(); for (const m of meet.matches) byW.set(m.weightClass, m)
  const seen = new Set<number>()
  for (const b of off.bouts) {
    const m = byW.get(b.weight_class); seen.add(b.weight_class)
    const parent: BoutVals = { winner_id: b.winner_id, result_type: b.result_type, result_detail: b.result_detail, winner_score: b.winner_score, loser_score: b.loser_score, fall_time_seconds: b.fall_time_seconds, team1_points: b.team1_points, team2_points: b.team2_points, is_forfeit_win: b.is_forfeit_win, is_double_forfeit: b.is_double_forfeit }
    const pLine = describe(b, parent)
    if (!m) { out.push({ weight: b.weight_class, what: 'not in the result', live_value: pLine, import_value: 'no bout at this weight', match_id: b.id, canPost: false, parent_row: parent, source_row: null }); continue }
    const sLine = `${m.winnerName ?? '—'} over ${m.loserName ?? '—'} (${[m.resultType, m.resultDetail].filter(Boolean).join(' ')})`
    if (m.isDoubleForfeit) {
      if (!b.is_double_forfeit) out.push({ weight: b.weight_class, what: 'result', live_value: pLine, import_value: 'Double forfeit', match_id: b.id, canPost: true, parent_row: parent,
        source_row: { winner_id: null, result_type: 'Double Forfeit', result_detail: null, winner_score: null, loser_score: null, fall_time_seconds: null, team1_points: 0, team2_points: 0, is_forfeit_win: false, is_double_forfeit: true } })
      continue
    }
    // which of our two wrestlers is the source's winner / loser
    const wIsA = sameName(m.winnerName, b.a_name), wIsB = sameName(m.winnerName, b.b_name)
    const lIsA = sameName(m.loserName, b.a_name), lIsB = sameName(m.loserName, b.b_name)
    const forfeit = m.isForfeitWin || !m.loserName
    const winnerSide = wIsA && !wIsB ? 'a' : wIsB && !wIsA ? 'b' : null
    const loserOk = forfeit ? true : winnerSide === 'a' ? lIsB : winnerSide === 'b' ? lIsA : false
    if (!winnerSide || !loserOk) {
      out.push({ weight: b.weight_class, what: 'wrestler', live_value: pLine, import_value: sLine, match_id: b.id, canPost: false, parent_row: parent, source_row: { winnerName: m.winnerName, loserName: m.loserName, resultType: m.resultType, resultDetail: m.resultDetail } })
      continue
    }
    const winner_id = winnerSide === 'a' ? b.wrestler_a_id : b.wrestler_b_id
    const sc = score(m.resultDetail), k = kindOf(m.resultType)
    // team points as the dual counts them: team1 = side a
    const pts = Math.max(m.team1Points, m.team2Points)
    const src: BoutVals = {
      winner_id, result_type: m.resultType, result_detail: m.resultDetail && !/^\d{1,2}:\d{2}$/.test(m.resultDetail) ? m.resultDetail : null,
      winner_score: sc ? Math.max(sc[0], sc[1]) : null, loser_score: sc ? Math.min(sc[0], sc[1]) : null,
      fall_time_seconds: k === 'Fall' || k === 'TF' ? secs(m.resultDetail) : null,
      team1_points: winnerSide === 'a' ? pts : 0, team2_points: winnerSide === 'b' ? pts : 0, is_forfeit_win: m.isForfeitWin, is_double_forfeit: false,
    }
    const whats: string[] = []
    if (parent.winner_id !== src.winner_id) whats.push('winner')
    if (kindOf(parent.result_type) !== k) whats.push('result')
    const pk = kindOf(parent.result_type)
    if (!whats.length && (k === 'Dec' || k === 'MD' || k === 'TF') && src.winner_score != null && parent.winner_score != null && (src.winner_score !== parent.winner_score || src.loser_score !== parent.loser_score)) whats.push('score')
    if (!whats.length && pk === 'Fall' && src.fall_time_seconds != null && parent.fall_time_seconds != null && src.fall_time_seconds !== parent.fall_time_seconds) whats.push('fall time')
    if (!whats.length) continue
    // what the source doesn't say stays as the parent had it (a fall time the email omits)
    if (src.fall_time_seconds == null && pk === k) src.fall_time_seconds = parent.fall_time_seconds
    out.push({ weight: b.weight_class, what: whats.join(' + '), live_value: pLine, import_value: sLine, match_id: b.id, canPost: true, parent_row: parent, source_row: src })
  }
  for (const m of meet.matches) if (!seen.has(m.weightClass)) out.push({ weight: m.weightClass, what: 'not scored by the parent', live_value: 'no bout at this weight', import_value: `${m.winnerName ?? '—'} over ${m.loserName ?? '—'} (${[m.resultType, m.resultDetail].filter(Boolean).join(' ')})`, match_id: null, canPost: false, parent_row: null, source_row: { winnerName: m.winnerName, loserName: m.loserName, resultType: m.resultType, resultDetail: m.resultDetail } })
  return out
}
function describe(b: OfficialBout, v: BoutVals): string {
  if (v.is_double_forfeit) return 'Double forfeit'
  const w = v.winner_id === b.wrestler_a_id ? b.a_name : v.winner_id === b.wrestler_b_id ? b.b_name : '—', l = v.winner_id === b.wrestler_a_id ? b.b_name : b.a_name
  const how = [v.result_type, v.winner_score != null ? `${v.winner_score}-${v.loser_score}` : v.result_detail, v.fall_time_seconds != null ? `${Math.floor(v.fall_time_seconds / 60)}:${String(v.fall_time_seconds % 60).padStart(2, '0')}` : null].filter(Boolean).join(' ')
  return `${w || '—'} over ${l || 'forfeit'} (${how})`
}

const T = (g: 'M' | 'F') => (g === 'F' ? { dm: 'dual_meets_girls', dmm: 'dual_meet_matches_girls' } : { dm: 'dual_meets', dmm: 'dual_meet_matches' })
const iso = (d: string) => { const [m, dd, y] = d.split('/'); return y ? `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}` : d }

/** the official dual as it stands, with its wrestlers' names */
export async function loadOfficial(db: Db, g: 'M' | 'F', dualId: string): Promise<Official | null> {
  const { data: d } = await db.from(T(g).dm).select('team1_school_id, team2_school_id, team1_score, team2_score').eq('id', dualId).maybeSingle()
  if (!d) return null
  const { data: rows } = await db.from(T(g).dmm).select('*').eq('dual_meet_id', dualId).order('order_index')
  const ids = [...new Set((rows ?? []).flatMap(r => [r.wrestler_a_id, r.wrestler_b_id]).filter(Boolean))] as string[]
  const { data: ws } = ids.length ? await db.from('wrestlers').select('id, first_name, last_name').in('id', ids) : { data: [] }
  const nm = new Map((ws ?? []).map(w => [w.id as string, `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()]))
  return { team1_school_id: d.team1_school_id, team2_school_id: d.team2_school_id, team1_score: Number(d.team1_score), team2_score: Number(d.team2_score),
    bouts: (rows ?? []).map(r => ({ id: r.id, weight_class: r.weight_class, wrestler_a_id: r.wrestler_a_id, wrestler_b_id: r.wrestler_b_id, a_name: nm.get(r.wrestler_a_id) ?? r.wrestler_a_name_raw ?? '', b_name: nm.get(r.wrestler_b_id) ?? r.wrestler_b_name_raw ?? '', school_a_id: r.school_a_id, school_b_id: r.school_b_id,
      winner_id: r.winner_id, result_type: r.result_type, result_detail: r.result_detail, winner_score: r.winner_score, loser_score: r.loser_score, fall_time_seconds: r.fall_time_seconds, team1_points: Number(r.team1_points ?? 0), team2_points: Number(r.team2_points ?? 0), is_forfeit_win: !!r.is_forfeit_win, is_double_forfeit: !!r.is_double_forfeit })) }
}

export type CheckOut = { checked: false; why: string } | { checked: true; card: string; dual_meet_id: string; result: 'match' | 'differs'; differences: number; posted: number; notPosted: number }

/** checks the source's meet against the parent-scored dual of the same two schools that day, if there is one.
 *  `ids`: the two schools when the caller already knows them (the importer); else the names are matched here. */
export async function checkParentDual(db: Db, g: 'M' | 'F', source: Source, meet: ParsedMeet, ids?: { team1: number; team2: number }): Promise<CheckOut> {
  const date = iso(meet.date)
  const probe = await db.from('live_duals').select('card_id, gender, season_id, meet_date, away_school_id, home_school_id, status, submitted_at, submitted_by, submitted_by_id, dual_meet_id, checked_at').eq('by_parent', true).eq('gender', g).eq('meet_date', date)
  if (probe.error) return { checked: false, why: /checked_at/.test(probe.error.message) ? 'Run docs/migrations/20261214_parent_dual_checks.sql first' : probe.error.message }
  const cands = probe.data ?? []
  if (!cands.length) return { checked: false, why: 'No parent-scored dual that day' }
  let t1 = ids?.team1 ?? null, t2 = ids?.team2 ?? null
  if (t1 == null || t2 == null) {
    const seasonId = cands[0].season_id as number
    const [a, b] = await Promise.all([matchSchoolNames(meet.team1Name, { gender: g, seasonId }), matchSchoolNames(meet.team2Name, { gender: g, seasonId })])
    const ok = (c: string) => c === 'exact' || c === 'high'
    if (!ok(a.confidence) || !ok(b.confidence) || a.schoolId == null || b.schoolId == null) return { checked: false, why: 'The result’s schools could not be told for sure' }
    t1 = a.schoolId; t2 = b.schoolId
  }
  const d = cands.find(c => (c.home_school_id === t1 && c.away_school_id === t2) || (c.home_school_id === t2 && c.away_school_id === t1))
  if (!d) return { checked: false, why: 'No parent-scored dual between these schools that day' }
  const card = d.card_id as string
  let dualId = d.dual_meet_id as string | null
  // still waiting for approval: the result arriving approves it
  if (d.status === 'live') {
    if (!d.submitted_at) return { checked: false, why: 'The parent is still scoring it' }
    const out = await approveParentDual(card, { id: d.submitted_by_id as string, email: `${source} result` }, db)
    if ('error' in out && out.error) return { checked: false, why: out.error }
    dualId = (out as { dual_meet_id?: string }).dual_meet_id ?? null
  }
  if (!dualId) return { checked: false, why: 'The parent’s dual has no official record' }
  const off = await loadOfficial(db, g, dualId)
  if (!off) return { checked: false, why: 'The official dual is missing' }
  const diffs = compareDual(off, meet, t1)
  const now = new Date().toISOString()
  let posted = 0
  // a second result for the same dual: what is already on the list (open) isn't listed twice
  const { data: open } = await db.from('dual_import_disagreements').select('weight, what').eq('card_id', card).is('resolved_at', null)
  const have = new Set((open ?? []).map(o => `${o.weight}|${o.what}`))
  for (const x of diffs) {
    if (have.has(`${x.weight}|${x.what}`)) continue
    let didPost = false
    if (x.canPost && x.source_row) {
      const e = x.match_id
        ? (await db.from(T(g).dmm).update({ ...x.source_row, edited_at: now, edited_by: `${source} result (parent dual check)` }).eq('id', x.match_id)).error
        : (await db.from(T(g).dm).update(x.source_row).eq('id', dualId)).error
      didPost = !e
      if (didPost) posted++
    }
    await db.from('dual_import_disagreements').insert({ gender: g, dual_meet_id: dualId, meet_date: date, what: x.weight != null ? `${x.weight} ${x.what}` : x.what, live_value: x.live_value, import_value: x.import_value,
      card_id: card, weight: x.weight, match_id: x.match_id, source, posted: didPost, parent_row: x.parent_row, source_row: x.source_row })
  }
  const result = diffs.length ? 'differs' : 'match'
  await db.from('live_duals').update({ checked_at: now, checked_source: source, check_result: result }).eq('card_id', card)
  await logAdmin(db, { admin_email: null, action: 'parent_dual_checked', entity_type: 'live_duals', entity_id: card, details: { source, result, differences: diffs.length, posted, dual_meet_id: dualId } })
  return { checked: true, card, dual_meet_id: dualId, result, differences: diffs.length, posted, notPosted: diffs.length - posted }
}

/** settle one difference: 'source' keeps (or now posts) the result that came in; 'parent' puts the parent's version back */
export async function settleDifference(db: Db, id: number, keep: 'source' | 'parent', who: string | null): Promise<{ ok: true } | { error: string }> {
  const { data: x } = await db.from('dual_import_disagreements').select('*').eq('id', id).maybeSingle()
  if (!x) return { error: 'No such difference' }
  if (x.resolved_at) return { error: 'Already settled' }
  const g = x.gender as 'M' | 'F', now = new Date().toISOString()
  const row = keep === 'parent' ? x.parent_row : x.source_row
  const onSite = x.posted ? 'source' : 'parent'
  if (keep !== onSite) {
    // a source bout with a wrestler we couldn't place has no values to post: it is settled by hand in the dual's editor
    if (!row || (keep === 'source' && 'winnerName' in (row as object))) return { error: 'This one can’t be posted from here: fix the bout on the dual’s page, then settle it as “Keep the parent’s” or reopen.' }
    const e = x.match_id
      ? (await db.from(T(g).dmm).update({ ...row, edited_at: now, edited_by: who ?? 'Mat Whizzer' }).eq('id', x.match_id)).error
      : (await db.from(T(g).dm).update(row).eq('id', x.dual_meet_id)).error
    if (e) return { error: e.message }
  }
  const { error } = await db.from('dual_import_disagreements').update({ resolved_at: now, resolved_by: who, resolution: keep, posted: keep === 'source' }).eq('id', id)
  if (error) return { error: error.message }
  await logAdmin(db, { admin_email: who, action: 'parent_dual_difference_settled', entity_type: 'dual_meet', entity_id: x.dual_meet_id, details: { id, what: x.what, keep } })
  return { ok: true }
}

/** a parent's dual against the result emails already in (used when it is approved, or on "check again"): the first
 *  email for the same day that turns out to be this dual is the one compared */
export async function checkCardAgainstEmails(db: Db, card: string): Promise<CheckOut> {
  const { data: d } = await db.from('live_duals').select('gender, meet_date').eq('card_id', card).maybeSingle()
  if (!d) return { checked: false, why: 'No such dual' }
  const { data: mails } = await db.from('emailed_results').select('id, body').eq('kind', 'dual').eq('meet_date', d.meet_date).order('received_at', { ascending: false })
  if (!mails?.length) return { checked: false, why: 'No result email for that day yet' }
  const { parseTrackEmail } = await import('@/lib/parseTrackEmail')
  for (const m of mails) {
    for (const meet of parseTrackEmail(m.body as string)) {
      const c = await checkParentDual(db, d.gender as 'M' | 'F', 'email', meet)
      if (c.checked && c.card === card) {
        await db.from('emailed_results').update({ status: 'done', handled_by: `parent dual check (${c.result})`, handled_at: new Date().toISOString() }).eq('id', m.id).eq('status', 'new')
        return c
      }
    }
  }
  return { checked: false, why: 'No result email for this dual yet' }
}
