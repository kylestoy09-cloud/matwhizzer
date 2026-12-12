// Editing a saved dual bout (coach area → Results, Kyle 2026-12-11: "gives them the ability to alter any past results -
// any edits would be astericks - and marked that it was edited later"). The bout and its dual are marked edited
// (edited_at / edited_by); the team score moves by the bout's change only (deductions and anything else stay); the
// bout before and after goes to result_edits. Server key only.
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { wrestlersAtWeight } from '@/lib/wrestlersAtWeight'
import { RESULT_TYPES } from '@/lib/resultTypes'
import { profileForRosterLine } from '@/lib/rosterProfile'

type Db = ReturnType<typeof createSupabaseAdmin>
const BY_TYPE = new Map(RESULT_TYPES.map(r => [r.type, r]))

export type BoutEdit = {
  wrestler_a_id: string | null; wrestler_b_id: string | null; winner: 'a' | 'b' | null; result_type: string
  winner_score: number | null; loser_score: number | null; fall_time_seconds: number | null
}

const tables = (g: 'M' | 'F') => (g === 'F' ? { dm: 'dual_meets_girls', dmm: 'dual_meet_matches_girls' } : { dm: 'dual_meets', dmm: 'dual_meet_matches' })

export async function editBout(g: 'M' | 'F', dualId: string, matchId: string, e: BoutEdit, who: { email: string | null; schoolId: number | null }, db: Db = createSupabaseAdmin()) {
  const T = tables(g)
  const rt = BY_TYPE.get(e.result_type)
  if (!rt) return { error: 'Pick a result' }
  const { data: dual } = await db.from(T.dm).select('id, team1_school_id, team2_school_id, team1_score, team2_score').eq('id', dualId).maybeSingle()
  const { data: m } = await db.from(T.dmm).select('*').eq('id', matchId).maybeSingle()
  if (!dual || !m || m.dual_meet_id !== dualId) return { error: 'No such bout' }
  // a new wrestler on a side has to be one of that team's (its roster this season, or who has wrestled for it)
  for (const [k, sid] of [['wrestler_a_id', m.school_a_id], ['wrestler_b_id', m.school_b_id]] as const) {
    const v = e[k]
    if (v && v !== m[k] && !(await wrestlersAtWeight(g, sid, m.weight_class, db)).some(w => w.id === v)) return { error: 'That wrestler isn’t on that team' }
    // a roster kid with no profile yet ("r:<line>"): made one first, as the live scorer does (code review 2026-12-11)
    if (v && v.startsWith('r:')) {
      const r = await profileForRosterLine(db as never, g, v.slice(2))
      if ('error' in r) return { error: r.error }
      e = { ...e, [k]: r.id }
    }
  }
  const dff = e.result_type === 'Double Forfeit'
  if (!dff && !e.winner) return { error: 'Pick the winner' }
  const winnerId = dff ? null : e.winner === 'a' ? e.wrestler_a_id : e.wrestler_b_id
  if (!dff && !winnerId) return { error: 'Pick the winner’s wrestler' }
  if (!dff && e.result_type !== 'For' && (!e.wrestler_a_id || !e.wrestler_b_id)) return { error: 'Pick both wrestlers (or call it a forfeit)' }
  const ws = rt.score ? e.winner_score : null, ls = rt.score ? e.loser_score : null
  if (rt.score && (ws == null || ls == null || ws <= ls)) return { error: 'The winner’s score has to be higher' }
  const time = rt.time ? e.fall_time_seconds : null
  // team points: school_a's go in team1_points when school_a is team 1 (and the other way round)
  const aIsT1 = m.school_a_id === dual.team1_school_id
  const aPts = e.winner === 'a' ? rt.points : 0, bPts = e.winner === 'b' ? rt.points : 0
  const t1 = aIsT1 ? aPts : bPts, t2 = aIsT1 ? bPts : aPts
  const now = new Date().toISOString()
  const after = {
    wrestler_a_id: e.result_type === 'For' && e.winner === 'b' ? null : e.wrestler_a_id,
    wrestler_b_id: e.result_type === 'For' && e.winner === 'a' ? null : e.wrestler_b_id,
    winner_id: winnerId, result_type: e.result_type, result_detail: ws != null ? `${ws}-${ls}` : null,
    winner_score: ws, loser_score: ls, fall_time_seconds: time, team1_points: t1, team2_points: t2,
    is_forfeit_win: e.result_type === 'For', is_double_forfeit: dff, edited_at: now, edited_by: who.email,
  }
  const before = Object.fromEntries(Object.keys(after).map(k => [k, m[k]]))
  const { error } = await db.from(T.dmm).update(after).eq('id', matchId)
  if (error) return { error: /edited_/.test(error.message) ? 'Run docs/migrations/20261211_result_edits.sql first' : error.message }
  const d1 = Number(dual.team1_score ?? 0) + t1 - Number(m.team1_points ?? 0), d2 = Number(dual.team2_score ?? 0) + t2 - Number(m.team2_points ?? 0)
  await db.from(T.dm).update({ team1_score: d1, team2_score: d2, edited_at: now, edited_by: who.email }).eq('id', dualId)
  await db.from('result_edits').insert({ gender: g, dual_meet_id: dualId, match_id: matchId, school_id: who.schoolId, before, after, dual_before: { team1_score: dual.team1_score, team2_score: dual.team2_score }, edited_by: who.email })
  return { ok: true, team1_score: d1, team2_score: d2 }
}
