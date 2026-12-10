// Merge one split history career (src/lib/historySplits.ts review). The other profile's history finishes (and any
// college results) move onto the kept profile, then the other is deleted. Several tables delete or clear their rows
// when a profile is deleted (aliases, ratings, history links: ON DELETE CASCADE / SET NULL), so every table that points
// at wrestlers is counted first: if the other profile has anything but history finishes / college results, nothing is
// changed and the counts come back (a merge by hand). The deleted profile and the moved rows are kept in
// history_split_review.backup.
import type { SupabaseClient } from '@supabase/supabase-js'
import { logAdmin } from '@/lib/adminLog'
import { tableMissing } from '@/lib/transfers'

// every column that points at wrestlers.id (FK list 2026-11-02 in scripts/delete_empty_profiles.mts + tables since)
const REFS: [string, string][] = [
  ['bracket_picks', 'pick_1st'], ['bracket_picks', 'pick_2nd'], ['bracket_picks', 'pick_3rd'], ['bracket_picks', 'pick_4th'],
  ['dual_meet_matches', 'winner_id'], ['dual_meet_matches', 'wrestler_a_id'], ['dual_meet_matches', 'wrestler_b_id'],
  ['dual_meet_matches_girls', 'winner_id'], ['dual_meet_matches_girls', 'wrestler_a_id'], ['dual_meet_matches_girls', 'wrestler_b_id'],
  ['boys_prospects', 'wrestler_id'], ['girls_prospects', 'wrestler_id'], ['mixed_prospects', 'wrestler_id'],
  ['in_season_tournament_seeds', 'wrestler_id'], ['in_season_tournament_seeds_girls', 'wrestler_id'],
  ['individual_rankings', 'wrestler_id'], ['individual_upsets', 'loser_id'], ['individual_upsets', 'winner_id'],
  ['boys_transfers', 'wrestler_id'], ['girls_transfers', 'wrestler_id'], ['roster_grade_import', 'wrestler_id'],
  ['snapshot_streak_state', 'wrestler_id'], ['snapshot_streak_state_girls', 'wrestler_id'],
  ['boys_seven_things_tags', 'wrestler_id'], ['girls_seven_things_tags', 'wrestler_id'],   // 7 Things #tags (2026-12-09)
  ['tournament_bouts', 'wrestler1_id'], ['tournament_bouts', 'wrestler2_id'], ['tournament_bouts_girls', 'wrestler1_id'], ['tournament_bouts_girls', 'wrestler2_id'],
  ['tournament_bracket_slots', 'bottom_wrestler_id'], ['tournament_bracket_slots', 'top_wrestler_id'], ['tournament_bracket_slots', 'winner_wrestler_id'],
  ['tournament_entries', 'wrestler_id'], ['tournament_placements', 'wrestler_id'], ['wrestler_hammer_scores', 'wrestler_id'],
  ['wrestler_match_score_log', 'opponent_wrestler_id'], ['wrestler_match_score_log', 'wrestler_id'],
  ['wrestler_name_aliases', 'wrestler_id'], ['wrestler_school_history', 'wrestler_id'],
  ['playoff_history_profiles', 'wrestler_id'], ['playoff_history_joins', 'b_wrestler_id'], ['playoff_history_entrants', 'wrestler_id'],
  ['history_podiums', 'wrestler_id'], ['whiz_rank_notices', 'wrestler_id'], ['wrestler_rating_carry', 'wrestler_id'],
  ['offseason_board_order', 'wrestler_id'], ['pending_wrestler_transfers', 'wrestler_id'], ['pending_wrestler_transfers', 'winner_id'],
  ['ms_postseason_credit', 'hs_wrestler_id'], ['ms_placements', 'hs_wrestler_id'], ['hs_offseason_placements', 'hs_wrestler_id'],
  ['boys_season_rosters', 'wrestler_id'], ['girls_season_rosters', 'wrestler_id'], ['school_enrollment', 'wrestler_id'], ['roster_enrollment', 'wrestler_id'],
  // review 2026-11-30: the fastest-pin awards (ON DELETE CASCADE: a delete would drop them silently)
  ['postseason_terminators', 'wrestler_id'],
  // Kyle's own postseason / tournament points (2026-12-05; ON DELETE CASCADE: a merge must move them, not drop them)
  ['wrestler_rating_overrides', 'wrestler_id'],
]
// world entries too (review 2026-11-30: ON DELETE SET NULL would silently unlink an Olympian's Team USA row)
const MOVED: [string, string][] = [['history_finishes', 'wrestler_id'], ['boys_college_entries', 'wrestler_id'], ['girls_college_entries', 'wrestler_id'], ['boys_world_entries', 'wrestler_id']]

export async function profileRefs(db: SupabaseClient, id: string): Promise<{ table: string; n: number }[]> {
  const out: { table: string; n: number }[] = []
  for (const [t, c] of [...MOVED, ...REFS]) {
    const r = await db.from(t).select(c, { count: 'exact', head: true }).eq(c, id)
    if (r.error && tableMissing(r.error)) continue   // a table whose migration hasn't run yet holds nothing
    if (r.error) throw new Error(`${t}.${c}: ${r.error.message}`)
    if (r.count) out.push({ table: `${t}.${c}`, n: r.count })
  }
  const f = await db.from('users').select('id', { count: 'exact', head: true }).contains('followed_wrestler_ids', [id])
  if (f.error) throw new Error(`users.followed_wrestler_ids: ${f.error.message}`)
  if (f.count) out.push({ table: 'users.followed_wrestler_ids', n: f.count })
  return out
}

export type MergeResult = { ok: true; moved: Record<string, number> } | { ok: false; error: string; refs?: { table: string; n: number }[] }

export async function mergeHistoryProfiles(db: SupabaseClient, o: { gender: 'M' | 'F'; key: string; keep: string; drop: string; name?: { first_name: string; last_name: string } | null; admin: string | null }): Promise<MergeResult> {
  const ready = await db.from('history_split_review').select('key').limit(1)
  if (ready.error) return { ok: false, error: `The review table isn't set up yet (run docs/migrations/20261129_history_split_review.sql): ${ready.error.message}` }
  const [kw, dw] = await Promise.all([db.from('wrestlers').select('*').eq('id', o.keep).maybeSingle(), db.from('wrestlers').select('*').eq('id', o.drop).maybeSingle()])
  if (!kw.data || !dw.data) return { ok: false, error: 'One of the two profiles is gone. Reload the list.' }
  const refs = await profileRefs(db, o.drop)
  const other = refs.filter(r => !MOVED.some(([t, c]) => r.table === `${t}.${c}`) && r.table !== 'wrestler_completeness.wrestler_id')
  if (other.length) return { ok: false, error: `${dw.data.first_name} ${dw.data.last_name} has other records: merge by hand.`, refs }

  const rows: Record<string, unknown[]> = {}
  for (const [t, c] of MOVED) { const r = await db.from(t).select('*').eq(c, o.drop); if (r.error) return { ok: false, error: r.error.message }; rows[t] = r.data ?? [] }
  const moved: Record<string, number> = {}
  const undo = async () => { for (const [t, c] of MOVED) { const ids = (rows[t] as { id: number }[]).map(r => r.id); if (ids.length) await db.from(t).update({ [c]: o.drop }).in('id', ids) } }
  for (const [t, c] of MOVED) {
    const ids = (rows[t] as { id: number }[]).map(r => r.id)
    if (!ids.length) continue
    const u = await db.from(t).update({ [c]: o.keep }).in('id', ids).select('id')
    if (u.error) { await undo(); return { ok: false, error: `${t}: ${u.error.message}` } }
    moved[t] = u.data?.length ?? 0
  }
  const d = await db.from('wrestlers').delete().eq('id', o.drop).select('id')
  if (d.error || !d.data?.length) { await undo(); return { ok: false, error: `Delete stopped (${d.error?.message ?? 'nothing deleted'}); the finishes were moved back.` } }
  if (o.name && (o.name.first_name !== kw.data.first_name || o.name.last_name !== kw.data.last_name)) {
    const n = await db.from('wrestlers').update({ first_name: o.name.first_name, last_name: o.name.last_name }).eq('id', o.keep)
    if (n.error) return { ok: false, error: `Merged, but the name didn't save: ${n.error.message}` }
  }
  const keptName = o.name ? `${o.name.first_name} ${o.name.last_name}` : `${kw.data.first_name} ${kw.data.last_name}`
  const s = await db.from('history_split_review').upsert({ key: o.key, gender: o.gender, decision: 'merge', kept_id: o.keep, dropped_id: o.drop, kept_name: keptName,
    backup: { dropped: dw.data, kept_before: { first_name: kw.data.first_name, last_name: kw.data.last_name }, rows }, decided_by: o.admin, decided_at: new Date().toISOString() })
  if (s.error) return { ok: false, error: `Merged, but the decision didn't save: ${s.error.message}` }
  await logAdmin(db, { admin_email: o.admin, action: 'merge_history_profile', entity_type: 'wrestler', entity_id: o.keep, details: { dropped: o.drop, kept_name: keptName, moved } })
  return { ok: true, moved }
}
